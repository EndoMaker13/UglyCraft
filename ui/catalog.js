const loaderIcons={Vanilla:'grass.png',Fabric:'loaders/Fabric.png',Forge:'loaders/Forge.jpg',NeoForge:'loaders/NeoForge.png',Quilt:'loaders/Quilt.png'}
function loaderPicker(){
  return '<fieldset class="loaders"><legend>Загрузчик</legend><div>'+Object.entries(loaderIcons).map(([name,icon])=>
    '<label><input type="radio" name="loader" value="'+name+'" '+(pack.loader===name?'checked':'')+'><img src="'+icon+'" alt="">'+name+'</label>').join('')+'</div></fieldset>'
}
let releases, buildRequest=0
const buildsCache=new Map()
const catalogState = {
  mod: {source:'Modrinth',query:'',page:1,scope:'both',sort:'popular',category:''},
  modpack: {source:'Modrinth',query:'',page:1,scope:'all',sort:'popular',category:''}
}
let mode='modpack', rows=[], creating=false, picked

// Match public catalogue pages locally. Never send local filenames or mod lists.
const iconPages=new Map()
function iconKey(name){
  return name.toLowerCase().replace(/\b(forge|fabric|neoforge|quilt)\b/g,'').replace(/[^a-z0-9]/g,'')
}
async function fillIcons(list,target,source){
  for(let page=1;page<=3&&list.isConnected;page++){
    const missing=[...list.querySelectorAll('.badge:not(:has(img))')]
    if(!missing.length)return
    const key=[source,target.loader,target.version,page].join(':')
    if(!iconPages.has(key))iconPages.set(key,call('search',{source,pack:target,mode:'mod',scope:'both',query:'',page})
      .then(({rows,pages})=>({icons:new Map(rows.filter(r=>r.icon).map(r=>[iconKey(r.name),r.icon])),pages})))
    try{
      const {icons,pages}=await iconPages.get(key)
      if(!list.isConnected)return
      for(const badge of missing){
        const id=iconKey(badge.nextElementSibling.firstChild.textContent)
        if(!id||!icons.has(id)||badge.querySelector('img'))continue
        const img=new Image()
        img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer'
        img.onerror=()=>img.remove()
        img.src=icons.get(id);badge.append(img)
      }
      if(page>=pages)return
    }catch{iconPages.delete(key);return}
  }
}

async function updateBuilds(){
  const req=++buildRequest
  const loader=$('input[name=loader]:checked').value, version=$('#game').value
  const select=$('#build'), info=$('#buildInfo')
  const pinned=pack.loader===loader&&pack.version===version?pack.build:null
  const vanilla=loader==='Vanilla'
  const controls=$$('[data-act=apply],[data-act=editMods]')
  const enable=on=>controls.forEach(b=>b.disabled=!on)
  enable(vanilla)
  select.disabled=true
  select.innerHTML='<option>'+(vanilla?'Без загрузчика':'Загрузка…')+'</option>'
  info.textContent=vanilla?'Для модов выберите Fabric, Forge, NeoForge или Quilt.':'Получаем список версий '+loader+'…'
  $('[data-act=editMods]').hidden=vanilla
  if(vanilla)return
  const current=()=>req===buildRequest&&select.isConnected
  try{
    const key=loader+'@'+version
    if(!buildsCache.has(key))buildsCache.set(key,await call('loaders',{loader,version}))
    const versions=buildsCache.get(key)
    if(!current())return
    if(!versions.length&&!pinned){
      select.innerHTML='<option>Нет версий</option>'
      info.textContent=loader+' не поддерживает Minecraft '+version+'. Выберите другую версию игры или загрузчик.'
      return
    }
    const items=[...new Set([...(pinned?[pinned]:[]),...versions])]
    select.innerHTML='<option value="">Автоматически</option>'+option(items,pinned)
    select.disabled=false
    info.textContent='Доступно версий '+loader+' — '+versions.length+'. Автовыбор использует последнюю стабильную версию, если она есть.'
    enable(true)
  }catch(e){
    if(!current())return
    select.innerHTML=pinned?option([pinned],pinned):'<option value="">Автоматически</option>'
    info.innerHTML='Не удалось обновить версии '+esc(loader)+'. '+btn('refreshBuilds','Повторить')
    enable(true)
  }
}

