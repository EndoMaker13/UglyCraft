const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q))
const shapes={
  expand:"M2 2h8v3H5v5H2zm12 0h8v8h-3V5h-5zM2 14h3v5h5v3H2zm17 0h3v8h-8v-3h5z",
  book:"M2 4h8l2 2 2-2h8v16h-8l-2 2-2-2H2zm2 2v12h6V6zm10 0v12h6V6z",
  down:"M2 6h4v3h4v3h4V9h4V6h4v5h-3v3h-4v4H9v-4H5v-3H2z",
  up:"M2 18h4v-3h4v-3h4v3h4v3h4v-5h-3v-3h-4V6H9v4H5v3H2z",
  next:"M6 2h5v3h4v4h4v6h-4v4h-4v3H6v-5h4v-3h4v-4h-4V7H6z",
  play:"M4 2h4v2h4v3h4v2h5v6h-5v2h-4v3H8v2H4z",
  folder:"M1 4h9v2h12v4H5L2 20H1zM6 11h18l-3 10H3z",
  gear:"M10 1h4l.7 3 2 .9 2.7-1.6 2.4 3.2-2.1 2.2.5 2.1 2.8 1V16l-3.1.3-1.2 1.8.9 2.8-3.6 1.8-1.9-2.5h-4.2L8 22.7l-3.6-1.8.9-2.8-1.2-1.8L1 16v-4.2l2.8-1 .5-2.1-2.1-2.2 2.4-3.2 2.7 1.6 2-.9zM8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0",
  puzzle:"M3 5h6V2h2V1h3v1h1v3h5v6h3v5h-3v5h-6v-3H9v3H3v-6h3v-4H3z",
  shirt:"M2 5h4V3h3v3h6V3h3v2h4v2h2v6h-5v8H5v-8H0V7h2z",
  box:"M1 6l11-5 11 5-11 5zM1 8l10 5v10L1 18zm12 5 10-5v10l-10 5z",
  star:"M10 1h4v4h2v3h7v4h-3v3h-2v3h2v5h-4v-2h-2v-2h-4v2H8v2H4v-5h2v-3H4v-3H1V8h7V5h2z",
  rotate:"M8 3h4v4h6v2h3v3h2v5h-2v3h-4v2H7v-3h10v-2h2v-5h-2v-2h-5v5H8v-3H5V9H2V7h3V5h3z",
  user:"M8 1h8v10H8zM3 15h4v-2h10v2h4v8H3z",
  java:"M2 8h20v9h-5v3H4v-2H2zm15 3v3h2v-3zM6 1h3v5H6zm6 0h3v5h-3z"
}
function icons(){
  $$('i[data-icon]:empty').forEach(i=>i.innerHTML='<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="'+shapes[i.dataset.icon]+'"/></svg>')
}
icons()
for(let n=0;n<148;n++){
  let el=document.createElement('span'),size=n<18?.43+Math.random()*.7:n<75?.15+Math.random()*.33:.45+Math.random()*1.25
  if(n<18)el.className='star'
  el.style.cssText='top:'+Math.random()*100+'%;left:'+Math.random()*100+'%;width:'+size+'rem;height:'+size+'rem;--brightness:'+(n<75?.3+Math.random()*.68:.025+Math.random()*.065)+';animation-delay:-'+Math.random()*12+'s'
  $('#dust').append(el)
}
const host=window.chrome?.webview, pending=new Map()
let serial=0
function call(op,data={}){
  return new Promise((resolve,reject)=>{
    if(!host)return reject(Error('Откройте UglyCraft.exe для доступа к этой функции.'))
    pending.set(++serial,{resolve,reject})
    host.postMessage({...data,op,id:serial})
  })
}
host?.addEventListener('message',({data:d})=>{
  if(d.eventName==='fullscreen'){
    fullscreen=d.enabled
    return
  }
  if(d.event==='status'){progress(d);return}
  const job=pending.get(d.id)
  if(!job)return
  pending.delete(d.id)
  if(d.error)job.reject(Error(d.error))
  else job.resolve(d.result)
})
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const dlg=$('dialog'), body=$('section'), toast=$('#toast')
let timer
function notice(msg){
  clearTimeout(timer)
  ;(dlg.open?dlg:document.body).append(toast)
  toast.textContent=msg;toast.classList.add('on')
  timer=setTimeout(()=>toast.classList.remove('on'),4400)
}
let view=0
function modal(title,html){
  ++view
  dlg.className=""
  toast.classList.remove('on')
  $('.dialogtitle h2').textContent=title
  body.innerHTML=html;body.scrollTop=0;icons()
  if(!dlg.open)dlg.showModal()
  return view
}
dlg.onclose=()=>{if(!dlg.open){++view;applyTheme(settings)}}
dlg.onclick=e=>{
  if(e.target!==dlg)return
  const r=dlg.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close()
}
const btn=(a,t,c='',val='')=>'<button class="block '+c+'" data-act="'+a+'" data-value="'+esc(val)+'">'+t+'</button>'
const field=(name,id,v='',type='text',extra='')=>'<label class="field">'+name+'<input id="'+id+'" type="'+type+'" value="'+esc(v)+'" '+extra+'></label>'
const check=(name,id,v)=>'<label><input id="'+id+'" type="checkbox" '+(v?'checked':'')+'>'+name+'</label>'
const option=(items,v)=>items.map(n=>'<option '+(n===v?'selected':'')+'>'+esc(n)+'</option>').join('')
const load=(key,fallback)=>JSON.parse(localStorage.getItem(key))??fallback
const save=(key,x)=>localStorage.setItem(key,JSON.stringify(x))
let settings=load('settings',{mem:4096,wings:true,motion:true,java:'',client:'',full:false})
settings.motion??=true
settings.width??=1280
settings.height??=720
let trash=load('archivedPacks',[])
let fullscreen=false
document.addEventListener('keydown',e=>{
  if(e.key==='F11'||(e.key==='Escape'&&fullscreen&&!dlg.open)){
    e.preventDefault()
    if(!e.repeat)host?.postMessage({op:'fullscreen'})
  }
})
let users=load('users',[{name:'Player'}]), user=users[load('player',0)]||users[0]
let packs=load('packs',[{key:'default',name:'Выживание',version:'1.21.1',loader:'Fabric'}]), pack=packs.find(p=>p.key===load('active','default'))||packs[0]
let microsoft=false
const detail=p=>esc(p.loader)+' • '+esc(p.version)
function refresh(){
  applyTheme(settings)
  $('#nick').textContent=user.name
  $('#kind').textContent=user.uuid?'Microsoft':'Локальный профиль'
  $('#packname').textContent=pack.name
  $('#packmeta').innerHTML=detail(pack)
  document.body.classList.toggle('still',!settings.motion)
  wingsOn=settings.wings;slim=!!user.slim
  setCape(user.uuid?null:user.cape)
  setMotion(settings.motion)
  const update=img=>{currentSkin=img;grassPreview(img,$('#face'));drawActor()}
  if(user.skin){
    const img=new Image()
    img.onload=()=>{if(img.src===user.skin)update(img)}
    img.src=user.skin
  }else update(baseSkin)
}
function persist(){
  save('users',users);save('player',users.indexOf(user))
  save('archivedPacks',trash);save('packs',packs);save('active',pack.key);save('settings',settings)
  refresh()
}
refresh()
function syncFolders(list){
  if(host&&list.length)return call('syncFolders',{packs:list})
}
Promise.resolve(syncFolders(packs)).catch(e=>notice('Папка сборки: '+e.message))
host&&call('art').then(art=>{
  for(const [key,data] of Object.entries(art))document.documentElement.style.setProperty('--'+key,'url("'+data+'")')
  if(art.recovery_compass_20){
    const img=new Image()
    img.alt='';img.src=art.recovery_compass_20
    $('.brand img').replaceWith(img)
    host.postMessage({op:'compass',png:img.src})
  }
  if(art.bundle)document.body.classList.add('bundleReady')
  if(art.enchanted_book)document.body.classList.add('bookReady')
  if(art.leather_chestplate)document.body.classList.add('armorReady')
}).catch(()=>{})
let maxMemory=4096
const init=host&&call('init').then(x=>{
  microsoft=x.microsoft
  maxMemory=x.memory
  settings.mem=Math.min(settings.mem,maxMemory)
  if($('#mem')){
    $('#mem').max=maxMemory
    $('#mem').value=Math.min(draft.mem,maxMemory)
    $('#mem').oninput()
  }
}).catch(e=>notice(e.message))
document.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-act]')
  if(!b)return
  const {act,value}=b.dataset
  try{
    if(['exit','maxi','mini','fullscreen'].includes(act))return host?.postMessage({op:act})
    await actions[act](value,b)
  }catch(err){notice(err.message)}
})

