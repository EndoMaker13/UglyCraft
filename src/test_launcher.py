r"""Run with runtime\python.exe src\test_launcher.py [--metadata]. No game or mod code is executed."""
import base64
import json
import os
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import game
import packs
import services

initial = Path.cwd()
p = dict(key='default', name='Проверка', version='1.21.1', loader='Fabric')
with tempfile.TemporaryDirectory() as work:
    root = Path(work).resolve()
    services.ROOT = packs.ROOT = root
    original=root/'instances'/'default'
    original.mkdir(parents=True)
    (original/'world.dat').write_bytes(b'world')
    instance = services.instance(p)
    assert instance.name=='Проверка' and (instance/'world.dat').read_bytes()==b'world'
    assert services.folder_name('CON')=='_CON'
    assert services.folder_name('a/b: ')=='a_b_'
    other=dict(p,key='9f578710-2695-430d-8a5d-49febdab2315')
    assert services.instance(other).name=='Проверка (2)'
    assert services.named_folder(dict(other,name='Мой мир'),rename=True).name=='Мой мир'
    assert services.instance(other).name=='Мой мир'
    with patch('services.api', return_value={'hits':[], 'total_hits':81969}) as mocked:
        data = services.search('Modrinth','', 'mod',p,1200,False)
        assert data['pages']==1640 and mocked.call_args.kwargs['offset']==59950
        assert json.loads(mocked.call_args.kwargs['facets'])==[['project_type:mod']]
    with patch('services.public',return_value={'mods':[], 'pages':12, 'page':3}) as mocked:
        services.search('CurseForge','sodium','mod',p,3)
        mocked.assert_called_once_with('curseforge/mods/search/1.21.1/fabric/popular/3',term='sodium')
    with patch('services.api',return_value={'hits':[], 'total_hits':0}) as mocked:
        services.search('Modrinth','', 'modpack',p,2,scope='both',sort='new',category='magic')
        params=mocked.call_args.kwargs
        assert params['index']=='newest' and params['offset']==50
        assert json.loads(params['facets'])==[['project_type:modpack'],['versions:1.21.1'],['categories:fabric'],['categories:magic']]
    with patch('services.public',return_value={'packs':[], 'pages':0, 'page':1}) as mocked:
        services.search('FTB','','modpack',p,scope='version',sort='updated')
        mocked.assert_called_once_with('modpack/browse/1.21.1/updated/1')
    with patch('game.ROOT',root),patch('game.api',side_effect=[
        dict(versions=[dict(id='1.21.1',url='https://piston-meta.mojang.com/version')]),
        dict(javaVersion=dict(component='java-runtime-delta',majorVersion=21))
    ]),patch('game.mc.runtime.install_jvm_runtime') as install,patch('game.mc.runtime.get_executable_path',side_effect=[None,'java.exe']):
        info=game.install_java(p,lambda *a:None)
        assert info['major']==21 and info['path']=='java.exe'
        assert install.call_args.args[:2]==('java-runtime-delta',root/'minecraft')
    import main
    old_cwd=Path.cwd()
    try:
        os.chdir(root)
        temporary=dict(p,key='3daa599b-3223-40fc-99e9-30ca356762f9')
        marker=services.instance(temporary)/'saves'/'world'/'level.dat'
        marker.parent.mkdir(parents=True)
        marker.write_bytes(b'world')
        assert main.handle(dict(op='archivePack',pack=temporary))
        assert not marker.exists()
        assert main.handle(dict(op='restorePack',pack=temporary))
        assert marker.read_bytes()==b'world'
        # Identical loader, Minecraft version and file name, separate instances.
        def invoke(op, target=p, **args):
            return main.handle(dict(op=op,pack=target,**args))
        testmod=instance/'mods'/'shared.jar'
        with ZipFile(testmod,'w') as z:
            z.writestr('fabric.mod.json',json.dumps(dict(name='Local Example',version='2.3',icon={'64':'icon.png'})))
            z.writestr('icon.png',(initial/'ui/compass.png').read_bytes())
        assert invoke('installed',other)==[]
        mod=invoke('installed')[0]
        assert mod['enabled'] and mod['icon'].startswith('data:image/png') and mod['title']=='Local Example' and mod['version']=='2.3'
        second=services.instance(other)/'mods'/testmod.name
        with ZipFile(second,'w') as z:
            z.writestr('mcmod.info',json.dumps([dict(name='Legacy',version='1.0')]))
        assert invoke('toggle',name=testmod.name)
        assert not invoke('installed')[0]['enabled'] and invoke('installed',other)[0]['title']=='Legacy'
        assert invoke('toggle',name='shared.jar.disabled')
        for name in ('../shared.jar','a.jar:alt.jar','mods/shared.jar','world.dat'):
            try:
                invoke('removeMod',name=name)
                assert False
            except services.Problem:
                pass
        assert invoke('removeMod',name=testmod.name) and not testmod.exists() and second.exists()
        with ZipFile(second,'w') as z:
            z.writestr('META-INF/mods.toml','[[mods]]\ndisplayName="Neo"\nversion="${file.jarVersion}"')
            z.writestr('META-INF/MANIFEST.MF','Implementation-Version: 5.2')
        assert invoke('installed',other)[0]['version']=='5.2'
        invoke('toggle',other,name=second.name)
        assert invoke('removeMod',other,name='shared.jar.disabled') and not invoke('installed',other)
    finally:
        os.chdir(old_cwd)
    import prism
    prism_root=root/'prism-test'/'instances'
    opts=dict(mem=2048,width=1280,height=720)
    example=dict(p,loader='Forge',version='1.7.10',build='1.7.10-10.13.4.1614-1.7.10',key='c28177f7-c62e-49ab-ab97-b1177f336139')
    src=services.instance(example)
    (src/'mods'/'one.jar').write_bytes(b'mod')
    (src/'saves').mkdir()
    (src/'saves'/'world').write_bytes(b'old')
    meta={'versions':[dict(version='10.13.4.1614',requires=[dict(uid='net.minecraft',equals='1.7.10')])]}
    with patch('prism.api',return_value=meta):
        dest=prism.prepare(prism_root,example,opts,lambda *a:None)
    assert json.loads((dest/'mmc-pack.json').read_text())['components'][-1]['version']=='10.13.4.1614'
    replica=dest/'minecraft'
    (replica/'saves'/'world').write_bytes(b'new')
    (src/'mods'/'one.jar').rename(src/'mods'/'one.jar.disabled')
    (replica/'mods'/'unmanaged.jar').write_bytes(b'external')
    exe=root/'prismlauncher.exe'
    with patch('prism.executable',return_value=exe),patch('prism.directory',return_value=prism_root),patch('prism.subprocess.Popen') as popen:
        prism.launch(example,opts,lambda *a:None)
        assert popen.call_args.args[0]==[str(exe),'--launch',dest.name]
    assert not (replica/'mods'/'one.jar').exists() and (replica/'mods'/'one.jar.disabled').read_bytes()==b'mod'
    assert (replica/'saves'/'world').read_bytes()==b'new' and (src/'saves'/'world').read_bytes()==b'old'
    assert (replica/'mods'/'unmanaged.jar').read_bytes()==b'external'
    assert prism.components(dict(example,loader='Vanilla'))==[dict(uid='net.minecraft',version='1.7.10',important=True)]
    with patch('prism.api',return_value=dict(versions=[dict(version='0.16.0')])):
        assert prism.components(dict(p,build='0.16.0'))[1]['uid']=='net.fabricmc.intermediary'
    with patch('services.requests.get') as request:
        response=request.return_value.__enter__.return_value
        response.status_code=200
        response.iter_content.return_value=[(initial/'ui/grass.png').read_bytes()]
        assert services.namemc_texture('https://namemc.com/skin/0123456789abcdef','skin')['src'].startswith('data:image/png')
        assert request.call_args.args[0]=='https://s.namemc.com/i/0123456789abcdef.png'
        try:
            services.namemc_texture('https://example.com/skin/0123456789abcdef','skin')
        except services.Problem:
            pass
        else:
            raise AssertionError('Expected invalid NameMC link to be rejected')
        assert request.call_count==1
    with patch('game.memory_limit',return_value=8192):
        try:
            game.options(dict(name='Test',id='0'*32,access_token='test'),dict(mem=8448,width=1280,height=720),instance,'java.exe')
        except services.Problem:
            pass
        else:
            raise AssertionError('Over-allocation allowed')
    assert not game.game_window_visible(0xffffffff)
    with patch('game.game_window_visible',side_effect=[False,True]),patch('game.time.sleep'):
        from unittest.mock import Mock
        notify=Mock()
        process=Mock(pid=321)
        process.poll.return_value=None
        game.await_window(process,notify)
        assert notify.call_count==2 and notify.call_args.kwargs['started']
    with patch('services.get_mod_loader') as mock:
        mock.return_value.get_loader_versions.return_value=['52.1.2','52.1.11']
        assert services.loader_versions('Forge','1.21.1')==['52.1.11','52.1.2']
    with patch('services.CLIENT_ID',''),patch('services.os.startfile') as browser:
        try:
            services.login()
        except services.Problem:
            pass
        else:
            raise AssertionError('Empty client ID must not start login')
        browser.assert_not_called()
    # Check the browser launch boundary without opening a browser or sending a request.
    client='00000000-0000-4000-8000-000000000001'
    with patch('services.CLIENT_ID',client),patch('services.HTTPServer'),patch('services.os.startfile',side_effect=InterruptedError) as browser:
        try:
            services.login()
        except InterruptedError:
            pass
        url=urlparse(browser.call_args.args[0])
        params=parse_qs(url.query)
        assert url.scheme=='https' and params['client_id']==[client]
        assert params['redirect_uri']==[services.REDIRECT] and 'code_challenge' in params and 'state' in params
    status = lambda *_: None
    (instance/'mods'/'example.jar').write_bytes(b'test')
    (instance/'saves').mkdir()
    (instance/'saves'/'world').write_bytes(b'private')
    packages = root/'export.zip'
    packs.export_pack(packages, p)
    with ZipFile(packages) as z:
        assert set(z.namelist()) == {'mods/example.jar','uglycraft.json'}
    new = packs.import_pack(packages, p, status)
    assert new['key'] != p['key'] and new['name'] == p['name']
    assert (services.instance(new)/'mods'/'example.jar').read_bytes() == b'test'

    for path in ('../outside', 'mods/../outside', 'C:/outside', '//network/out', 'bad:file'):
        try:
            packs.safe(root, path)
        except services.Problem:
            continue
        raise AssertionError(path)

    manifests = {
        'modrinth.index.json': {'dependencies':{'minecraft':'1.20.1','fabric-loader':'0.16.0'},'files':[]},
        'manifest.json': {'minecraft':{'version':'1.20.1','modLoaders':[{'id':'forge-47.4.0'}]},'files':[]}
    }
    for kind, data in manifests.items():
        with ZipFile(packages,'w') as archive:
            archive.writestr(kind,json.dumps(data))
            archive.writestr('overrides/config/a.cfg','test')
        result = packs.import_pack(packages, p, status)
        assert result['loader'] == ('Forge' if kind == 'manifest.json' else 'Fabric')
        assert (services.instance(result)/'config/a.cfg').is_file()
    ftb = dict(targets=[dict(name='minecraft',version='1.21.1'),dict(name='neoforge',version='21.1.0')])
    (instance/'version.json').write_text(json.dumps(ftb))
    assert packs.import_pack(instance, p, status)['loader']=='NeoForge'
    assert services.secret('test','данные') and services.secret('test')=='данные'
    user = {'name':'TestPlayer'}
    try:
        game.launch(user,{},p,status)
        raise AssertionError('Local launch permitted')
    except services.Problem:
        pass
    session=dict(name='TestPlayer',id='0'*32,access_token='test-session')
    with patch('services.account',return_value=session),patch('services.requests.get') as api:
        api.return_value.status_code=200
        for name in ('game_minecraft_bedrock','other','game_minecraft','product_minecraft'):
            api.return_value.json.return_value={'items':[{'name':name}]}
            try:
                assert services.licensed_session({'uuid':session['id']})==session
                assert name in ('game_minecraft','product_minecraft')
            except services.Problem:
                assert name in ('game_minecraft_bedrock','other')
    opts = game.options(session,dict(width=1280,height=720,mem=4096),instance,'java.exe')
    assert opts['username']=='TestPlayer' and opts['token']=='test-session'
    mc = root/'versions'/'1.21.1'
    mc.mkdir(parents=True)
    png = (initial/'ui/grass.png').read_bytes()
    user['skin']='data:image/png;base64,' + base64.b64encode(png).decode()
    texture = 'assets/minecraft/textures/entity/player/slim/alex.png'
    with ZipFile(mc/'1.21.1.jar','w') as z:
        z.writestr('version.json',json.dumps({'pack_version':{'resource':34}}))
        z.writestr(texture,'')
    game.local_skin(user,instance,root,'1.21.1')
    with ZipFile(instance/'resourcepacks'/game.SKIN_FILE) as z:
        assert z.read(texture)==png and json.loads(z.read('pack.mcmeta'))['pack']['pack_format']==34
    settings=instance/'options.txt'
    assert json.loads(settings.read_text().split(':',1)[1]) == ['file/'+game.SKIN_FILE]
    settings.write_text('music:0.7\nresourcePacks:["other.zip"]\nmodelPart_cape:false\n')
    for _ in range(2):
        game.resource_options(instance,'1.7.10',True,True)
    assert settings.read_text()=='music:0.7\nresourcePacks:["other.zip","UglyCraft-Local.zip"]\nmodelPart_cape:true\n'
    game.resource_options(instance,'1.7.10',False)
    assert 'resourcePacks:["other.zip"]' in settings.read_text()
    game.local_textures(instance,user)
    local=instance/'CustomSkinLoader/LocalSkin/skins/TestPlayer.png'
    assert local.read_bytes()==png
    local.write_bytes(b'changed by user')
    game.local_textures(instance,None)
    assert local.read_bytes()==b'changed by user'
    for version in ('1.7.10','1.12.2'):
        with ZipFile(initial/f'src/wardrobe/UglyCraft-Wardrobe-{version}.jar') as helper:
            assert helper.namelist()==['uglycraft/wardrobe/Wardrobe.class']
    legacy=dict(version='1.7.10',loader='Forge')
    artifact=dict(id=1,name='Example.jar',type='release',sha1='abc',url='https://edge.forgecdn.net/example',
                  targets=[dict(type='game',version='1.7.10')])
    assert packs.compatible_file(artifact,legacy)
    assert not packs.compatible_file(artifact,dict(version='1.7.10',loader='Fabric'))
    assert not packs.compatible_file(artifact,dict(version='1.12.2',loader='Forge'))
    mismatch=dict(artifact,targets=artifact['targets']+[dict(type='modloader',name='quilt')])
    assert not packs.compatible_file(mismatch,legacy)
    newest=dict(artifact,id=2,name='NeedsDependency.jar',dependencies=[dict(id=100,required=True)])
    settings.write_bytes(b'overrideWidth:800\r\noverrideHeight:600\r\nfullscreen:false\r\nfullscreenResolution:800x600@60:24\r\nmusic:0.7\r\n')
    args=['java.exe','--height','600']
    for _ in range(2):
        game.display_options(args,opts,instance,True)
    assert args==['java.exe','--height','720','--width','1280','--fullscreen']
    assert settings.read_bytes()==b'overrideWidth:0\r\noverrideHeight:0\r\nfullscreen:true\r\nmusic:0.7\r\n'
    game.display_options([],opts,instance,False)
    assert b'fullscreen:false' in settings.read_bytes()
    def files(path):
        return dict(versions=[] if path.startswith('mod/100/') else [newest,artifact])
    with patch('packs.public',side_effect=files):
        assert packs.mod_plan('CurseForge',99,legacy,status)[0][0]=='Example.jar'
    with patch('packs.public',side_effect=[dict(versions=[mismatch],pages=2),dict(versions=[artifact],pages=2)]):
        assert packs.resolve('CurseForge',99,legacy,True)[0][0]=='Example.jar'
    print('Local checks passed')
    if '--metadata' in sys.argv:
        versions = services.api('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')
        info = services.api(next(v['url'] for v in versions['versions'] if v['id']=='1.21.1'))
        (mc/'1.21.1.json').write_text(json.dumps(info))
        loader = game.mc.mod_loader.get_mod_loader('fabric')
        build = loader.get_latest_loader_version('1.21.1')
        name = loader.get_installed_version('1.21.1',build)
        profile = services.api('https://meta.fabricmc.net/v2/versions/loader/1.21.1/'+build+'/profile/json')
        (root/'versions'/name).mkdir()
        (root/'versions'/name/(name+'.json')).write_text(json.dumps(profile))
        for version in ('1.21.1',name):
            args = game.mc.command.get_minecraft_command(version,root,opts)
            assert 'TestPlayer' in args and str(instance) in args and '-Xmx4096M' in args
            print('Command validated:',version, 'length',len(' '.join(args)))
