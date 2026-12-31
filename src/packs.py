import hashlib
import json
import re
import shutil
import tempfile
import threading
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlparse, urljoin
from concurrent.futures import ThreadPoolExecutor

import requests
from services import named_folder, M, public, AGENT, LOADERS, ROOT, Problem, api, validate, instance

FOLDERS = ('mods', 'config', 'defaultconfigs', 'kubejs', 'scripts', 'resourcepacks', 'shaderpacks',
           'patchouli_books', 'datapacks', 'global_packs', 'openloader', 'fancymenu', 'packmenu', 'paxi', 'animation', 'resources', 'local', 'patches', 'structures')
DOMAINS = ('cdn.modrinth.com', 'cdn-raw.modrinth.com', 'github.com', 'raw.githubusercontent.com',
           'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'gitlab.com',
           'edge.forgecdn.net', 'mediafilez.forgecdn.net', 'media.forgecdn.net', 'mediafiles.forgecdn.net',
           'dist.creeper.host', 'api.modpacks.ch', 'cdn.feed-the-beast.com', 'cdn.ftb.team', 'files.feed-the-beast.com', 'apps.modpacks.ch')
LIMIT = 1024**3
connections = threading.local()


def safe(root, name):
    parts = name.replace('\\', '/').split('/')
    if any(not p or p.endswith(('.', ' ')) or ':' in p or Path(p).is_reserved() for p in parts):
        raise Problem('Опасный путь в архиве. Импорт остановлен.')
    dest = root.joinpath(*parts)
    if not dest.resolve().is_relative_to(root.resolve()):
        raise Problem('Недопустимый путь за пределами сборки.')
    return dest


def fetch(url, dest, hashes):
    algo = next((a for a in ('sha512', 'sha256', 'sha1') if hashes.get(a)), None)
    if not algo:
        raise Problem('Источник не предоставил контрольную сумму для ' + dest.name)
    digest = hashlib.new(algo)
    dest.parent.mkdir(parents=True, exist_ok=True)
    for _ in range(6):
        u = urlparse(url)
        if u.scheme != 'https' or u.hostname not in DOMAINS or u.port not in (443, None):
            raise Problem('Неизвестный источник файла ' + dest.name + '. Используйте импорт готовой папки.')
        if not hasattr(connections, 'session'):
            connections.session = requests.Session()
        with connections.session.get(url, stream=True, allow_redirects=False, headers=AGENT, timeout=40) as r:
            if r.is_redirect:
                url = urljoin(url, r.headers['location'])
                continue
            r.raise_for_status()
            with dest.open('wb') as out:
                for chunk in r.iter_content(131072):
                    digest.update(chunk)
                    out.write(chunk)
                    if out.tell() > LIMIT:
                        raise Problem('Файл превышает 1 ГБ.')
            if digest.hexdigest() != hashes[algo].lower():
                raise Problem('Контрольная сумма не совпадает. ' + dest.name)
            return
    raise Problem('Слишком много перенаправлений при загрузке.')


def cf_result(file):
    if not file.get('url') or not file.get('sha1'):
        raise Problem('Файл недоступен для установки через сторонние лаунчеры.')
    return file['name'], file['url'], {'sha1':file['sha1']}


def curse_file(project, file_id, pack):
    # Old packs pin exact files, including versions several pages back.
    for scope in (f"{pack['version']}/{pack['loader'].lower()}", 'all'):
        page = 1
        while True:
            result = public(f'mod/{int(project)}/versions/{scope}/{page}')
            for f in result['versions']:
                if int(f['id']) == int(file_id):
                    return cf_result(f)
            if page >= result['pages'] or not result['versions']:
                break
            page += 1
    raise Problem(f'Файл CurseForge {project}/{file_id} недоступен. Попробуйте импорт установленной папки.')


def pack_releases(source, project, page=1):
    page=max(1,int(page))
    pages=1
    if source=='Modrinth':
        if not re.fullmatch('[a-zA-Z0-9_-]+', str(project)):
            raise Problem('Неверный ID проекта.')
        data=api(M+'project/'+str(project)+'/version')
        versions=[dict(id=v['id'], name=v['version_number'], type=v['version_type'],
                       game=', '.join(v['game_versions']), loader=', '.join(v['loaders']))
                  for v in data if v.get('files')]
    else:
        if source=='FTB':
            data=public(f'ftb/{int(project)}')['versions']
            data.sort(key=lambda v:v.get('released') or v['updated'],reverse=True)
        elif source=='CurseForge':
            result=public(f'mod/{int(project)}/versions/all/{page}')
            data=result['versions']
            pages=result['pages']
        else:
            raise Problem('Неизвестный каталог.')
        versions=[]
        for v in data:
            if v.get('private'):
                continue
            targets=v.get('targets',[])
            game=', '.join(t['version'] for t in targets if t['type']=='game')
            loader=', '.join(t['name'] for t in targets if t['type']=='modloader')
            versions.append(dict(id=v['id'], name=v.get('version') or v['name'],
                                 type=v['type'], game=game, loader=loader))
    return dict(versions=versions,page=page,pages=pages)


