"""Read local mod manifests without loading Java code."""
import base64
import functools
import json
import re
import tomllib
import zipfile

from services import Problem


def read_entry(jar, name, limit=262144):
    info = jar.getinfo(name)
    if info.file_size > limit:
        raise ValueError('Entry too large')
    return jar.read(info)


def manifest(jar):
    for path in ('fabric.mod.json', 'quilt.mod.json', 'META-INF/neoforge.mods.toml',
                 'META-INF/mods.toml', 'mcmod.info', 'META-INF/mcmod.info'):
        if path not in jar.NameToInfo:
            continue
        raw = read_entry(jar, path).decode('utf-8-sig', 'replace')
        if path.endswith('.toml'):
            return tomllib.loads(raw)['mods'][0]
        obj = json.loads(raw, strict=False)
        if path == 'quilt.mod.json':
            loader = obj['quilt_loader']
            return {**loader, **loader.get('metadata', {})}
        if path.endswith('.info'):
            if isinstance(obj, dict):
                obj = obj.get('modList', [obj])
            return obj[0]
        return obj
    return {}


def icon(jar, meta):
    path = meta.get('icon') or meta.get('logoFile') or meta.get('logo')
    if isinstance(path, dict):
        path = min(path.items(), key=lambda p: abs(int(p[0])-64))[1] if path else ''
    extra = [key for key in jar.NameToInfo if re.fullmatch(r'(?i)(?:assets/[^/]+/)?[^/]*(?:icon|logo)[^/]*\.png',key)]
    for key in (path, 'icon.png', 'logo.png', 'pack.png', *extra):
        if not isinstance(key, str):
            continue
        key = key.lstrip('/')
        if key in jar.NameToInfo and jar.getinfo(key).file_size <= 98304:
            data = read_entry(jar, key, 98304)
            if data.startswith(b'\x89PNG\r\n\x1a\n') and all(0 < int.from_bytes(data[i:i+4],'big') <= 2048 for i in (16,20)):
                return 'data:image/png;base64,' + base64.b64encode(data).decode()
    return ''


@functools.lru_cache(maxsize=384)
def describe(path, size, modified, minecraft):
    stem = re.sub(r'\.jar(?:\.disabled)?$', '', path.name, flags=re.I)
    stem = re.sub(r'(?i)(^|[-_+])(?:mc)?'+re.escape(minecraft)+r'(?=[+_-]|$)', '-', stem)
    stem = re.sub(r'(?i)(^|[-_+])(fabric|quilt|neoforge|forge)(?=[+_-]|$)', '-', stem)
    parts = re.split(r'[-_+]+v?(?=\d)', stem.strip('-_+'), maxsplit=1)
    name = re.sub(r'(?<=[a-z])(?=[A-Z])|[-_]+', ' ', parts[0]).strip().title()
    version = parts[1].rstrip('-_+') if len(parts)>1 else ''
    image = ''
    try:
        with zipfile.ZipFile(path) as jar:
            meta = manifest(jar)
            name = str(meta.get('name') or meta.get('displayName') or name)
            v = str(meta.get('version') or '')
            if '$' in v or '@' in v or not v:
                v = ''
                if 'META-INF/MANIFEST.MF' in jar.NameToInfo:
                    raw = read_entry(jar, 'META-INF/MANIFEST.MF').decode('utf8','replace')
                    match = re.search(r'(?im)^Implementation-Version: (.+)', raw)
                    if match:
                        v = match[1].strip()
            version = v or version
            image = icon(jar, meta)
    except Exception:
        # A broken third-party JAR must still be removable from the list.
        pass
    version = re.sub(r'(?i)^(?:mc)?'+re.escape(minecraft)+r'[-_+]', '', version)
    return dict(title=name[:128] or 'Мод', version=version[:96] or 'не указана', icon=image)


def listing(folder, pack):
    result = []
    for path in folder.iterdir():
        if not path.name.lower().endswith(('.jar', '.jar.disabled')) or path.is_symlink() or not path.is_file():
            continue
        stat = path.stat()
        info = describe(path, stat.st_size, stat.st_mtime_ns, pack['version'])
        result.append(dict(info, name=path.name, enabled=not path.name.lower().endswith('.disabled')))
    return sorted(result, key=lambda x:x['title'].casefold())


def change(folder, name, remove):
    if not name.lower().endswith(('.jar','.jar.disabled')) or any(c in name for c in '/\\:'):
        raise Problem('Недопустимое имя файла.')
    path = folder / name
    if path.is_symlink() or not path.is_file():
        raise Problem('Файл мода не найден. Обновите список.')
    if remove:
        path.unlink()
    else:
        target = path.with_suffix('') if name.lower().endswith('.disabled') else path.with_name(name+'.disabled')
        if target.exists() or target.is_symlink():
            raise Problem('Уже есть вторая копия мода. Проверьте папку сборки.')
        path.rename(target)
    return True
