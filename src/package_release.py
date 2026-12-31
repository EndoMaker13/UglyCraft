from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
output = root / 'UglyCraft-1.8.1-Windows-x64.zip'
items = ['UglyCraft.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll',
         'WebView2Loader.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt','README.md','Install','Preview.png','PRIVACY.md','USAGE.md',
         'build.ps1','setup.ps1','runtime','ui','src']
with ZipFile(output, 'w', compression=ZIP_DEFLATED) as z:
    for name in items:
        path = root/name
        for f in (path.rglob('*') if path.is_dir() else [path]):
            if f.relative_to(root).parts[:2] in [('ui','items'),('src','vanilla')] or f.name in ('Vanilla.png','items.ps1'):
                continue
            if f.name in ('atlas.png','logo.png','icons.ps1') and f.parent in (root/'ui',root/'src'):
                continue
            if f.is_file() and '__pycache__' not in f.parts and f.suffix != '.pyc':
                z.write(f, 'UglyCraft/'+f.relative_to(root).as_posix())
with ZipFile(output) as z:
    assert z.testzip() is None
print(output.name, output.stat().st_size)
