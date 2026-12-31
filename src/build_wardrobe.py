"""Build the bundled legacy client helpers using an installed Forge and a JDK."""
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

src = Path(__file__).parent / 'wardrobe'
game = Path(os.environ.get('UGLYCRAFT_GAME', Path.home()/'AppData/Local/UglyCraft/minecraft'))
lib = game/'libraries'
compiler = next((game/'runtime').rglob('javac.exe'), 'javac.exe')
for version, auth in [('1.7.10','1.5.21'),('1.12.2','1.5.25')]:
    source = (src/'Wardrobe.java').read_text('utf-8')
    if version == '1.12.2':
        source = source.replace('cpw.mods.fml','net.minecraftforge.fml').replace('[1.7.10]', '[1.12.2]')
        source = source.replace('LEGACY = true','LEGACY = false')
        source = source.replace('FMLCommonHandler.instance().bus()', 'net.minecraftforge.common.MinecraftForge.EVENT_BUS')
    forge = next((lib/'net/minecraftforge/forge').rglob(f'forge-{version}-*.jar'))
    authlib = lib/f'com/mojang/authlib/{auth}/authlib-{auth}.jar'
    with TemporaryDirectory() as work:
        root = Path(work)
        (root/'Wardrobe.java').write_text(source, encoding='utf-8')
        subprocess.run([compiler, '--release','8','-proc:none','-encoding','UTF-8',
                        '-cp',os.pathsep.join(map(str,[forge,authlib])),'-d',work,'Wardrobe.java'],cwd=root,check=True)
        with ZipFile(src/f'UglyCraft-Wardrobe-{version}.jar','w') as archive:
            for file in root.rglob('*.class'):
                archive.write(file,file.relative_to(root))
