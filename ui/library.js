// Original 64×64 layouts. Keep PNG data for imported skins, and regenerate presets locally.
function outfit(theme,coat,accent,base,skin,hair){
  const c=surface(64), g=c.getContext('2d')
  let seed=23
  function rect(x,y,w,h,color){
    g.fillStyle=color;g.fillRect(x,y,w,h)
    for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++){
      seed=seed*16807%2147483647
      g.fillStyle='rgba(15,9,38,'+(seed%11)/100+')'
      g.fillRect(i,j,1,1)
    }
  }
  const white='#fff6ed',black='#161425'
  rect(0,0,32,16,hair)
  rect(8,10,8,6,skin)
  for(const x of [9,13]){
    rect(x,12,2,2,white);rect(x===9?10:13,12,1,2,black)
    rect(x===9?10:13,13,1,1,accent)
  }
  for(let i=0;i<8;i++)rect(40+i,8,1,[6,3,2,3,4,2,3,6][i],hair)
  rect(16,16,24,16,coat)
  rect(23,20,2,12,base)
  rect(16,29,24,2,base)
  rect(23,29,2,1,accent)
  for(let [x,y] of [[40,16],[32,48]]){
    rect(x,y,16,16,coat)
    rect(x,y+5,16,2,base)
    rect(x,y+9,16,1,accent)
    rect(x,y+12,16,2,base)
    rect(x,y+14,16,2,skin)
  }
  for(let [x,y] of [[0,16],[16,48]]){
    rect(x,y,16,16,base)
    rect(x,y+9,16,1,coat)
    rect(x,y+12,16,4,black)
    rect(x,y+13,16,1,accent)
  }
  if(theme==='pilot'||theme==='bot'){
    const helmet=theme==='pilot'?white:base
    rect(32,0,32,16,helmet)
    rect(40,10,8,5,black);rect(41,10,6,1,coat)
    rect(42,12,1,2,accent);rect(45,12,1,2,accent)
    rect(48,11,8,3,coat);rect(32,11,8,3,coat)
    rect(21,22,6,5,base);rect(22,23,4,1,accent);rect(22,25,2,1,coat)
  }
  if(theme==='fox'||theme==='frog'){
    rect(32,0,32,10,coat)
    rect(32,10,8,6,coat);rect(48,10,8,6,coat)
    rect(40,10,8,1,coat);rect(41,8,2,2,white);rect(45,8,2,2,white)
    rect(42,8,1,2,black);rect(45,8,1,2,black)
    rect(40,11,1,5,coat);rect(47,11,1,5,coat)
    rect(22,22,4,8,accent);rect(21,24,6,4,accent)
    if(theme==='fox'){rect(43,10,2,1,black);rect(40,8,1,1,black);rect(47,8,1,1,black)}
  }
  if(theme==='ronin'||theme==='snow'){
    rect(32,14,32,2,base);rect(32,10,32,1,accent)
    rect(16,36,24,2,accent)
    for(let i=0;i<6;i++)rect(21+Math.floor(i*.85),38+i,2,1,base)
    rect(20,45,8,1,accent)
  }
  if(theme==='king'){
    rect(32,9,32,1,accent)
    for(let x of [40,43,44,47])rect(x,8,1,2,accent)
    rect(43,9,2,1,coat);rect(22,20,4,9,white)
    rect(16,36,24,2,white);rect(23,37,2,2,accent)
    rect(20,22,1,10,accent);rect(27,22,1,10,accent)
  }
  return c
}

const presets=[
  ['Вайолет',baseSkin],
  ['Орбита',outfit('pilot','#e9eaff','#87eaff','#354275','#ddddeb','#24314a')],
  ['Лис',outfit('fox','#ec692c','#ffdda3','#6d3028','#ffb47c','#8c381d')],
  ['Ронин',outfit('ronin','#342e4f','#ff3450','#1b192c','#d78e72','#181628')],
  ['Лягушонок',outfit('frog','#74c842','#f6f7a9','#345940','#e99b72','#502e27')],
  ['Император',outfit('king','#aa2847','#ffca43','#301c3a','#9d5438','#291c24')],
  ['Иней',outfit('snow','#589bdf','#a4ffff','#244985','#ffd4ba','#e3edf8')],
  ['Неон',outfit('bot','#35344d','#46ffbb','#161529','#242034','#0d0e16')]
].map(([name,img])=>({name,img,src:img.toDataURL()}))
let library=load('library',[])
function remember(name,src){
  if(!src||presets.some(s=>s.src===src)||library.some(s=>s.src===src))return
  const next=[{name,src},...library]
  save('library',next);library=next
}
for(const u of users)remember(u.name,u.skin)
const skinList=()=>[...presets,...library]