async function commitPack(){
  const version=$('#game').value, loader=$('input[name=loader]:checked').value
  const name=$('#name').value.trim()
  if(!name)throw Error('Введите название сборки.')
  const fresh=creating||(name!==pack.name&&!$('#renamePack')?.checked)
  if((fresh||name!==pack.name)&&packs.some(p=>(fresh||p!==pack)&&p.name.toLowerCase()===name.toLowerCase()))throw Error('Это название занято. Выберите другое.')
  const build=loader!=='Vanilla'?$('#build').value:''
  const next={...(fresh?{key:crypto.randomUUID()}:pack),name,version,loader}
  if(build)next.build=build
  else delete next.build
  const screen=view
  const controls=$$('[data-act=apply],[data-act=editMods]')
  controls.forEach(b=>b.disabled=true)
  try{await syncFolders([next])}finally{controls.forEach(b=>b.disabled=false)}
  if(screen!==view)return false
  if(fresh)packs.push(next)
  else packs[packs.indexOf(pack)]=next
  pack=next
  creating=false
  persist()
  return true
}

function packTabs(active){
  return '<div class="tabs packtabs">'+btn('myPacks','Мои сборки',active==='mine'?'active':'')+
    ['Modrinth','CurseForge','FTB'].map(s=>btn('catalog',s,s===active?'active':'',s)).join('')+
    btn('newPack','＋ Создать','violet')+'</div>'
}

