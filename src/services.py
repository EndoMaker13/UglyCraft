import base64
import threading
import ctypes
import os
import json
from urllib.parse import quote
from minecraft_launcher_lib.mod_loader import get_mod_loader
import re
import time
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse

import requests
from minecraft_launcher_lib import microsoft_account as msa

ROOT = Path.cwd()
REDIRECT = 'http://localhost:47836/'
AGENT = {'User-Agent': 'UglyCraftLauncher/1.8.0 (Windows; personal desktop client)'}
M = 'https://api.modrinth.com/v2/'
PUBLIC = 'https://api.modpacks.ch/public/'
PAGE_SIZE = 50
PUBLISHER = json.loads(Path(__file__).with_name('publisher.json').read_text('utf-8-sig'))
CLIENT_ID = os.getenv('UGLYCRAFT_MICROSOFT_CLIENT_ID') or PUBLISHER.get('microsoft_client_id', '')
LOADERS = {'Forge': 1, 'Fabric': 4, 'Quilt': 5, 'NeoForge': 6, 'Vanilla': 0}


class Problem(Exception):
    pass


class Blob(ctypes.Structure):
    _fields_ = [('size', ctypes.c_ulong), ('data', ctypes.c_void_p)]


def protect(data, reverse=False):
    api = ctypes.windll.crypt32
    func = api.CryptUnprotectData if reverse else api.CryptProtectData
    buf = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.addressof(buf))
    dest = Blob()
    if not func(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(dest)):
        raise Problem('Windows не удалось открыть хранилище. Войдите заново.')
    try:
        return ctypes.string_at(dest.data, dest.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dest.data))


def secret(name, value=None):
    path = ROOT / (name + '.dat')
    if value is not None:
        if not value:
            path.unlink(missing_ok=True)
        else:
            tmp = path.with_suffix('.tmp')
            tmp.write_bytes(protect(value.encode()))
            tmp.replace(path)
        return bool(value)
    return protect(path.read_bytes(), True).decode() if path.exists() else ''


def login():
    client = CLIENT_ID
    if not client:
        raise Problem('Вход Microsoft пока не подключён в этой версии UglyCraft. Вводить ID игроку не нужно.')
    url, state, verifier = msa.get_secure_login_data(str(uuid.UUID(client)), REDIRECT)
    result = []

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if not self.path.startswith('/?'):
                return self.send_error(404)
            try:
                result.append(msa.parse_auth_code_url(REDIRECT + self.path[1:], state))
            except Exception:
                return self.send_error(400, 'Sign-in cancelled or invalid response')
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.end_headers()
            self.wfile.write('Можно закрыть эту вкладку и вернуться в UglyCraft.'.encode())

    with HTTPServer(('127.0.0.1', 47836), Callback) as server:
        server.timeout = 1
        os.startfile(url)
        until = time.monotonic() + 180
        while not result and time.monotonic() < until:
            server.handle_request()
    if not result:
        raise Problem('Время ожидания входа истекло.')
    session = msa.complete_login(client, None, REDIRECT, result[0], verifier)
    key = uuid.UUID(session['id']).hex
    secret(key, session['refresh_token'])
    player = dict(uuid=key, name=session['name'])
    for skin in session.get('skins', []):
        if skin.get('state') != 'ACTIVE' or urlparse(skin['url']).hostname != 'textures.minecraft.net':
            continue
        try:
            r = requests.get(skin['url'].replace('http:', 'https:'), timeout=12)
            if r.ok and len(r.content) < 65536 and r.content.startswith(b'\x89PNG'):
                player.update(skin='data:image/png;base64,' + base64.b64encode(r.content).decode(),
                              slim=skin['variant'].lower() == 'slim')
        except requests.RequestException:
            pass
    return player


def licensed_session(user):
    if not user.get('uuid'):
        raise Problem('Для запуска войдите в Microsoft с лицензией Minecraft: Java Edition.')
    session=account(CLIENT_ID,user)
    try:
        response=requests.get('https://api.minecraftservices.com/entitlements/mcstore',
            headers={'Authorization':'Bearer '+session['access_token']}, timeout=20,allow_redirects=False)
        response.raise_for_status()
        items=response.json()['items']
        if response.status_code!=200 or not isinstance(items,list):
            raise ValueError()
        owned=any(item.get('name') in ('game_minecraft','product_minecraft') for item in items)
    except (requests.RequestException,ValueError,TypeError,KeyError,AttributeError) as exc:
        raise Problem('Не удалось проверить лицензию Minecraft. Проверьте подключение и повторите вход.') from exc
    if not owned:
        raise Problem('Minecraft Services не подтвердил право на Java Edition. Проверьте выбранный аккаунт и подписку.')
    return session