Object.assign(actions,{
  skin(){
    const choices=skinList(), selected=choices.findIndex(s=>s.src===(user.skin||presets[0].src))
    const screen=modal('Гардероб · '+user.name,wardrobeTabs(false)+
      '<div class="wardrobe"><div><div class="row"><h3 class="grow">Библиотека · '+choices.length+'</h3>'+btn('nameMC','NameMC ↗','','skin')+btn('upload','＋ Добавить PNG','violet')+'</div>'+
      '<div class="skins">'+choices.map((s,i)=>'<button data-act="wear" data-value="'+i+'" class="swatch '+(i===selected?'worn':'')+'" title="'+esc(s.name)+'"><canvas width="300" height="360"></canvas><span>'+esc(s.name)+'</span></button>').join('')+'</div></div>'+
      '<div class="skinSettings"><h3>Модель игрока</h3>'+check('Тонкие руки','slim',user.slim)+check('Крылья в меню','wings',settings.wings)+
      (user.uuid?btn('publish','Опубликовать в Minecraft','violet')+'<p>Публикация изменит публичный скин вашего аккаунта.</p>':
        '<p>В локальном профиле доступна примерка. Для публикации нужен вход Microsoft.</p>')+
      '<p>Выберите образ или добавьте свои PNG размером 64 × 64 пикселя.</p>'+
      (selected>=presets.length?btn('deleteSkin','Убрать из библиотеки','',selected):'')+'</div></div>')
    dlg.className='wide'
    const paint=(i,img)=>{
      if(view!==screen)return
      const canvas=$$('.swatch canvas')[i], temp=surface(640,400)
      drawModel(temp,img,i===selected&&user.slim,false,-.38)
      canvas.getContext('2d').drawImage(temp,170,20,300,360,0,0,300,360)
    }
    choices.forEach((s,i)=>{
      if(s.img)return paint(i,s.img)
      const img=new Image()
      img.onload=()=>paint(i,img)
      img.src=s.src
    })
    $('#slim').onchange=e=>{user.slim=e.target.checked;persist();paint(selected,currentSkin)}
    $('#wings').onchange=e=>{settings.wings=e.target.checked;persist()}
  },
  wear(v){
    const skin=skinList()[+v]
    if(+v===0)delete user.skin
    else user.skin=skin.src
    const scroll=$('.skins')?.scrollTop||0
    persist();actions.skin();$('.skins').scrollTop=scroll
  },
  deleteSkin(v){
    const src=skinList()[+v].src
    if(!confirm('Убрать скин из библиотеки и вернуть стандартный образ для профилей с этим скином?'))return
    library=library.filter(s=>s.src!==src)
    for(const u of users)if(u.skin===src)delete u.skin
    save('library',library);persist();actions.skin()
  },
  upload(){ $('#png').click() }
})
$('#png').multiple=true
$('#png').onchange=async e=>{
  const files=Array.from(e.target.files)
  e.target.value=''
  let last, invalid=0
  for(const f of files){
    const url=URL.createObjectURL(f)
    try{
      const img=new Image();img.src=url;await img.decode()
      if(f.type!=='image/png'||img.width!==64||img.height!==64)throw Error()
      const c=surface(64);c.getContext('2d').drawImage(img,0,0)
      const src=c.toDataURL()
      remember(f.name.replace(/\.png$/i,''),src)
      last=src
    }catch{invalid++}finally{URL.revokeObjectURL(url)}
  }
  if(last)actions.wear(skinList().findIndex(s=>s.src===last))
  if(invalid)notice('Не удалось добавить файлов — '+invalid+'. Выберите PNG 64 × 64.')
}