function catalogFilters(state,mods){
  const modrinth=state.source==='Modrinth'
  const order={popular:'По популярности',updated:'Недавно обновлены',new:'Сначала новые'}
  if(modrinth)Object.assign(order,{follows:'По подписчикам',relevance:'По совпадению'})
  const scopes={all:'Все версии и загрузчики',version:'Minecraft '+pack.version}
  if(pack.loader!=='Vanilla')Object.assign(scopes,{loader:'Только '+pack.loader,both:pack.loader+' · '+pack.version})
  const tags=mods?{adventure:'Приключения',decoration:'Декор',equipment:'Снаряжение',food:'Еда',magic:'Магия',optimization:'Оптимизация',storage:'Хранение',technology:'Технологии',utility:'Утилиты',worldgen:'Генерация мира'}:
    {adventure:'Приключения',challenging:'Сложные',combat:'Сражения','kitchen-sink':'Всё в одном',lightweight:'Лёгкие',magic:'Магия',multiplayer:'Для сети',optimization:'Оптимизация',quests:'Задания',technology:'Технологии'}
  const select=(key,title,values)=>{
    if(!Object.hasOwn(values,state[key]))state[key]=Object.keys(values)[0]
    return '<select class="grow" aria-label="'+title+'" data-filter="'+key+'">'+Object.entries(values).map(([value,label])=>
      '<option value="'+value+'" '+(value===state[key]?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select>'
  }
  return '<div class="row sortRow">'+select('scope','Совместимость',scopes)+
    (modrinth?select('category','Категория',{'':'Все категории',...tags}):'')+
    select('sort','Сортировка',order)+btn('resetFilters','Сбросить')+'</div>'
}

function renderPage(data){
  const area=$('#results'), page=data.page, pages=data.pages
  rows=data.rows
  area.innerHTML=rows.map((r,i)=>'<div class="row entry project"><img loading="lazy" alt="" src="'+esc(r.icon||'grass.png')+'">'+
    '<div class="grow"><strong>'+esc(r.name)+'</strong> <span class="by">'+esc(r.author)+'</span>'+(Number.isFinite(r.downloads)?'<small class="downloads">↓ '+r.downloads.toLocaleString('ru-RU')+'</small>':'')+
    '<div class="hint" title="'+esc(r.desc)+'">'+esc(r.desc)+'</div></div>'+
    btn('download',mode==='mod'?'Установить':'К версиям ›','',i)+'</div>').join('')||'<p>Ничего не найдено. Измените запрос или фильтр.</p>'
  area.querySelectorAll('img').forEach(img=>img.onerror=()=>{img.onerror=null;img.src='grass.png'})
  area.scrollTop=0
  $('#pager').innerHTML='<div class="hint grow">'+(data.total!=null?'Найдено '+data.total.toLocaleString('ru-RU'):'Источник — Modpacks.ch')+
    (pages>=200&&data.total==null?' · Для более точной выдачи используйте поиск.':'')+'</div>'+
    (pages>1?btn('prev','‹ Назад')+'<input type="number" aria-label="Страница" id="page" min="1" max="'+pages+'" value="'+page+'"> из '+pages+btn('nextPage','Далее ›'):'')
  if(pages>1){
    $('[data-act=prev]').disabled=page===1
    $('[data-act=nextPage]').disabled=page>=pages
    $('#page').onkeydown=e=>{if(e.key==='Enter')actions.pageTo(Math.max(1,Math.min(pages,parseInt(e.target.value)||1)))}
  }
}

async function fetchPage(){
  const area=$('#results'), screen=++view, state=catalogState[mode]
  area.innerHTML='<p>Загружаем каталог…</p>'
  $('#pager').innerHTML=''
  try{
    const result=await call('search',{...state,mode,pack})
    if(screen!==view||!area.isConnected)return
    renderPage(result)
  }catch(e){
    if(screen!==view||!area.isConnected)return
    area.innerHTML='<p class="bad">'+esc(e.message)+'</p><div class="row">'+(state.page>1?btn('prev','Назад'):'')+btn('retry','Повторить')+'</div>'
  }
}

Object.assign(actions,{
  async versions(v){
    creating=v==='new'
    const defaults=['1.21.8','1.21.5','1.21.4','1.21.1','1.21','1.20.6','1.20.4','1.20.1','1.19.4','1.19.2','1.18.2','1.17.1','1.16.5','1.12.2','1.8.9','1.7.10']
    const screen=modal(creating?'Новая сборка':'Версия и моды',
      field('Название сборки','name',creating?'':pack.name,'text','maxlength="64" placeholder="Например, Приключения"')+
      (creating?'':'<div id="nameMode" hidden>'+check('Переименовать текущую сборку и оставить её моды и миры','renamePack',false)+'<div class="hint" id="nameInfo"></div></div>')+
      loaderPicker()+'<div class="selectors"><label class="field">Minecraft Java<select id="game">'+option([...new Set([pack.version,...defaults])],pack.version)+'</select></label>'+
      '<label class="field">Версия загрузчика<select id="build"></select></label></div>'+
      '<div class="hint" id="buildInfo"></div><p id="offline"></p><div class="row">'+
      btn('apply',creating?'Создать сборку':'Применить','grow violet')+
      btn('editMods','<span class="book"><i data-icon="book"></i></span>'+(creating?'Создать и добавить моды':'Сохранить и выбрать моды'),'grow')+'</div>'+
      (creating?'<p>Моды, настройки и миры будут храниться в отдельной папке.</p>'+btn('packs','К каталогу сборок'):
        '<p>После смены версии или загрузчика проверьте совместимость модов.</p><div class="row"><h3 class="grow">Мои сборки</h3>'+btn('newPack','＋ Создать')+'</div>'+packRows()))
    if(!creating){
      $('#name').oninput=$('#renamePack').onchange=()=>{
        $('#nameMode').hidden=$('#name').value.trim()===pack.name
        const fresh=!$('#nameMode').hidden&&!$('#renamePack').checked
        $('#nameInfo').textContent=fresh?'Будет создана новая сборка с пустой папкой модов.':''
        $('[data-act=editMods]').lastChild.textContent=fresh?'Создать и добавить моды':'Сохранить и выбрать моды'
        $('[data-act=apply]').textContent=fresh?'Создать сборку':'Применить'
      }
    }
    $('.loaders').onchange=$('#game').onchange=updateBuilds
    updateBuilds()
    try{
      releases??=await call('versions')
      if(view!==screen)return
      const val=$('#game').value
      const items=releases.filter(x=>settings.snap||x.type==='release').map(x=>x.id)
      if(!items.includes(val))items.unshift(val)
      $('#game').innerHTML=option(items,val)
    }catch{if(view===screen)$('#offline').textContent='Нет связи с Mojang. Доступен встроенный список игры.'}
  },
  refreshBuilds:updateBuilds,
  async apply(){if(!await commitPack())return;dlg.close();notice('Выбрана сборка «'+pack.name+'»')},
  async editMods(){if(await commitPack())return actions.mods()},
  newPack(){return actions.versions('new')},
  packs(){mode='modpack';return actions.catalog()},
  myPacks(){
    mode='modpack'
    modal('Сборки',packTabs('mine')+packRows(true)+
      '<p>Импортируйте .mrpack, ZIP CurseForge или UglyCraft, манифест FTB или папку с модами. Экспорт сохранит моды и настройки выбранной сборки без миров.</p>'+
      '<div class="row">'+btn('import','Импорт файла')+btn('folderImport','Из папки')+btn('export','Экспорт ZIP')+btn('versions','Версия и моды','violet grow')+'</div>')
    dlg.className='wide'
  },
  mods(){
    mode='mod'
    const state=catalogState.mod, key=pack.key+'/'+pack.version+'/'+pack.loader
    if(state.key!==key)Object.assign(state,{key,page:1,query:'',scope:'both',category:''})
    return actions.catalog()
  },
  catalog(v){
    const mods=mode==='mod', state=catalogState[mode]
    if(v&&v!==state.source){state.source=v;state.page=1;state.category=''}
    const tabs=mods?'<div class="tabs">'+btn('versions','‹ Версия и моды')+
      ['Modrinth','CurseForge'].map(s=>btn('catalog',s,s===state.source?'active':'',s)).join('')+
      btn('installed','Установленные')+'</div>':packTabs(state.source)
    modal(mods?'Моды · '+pack.name:'Сборки',tabs+
      '<div class="row filters"><input id="query" class="grow" placeholder="Поиск '+(mods?'модов':'сборок')+'" value="'+esc(state.query)+'">'+btn('search','Найти','violet')+
      '</div>'+catalogFilters(state,mods)+
      '<div id="results" class="list"></div><div class="row" id="pager"></div>')
    dlg.className='wide browser'
    $('#query').onkeydown=e=>{if(e.key==='Enter')actions.search()}
    for(const select of $$('[data-filter]'))select.onchange=actions.search
    return fetchPage()
  },
  resetFilters(){
    Object.assign(catalogState[mode],{query:'',scope:'all',sort:'popular',category:'',page:1})
    return actions.catalog()
  },
  search(){
    const state=catalogState[mode]
    state.query=$('#query').value.trim()
    for(const select of $$('[data-filter]'))state[select.dataset.filter]=select.value
    return actions.pageTo(1)
  },
  retry:fetchPage,
  prev(){return actions.pageTo(catalogState[mode].page-1)},
  nextPage(){return actions.pageTo(catalogState[mode].page+1)},
  pageTo(page){catalogState[mode].page=page;return fetchPage()},
  async download(i,b){
    const r=rows[i], source=catalogState[mode].source
    if(mode==='modpack'){
      picked={...r,source}
      return actions.releases('1')
    }
    if(busy)return notice('Дождитесь завершения текущей операции.')
    busy=true;taskTitle='Установка · '+r.name;latestStatus={text:'Поиск файлов…'}
    $('.play span').textContent='Статус'
    b.disabled=true;b.textContent='Загрузка…'
    try{
      const target=pack
      const result=await call('download',{pack:target,mode,source,project:r.id})
      const catalog=load('mods:'+target.key,{})
      catalog[result.file]={title:r.name,icon:r.icon}
      save('mods:'+target.key,catalog)
      b.textContent='Установлено'
      if($('#status'))dlg.close()
      notice(result.message)
    }catch(e){
      b.disabled=false;b.textContent='Установить'
      if($('#status'))dlg.close()
      notice(e.message)
    }finally{busy=false;$('.play span').textContent='Играть'}
  },
  async releases(v){
    const page=Number(v), item=picked
    const screen=modal('Установка сборки',
      '<div class="row entry project"><img alt="" src="'+esc(item.icon||'grass.png')+'"><div class="grow"><h3>'+esc(item.name)+'</h3>'+
      '<div class="by">'+esc(item.source)+' · '+esc(item.author)+'</div></div></div><p>'+esc(item.desc)+'</p>'+
      '<div id="releasePanel"><p>Получаем версии…</p></div>'+btn('packs','‹ К сборкам'))
    try{
      const data=await call('packReleases',{source:item.source,project:item.id,page})
      if(screen!==view)return
      if(!data.versions.length)throw Error('Для этой сборки нет опубликованных версий.')
      const first=Math.max(0,data.versions.findIndex(v=>v.type==='release'))
      $('#releasePanel').innerHTML='<label class="field">Версия сборки<select id="release">'+data.versions.map((r,i)=>
        '<option value="'+esc(r.id)+'" '+(i===first?'selected':'')+'>'+esc(r.name)+' · '+esc(r.type)+'</option>').join('')+'</select></label>'+
        '<div class="row entry chosen"><div class="grow" id="targets"></div>'+btn('installRelease','Установить','violet',page)+'</div>'+
        '<p>Моды и настройки установятся в отдельную папку.</p>'+
        (data.pages>1?'<div class="row">'+(page>1?btn('releases','Новее','',page-1):'')+page+' из '+data.pages+(page<data.pages?btn('releases','Старее','',page+1):'')+'</div>':'')
      $('#release').onchange=()=>{
        const r=data.versions[$('#release').selectedIndex]
        $('#targets').textContent=['Minecraft '+(r.game||'Java'),r.loader].filter(Boolean).join(' · ')
      }
      $('#release').onchange()
    }catch(e){if(screen===view)$('#releasePanel').innerHTML='<p class="bad">'+esc(e.message)+'</p>'}
  },
  async installRelease(page){
    const {name,source,id}=picked
    const release=$('#release').value
    installPack(await task('Установка · '+name,'download',{pack,mode:'modpack',source,project:id,release,releasePage:+page}))
  },
  async installed(scroll=0){
    const target=pack
    const screen=modal('Установленные моды · '+target.name,'<div class="row">'+btn('catalog','‹ К каталогу')+btn('folder','Папка сборки')+'<span class="by">'+detail(target)+'</span></div><div id="installed" class="list">Читаем файлы…</div>')
    dlg.className='wide'
    let mods
    try{mods=await call('installed',{pack:target})}
    catch(e){
      if(view===screen)$('#installed').innerHTML='<p>'+esc(e.message)+'</p>'+btn('installed','Обновить')
      return
    }
    if(view!==screen||target!==pack)return
    const catalog=load('mods:'+target.key,{})
    const list=$('#installed')
    list.innerHTML=mods.map((m,i)=>{
      const source=catalog[m.name.replace(/\.disabled$/i,'')]
      const title=source?.title||m.title
      const icon=m.icon||source?.icon
      return '<div class="row entry modRow" title="'+esc(m.name)+'">'+
        '<span class="badge">'+esc(title.slice(0,2).toUpperCase())+(icon?'<img loading="lazy" referrerpolicy="no-referrer" alt="" src="'+esc(icon)+'">':'')+'</span>'+
        '<div class="grow"><strong>'+esc(title)+'</strong><div class="hint">Версия '+esc(m.version)+'</div></div>'+
        '<button role="switch" aria-label="'+esc(title)+'" aria-checked="'+m.enabled+'" class="lever" data-act="toggle" data-value="'+i+'"><span>'+(m.enabled?'Вкл':'Выкл')+'</span><i></i></button>'+
        btn('removeMod','Удалить','removeBtn',i)+'</div>'
    }).join('')||'<p>В этой сборке пока нет модов.</p>'
    for(const img of list.querySelectorAll('img'))img.onerror=()=>img.remove()
    list.state={target,mods,screen}
    for(const source of ['CurseForge','Modrinth'])fillIcons(list,target,source)
    body.scrollTop=Number(scroll)||0
  },
  async toggle(i,b){
    const {target,mods,screen}=$('#installed').state
    const mod=mods[i]
    if(b.disabled||target!==pack)return
    b.disabled=true
    try{
      await call('toggle',{pack:target,name:mod.name})
      if(view!==screen)return
      mod.name=mod.enabled?mod.name+'.disabled':mod.name.slice(0,-9)
      mod.enabled=!mod.enabled
      b.closest('.modRow').title=mod.name
      b.setAttribute('aria-checked',mod.enabled)
      b.firstChild.textContent=mod.enabled?'Вкл':'Выкл'
    }finally{b.disabled=false}
  },
  removeMod(i){
    if($('#installed .lever:disabled'))return
    const {target,mods}=$('#installed').state
    const m=mods[i],scroll=body.scrollTop
    modal('Удалить мод?', '<h3>'+esc(m.title)+' · '+esc(m.version)+'</h3><p>Файл '+esc(m.name)+' будет удалён из сборки «'+esc(target.name)+'». Зависимости останутся. Отменить удаление нельзя.</p><div class="row">'+btn('installed','Отмена','grow',scroll)+btn('confirmMod','Удалить мод','danger grow')+'</div>')
    dlg.className='confirmProfile'
    $('[data-act=confirmMod]').selection={target,m,scroll,screen:view}
  },
  async confirmMod(_,b){
    const {target,m,scroll,screen}=b.selection
    if(b.disabled||target!==pack)return
    b.disabled=true
    try{
      await call('removeMod',{pack:target,name:m.name})
      const catalog=load('mods:'+target.key,{})
      delete catalog[m.name.replace(/\.disabled$/i,'')]
      save('mods:'+target.key,catalog)
      if(view===screen)await actions.installed(scroll)
    }finally{b.disabled=false}
  }
})