def account(client, user):
    if not CLIENT_ID:
        raise Problem('Издатель ещё не подключил вход Microsoft.')
    key = uuid.UUID(user['uuid']).hex
    token = secret(key)
    if not token:
        raise Problem('Войдите снова через Microsoft.')
    session = msa.complete_refresh(CLIENT_ID, None, REDIRECT, token)
    if uuid.UUID(session['id']).hex != key:
        raise Problem('Профиль изменился. Войдите снова.')
    secret(key, session['refresh_token'])
    return session


def publish(client, user, skin):
    data = base64.b64decode(skin.split(',', 1)[1], validate=True)
    if not data.startswith(b'\x89PNG') or len(data) > 65536:
        raise Problem('Неверный формат скина.')
    token = account(client, user)['access_token']
    r = requests.post('https://api.minecraftservices.com/minecraft/profile/skins',
                      headers={'Authorization': 'Bearer ' + token},
                      data={'variant': 'slim' if user.get('slim') else 'classic'},
                      files={'file': ('skin.png', data, 'image/png')}, timeout=30)
    r.raise_for_status()
    return 'Скин опубликован в Minecraft'


def namemc_texture(value,kind):
    if kind not in ('skin','cape'):
        raise Problem('Выберите скин или плащ.')
    key=value.strip()
    if not re.fullmatch('[a-fA-F0-9]{16}',key):
        link=urlparse(key)
        if link.scheme!='https' or not re.fullmatch(r'(?:[a-z0-9-]+\.)?namemc\.com',link.hostname or ''):
            raise Problem('Укажите ссылку NameMC или ID из 16 символов.')
        match=re.fullmatch(r'/(?:'+kind+r'/([a-fA-F0-9]{16})/?|i/([a-fA-F0-9]{16})\.png)',link.path)
        if not match:
            raise Problem('Откройте страницу отдельного скина или плаща и скопируйте адрес.')
        key=match[1] or match[2]
    with requests.get('https://s.namemc.com/i/'+key.lower()+'.png',timeout=15,stream=True,allow_redirects=False,headers=AGENT) as response:
        if response.status_code!=200:
            raise Problem('NameMC не отдал PNG. Проверьте ссылку или загрузите файл вручную.')
        data=bytearray()
        for chunk in response.iter_content(16384):
            data.extend(chunk)
            if len(data)>262144:
                break
    if not data.startswith(b'\x89PNG\r\n\x1a\n') or len(data)>262144:
        raise Problem('Не удалось получить PNG от NameMC.')
    size=(int.from_bytes(data[16:20],'big'),int.from_bytes(data[20:24],'big'))
    if size not in ([(64,64),(64,32)] if kind=='skin' else [(64,32),(10,16)]):
        raise Problem('Размер PNG не подходит для выбранной вкладки.')
    return dict(name='NameMC '+key,src='data:image/png;base64,'+base64.b64encode(data).decode())


def api(url, **params):
    headers = AGENT.copy()
    r = requests.get(url, params=params, headers=headers, allow_redirects=False, timeout=25)
    r.raise_for_status()
    return r.json()


def public(path, **params):
    result = api(PUBLIC + path, **params)
    if result.get('status') == 'error':
        if result.get('message') in ('No packs.','No mods.') and ('/browse/' in path or '/search/' in path):
            return dict(mods=[],packs=[],page=1,pages=0)
        if result.get('message') == 'Search term too short.':
            raise Problem('Введите более длинный запрос или оставьте поле пустым.')
        raise Problem('Каталог не смог обработать запрос. Попробуйте другую версию или название.')
    return result


