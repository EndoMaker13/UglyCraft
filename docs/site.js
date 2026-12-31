const root=document.documentElement
const pick=document.querySelector('.palette')
const colors=[
 ['Аметист','#9159ed','#21153f','#b798ff','#f6d5ff'],
 ['Рождество','#168158','#05251f','#ff7583','#fffde8'],
 ['Океан','#148cca','#061634','#4fd9ff','#b8fff9'],
 ['Тайга','#23a586','#071c25','#69e6a1','#fff7ad'],
 ['Незер','#dc542f','#280d22','#ffab53','#ffed93'],
 ['Сакура','#e881aa','#43193f','#ffadd3','#ffe8eb'],
 ['Глубины','#33516b','#070c14','#7ff7ed','#93d1df']
]
for(const [title,sky,night,accent,light] of colors){
 const b=document.createElement('button')
 b.title=title;b.setAttribute('aria-label',title);b.style.background=accent
 b.onclick=()=>{
  document.body.classList.toggle('christmas',title==='Рождество')
  feathers=null;drawActor()
  for(const [key,val] of Object.entries({sky,night,accent,light}))root.style.setProperty('--'+key,val)
  for(const other of pick.children)other.setAttribute('aria-pressed',other===b)
 }
 pick.append(b)
}
pick.firstChild.click()
const tabs=document.querySelector('#tabs'),shot=document.querySelector('#shot')
for(const [key,title,desc] of [
 ['menu','Главное меню','Выбери сборку, открой её папку и перейди к настройкам игры с одного экрана.'],
 ['christmas','Рождество','Еловые ветки, украшения и снег. Выбери тему в разделе «Внешний вид».'],
 ['wardrobe','Гардероб','Примеряй скины и плащи по ссылкам NameMC или загружай свои PNG.'],
 ['mods','Моды','Включай и отключай моды отдельно для каждой сборки. Удаление файла потребует подтверждения.'],
 ['themes','Темы','Начни с одной из семи палитр. Выбери свет, фон, тени и цвет кнопок.'],
 ['java','Память и Java','Установи подходящую Java и выбери объём памяти в пределах ОЗУ компьютера.']
]){
 const b=document.createElement('button');b.textContent=title
 b.onclick=()=>{
  document.querySelector('#caption').textContent=desc
  shot.src=key+'.png?v=180';shot.alt=title+' в UglyCraft 1.8'
  for(const other of tabs.children)other.setAttribute('aria-pressed',other===b)
 }
 tabs.append(b)
}
tabs.firstChild.click()
for(let n=0;n<65;n++){
 const dot=document.createElement('i')
 dot.style.cssText='left:'+Math.random()*100+'%;top:'+Math.random()*100+'%;width:'+(Math.random()*7+2)+'px;opacity:'+Math.random()*.38
 document.querySelector('.dust').append(dot)
}
actor.onkeydown=e=>{
 if(['ArrowRight','ArrowLeft'].includes(e.key)){yaw+=e.key==='ArrowRight'?.25:-.25;drawActor();e.preventDefault()}
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const observer=new IntersectionObserver(([entry])=>setMotion(entry.isIntersecting&&!reduced.matches))
observer.observe(actor)