class MissingFile(Problem):
    """No compatible file listed, as opposed to a temporary network failure."""


def compatible_file(file, pack):
    targets = file.get('targets', [])
    if not any(t['type']=='game' and t['version']==pack['version'] for t in targets):
        return False
    loaders = {t['name'].lower() for t in targets if t['type']=='modloader'}
    if loaders:
        return pack['loader'].lower() in loaders
    # Older CurseForge files in the Forge-filtered feed often predate loader tags.
    legacy = re.fullmatch(r'1\.(\d+)(?:\.\d+)?', pack['version'])
    return bool(pack['loader']=='Forge' and legacy and int(legacy[1])<=12
                and not re.search(r'fabric|quilt|liteloader|neoforge',file['name'],re.I))


def resolve(source, project, pack, mods, pinned=None, page=1, excluded=()):
    if source == 'Modrinth':
        if not re.fullmatch('[a-zA-Z0-9_-]+', str(project)):
            raise Problem('Неверный ID проекта.')
        args = dict(loaders=json.dumps([pack['loader'].lower()]), game_versions=json.dumps([pack['version']])) if mods else {}
        versions = api(M + 'project/' + str(project) + '/version', **args)
        if pinned:
            versions = [v for v in versions if v['id']==pinned]
        if versions:
            candidates = [v for v in versions if v['id'] not in excluded and v['files']]
            if not candidates:
                raise MissingFile(f'Нет совместимых релизов проекта {project}.')
            ver = next((v for v in candidates if v['version_type'] == 'release'), candidates[0])
            file = next((f for f in ver['files'] if f['primary']), ver['files'][0])
            deps = []
            for dep in ver.get('dependencies',[]):
                if dep['dependency_type']!='required':
                    continue
                dep_id, pin = dep.get('project_id'),dep.get('version_id')
                if not dep_id and pin and re.fullmatch('[a-zA-Z0-9_-]+',pin):
                    dep_id=api(M+'version/'+pin)['project_id']
                if dep_id:
                    deps.append((dep_id,pin))
            return (file['filename'],file['url'],file['hashes']), deps, ver['id']
    elif source == 'CurseForge':
        scope = f"{pack['version']}/{pack['loader'].lower()}" if mods else 'all'
        result = public(f'mod/{int(project)}/versions/{scope}/{int(page)}')
        files = result['versions']
        if pinned:
            files = [f for f in files if int(f['id'])==int(pinned)]
        if mods:
            files = [f for f in files if f['id'] not in excluded and compatible_file(f,pack)]
            while not files and not pinned and page < result.get('pages',1) and result['versions']:
                page += 1
                result = public(f'mod/{int(project)}/versions/{scope}/{page}')
                files = [f for f in result['versions'] if f['id'] not in excluded and compatible_file(f,pack)]
        if files:
            file = next((f for f in files if f['type']=='release'), files[0])
            deps = [(x['id'],None) for x in file.get('dependencies',[]) if x.get('required')]
            return cf_result(file), deps, file['id']
    raise MissingFile(f"Для проекта {project} нет файла под {pack['loader']} {pack['version']}.")


def ftb_manifest(project, pinned=None):
    project = int(project)
    info = public(f'ftb/{project}')
    versions = [v for v in info['versions'] if not v.get('private') and (not pinned or int(v['id'])==int(pinned))]
    if not versions:
        raise Problem('У сборки нет опубликованных версий.')
    latest = max(versions,key=lambda v:(v['type']=='release',v.get('released') or v['updated']))
    data = public(f"ftb/{project}/{int(latest['id'])}")
    data['name'] = info['name']
    return data


def mod_ids(path):
    import tomllib
    with zipfile.ZipFile(path) as jar:
        for name in ('fabric.mod.json','quilt.mod.json','META-INF/neoforge.mods.toml','META-INF/mods.toml'):
            if name not in jar.namelist() or jar.getinfo(name).file_size>2**20:
                continue
            try:
                raw=jar.read(name).decode('utf-8-sig')
                if name.endswith('.json'):
                    meta=json.loads(raw)
                    return {meta.get('quilt_loader',meta)['id']}
                return {m['modId'] for m in tomllib.loads(raw)['mods']}
            except (KeyError, ValueError, TypeError):
                continue
    return set()