def search(source, query, mode, pack, page=1, compatible=True, sort='popular', scope=None, category=''):
    validate(pack)
    page = max(1, int(page))
    mods = mode == 'mod'
    if mode not in ('mod','modpack'):
        raise Problem('Неизвестный тип проекта.')
    scope = ('both' if compatible and mods else 'all') if scope is None else scope
    if scope not in ('all','both','version','loader') or sort not in ('popular','updated','new','follows','relevance'):
        raise Problem('Проверьте параметры каталога.')
    filters = []
    facets = [['project_type:' + mode]]
    if scope in ('both','version'):
        filters.append(quote(pack['version']))
        facets.append(['versions:' + pack['version']])
    if scope in ('both','loader') and pack['loader']!='Vanilla':
        filters.append(pack['loader'].lower())
        facets.append(['categories:' + pack['loader'].lower()])
    if source == 'Modrinth':
        if category:
            if not re.fullmatch('[a-z-]{1,40}',category):
                raise Problem('Проверьте категорию.')
            facets.append(['categories:'+category])
        index={'popular':'downloads','new':'newest'}.get(sort,sort)
        data = api(M + 'search', query=query, facets=json.dumps(facets), limit=PAGE_SIZE,
                   offset=(page-1)*PAGE_SIZE,index=index)
        rows = [dict(id=h['project_id'], name=h['title'], desc=h['description'] or '', icon=h['icon_url'],
                     author=h.get('author',''),downloads=h.get('downloads')) for h in data['hits']]
        total = data['total_hits']
        return dict(rows=rows, total=total, pages=(total+PAGE_SIZE-1)//PAGE_SIZE, page=page)
    if sort not in ('popular','updated','new'):
        raise Problem('Выберите другой порядок сортировки.')
    if source == 'FTB' and not mods:
        path = 'modpack/'
    elif source == 'CurseForge':
        path = 'curseforge/mods/' if mods else 'curseforge/'
    else:
        raise Problem('Неизвестный каталог.')
    path += 'search/' if query else 'browse/'
    path += ''.join(value+'/' for value in filters)
    data = public(path + f'{sort}/{page}', **({'term': query} if query else {}))
    cards = []
    for h in data['mods' if mods else 'packs']:
        art = next((a['url'] for a in h.get('art',[]) if a['type']=='square'), '')
        author = next((a['name'] for a in h.get('authors',[])), '')
        cards.append(dict(id=h['id'], name=h['name'], desc=h.get('synopsis') or '',
                          icon=art, author=author, downloads=h.get('installs')))
    return dict(rows=cards, page=int(data['page']), pages=int(data['pages']), total=None)


def loader_versions(loader, version):
    validate(dict(loader=loader, version=version))
    if loader == 'Vanilla':
        return []
    mod = get_mod_loader(loader.lower())
    if not mod.is_minecraft_version_supported(version):
        return []
    versions = list(dict.fromkeys(mod.get_loader_versions(version, False)))
    if loader == 'Forge':
        versions.sort(key=lambda v:tuple(map(int,re.findall(r'\d+',v))), reverse=True)
    return versions


def validate(pack):
    if pack['loader'] not in LOADERS:
        raise Problem('Неподдерживаемый загрузчик.')
    for field in ('version', 'build'):
        if field in pack and not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._+-]{0,63}', pack[field]):
            raise Problem('Некорректная версия игры или загрузчика.')
    return pack


folder_lock=threading.RLock()
MARKER='.uglycraft-id'


def folder_name(name):
    value=re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_',str(name))[:64].strip().rstrip('. ')
    value=value or 'Сборка'
    if Path(value).is_reserved() or value.lower()=='default' or re.fullmatch(r'[\da-fA-F-]{36}',value):
        value='_'+value
    return value


def named_folder(pack, *, source=None, rename=False):
    key=validate(pack)['key']
    if key!='default' and str(uuid.UUID(key))!=key:
        raise Problem('Некорректный идентификатор сборки.')
    root=ROOT/'instances'
    with folder_lock:
        root.mkdir(exist_ok=True)
        if root.is_symlink() or root.is_junction():
            raise Problem('Проверьте путь к папке instances.')
        current=None
        for item in root.iterdir():
            if item.is_symlink() or item.is_junction() or not item.is_dir():
                continue
            marker=item/MARKER
            if marker.is_file() and not marker.is_symlink() and marker.stat().st_size<=64 and marker.read_bytes()==key.encode():
                if current is not None or source is not None:
                    raise Problem('Обнаружена копия сборки. Проверьте папку instances.')
                current=item
        if current and not rename:
            return current
        legacy=root/key
        if current is None and legacy.exists():
            if source or not legacy.is_dir() or legacy.is_symlink() or legacy.is_junction() or (legacy/MARKER).exists():
                raise Problem('Папка старой сборки занята.')
            current=legacy
        name=folder_name(pack.get('name','Сборка'))
        dest=root/name
        n=2
        while dest!=current and os.path.lexists(dest):
            dest=root/(name+' ('+str(n)+')')
            n+=1
        old=current or source
        if old is None:
            dest.mkdir()
            old=dest
        marker=old/MARKER
        if os.path.lexists(marker):
            if marker.is_symlink() or marker.stat().st_size>64 or marker.read_bytes()!=key.encode():
                raise Problem('Идентификатор папки не совпадает со сборкой.')
        else:
            with marker.open('xb') as f:
                f.write(key.encode())
        if old.name!=dest.name or old.parent!=dest.parent:
            old.rename(dest)
        return dest


def instance(pack):
    path=named_folder(pack)
    folder=path/'mods'
    if folder.is_symlink() or folder.is_junction():
        raise Problem('Папка mods не должна ссылаться на другую сборку.')
    folder.mkdir(exist_ok=True)
    return path
