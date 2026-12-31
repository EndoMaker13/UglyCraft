"""Launch through an installed Prism. Authentication stays entirely in Prism."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import uuid
import winreg

import game
import packs
from services import Problem, api, instance, validate

UIDS = {'Forge':'net.minecraftforge', 'NeoForge':'net.neoforged',
        'Fabric':'net.fabricmc.fabric-loader', 'Quilt':'org.quiltmc.quilt-loader'}


def candidates():
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            with winreg.OpenKey(hive, r'Software\Microsoft\Windows\CurrentVersion\Uninstall') as root:
                for i in range(winreg.QueryInfoKey(root)[0]):
                    try:
                        with winreg.OpenKey(root, winreg.EnumKey(root, i)) as sub:
                            if winreg.QueryValueEx(sub, 'DisplayName')[0].startswith('Prism Launcher'):
                                yield Path(winreg.QueryValueEx(sub,'InstallLocation')[0])/'prismlauncher.exe'
                    except OSError:
                        continue
        except OSError:
            continue
    for var in ('LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)'):
        if var in os.environ:
            base=Path(os.environ[var])
            for root in (base,base/'Programs'):
                yield root/'PrismLauncher'/'prismlauncher.exe'


def executable():
    choice=Path.cwd()/'prism-path.txt'
    paths=[Path(choice.read_text('utf8'))] if choice.is_file() else []
    return next((p for p in [*paths,*candidates()] if p.is_absolute() and p.name.lower()=='prismlauncher.exe' and p.is_file()),None)


def directory(exe):
    base=exe.parent
    if not (base/'portable.txt').exists() and not (base/'prismlauncher.cfg').is_file():
        base=Path(os.environ['APPDATA'])/'PrismLauncher'
    cfg=base/'prismlauncher.cfg'
    if not cfg.is_file():
        raise Problem('Сначала откройте Prism Launcher, завершите настройку и добавьте аккаунт Microsoft.')
    for line in cfg.read_text('utf-8-sig').splitlines():
        if line.startswith('InstanceDir='):
            value=line.split('=',1)[1].strip().strip('"')
            if value:
                return (base/value).resolve()
    return base/'instances'


def components(pack):
    version=validate(pack)['version']
    loader=pack['loader']
    items=[dict(uid='net.minecraft',version=version,important=True)]
    if loader=='Vanilla':
        return items
    uid=UIDS[loader]
    if loader in ('Fabric','Quilt'):
        items.append(dict(uid='net.fabricmc.intermediary',version=version,dependencyOnly=True))
    build=pack.get('build','')
    if loader=='Forge':
        build=build.removeprefix(version+'-').removesuffix('-'+version)
    versions=api('https://meta.prismlauncher.org/v1/'+uid+'/index.json')['versions']
    matches=[v for v in versions if (not build or v['version']==build)
             and all(r.get('equals',version)==version for r in v.get('requires',[]) if r['uid']=='net.minecraft')]
    if not matches:
        raise Problem('В каталоге Prism нет этой версии '+loader+' для Minecraft '+version+'. Выберите другую версию загрузчика.')
    selected=next((v for v in matches if v.get('recommended')),matches[0])
    items.append(dict(uid=uid,version=selected['version']))
    return items


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def checked(root,relative):
    path=packs.safe(root,relative)
    for part in (path,*path.parents):
        if part==root.parent:
            break
        if part.is_symlink() or part.is_junction():
            raise Problem('Для запуска в Prism нужны обычные папки без ссылок.')
    return path


def sync_mods(src,dest,previous,status):
    # Only replace our own unchanged copies. Never mirror-delete the user's files.
    source=checked(src,'mods')
    target=checked(dest,'minecraft/mods')
    target.mkdir(parents=True,exist_ok=True)
    files=[f for f in source.rglob('*') if f.is_file()]
    current={}
    for i,f in enumerate(files):
        name=f.relative_to(source).as_posix()
        status('Проверяем моды для Prism',i,len(files))
        current[name]=digest(checked(source,name))
    updates=[]
    for name in sorted(set(previous)|set(current)):
        out=checked(target,name)
        if out.exists():
            actual=digest(out)
            if actual==current.get(name):
                continue
            if actual!=previous.get(name):
                raise Problem('В Prism изменён файл '+name+'. Сохраните его отдельно и уберите из папки mods в Prism.')
        updates.append((name,out))
    for name,out in updates:
        if out.exists():
            backup=checked(dest,'uglycraft-backup/'+uuid.uuid4().hex+'/'+name)
            backup.parent.mkdir(exist_ok=True,parents=True)
            out.rename(backup)
        if name in current:
            out.parent.mkdir(exist_ok=True,parents=True)
            with tempfile.TemporaryDirectory(dir=dest) as tmp:
                temp=Path(tmp)/'copy'
                shutil.copyfile(checked(source,name),temp)
                temp.rename(out)
    return current


def prepare(root,pack,settings,status):
    src=instance(pack)
    key=pack['key']
    ident='UglyCraft-'+key+'-'+pack['version']+'-'+pack['loader']
    dest=checked(root,ident)
    marker=checked(dest,'uglycraft.json')
    if dest.exists() and not marker.is_file():
        raise Problem('Папка Prism уже занята. Существующая сборка не изменена.')
    state=json.loads(marker.read_text('utf8')) if marker.is_file() else {'id':ident}
    if state['id']!=ident:
        raise Problem('Не совпадает идентификатор сборки Prism.')
    status('Подбираем загрузчик для Prism…')
    spec=[pack['version'],pack['loader'],pack.get('build')]
    if state.get('spec')!=spec:
        state.update(spec=spec,components=components(pack))
    memory=min(game.memory_limit(),max(512,int(settings['mem'])))
    width=max(640,min(16384,int(settings['width'])))
    height=max(360,min(16384,int(settings['height'])))
    title=re.sub(r'[\x00-\x1f\\;"@]', '_', pack['name'])[:64]
    cfg=('[General]\nInstanceType=OneSix\nname=UglyCraft - '+title+
         '\nOverrideMemory=true\nMinMemAlloc=512\nMaxMemAlloc='+str(memory)+
         '\nOverrideWindow=true\nMinecraftWinWidth='+str(width)+'\nMinecraftWinHeight='+str(height)+
         '\nLaunchMaximized='+str(bool(settings.get('full'))).lower()+'\n')
    root.mkdir(exist_ok=True,parents=True)
    if not dest.exists():
        status('Создаём отдельную копию сборки в Prism…')
        with tempfile.TemporaryDirectory(dir=root.parent) as temp:
            stage=Path(temp)/ident
            folder=stage/'minecraft'
            folder.mkdir(parents=True)
            for name in (*packs.FOLDERS,'saves','options.txt','servers.dat'):
                if name=='mods':
                    continue
                source=checked(src,name)
                if source.is_file():
                    shutil.copyfile(source,folder/name)
                elif source.is_dir():
                    for f in source.rglob('*'):
                        path=f.relative_to(src)
                        checked(src,path.as_posix())
                        if f.is_file():
                            (folder/path).parent.mkdir(exist_ok=True,parents=True)
                            shutil.copyfile(f,folder/path)
            (stage/'uglycraft.json').write_text(json.dumps(state),'utf8')
            stage.rename(dest)
    # Leave Prism's own settings and cached component metadata intact between runs.
    update_cfg=state.get('cfg')!=cfg or not checked(dest,'instance.cfg').is_file()
    update_pack=state.get('written')!=spec or not checked(dest,'mmc-pack.json').is_file()
    state['mods']=sync_mods(src,dest,state.get('mods',{}),status)
    if update_pack:
        game.write_atomic(checked(dest,'mmc-pack.json'),json.dumps(dict(formatVersion=1,components=state['components'])).encode())
    if update_cfg:
        game.write_atomic(checked(dest,'instance.cfg'),cfg.encode('utf8'))
    state.update(cfg=cfg,written=spec)
    game.write_atomic(marker,json.dumps(state).encode())
    return dest


def launch(pack,settings,status):
    exe=executable()
    if not exe:
        raise Problem('Укажите prismlauncher.exe в настройках служб.')
    dest=prepare(directory(exe),pack,settings,status)
    status('Передаём сборку Prism Launcher…')
    subprocess.Popen([str(exe),'--launch',dest.name],cwd=exe.parent,
                     stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    return 'Сборка передана в Prism Launcher. Если потребуется, войдите в Microsoft в окне Prism.'