def mod_plan(source, project, pack, status):
    # Retry a different release only when its required dependency has no compatible file.
    failed = set()
    def visit(item, pin, plan):
        key = str(item)
        if key in plan:
            return
        if (key,pin) in failed:
            raise MissingFile(f'Нет совместимой зависимости {key}.')
        if len(plan)>=100:
            raise Problem('Слишком много зависимостей. Установите готовую сборку.')
        status('Проверка мода и обязательных зависимостей · '+str(len(plan)+1))
        excluded = set()
        last_failure = None
        while True:
            try:
                spec,deps,release = resolve(source,item,pack,True,pin,excluded=excluded)
            except MissingFile as exc:
                failed.add((key,pin))
                raise (last_failure or exc)
            candidate = {**plan, key:spec}
            try:
                for dep, version in deps:
                    visit(dep,version,candidate)
            except MissingFile as exc:
                if pin or len(excluded)>=8:
                    raise
                excluded.add(release)
                last_failure = exc
                continue
            plan.update(candidate)
            return
    plan={}
    visit(project,None,plan)
    return list(plan.values())


def install_mod(source, project, pack, stage, status):
    folder = instance(pack)/'mods'
    jobs = []
    plan = mod_plan(source,project,pack,status)
    primary = plan[0][0]
    for name,url,hashes in plan:
        if Path(name).name != name or not name.lower().endswith('.jar'):
            raise Problem('Неожиданный формат файла.')
        target = safe(folder,name)
        if target.with_suffix('.jar.disabled').is_file():
            raise Problem('Сначала включите отключённый мод '+name)
        if not target.exists():
            jobs.append((url,safe(stage,name),hashes))
    if not jobs:
        return dict(file=primary,message='Мод уже установлен.')
    run_jobs(jobs,status)
    # Different providers use different filenames for the same mod.
    existing = set()
    for jar in folder.glob('*.jar'):
        try:
            existing.update(mod_ids(jar))
        except zipfile.BadZipFile:
            raise Problem('Повреждён файл ' + jar.name + '. Отключите его в установленных модах.')
    ready = []
    for _, file, _ in jobs:
        names=mod_ids(file)
        if names & existing:
            if file.name == primary:
                raise Problem('Мод уже установлен под другим именем. Сначала отключите прежнюю версию — '+', '.join(names & existing))
            continue
        existing.update(names)
        ready.append(file)
    for file in ready:
        file.rename(folder/file.name)
    return dict(file=primary,message='Установлено файлов с учётом зависимостей — '+str(len(ready)))


def download(source, project, pack, mode, status, release=None, page=1):
    validate(pack)
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        stage = Path(temp)
        if mode=='mod':
            if pack['loader']=='Vanilla':
                raise Problem('Выберите загрузчик модов.')
            return install_mod(source,project,pack,stage,status)
        if source=='FTB':
            data=ftb_manifest(project,release)
            path=stage/'version.json'
            path.write_text(json.dumps(data),encoding='utf-8')
            return import_pack(path,pack,status)
        (name,url,hashes), _, file_id = resolve(source,project,pack,False,release,page)
        if Path(name).name != name or not name.lower().endswith(('.zip','.mrpack')):
            raise Problem('Неожиданный формат сборки.')
        path = safe(stage,name)
        status('Загрузка ' + name)
        fetch(url,path,hashes)
        index = {}
        if source=='CurseForge':
            status('Получение списка файлов CurseForge')
            try:
                info=public(f'curseforge/{int(project)}/{int(file_id)}')
                for item in info['files']:
                    ref=item.get('curseforge')
                    if ref and item.get('sha1') and item.get('url'):
                        index[int(ref['project']),int(ref['file'])]=cf_result(item)
            except (Problem, requests.RequestException):
                pass  # Resolve individual references from the downloaded manifest.
        return import_pack(path,pack,status,index)


def export_pack(path, pack):
    directory = instance(pack)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        temp = Path(tmp.name)
    try:
        with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=2) as z:
            meta = {k: pack[k] for k in ('name', 'version', 'loader', 'build') if k in pack}
            z.writestr('uglycraft.json', json.dumps(meta, ensure_ascii=False))
            for folder in FOLDERS:
                for file in (directory / folder).rglob('*'):
                    if file.is_file() and file.resolve().is_relative_to(directory) and file not in (path, temp) and file.name != 'UglyCraft-Local.zip' and not file.name.startswith('UglyCraft-Wardrobe-'):
                        z.write(file, file.relative_to(directory))
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    return 'Архив сборки сохранён'