function wardrobeTabs(cloaks){
  return '<div class="tabs wardrobeTabs">'+btn('skin','Скины',cloaks?'':'active')+
    (!user.uuid?btn('capes','Плащи',cloaks?'active':''):'')+btn('accounts','Профили')+'</div>'
}

function designCape(name,base,edge,light,pattern){
  const c=surface(64,32),g=c.getContext('2d')
  g.fillStyle=base;g.fillRect(0,0,22,17)
  for(const x of [1,12]){
    g.fillStyle=edge
    g.fillRect(x,1,1,16);g.fillRect(x+9,1,1,16)
    g.fillRect(x,15,10,2);g.fillRect(x,1,10,1)
    g.fillStyle=light
    for(let i=0;i<5;i++){
      g.fillRect(x+i,3+i,1,1);g.fillRect(x+9-i,3+i,1,1)
    }
    pattern.forEach((row,i)=>{
      for(let j=0;j<row.length;j++)if(row[j]==='1')g.fillRect(x+2+j,8+i,1,1)
    })
    g.fillRect(x+1,15,8,1)
  }
  return {name,src:c.toDataURL()}
}
const capes=[
  designCape('Звездопад','#341361','#8746da','#ffc969',['001100','001100','111111','011110','010010']),
  designCape('Ледник','#11355e','#147faf','#93faff',['001100','010010','100001','010010','001100']),
  designCape('Корона','#6e102a','#e03542','#ffdc7e',['100001','101101','111111','011110','011110']),
  designCape('Пламя','#301d24','#d03f24','#ffa636',['001000','011010','111011','111111','011110']),
  designCape('Тайга','#0a3735','#178270','#8affba',['001100','011110','001100','111111','001100']),
  designCape('Закат','#381449','#cd3b88','#ffba89',['000000','011110','111111','000000','111111']),
  designCape('Ночь','#151724','#4e5372','#efedff',['001110','011000','110000','011000','001110']),
  designCape('Пульс','#401639','#ab2f71','#ff98d6',['010010','111111','111111','011110','001100'])
]
let importedCapes=load('capes',[])
const allCapes=()=>[...capes,...importedCapes]
Object.assign(actions,{
  capes(){
    if(user.uuid)return actions.skin()
    const choices=allCapes(),active=choices.findIndex(c=>c.src===user.cape)
    const info='Плащи локального профиля видны только в лаунчере.'
    const screen=modal('Гардероб · '+user.name,wardrobeTabs(true)+
      '<div class="wardrobe"><div><div class="row"><h3 class="grow">Плащи · '+choices.length+'</h3>'+btn('nameMC','NameMC ↗','','cape')+btn('uploadCape','＋ Добавить PNG','violet')+'</div>'+
      '<div class="skins">'+choices.map((c,i)=>'<button data-act="wearCape" data-value="'+i+'" class="swatch '+(i===active?'worn':'')+'"><canvas width="300" height="360"></canvas><span>'+esc(c.name)+'</span></button>').join('')+'</div></div>'+
      '<div class="skinSettings"><h3>'+detail(pack)+'</h3><p>'+info+'</p>'+
      '<p>Загрузите PNG 64 × 32 или рисунок 10 × 16. Плащ виден локально.</p><div class="stack">'+
      (user.cape?btn('clearCape','Снять плащ'):'')+(active>=capes.length?btn('deleteCape','Удалить PNG','',active-capes.length):'')+
      btn('backView','Показать со спины')+'</div></div></div>')
    dlg.className='wide'
    const model=new Image()
    model.onload=()=>choices.forEach((c,i)=>{
      const img=new Image()
      img.onload=()=>{
        if(view!==screen)return
        const temp=surface(640,400)
        drawModel(temp,model,user.slim,false,Math.PI-.28,img)
        $$('.swatch canvas')[i].getContext('2d').drawImage(temp,170,20,300,360,0,0,300,360)
      }
      img.src=c.src
    })
    model.src=user.skin||baseSkin.toDataURL()
  },
  wearCape(i){
    const scroll=$('.skins')?.scrollTop||0
    user.cape=allCapes()[i].src
    persist();actions.capes();$('.skins').scrollTop=scroll
  },
  clearCape(){delete user.cape;persist();actions.capes()},
  deleteCape(i){
    const selected=importedCapes[+i]
    if(!confirm('Удалить плащ из библиотеки и снять с использующих его профилей?'))return
    importedCapes.splice(+i,1)
    for(const u of users)if(u.cape===selected.src)delete u.cape
    save('capes',importedCapes);persist();actions.capes()
  },
  backView(){yaw=Math.PI-.33;drawActor();dlg.close()},
  uploadCape(){$('#capeFile').click()},
})
$('#capeFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  const url=URL.createObjectURL(file)
  try{
    const img=new Image();img.src=url;await img.decode()
    if(file.type!=='image/png')throw Error()
    const c=surface(64,32),g=c.getContext('2d')
    if(img.width===64&&img.height===32)g.drawImage(img,0,0)
    else if(img.width===10&&img.height===16){
      g.drawImage(img,1,1);g.drawImage(img,12,1)
    }else throw Error()
    const src=c.toDataURL()
    if(!allCapes().some(x=>x.src===src)){
      const next=[{src,name:file.name.replace(/\.png$/i,'')},...importedCapes]
      save('capes',next);importedCapes=next
    }
    actions.wearCape(allCapes().findIndex(x=>x.src===src))
  }catch{notice('Проверьте PNG плаща и его размеры.')}finally{URL.revokeObjectURL(url)}
}