let draft
const actions={
  close:()=>dlg.close(),left:()=>{yaw-=.5;drawActor()},right:()=>{yaw+=.5;drawActor()},
  folder:()=>call('folder',{pack}),
  accounts(){
    modal('Учётные записи','<div class="stack">'+users.map((u,i)=>'<div class="row entry '+(user===u?'chosen':'')+'"><div class="grow">'+esc(u.name)+'<div class="hint">'+(u.uuid?'Microsoft':'Локальный профиль')+'</div></div>'+btn('selectUser',u===user?'Выбран':'Выбрать',u===user?'active':'',i)+btn('editUser','Изменить','',i)+(users.length>1?btn('removeUser','Удалить','',i):'')+'</div>').join('')+'</div>'+
    field('Новый локальный профиль','nickname','','text','placeholder="Никнейм" maxlength="16"')+
    '<div class="row">'+btn('newUser','Создать профиль','violet grow')+btn('login','Войти через Microsoft','grow')+'</div><p>Локальные профили доступны для примерки и работы со сборками. Запуск требует входа Microsoft и подтверждения лицензии Minecraft: Java Edition.</p>')
    $('#nickname').onkeydown=e=>{if(e.key==='Enter')$('[data-act=newUser]').click()}
  },
  selectUser(v){user=users[v];persist();dlg.close()},
  editUser(v){
    const u=users[v]
    modal('Редактирование профиля',
      '<div class="row entry profileEditor"><canvas id="profileFace" width="64" height="64"></canvas><div class="grow">'+
      '<h3>'+esc(u.name)+'</h3><span class="hint">'+(u.uuid?'Microsoft':'Локальный профиль')+'</span></div></div>'+
      (u.uuid?'<p>Ник Microsoft меняется в профиле Minecraft.</p>':field('Никнейм','editName',u.name,'text','maxlength="16"')+
       '<p>От 3 до 16 символов. Допустимы латинские буквы, цифры и подчёркивание. После смены ника сервер может считать вас новым игроком.</p>')+
      check('Тонкие руки','editSlim',u.slim)+
      '<div class="row">'+btn('accounts','Отмена')+btn('editClothes','Выбрать профиль и открыть гардероб','grow',v)+btn('saveUser','Сохранить','violet',v)+'</div>')
    const face=$('#profileFace')
    if(!u.skin)grassPreview(baseSkin,face)
    else {const img=new Image();img.onload=()=>grassPreview(img,face);img.src=u.skin}
    if($('#editName'))$('#editName').onkeydown=e=>{if(e.key==='Enter')$('[data-act=saveUser]').click()}
  },
  editClothes(v){actions.saveUser(v,true)},
  saveUser(v,open=false){
    const u=users[v]
    if(!u.uuid){
      const name=$('#editName').value.trim()
      if(!/^[a-zA-Z0-9_]{3,16}$/.test(name))throw Error('Проверьте длину и символы никнейма.')
      if(users.some(other=>other!==u&&!other.uuid&&other.name.toLowerCase()===name.toLowerCase()))throw Error('Этот ник занят.')
      u.name=name
    }
    u.slim=$('#editSlim').checked
    if(open===true)user=u
    persist()
    if(open===true)return actions.skin()
    actions.accounts();notice('Профиль сохранён')
  },
  newUser(){
    let name=$('#nickname').value.trim()
    if(!/^[a-zA-Z0-9_]{3,16}$/.test(name))throw Error('Введите от 3 до 16 латинских букв, цифр или знаков _.')
    if(users.some(u=>u.name.toLowerCase()===name.toLowerCase()&&!u.uuid))throw Error('Такой профиль уже есть.')
    user={name};users.push(user);persist();actions.skin()
  },
  removeUser(v){
    const u=users[v]
    if(!u||users.length<2)return
    modal('Удалить профиль?', '<div class="row entry chosen"><canvas id="profileFace" width="64" height="64"></canvas><div class="grow"><h3>'+esc(u.name)+'</h3><div class="hint">'+(u.uuid?'Microsoft':'Локальный профиль')+'</div></div></div>'+
      '<p>Профиль будет удалён с этого устройства. Миры и сборки сохранятся.'+(u.uuid?' Для повторного входа понадобится авторизация Microsoft.':'')+'</p>'+
      '<div class="row">'+btn('accounts','Отмена','grow')+btn('confirmRemove','Удалить профиль','danger grow',v)+'</div>')
    dlg.className='confirmProfile'
    const face=$('#profileFace')
    if(!u.skin)grassPreview(baseSkin,face)
    else {const img=new Image();img.onload=()=>grassPreview(img,face);img.src=u.skin}
    $('[data-act=confirmRemove]').profile=u
    $('section [data-act=accounts]').focus()
  },
  async confirmRemove(v,b){
    const u=b.profile
    if(!u||users[v]!==u||users.length<2)return
    b.disabled=true
    try{
      if(u.uuid)await call('logout',{uuid:u.uuid})
      if(!users.includes(u)||users.length<2)return
      users.splice(users.indexOf(u),1)
      if(!users.includes(user))user=users[0]
      persist()
      if(b.isConnected&&dlg.open)actions.accounts()
      notice('Профиль удалён')
    }finally{b.disabled=false}
  },
  async login(){
    if(!microsoft)return actions.prismSetup('login')
    const result=await task('Вход через Microsoft','login',{},'Завершите вход в браузере.')
    if(result){
      users=users.filter(u=>u.uuid!==result.uuid)
      users.push(user=result);remember(user.name,user.skin);persist();notice('Выполнен вход в профиль '+user.name)
    }
  },
  async publish(){
    if(confirm('Заменить публичный скин '+user.name+' в Minecraft?')){
      await task('Публикация скина','publish',{user,client:settings.client,skin:user.skin||baseSkin.toDataURL()})
    }
  },
  github(){host.postMessage({op:'github'})},
  about(){
    modal('UglyCraft 1.8.1','<h3>Неофициальный лаунчер Minecraft</h3><p>Проект EndoMaker13 не связан с Mojang или Microsoft и не одобрен ими.</p><p>Контакт разработчика — endomaker163@gmail.com</p><h3>Конфиденциальность</h3><p>Профили, скины и настройки хранятся на компьютере. При входе и запуске используются службы Microsoft, Xbox и Minecraft. Каталоги получают запросы поиска и параметры совместимости. Полный текст доступен в PRIVACY.md в папке лаунчера.</p>'+btn('close','Закрыть','violet'))
  },
  settings(v='0',continueEdit=false){
    if(continueEdit!==true){draft={...settings,themes:(settings.themes||[]).map(t=>({...t}))}}
    const options=draft
    const tabs=['Главное','Внешний вид','Minecraft','Java','Службы','Учётные записи']
    const contents=[
      '<h3>Сборки</h3><label class="field">Сортировка<select id="order">'+option(['По дате добавления','По имени','По последнему запуску'],options.order)+'</select></label>'+
      check('Сворачивать при запуске игры','minimize',options.minimize)+'<p>Папка текущей сборки содержит моды, миры и настройки игры.</p>'+btn('folder','Открыть папку сборки'),
      '<div id="themes"></div><h3>Главное меню</h3>'+check('Крылья персонажа','wings',options.wings)+check('Анимация фона, персонажа и крыльев','motion',options.motion),
      '<h3>Разрешение Minecraft</h3><div class="entry list">Текущий монитор <strong id="resolution">Автоматически</strong></div>'+
      check('Задать размер окна вручную','customSize',options.customSize)+
      '<div class="columns" id="dimensions">'+field('Ширина','width',options.width,'number','min="640" max="16384"')+field('Высота','height',options.height,'number','min="360" max="16384"')+'</div>'+
      check('Полный экран игры (разрешение монитора)','full',options.full)+check('Показывать снапшоты','snap',options.snap),
      '<h3>Память Java</h3><label class="ramLabel" for="mem">Максимум ОЗУ <output id="ramValue"></output></label><input id="mem" type="range" min="512" max="'+maxMemory+'" step="256" value="'+options.mem+'">'+field('Путь к java.exe или javaw.exe','java',options.java,'text','readonly placeholder="Автоматически"')+'<div class="row">'+btn('chooseJava','Обзор')+btn('autoJava','Автоматически')+'</div><div class="entry javaSetup"><h3>Minecraft '+esc(pack.version)+'</h3><p id="javaInfo">Определяем версию Java…</p>'+btn('installJava','Установить нужную Java','violet')+'</div>',
      '<h3>Подключение сервисов</h3><div class="list"><div class="entry">Modrinth<div class="hint">Прямой доступ</div></div><div class="entry">CurseForge и FTB<div class="hint">Через открытый каталог Modpacks.ch</div></div><div class="entry">Microsoft<div class="hint">'+(microsoft?'Вход через браузер':'Вход через Prism Launcher')+'</div></div>'+btn('prismSetup','Настроить Prism Launcher')+'</div>'
    ]
    if(v==='5'){applyTheme(settings);return actions.accounts()}
    modal('Настройки','<div class="settings"><div class="side">'+tabs.map((t,i)=>'<button data-act="tab" data-value="'+i+'" class="'+(i==v?'active':'')+'"><i data-icon="'+['gear','star','box','java','puzzle','user'][i]+'"></i>'+t+'</button>').join('')+'</div><div class="content">'+contents[+v]+'</div></div><div class="row" style="justify-content:flex-end">'+btn('close','Отмена')+btn('saveSettings','Сохранить','violet')+'</div>')
    if(v==='1')themePanel()
    if(v==='3'){
      const slider=$('#mem')
      slider.oninput=()=>{
        $('#ramValue').textContent=(slider.value/1024).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ГБ · '+slider.value+' МБ из '+(maxMemory/1024).toLocaleString('ru-RU')+' ГБ'
        slider.style.setProperty('--level',100*(slider.value-slider.min)/(slider.max-slider.min)+'%')
      }
      slider.oninput()
      const label=$('#javaInfo'), button=$('[data-act=installJava]')
      call('javaInfo',{pack}).then(info=>{
        label.textContent='Java '+info.major+' от Mojang · '+(info.path?'установлена в UglyCraft':'установка в папку UglyCraft')
        button.textContent=(info.path?'Проверить Java ':'Установить Java ')+info.major
      }).catch(()=>{label.textContent='Версию Java проверим при установке.'})
    }
    if(v==='2'){
      const manual=$('#customSize'), full=$('#full')
      const sync=()=>$('#dimensions').hidden=!manual.checked
      manual.onchange=()=>{if(manual.checked)full.checked=false;sync()}
      full.onchange=()=>{if(full.checked)manual.checked=false;sync()}
      sync()
      const label=$('#resolution')
      call('display').then(d=>label.textContent=d.width+' × '+d.height).catch(()=>{})
    }
  },
  async installJava(){
    if(busy)return showTask()
    readSettings()
    const original=draft, selected=pack.version
    const info=await task('Java для Minecraft '+selected,'installJava',{pack},'Получаем сведения от Mojang…')
    if(!info)return
    if(draft===original&&!dlg.open&&pack.version===selected){
      // Automatic mode picks the installed runtime for each version separately.
      draft.java=''
      actions.settings('3',true)
      notice('Java '+info.major+' установлена. Сохраните настройки для автоматического выбора.')
    }else notice('Java '+info.major+' установлена в UglyCraft')
  },
  async chooseJava(){let file=await call('java');if(file)$('#java').value=file},
  autoJava(){ $('#java').value='' },
  tab(v){readSettings();actions.settings(v,true)},
  async saveSettings(){
    readSettings()
    settings=draft;persist();dlg.close();notice('Настройки сохранены')
  }
}
function readSettings(){
  const next={...draft}
  for(let el of $$('.content input,.content select')){
    if(el.closest('#themes'))continue
    next[el.id]=el.type==='checkbox'?el.checked:['number','range'].includes(el.type)?Number(el.value):el.value.trim()
  }
  if(!next.customSize){next.width=next.width||1280;next.height=next.height||720}
  for(let [key,min,max] of [['mem',512,maxMemory],...(next.customSize?[['width',640,16384],['height',360,16384]]:[])]){
    if(!Number.isInteger(next[key])||next[key]<min||next[key]>max)throw Error('Введите целое число от '+min+' до '+max)
  }
  draft=next
}
let busy=false, latestStatus={}, taskTitle='', taskOp=''
function drawProgress(bar,d){
  if(d.max>0){
    bar.max=d.max
    bar.value=Math.max(0,Math.min(d.max,d.n||0))
  }else bar.removeAttribute('value')
}
function progress(d){
  const firstStart=d.started&&!latestStatus.started
  latestStatus=d
  if($('#status')){
    $('#status').textContent=d.text
    drawProgress($('#progress'),d.started?{n:1,max:1}:d)
  }
  if(taskOp==='play'||taskOp==='playPrism'){
    const bar=$('#launchBar')
    $('.play span').textContent=d.started?'В игре':'Запускается'
    $('.play').classList.toggle('launching',!d.started)
    bar.hidden=!!d.started
    drawProgress(bar,d)
    if(firstStart&&settings.minimize)host?.postMessage({op:'mini'})
  }
}
function showTask(){
  modal(taskTitle,'<p id="status"></p><progress id="progress"></progress><p>Это окно можно свернуть. Оставьте лаунчер открытым до завершения операции.</p>'+btn('close','Свернуть'))
  progress(latestStatus)
}
async function task(title,op,data={},initial='Подготовка…'){
  if(busy){showTask();return}
  busy=true;taskOp=op;taskTitle=title;latestStatus={text:initial}
  if(op!=='play'&&op!=='playPrism')$('.play span').textContent='Статус'
  showTask()
  try{
    const result=await call(op,data)
    if($('#status')&&dlg.open)dlg.close()
    if(result&&op!=='installJava')notice(typeof result==='string'?result:'Готово')
    return result
  }catch(e){
    modal(title,'<p class="bad">'+esc(e.message)+'</p>'+btn('close','Закрыть'))
  }finally{
    busy=false;taskOp=''
    $('.play span').textContent='Играть'
    $('.play').classList.remove('launching')
    $('#launchBar').hidden=true
  }
}
function installPack(p){
  if(!p)return
  packs.push(pack=p);persist();notice('Выбрана сборка «'+p.name+'»')
}
function packRows(manage=false){
  const list=[...packs]
  if(settings.order==='По имени')list.sort((a,b)=>a.name.localeCompare(b.name))
  if(settings.order==='По последнему запуску')list.sort((a,b)=>(b.time||0)-(a.time||0))
  return '<div class="list">'+list.map(p=>'<div class="row entry '+(pack===p?'chosen':'')+'"><img src="grass.png"><div class="grow">'+esc(p.name)+'<div class="hint">'+detail(p)+(p.build?' · '+esc(p.build):'')+'</div></div>'+btn('selectPack',p===pack?'Выбрана':'Выбрать',p===pack?'active':'',packs.indexOf(p))+btn('removePack','Удалить','removeBtn',p.key)+'</div>').join('')+'</div>'+
    (manage&&trash.length?'<h3 class="trashTitle">Удалённые сборки</h3><div class="list">'+trash.map(p=>'<div class="row entry"><div class="grow">'+esc(p.name)+'<div class="hint">'+detail(p)+'</div></div>'+btn('restorePack','Восстановить','',p.key)+'</div>').join('')+'</div>':'')
}
Object.assign(actions,{
  removePack(key){
    const p=packs.find(item=>item.key===key)
    if(!p)return
    modal('Удалить сборку?', '<h3>'+esc(p.name)+'</h3><p>Миры, моды и настройки переместятся в папку trash. Вернуть их можно в разделе «Мои сборки».'+(packs.length===1?' Вместо последней сборки появится новая пустая.':'')+'</p><div class="row">'+btn('myPacks','Отмена','grow')+btn('archivePack','Удалить','danger grow',key)+'</div>')
    dlg.className='confirmProfile'
  },
  async archivePack(key,b){
    const p=packs.find(item=>item.key===key)
    if(!p||b.disabled)return
    b.disabled=true
    try{
      await call('archivePack',{pack:p})
      packs=packs.filter(item=>item!==p)
      trash.unshift(p)
      if(!packs.length){packs.push({key:crypto.randomUUID(),name:'Новая сборка',version:p.version,loader:'Vanilla'});await syncFolders(packs)}
      if(pack===p)pack=packs[0]
      persist();actions.myPacks()
    }finally{b.disabled=false}
  },
  async restorePack(key,b){
    const p=trash.find(item=>item.key===key)
    if(!p||b.disabled)return
    b.disabled=true
    try{
      await call('restorePack',{pack:p})
      trash=trash.filter(item=>item!==p)
      packs.push(p);persist();actions.myPacks()
    }finally{b.disabled=false}
  },
  selectPack(i){pack=packs[i];persist();dlg.close()},
  async import(){installPack(await task('Импорт сборки','import',{pack}))},
  async folderImport(){
    if(!confirm('Выберите папку с mods из доверенного источника. Применятся '+pack.loader+' '+pack.version+', если не найдены метаданные сборки.'))return
    installPack(await task('Импорт папки','folderImport',{pack}))
  },
  export(){return task('Экспорт · '+pack.name,'export',{pack})},
  prismSite(){host.postMessage({op:'prismSite'})},
  async choosePrism(v){
    if(await call('choosePrism'))return actions.prismSetup(v)
  },
  async openPrism(){
    await call('openPrism')
    notice('Добавьте аккаунт Microsoft в Prism Launcher.')
  },
  async prismSetup(v=''){
    const screen=modal('Prism Launcher','<p>Ищем Prism Launcher…</p>')
    const found=await call('prismInfo')
    if(screen!==view)return
    modal('Играть через Prism Launcher',
      '<h3>'+(found?'Prism Launcher найден':'Установите Prism Launcher')+'</h3>'+
      '<p>Пока прямой вход в UglyCraft ожидает одобрения, войдите в Microsoft в Prism с правом на Java Edition. Локальный ник и скин останутся в UglyCraft.</p>'+
      '<p>Для каждой версии и загрузчика создаётся отдельная копия сборки. Миры и настройки копируются один раз и дальше хранятся в Prism. Моды обновляются при запуске из UglyCraft. Перед изменениями закройте игру.</p>'+
      '<div class="row">'+btn('choosePrism','Указать EXE','',v)+(found?btn('openPrism','Открыть Prism',v==='login'?'violet grow':'')+(v==='login'?'':btn('playPrism','Играть','violet grow')):btn('prismSite','Скачать Prism Launcher ↗','violet grow'))+'</div>')
  },
  async playPrism(){
    if(busy)return showTask()
    const target=pack
    $('.play span').textContent='Запускается'
    const result=await task('Prism · '+target.name,'playPrism',{pack:target,settings:{mem:settings.mem,width:settings.width,height:settings.height,customSize:settings.customSize,full:settings.full}},'Подготовка сборки…')
    if(result){
      target.time=Date.now();persist();save('prismReady',true)
      if(settings.minimize)host.postMessage({op:'mini'})
    }
  },
  async play(){
    if(busy)return showTask()
    await init
    if(!microsoft){
      if(load('prismReady',false)&&await call('prismInfo'))return actions.playPrism()
      return actions.prismSetup()
    }
    if(!user.uuid)return modal('Для игры нужен Microsoft','<p>Выберите профиль с правом на Minecraft: Java Edition.</p><div class="row">'+btn('accounts','Выбрать профиль')+btn('login','Войти через Microsoft','violet')+'</div>')
    pack.time=Date.now();persist()
    return task('Minecraft · '+pack.name,'play',{user,pack,settings},'Проверка лицензии Minecraft…')
  }
})

// Only the skin and the path to its controls should reveal the arrows.
const stage=$('.stage')
let hideArrows
stage.addEventListener('pointermove',e=>{
  const r=actor.getBoundingClientRect()
  const x=Math.abs((e.clientX-r.left)/r.width-.5),y=(e.clientY-r.top)/r.height
  clearTimeout(hideArrows)
  if(e.target.closest('.turn')||(x<.15&&y>.06&&y<.93))stage.classList.add('showTurns')
  else hideArrows=setTimeout(()=>stage.classList.remove('showTurns'),300)
})
stage.addEventListener('pointerleave',()=>stage.classList.remove('showTurns'))