def metadata(manifest, kind, base, title):
    p = dict(key=str(uuid.uuid4()), name=str(manifest.get('name') or title)[:64],
             version=base['version'], loader=base['loader'])
    loaders = {}
    if kind == 'uglycraft.json':
        for k in ('version', 'loader', 'build'):
            if k in manifest:
                p[k] = manifest[k]
    elif kind == 'modrinth.index.json':
        deps = manifest['dependencies']
        p['version'] = deps['minecraft']
        loaders = {k.split('-')[0]: v for k,v in deps.items() if k != 'minecraft'}
    elif kind == 'manifest.json':
        mc = manifest['minecraft']
        p['version'] = mc['version']
        for item in mc.get('modLoaders', []):
            name, version = item['id'].split('-', 1)
            loaders[name] = version
    elif kind == 'ftb':
        targets = {t['name'].lower(): t['version'] for t in manifest['targets']}
        p['version'] = targets.pop('minecraft')
        loaders = targets
    if kind in ('modrinth.index.json','manifest.json','ftb'):
        p['loader'] = 'Vanilla'
        for loader in LOADERS:
            if loader.lower() in loaders:
                p.update(loader=loader, build=loaders[loader.lower()])
                break
    return validate(p)


def import_pack(path, base, status, index=None):
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        stage = Path(temp)
        if path.is_dir():
            if not (path/'mods').is_dir():
                raise Problem('Выберите папку, внутри которой находится mods.')
            p = metadata({}, '', base, path.name)
            for name in ('version.json', 'manifest.json', 'modrinth.index.json', 'uglycraft.json'):
                if (path/name).is_file():
                    info = json.loads((path/name).read_text('utf-8-sig'))
                    if 'targets' in info:
                        p = metadata(info, 'ftb', base, path.name)
                    elif name != 'version.json':
                        p = metadata(info, name, base, path.name)
            for folder in FOLDERS:
                for src in (path/folder).rglob('*'):
                    if src.is_file() and src.resolve().is_relative_to(path.resolve()):
                        dest = safe(stage, str(src.relative_to(path)))
                        dest.parent.mkdir(exist_ok=True, parents=True)
                        shutil.copyfile(src, dest)
        elif path.suffix.lower() == '.json':
            info = json.loads(path.read_text('utf-8-sig'))
            p = metadata(info, 'ftb', base, path.stem)
            jobs = []
            for item in info['files']:
                if item.get('serveronly') or item.get('optional'):
                    continue
                folder = (item.get('path') or '').removeprefix('./').rstrip('/')
                dest = safe(stage, '/'.join(filter(None, (folder, item['name']))))
                if dest.relative_to(stage).parts[0] in FOLDERS:
                    jobs.append((item['url'], dest, item.get('hashes') or item))
            run_jobs(jobs, status)
        else:
            p = unpack(path, stage, base, status, index)
        named_folder(p,source=stage)
        return p


def run_jobs(jobs, status):
    if len(jobs)>30000 or len({job[1] for job in jobs}) != len(jobs):
        raise Problem('Слишком много файлов или повторяющиеся пути.')
    pool = ThreadPoolExecutor(5)
    try:
        for index, _ in enumerate(pool.map(lambda job: fetch(*job), jobs),1):
            status('Загрузка файлов', index, len(jobs))
    finally:
        pool.shutdown(cancel_futures=True)


def unpack(path, stage, base, status, index):
    with zipfile.ZipFile(path) as z:
        if len(z.filelist)>50000 or sum(item.file_size for item in z.filelist)>8*LIMIT:
            raise Problem('Слишком большой архив.')
        kind = next((k for k in ('uglycraft.json','modrinth.index.json','manifest.json') if k in z.namelist()), None)
        if not kind or z.getinfo(kind).file_size > 16*1024**2:
            raise Problem('Ожидается архив UglyCraft, CurseForge или Modrinth с манифестом в корне.')
        info = json.loads(z.read(kind))
        p = metadata(info, kind, base, path.stem)
        jobs = []
        if kind == 'modrinth.index.json':
            for item in info['files']:
                if item.get('env', {}).get('client','required') != 'required':
                    continue
                dest = safe(stage, item['path'])
                jobs.append((item['downloads'][0], dest, item['hashes']))
        elif kind == 'manifest.json':
            for i, item in enumerate(info['files']):
                if not item.get('required', True):
                    continue
                status('Проверка CurseForge', i, len(info['files']))
                ref = (int(item['projectID']), int(item['fileID']))
                name, url, hashes = (index or {}).get(ref) or curse_file(*ref, p)
                folder = 'mods' if name.endswith('.jar') else 'resourcepacks'
                jobs.append((url, safe(stage/folder, name), hashes))
        run_jobs(jobs, status)
        prefixes = [''] if kind == 'uglycraft.json' else [info.get('overrides','overrides') + '/', 'client-overrides/']
        for prefix in prefixes:
            for entry in z.filelist:
                if entry.is_dir() or not entry.filename.startswith(prefix):
                    continue
                dest = safe(stage, entry.filename[len(prefix):])
                if dest.relative_to(stage).parts[0] not in FOLDERS:
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(entry) as src, dest.open('wb') as out:
                    shutil.copyfileobj(src, out)
        return p
