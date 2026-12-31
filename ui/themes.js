const themePresets=[
  {id:'amethyst',name:'Аметист',glow:'#f6d5ff',sky:'#9159ed',night:'#21153f',accent:'#aa83ff'},
  {id:'christmas',name:'Рождество',glow:'#fffde8',sky:'#168158',night:'#05251f',accent:'#c2243d',festive:true},
  {id:'ocean',name:'Океан',glow:'#b8fff9',sky:'#148cca',night:'#061634',accent:'#4fd9ff'},
  {id:'grove',name:'Тайга',glow:'#fff7ad',sky:'#23a586',night:'#071c25',accent:'#69e6a1'},
  {id:'fire',name:'Незер',glow:'#ffed93',sky:'#dc542f',night:'#280d22',accent:'#ffab53'},
  {id:'sakura',name:'Сакура',glow:'#ffe8eb',sky:'#e881aa',night:'#43193f',accent:'#ffadd3'},
  {id:'deep',name:'Глубины',glow:'#93d1df',sky:'#33516b',night:'#070c14',accent:'#7ff7ed'}
]
const themeLabels={glow:'Свет',sky:'Фон',night:'Тени',accent:'Кнопки'}
function seasonalTheme(now=new Date()){
  return now<new Date(2027,0,8)?'christmas':'amethyst'
}
function currentTheme(options){
  return [...themePresets,...(options.themes||[])].find(t=>t.id===(options.theme||seasonalTheme()))||themePresets[0]
}
function themeInk(color){
  const [r,g,b]=color.slice(1).match(/../g).map(x=>{
    const v=parseInt(x,16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  })
  return r*.2126+g*.7152+b*.0722>.18?'#100e1a':'#ffffff'
}
function applyTheme(options){
  const t=currentTheme(options), style=document.documentElement.style
  for(const key of Object.keys(themeLabels))style.setProperty('--'+key,t[key])
  if(document.body.classList.contains('christmas')!==!!t.festive){
    document.body.classList.toggle('christmas',!!t.festive)
    feathers=null;drawActor()
  }
  style.setProperty('--ink',themeInk(t.accent))
}
function themePanel(){
  const t=currentTheme(draft)
  const custom=draft.themes.includes(t)
  const card=x=>'<button class="themeCard" data-theme="'+esc(x.id)+'" aria-pressed="'+(x===t)+'">'+
    '<span style="background:radial-gradient(ellipse at 50% 85%,'+x.glow+','+x.sky+' 38%,'+x.night+' 82%)"><b style="background:'+x.accent+'"></b></span>'+
    '<strong>'+esc(x.name)+'</strong></button>'
  $('#themes').innerHTML='<div class="row"><h3 class="grow">Темы</h3><button class="block" id="autoTheme" aria-pressed="'+(!draft.theme)+'">Авто</button><button class="block" id="newTheme">+ Создать тему</button></div>'+
    '<div class="themeCards">'+[...themePresets,...draft.themes].map(card).join('')+'</div>'+
    (custom?'<div class="row themeName"><input class="grow" maxlength="24" aria-label="Название темы" id="themeName" value="'+esc(t.name)+'"><button class="block" id="removeTheme">Удалить</button></div>'+
    '<div class="colors">'+Object.entries(themeLabels).map(([k,label])=>'<label>'+label+'<input type="color" data-color="'+k+'" value="'+t[k]+'"></label>').join('')+'</div>':'')
  function activate(id){
    draft.theme=id
    applyTheme(draft)
    themePanel()
  }
  for(const el of $$('.themeCard'))el.onclick=()=>activate(el.dataset.theme)
  $('#autoTheme').onclick=()=>activate(null)
  $('#newTheme').onclick=()=>{
    const item={...t,id:crypto.randomUUID(),name:'Моя тема '+(draft.themes.length+1)}
    draft.themes.push(item)
    activate(item.id)
    $('#themeName').select()
  }
  if(!custom)return
  const active=$('.themeCard[aria-pressed=true]')
  active.scrollIntoView({block:'nearest'})
  $('#removeTheme').onclick=()=>{
    draft.themes=draft.themes.filter(item=>item!==t)
    activate(themePresets[0].id)
  }
  $('#themeName').oninput=e=>{
    t.name=e.target.value.trim()||'Моя тема'
    active.querySelector('strong').textContent=t.name
  }
  for(const el of $$('#themes input[type=color]'))el.oninput=()=>{
    t[el.dataset.color]=el.value
    applyTheme(draft)
    active.querySelector('span').style.background='radial-gradient(ellipse at 50% 85%,'+t.glow+','+t.sky+' 38%,'+t.night+' 82%)'
    active.querySelector('b').style.background=t.accent
  }
}
