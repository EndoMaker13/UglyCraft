import json
import os
import sys
import threading
import uuid
import zipfile
from pathlib import Path

import requests

import base64
import game
import packs
import mods
import prism
from services import named_folder, namemc_texture, Problem, api, secret, login, publish, instance, search, CLIENT_ID, loader_versions

stream_lock = threading.Lock()
install_lock = threading.Lock()


def send(**msg):
    with stream_lock:
        print(json.dumps(msg, ensure_ascii=True), flush=True)


def status(text, n=0, maximum=0, started=False):
    send(event='status', text=text, n=n, max=maximum, started=started)


def local_art():
    # Resolve optional artwork locally. Never ship client resources with the application.
    root=Path.cwd()/'minecraft'
    art={}
    for client in (root,Path.home()/'AppData/Local/UglyCraft/minecraft',Path(os.getenv('APPDATA','.'))/'.minecraft'):
        versions=client/'versions'
        if not versions.is_dir():
            continue
        for folder in sorted(versions.iterdir(),reverse=True):
            path=folder/(folder.name+'.jar')
            if not path.is_file():
                continue
            try:
                with zipfile.ZipFile(path) as jar:
                    names=['recovery_compass_20','bundle','enchanted_book','leather_helmet','leather_chestplate','leather_boots']
                    names.extend([k+'_overlay' for k in names if k.startswith('leather_')])
                    for name in names:
                        key='assets/minecraft/textures/item/'+name+'.png'
                        if name not in art and key in jar.NameToInfo and jar.getinfo(key).file_size<65536:
                            art[name]='data:image/png;base64,'+base64.b64encode(jar.read(key)).decode()
                    if len(art)==len(names):
                        return art
            except (OSError,zipfile.BadZipFile):
                continue
    return art


def handle(d):
    op = d['op']
    if op == 'art':
        return local_art()
    if op == 'init':
        return {'microsoft': bool(CLIENT_ID),'memory':game.memory_limit()}
    if op=='choosePrism':
        path=Path(d['path'])
        if not path.is_absolute() or path.name.lower()!='prismlauncher.exe' or not path.is_file():
            raise Problem('Выберите prismlauncher.exe.')
        game.write_atomic(Path.cwd()/'prism-path.txt',str(path).encode('utf8'))
        return True
    if op=='prismInfo':
        return bool(prism.executable())
    if op=='openPrism':
        exe=prism.executable()
        if not exe:
            raise Problem('Укажите prismlauncher.exe в настройках служб.')
        os.startfile(str(exe))
        return True
    if op=='nameTexture':
        return namemc_texture(d['value'],d['kind'])
    if op == 'packReleases':
        return packs.pack_releases(d['source'], d['project'], d.get('page',1))
    if op == 'loaders':
        return loader_versions(d['loader'], d['version'])
    if op == 'login':
        return login()
    if op == 'logout':
        return secret(uuid.UUID(d['uuid']).hex, '')
    if op == 'publish':
        return publish(d['client'], d['user'], d['skin'])
    if op == 'versions':
        data = api('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')
        return [dict(id=i['id'], type=i['type']) for i in data['versions'] if i['type'] in ('release','snapshot')]
    if op=='syncFolders':
        with install_lock:
            return [named_folder(item,rename=True).name for item in d['packs']]
    pack = d['pack']
    if op == 'search':
        return search(d['source'], d['query'], d['mode'], pack, d.get('page',1), d.get('compatible',True),
                      d.get('sort','popular'),d.get('scope'),d.get('category',''))
    if op=='javaInfo':
        return game.java_info(pack)
    if op in ('archivePack','restorePack'):
        if not install_lock.acquire(blocking=False):
            raise Problem('Дождитесь окончания установки или закройте игру.')
        try:
            key=pack['key']
            if key!='default' and str(uuid.UUID(key))!=key:
                raise Problem('Некорректный идентификатор сборки.')
            archived=Path.cwd()/'trash'/key
            if archived.is_symlink() or archived.is_junction() or archived.parent.is_symlink() or archived.parent.is_junction():
                raise Problem('Проверьте папку удалённых сборок.')
            if op=='archivePack':
                if archived.exists():
                    raise Problem('Сборка уже в архиве.')
                archived.parent.mkdir(exist_ok=True)
                named_folder(pack).rename(archived)
            else:
                named_folder(pack,source=archived if archived.is_dir() else None)
            return True
        finally:
            install_lock.release()
    if op == 'folder':
        os.startfile(instance(pack))
        return True
    if not install_lock.acquire(blocking=False):
        raise Problem('Дождитесь окончания установки или закройте игру.')
    try:
        if op in ('installed','toggle','removeMod'):
            folder = instance(pack)/'mods'
            if op == 'installed':
                return mods.listing(folder, pack)
            return mods.change(folder, d['name'], op == 'removeMod')
        if op == 'download':
            return packs.download(d['source'], d['project'], pack, d['mode'], status, d.get('release'), d.get('releasePage',1))
        if op == 'export':
            return packs.export_pack(Path(d['path']), pack)
        if op in ('import', 'folderImport'):
            return packs.import_pack(Path(d['path']), pack, status)
        if op == 'installJava':
            return game.install_java(pack,status)
        if op == 'playPrism':
            return prism.launch(pack,d['settings'],status)
        if op == 'play':
            return game.launch(d['user'], d['settings'], pack, status)
        raise Problem('Неизвестная команда.')
    finally:
        install_lock.release()


def respond(d):
    try:
        send(id=d['id'], result=handle(d))
    except Exception as exc:
        if isinstance(exc, Problem):
            message = str(exc)
        elif isinstance(exc, requests.HTTPError):
            message = f'Сервис вернул ошибку HTTP {exc.response.status_code}. Проверьте доступ и настройки службы.'
        elif isinstance(exc, requests.RequestException):
            message = 'Сервис недоступен. Проверьте интернет и повторите попытку.'
        elif isinstance(exc, zipfile.BadZipFile):
            message = 'Архив повреждён или имеет неподдерживаемый формат.'
        elif isinstance(exc, PermissionError):
            message = 'Нет доступа к файлу. Проверьте права на папку и закройте другие программы, использующие файл.'
        elif isinstance(exc, FileExistsError):
            message = 'Файл с таким именем уже существует.'
        else:
            name = type(exc).__name__
            message = {
                'AccountNotOwnMinecraft': 'В этой учётной записи нет профиля Minecraft Java Edition.',
                'AzureAppNotPermitted': 'Приложение не имеет доступа к Minecraft API.',
                'VersionNotFound': 'Версия не найдена. Проверьте версию Minecraft и загрузчика.',
                'UnsupportedVersion': 'Загрузчик не поддерживает эту версию Minecraft.'
            }.get(name, 'Не удалось выполнить операцию. Проверьте параметры. (' + name + ')')
        send(id=d.get('id'), error=message)


if __name__ == '__main__':
    for line in sys.stdin:
        request = json.loads(line)
        threading.Thread(target=respond, args=(request,), daemon=True).start()