Object.assign(actions,{
  nameMC(kind){
    const cape=kind==='cape'
    modal('NameMC · '+(cape?'Плащи':'Скины'),'<div class="row">'+btn(cape?'capes':'skin','‹ Гардероб')+btn('browseName','Открыть каталог','violet grow',kind)+btn('externalName','В браузере','',kind)+'</div>'+
      '<div class="namePanel"><h3>Примерить по ссылке</h3><p>Откройте карточку в каталоге и нажмите «Примерить в UglyCraft». Можно также вставить ссылку или ID вручную.</p>'+
      '<div class="row"><input class="grow" id="nameLink" placeholder="https://namemc.com/'+kind+'/…" maxlength="512">'+btn('applyName','Примерить','violet',kind)+'</div></div>'+
      '<p>Каталог работает через сайт NameMC. Если сайт недоступен, скачайте PNG в браузере и добавьте файл.</p>'+btn(cape?'uploadCape':'upload','Добавить PNG'))
    $('#nameLink').onkeydown=e=>{if(e.key==='Enter')$('[data-act=applyName]').click()}
  },
  externalName(kind){host.postMessage({op:'nameExternal',kind})},
  async browseName(kind){
    const link=await call('nameBrowser',{kind})
    if(!link||!$('#nameLink'))return
    $('#nameLink').value=link
    return actions.applyName(kind,$('[data-act=applyName]'))
  },
  async applyName(kind,b){
    if(b.disabled)return
    b.disabled=true;b.textContent='Загрузка…'
    const screen=view
    try{
      const data=await call('nameTexture',{kind,value:$('#nameLink').value.trim()})
      const img=new Image()
      img.src=data.src;await img.decode()
      if(screen!==view||!dlg.open)return
      const cape=kind==='cape', c=surface(64,cape?32:64),g=c.getContext('2d')
      if(cape&&img.width===10){g.drawImage(img,1,1);g.drawImage(img,12,1)}
      else g.drawImage(img,0,0)
      if(!cape&&img.height===32){
        // Mirror legacy right limbs onto the left side in the modern layout.
        for(const [x,y] of [[0,16],[40,32]])for(const [a,d,w,h] of [[4,4,4,4],[8,8,4,4],[0,8,4,12],[4,4,4,12],[8,0,4,12],[12,12,4,12]]){
          const top=h===4?0:4
          g.save();g.translate(y+d+w,48+top);g.scale(-1,1)
          g.drawImage(img,x+a,16+top,w,h,0,0,w,h);g.restore()
        }
      }
      const src=c.toDataURL()
      if(cape){
        if(!allCapes().some(x=>x.src===src)){
          const next=[{name:data.name,src},...importedCapes]
          save('capes',next);importedCapes=next
        }
        actions.wearCape(allCapes().findIndex(x=>x.src===src))
      }else{
        remember(data.name,src)
        actions.wear(skinList().findIndex(x=>x.src===src))
      }
      notice('Добавлено в гардероб')
    }finally{b.disabled=false;b.textContent='Примерить'}
  }
})
