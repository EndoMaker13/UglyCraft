import base64
import ctypes
from ctypes import wintypes
import io
import hashlib
import tempfile
import json
import re
import shutil
import subprocess
import time
import uuid
import zipfile
from pathlib import Path

import minecraft_launcher_lib as mc

from services import ROOT, Problem, licensed_session, instance, api, validate


def memory_limit():
    kib=ctypes.c_ulonglong()
    if ctypes.windll.kernel32.GetPhysicallyInstalledSystemMemory(ctypes.byref(kib)) and kib.value:
        return max(512,kib.value//1024//256*256)
    info=(ctypes.c_ulonglong*8)()
    info[0]=ctypes.sizeof(info)
    if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(info)):
        return max(512,info[1]//(256*1024**2)*256)
    raise Problem('Windows не сообщила объём ОЗУ.')


def java_info(pack):
    version=validate(pack)['version']
    lib=ROOT/'minecraft'
    meta=lib/'versions'/version/(version+'.json')
    if meta.is_file():
        info=json.loads(meta.read_text('utf-8'))
    else:
        manifest=api('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')
        record=next((v for v in manifest['versions'] if v['id']==version),None)
        if not record:
            raise Problem('Версия Minecraft не найдена в каталоге Mojang.')
        info=api(record['url'])
    runtime=info.get('javaVersion') or dict(component='jre-legacy',majorVersion=8)
    component=runtime['component']
    if not re.fullmatch(r'(?:jre-legacy|java-runtime-[a-z0-9-]+)',component):
        raise Problem('Неизвестная среда Java.')
    path=mc.runtime.get_executable_path(component,lib)
    return dict(component=component,major=int(runtime['majorVersion']),path=path or '')


def install_java(pack,status):
    status('Определяем версию Java для Minecraft '+pack['version'])
    info=java_info(pack)
    lib=ROOT/'minecraft'
    total=0
    last=0
    title='Установка Java '+str(info['major'])+' · Mojang'
    def maximum(value):
        nonlocal total
        total=value+1
    def update(n):
        nonlocal last
        now=time.monotonic()
        if now-last>.15 or n==total:
            status(title,n,total)
            last=now
    status(title)
    mc.runtime.install_jvm_runtime(info['component'],lib,dict(setMax=maximum,setProgress=update),max_workers=6)
    path=mc.runtime.get_executable_path(info['component'],lib)
    if not path:
        raise Problem('Не удалось установить Java. Проверьте подключение и повторите установку.')
    return dict(info,path=path)


def java_path(settings, version, library):
    if settings.get('java'):
        path = Path(settings['java'])
        if path.name.lower() not in ('java.exe', 'javaw.exe') or not path.is_file() or not path.is_absolute():
            raise Problem('В настройках Java укажите полный путь к java.exe или включите автоматический выбор.')
        return str(path)
    meta = library/'versions'/version/(version+'.json')
    info = json.loads(meta.read_text('utf-8'))
    path = mc.runtime.get_executable_path(info.get('javaVersion',{}).get('component','jre-legacy'), library)
    if path:
        return path
    path = shutil.which('java.exe')
    if not path:
        raise Problem('Java не найдена. Укажите java.exe в настройках.')
    return path


def prepare(pack, settings, folder, status):
    lib = ROOT/'minecraft'
    lib.mkdir(exist_ok=True)
    version = pack['version']
    loader = pack['loader']
    build = pack.get('build')
    cache = folder/'installation.json'
    spec = [version, loader, build]
    if cache.exists():
        last = json.loads(cache.read_text('utf-8'))
        installed = last['installed']
        if last['spec'] == spec and (lib/'versions'/installed/(installed+'.json')).is_file():
            return installed, lib, java_path(settings, version, lib)
    total = 0
    phase = 'Установка Minecraft'
    last_update = 0

    def update(n=0):
        nonlocal last_update
        now = time.monotonic()
        if now-last_update > .2:
            last_update = now
            status(phase, n, total)

    def set_max(value):
        nonlocal total
        total = value

    def set_phase(value):
        nonlocal phase
        phase = value[:120]
        update()

    callback = dict(setProgress=update, setMax=set_max, setStatus=set_phase)
    if loader != 'Vanilla':
        mod = mc.mod_loader.get_mod_loader(loader.lower())
        if not mod.is_minecraft_version_supported(version):
            raise Problem(f'{loader} не поддерживает Minecraft {version}. Выберите другую версию.')
        build = build or mod.get_latest_loader_version(version)
    mc.install.install_minecraft_version(version, lib, callback)
    java = java_path(settings, version, lib)
    installed = version
    if loader != 'Vanilla':
        status('Установка '+loader+' '+build)
        installed = mod.install(version, lib, loader_version=build, java=java, callback=callback)
    cache.write_text(json.dumps(dict(spec=spec, installed=installed)), encoding='utf-8')
    return installed, lib, java


def options(session, settings, folder, java):
    name,uid,token=session['name'],session['id'],session['access_token']
    if not 640<=int(settings['width'])<=16384 or not 360<=int(settings['height'])<=16384:
        raise Problem('Проверьте разрешение в настройках Minecraft.')
    memory = int(settings['mem'])
    if not 512 <= memory <= memory_limit():
        raise Problem('Проверьте объём памяти в настройках Java.')
    return dict(username=name, uuid=uid, token=token, launcherName='UglyCraft', launcherVersion='1.8.0',
                gameDirectory=str(folder), executablePath=java, enableLoggingConfig=True,
                jvmArguments=[f'-Xmx{memory}M', '-Dlog4j2.formatMsgNoLookups=true'],
                customResolution=True, resolutionWidth=str(int(settings['width'])),
                resolutionHeight=str(int(settings['height'])))


SKIN_FILE = 'UglyCraft-Local.zip'


def texture(src, sizes):
    data = base64.b64decode(src.split(',', 1)[1], validate=True)
    size = int.from_bytes(data[16:20],'big'),int.from_bytes(data[20:24],'big')
    if not data.startswith(bytes.fromhex('89504e470d0a1a0a')) or size not in sizes or len(data)>262144:
        raise Problem('Неверные размеры или формат текстуры. Загрузите PNG ещё раз.')
    return data


def write_atomic(path,data):
    if path.exists() and path.read_bytes()==data:
        return
    path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as out:
        tmp=Path(out.name)
        out.write(data)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def resource_options(folder,version,active,cape=False):
    path=folder/'options.txt'
    if not path.exists() and not active:
        return
    raw=path.read_bytes() if path.exists() else b''
    newline=b'\r\n' if b'\r\n' in raw else b'\n'
    lines=raw.splitlines()
    def setting(key,update):
        prefix=key.encode()+b':'
        for i,line in enumerate(lines):
            if line.startswith(prefix):
                lines[i]=prefix+update(line[len(prefix):])
                return
        if key=='resourcePacks' and active:
            lines.append(prefix+update(b'[]'))

    def update(value):
        try:
            packs=json.loads(value or b'[]')
            if not isinstance(packs,list):
                raise ValueError()
        except ValueError:
            raise Problem('Ошибка списка наборов ресурсов в options.txt. Файл сохранён без изменений.')
        other=[x for x in packs if x not in (SKIN_FILE,'file/'+SKIN_FILE)]
        if active:
            legacy=re.match(r'^1\.(\d+)',version)
            other.append(SKIN_FILE if legacy and int(legacy[1])<=12 else 'file/'+SKIN_FILE)
        return value if other==packs else json.dumps(other,separators=(',',':')).encode()
    setting('resourcePacks',update)
    if active and cape:
        setting('modelPart_cape',lambda _:b'true')
        setting('showCape',lambda _:b'true')
    result=newline.join(lines)+newline
    if raw.splitlines()==lines:
        return
    if result!=raw:
        if raw and not (folder/'options.before-wardrobe.txt').exists():
            write_atomic(folder/'options.before-wardrobe.txt',raw)
        write_atomic(path,result)


def local_skin(user, folder, library, version, loader='Vanilla'):
    """Enable a managed pack without resetting other Minecraft options or resource packs."""
    legacy=version.startswith('1.7.')
    data=texture(user.get('legacySkin',user['skin']) if legacy else user['skin'],{(64,64),(64,32)})
    cape=texture(user['cape'],{(64,32)}) if user.get('cape') else None
    prefix='assets/minecraft/textures/entity/'
    with zipfile.ZipFile(library/'versions'/version/(version+'.jar')) as jar:
        files=[name for name in jar.namelist() if name.endswith('.png') and
               (name.startswith(prefix+'player/') or name in (prefix+'steve.png',prefix+'alex.png'))]
        if not files:
            raise Problem('Неизвестный формат скинов у этой версии. Можно отключить скин в гардеробе.')
        pack_version=json.loads(jar.read('version.json')).get('pack_version',{}) if 'version.json' in jar.namelist() else {}
    fmt=pack_version.get('resource_major',pack_version.get('resource'))
    if isinstance(fmt,dict):
        fmt=fmt['major']
    if fmt is None:
        fmt=1 if version.startswith(('1.6.','1.7.','1.8')) else 2 if version.startswith(('1.9','1.10')) else 4 if version.startswith('1.13') else 3
    meta=dict(description='UglyCraft · Гардероб',pack_format=fmt)
    if fmt>=65:
        meta.update(min_format=fmt,max_format=fmt)
    target=folder/'resourcepacks'/SKIN_FILE
    target.parent.mkdir(exist_ok=True)
    if target.exists():
        with zipfile.ZipFile(target) as old:
            if old.comment!=b'UglyCraft':
                raise Problem('Имя UglyCraft-Local.zip занято. Переименуйте файл или отключите локальный скин.')
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as archive:
        archive.comment=b'UglyCraft'
        archive.writestr('pack.mcmeta',json.dumps({'pack':meta}))
        for name in files:
            archive.writestr(name,data)
        archive.writestr('assets/uglycraft/skin.png',data)
        if cape:
            archive.writestr('assets/uglycraft/cape.png',cape)
    write_atomic(target,buf.getvalue())
    flags=[]
    if loader=='Forge' and version in ('1.7.10','1.12.2'):
        helper=Path(__file__).parent/'wardrobe'/f'UglyCraft-Wardrobe-{version}.jar'
        dest=folder/'mods'/version/helper.name
        write_atomic(dest,helper.read_bytes())
        flags=['-Duglycraft.wardrobe=true','-Duglycraft.cape='+str(bool(cape)).lower(),
               '-Duglycraft.slim='+str(bool(user.get('slim'))).lower()]
    resource_options(folder,version,True,bool(cape))
    return flags


def local_textures(folder, user):
    # Only update files owned by this launcher, even when changing nicknames.
    directory=folder/'CustomSkinLoader'/'LocalSkin'
    marker=directory/'uglycraft.json'
    if marker.is_file():
        previous=json.loads(marker.read_text('utf-8'))
        for key,digest in previous.items():
            if not re.fullmatch(r'(?:skins|capes)/[a-zA-Z0-9_]{3,16}\.png',key):
                continue
            path=directory/key
            if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==digest:
                path.unlink()
        marker.unlink()
    if not user or not re.fullmatch(r'[a-zA-Z0-9_]{3,16}',user['name']):
        return
    owned={}
    for key in ('skin','cape'):
        if not user.get(key):
            continue
        name=key+'s/'+user['name']+'.png'
        path=directory/name
        if path.exists():
            continue
        data=texture(user[key],{(64,64),(64,32)})
        write_atomic(path,data)
        owned[name]=hashlib.sha256(data).hexdigest()
    if owned:
        write_atomic(marker,json.dumps(owned).encode())


def display_options(args, opts, folder, full):
    # Old loader profiles sometimes omit both resolution flags.
    for flag, key in (('--width','resolutionWidth'),('--height','resolutionHeight')):
        if flag in args:
            args[args.index(flag)+1]=opts[key]
        else:
            args.extend((flag,opts[key]))
    if full and '--fullscreen' not in args:
        args.append('--fullscreen')
    path=folder/'options.txt'
    if path.exists():
        raw=path.read_bytes()
        updated=re.sub(rb'(?m)^(overrideWidth|overrideHeight):[0-9]+(?=\r?$)',rb'\1:0',raw)
        updated=re.sub(rb'(?m)^fullscreen:(true|false)(?=\r?$)',b'fullscreen:'+str(full).lower().encode(),updated)
        if full:
            updated=re.sub(rb'(?m)^fullscreenResolution:[^\r\n]*(?:\r?\n|$)',b'',updated)
        if updated!=raw:
            write_atomic(path,updated)


def game_window_visible(pid):
    windows=ctypes.windll.user32
    owner=wintypes.DWORD()
    found=False

    @ctypes.WINFUNCTYPE(wintypes.BOOL,wintypes.HWND,wintypes.LPARAM)
    def inspect_window(handle,_):
        nonlocal found
        hwnd=wintypes.HWND(handle)
        windows.GetWindowThreadProcessId(hwnd,ctypes.byref(owner))
        if owner.value==pid and windows.IsWindowVisible(hwnd):
            found=True
        return not found

    windows.EnumWindows(inspect_window,0)
    return found


def await_window(proc,status):
    status('Java запущена. Ожидаем окно Minecraft…')
    while proc.poll() is None:
        if game_window_visible(proc.pid):
            status('Игра запущена. Можно закрыть это окно.',started=True)
            return
        time.sleep(.4)


def launch(user, settings, pack, status):
    status('Проверяем право на Minecraft: Java Edition…')
    session=licensed_session(user)
    folder = instance(pack)
    installed, lib, java = prepare(pack, settings, folder, status)
    opts = options(session, settings, folder, java)
    resource_options(folder,pack['version'],False)
    local_textures(folder,None)
    args = mc.command.get_minecraft_command(installed, lib, opts)
    display_options(args,opts,folder,bool(settings.get('full')))
    with (folder/'launcher.log').open('wb') as log:
        proc = subprocess.Popen(args, cwd=folder, stdin=subprocess.DEVNULL,
                                stdout=log, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
        await_window(proc,status)
        if proc.wait():
            raise Problem('Игра завершилась с ошибкой. Откройте папку сборки и проверьте launcher.log.')
    return 'Игра закрыта'
