// Skin coordinates follow the Java Edition 64x64 layout.
const surface=(w,h=w)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
function originalSkin(){
  const skin=surface(64), g=skin.getContext('2d')
  let seed=5
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const paint=(x,y,w,h,c)=>{
    g.fillStyle=c; g.fillRect(x,y,w,h)
    for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++){
      g.fillStyle='rgba('+(rand()>.65?'255,235,255,':'0,0,20,')+rand()*.1+')'
      g.fillRect(i,j,1,1)
    }
  }
  const hair='#292334',dark='#211e30', light='#faf6ff', purple='#8943ee',skinTone='#ffbd90'
  paint(0,0,32,16,hair)
  paint(8,9,8,7,skinTone)
  paint(8,9,8,3,'#e79472')
  for(let i=0;i<8;i++){
    paint(8+i,8,1,[6,3,4,3,2,3,4,6][i],i%3===0?'#37283a':hair)
    paint(40+i,8,1,[5,3,2,3,2,2,3,5][i],i%4===0?'#443147':hair)
  }
  paint(40,0,8,8,hair)
  for(const x of [9,13]){
    paint(x,12,2,2,light)
    paint(x===9?10:13,12,1,2,'#271644')
    paint(x===9?10:13,13,1,1,'#8941ed')
    paint(x,14,2,1,'#ffa17b')
  }
  for(const x of [32,48]){
    paint(x,8,8,3,hair)
    paint(x+3,8,2,5,dark)
    paint(x+2,11,4,4,purple)
    paint(x+3,12,2,2,'#dbbbff')
  }
  paint(43,0,2,8,dark)
  paint(16,16,24,16,dark)
  paint(21,20,6,12,light)
  paint(23,20,2,2,skinTone)
  paint(22,22,4,1,'#c7bacf')
  paint(16,36,6,12,'#342b4c')
  paint(26,36,6,12,'#342b4c')
  paint(16,36,24,2,purple)
  for(let x of [21,26])paint(x,38,1,x===21?4:3,light)
  paint(22,44,4,1,purple)
  for(let [x,y] of [[40,16],[32,48]]){
    paint(x,y,16,16,'#302b42')
    paint(x,y,16,6,purple)
    paint(x,y+5,16,1,'#ae74ff')
    paint(x,y+8,16,1,purple)
    paint(x,y+11,16,1,light)
    paint(x,y+12,16,2,purple)
    paint(x,y+14,16,2,skinTone)
    paint(x+4,y+14,1,1,'#e69a72')
    for(let z=0;z<4;z++)paint(x+4+z,y+6,1,z%3,'#6e35cd')
  }
  for(let [x,y] of [[0,16],[16,48]]){
    paint(x,y,16,16,dark)
    paint(x,y+4,16,1,'#161221')
    paint(x+4,y+7,4,1,'#332e43')
    paint(x,y+13,16,3,light)
    paint(x,y+12,16,1,purple)
    paint(x+5,y+13,2,1,'#a695bd')
    paint(x+1,y+13,2,1,purple)
    paint(x,y+15,16,1,'#d1c7e2')
  }
  return skin
}
function grassPreview(img,canvas){
  const g=canvas.getContext('2d')
  g.imageSmoothingEnabled=false
  g.drawImage(img,8,8,8,8,0,0,64,64)
  g.drawImage(img,40,8,8,8,0,0,64,64)
}
const baseSkin=originalSkin()
let currentSkin=baseSkin, yaw=-.33, wingsOn=true, slim=false
const actor=document.querySelector('#actor')
let lastX
actor.onpointerdown=e=>{actor.setPointerCapture(e.pointerId); lastX=e.clientX}
actor.onpointermove=e=>{
  if(actor.hasPointerCapture(e.pointerId)){
    yaw+=(e.clientX-lastX)*.013;lastX=e.clientX;drawActor()
  }
}
let capeTexture, moving=false, beat=0, lastFrame=0
let feathers
const tiles=new WeakMap()
function setCape(src){
  capeTexture=null
  if(!src)return
  const image=new Image()
  image.onload=()=>{if(user.cape===src&&!user.uuid){capeTexture=image;drawActor()}}
  image.src=src
}
function animate(t){
  if(!moving)return
  if(!document.hidden&&!document.querySelector('dialog').open&&t-lastFrame>=33){
    lastFrame=t
    beat=Math.sin(t*Math.PI/2200)
    drawActor()
  }
  requestAnimationFrame(animate)
}
function setMotion(value){
  if(moving===value)return
  moving=value
  if(value)requestAnimationFrame(animate)
  else {beat=0;drawActor()}
}
function drawActor(){drawModel(actor,currentSkin,slim,wingsOn,yaw,capeTexture,beat)}
function drawModel(actor,currentSkin,slim=false,wingsOn=false,yaw=-.33,cape=null,flap=0){
  const ctx=actor.getContext('2d')
  const s=actor.width/64
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,actor.width,actor.height)
  ctx.imageSmoothingEnabled=false
  const parts=[]
  function part(x,y,z,w,h,d,uv,angle=yaw,roll=0,tilt=0,texture=currentSkin){
    const c=Math.cos(yaw),b=Math.sin(yaw), C=Math.cos(angle),B=Math.sin(angle)
    const center=x*c+z*b,depth=z*c-x*b
    function project(i,j,k){
      let a=i*Math.cos(roll)-j*Math.sin(roll),v=j*Math.cos(roll)+i*Math.sin(roll)
      const u=v*Math.cos(tilt)-k*Math.sin(tilt), t=v*Math.sin(tilt)+k*Math.cos(tilt)
      let X=center+a*C+t*B,Z=depth+t*C-a*B
      return [(32+X)*s,(20+(y+u)*.994+Z*.11)*s,Z-(y+u)*.11]
    }
    const l=-w/2,r=-l,T=-h/2,D=-T,F=d/2,H=-F
    const points=[[l,T,F],[r,T,F],[r,D,F],[l,D,F],[l,T,H],[r,T,H],[r,D,H],[l,D,H]].map(p=>project(...p))
    const [U,V,W,A,L,O,P]=uv
    const faces=[
      [0,1,3,U+L,V+L,W,A,.0],
      [5,4,6,U+2*L+W,V+L,W,A,.15],
      [4,0,7,U,V+L,L,A,.22],
      [1,5,2,U+L+W,V+L,L,A,.14],
      [4,5,0,U+L,V,W,L,-.1],
      [3,2,7,U+L+W,V,W,L,.3]
    ]
    parts.push({depth:depth-y*.11, draw(){
      for(const [a,f,k,u,v,width,height,shade] of faces){
        const [X,Y]=points[a],ax=points[f][0]-X,ay=points[f][1]-Y,bx=points[k][0]-X,by=points[k][1]-Y
        if(ax*by-ay*bx<=0)continue
        let cache=tiles.get(texture)
        if(!cache){cache=new Map();tiles.set(texture,cache)}
        const key=[u,v,width,height,O,P,shade].join()
        let tile=cache.get(key)
        if(!tile){
          tile=surface(width,height)
          const g=tile.getContext('2d')
          g.drawImage(texture,u,v,width,height,0,0,width,height)
          if(O!==undefined)g.drawImage(texture,u-U+O,v-V+P,width,height,0,0,width,height)
          g.globalCompositeOperation='source-atop'
          g.fillStyle=shade<0?'rgba(246,227,255,.13)':'rgba(13,5,41,'+shade+')'
          g.fillRect(0,0,width,height)
          cache.set(key,tile)
        }
        ctx.setTransform(ax/width,ay/width,bx/height,by/height,X,Y)
        ctx.drawImage(tile,0,0)
      }
    }})
  }
  // Layered pixel feathers with shaded edges and bright tips.
  function makeFeathers(){
    const w=surface(26,21),g=w.getContext('2d')
    const colors=document.body.classList.contains('christmas')?['#13372e','#236a50','#4d947a','#88c2a8','#c1ebd8','#fff5dc','#fffdf3','#ffffff']:['#321d61','#532498','#7635ce','#9956ff','#b98aff','#d6b7ff','#f4e3ff','#ffffff']
    for(let i=0;i<6;i++){
      const len=[25,23,20,17,14,11][i]
      for(let x=0;x<len;x++){
        const y=8+2*i-Math.round(Math.sin(x/len*1.52)*(8-i*.8))
        for(let dy=0;dy<Math.min(5,len-x);dy++){
          const tint=Math.round(1.3+6*x/len-dy*.91+(x%5===1?.4:0))
          g.fillStyle=colors[Math.max(0,Math.min(7,tint))]
          g.fillRect(x,y+dy,1,1)
        }
      }
    }
    return w
  }
  function wing(sign){
    feathers??=makeFeathers()
    const c=Math.cos(yaw),b=Math.sin(yaw)
    const pitch=.115*flap, fold=.23+.17*flap
    const x=sign*Math.cos(fold)*c-Math.sin(fold)*b
    const z=-sign*Math.cos(fold)*b-Math.sin(fold)*c
    const dx=.91*x, dy=.91*(z*.11-Math.sin(pitch)), offset=7.8+.35*flap
    parts.push({depth:-4*c-9*b*sign,draw(){
      ctx.setTransform(dx*s,dy*s,sign*s*pitch*.5,.89*s,(32-3*b+2*c*sign)*s,(offset-.33*c)*s)
      ctx.drawImage(feathers,0,0)
    }})
  }
  if(wingsOn){wing(-1);wing(1)}
  if(cape)part(0,.15,-3.9,10,16,1,[0,0,10,16,1],yaw+Math.PI,0,.16+flap*.045,cape)
  const arm=slim?3:4
  part(0,-2,0,8.35,12.12,4.35,[16,16,8,12,4,16,32])
  part(-4.75-arm/2,-1.85,.35,arm+.25,12,4.3,[40,16,arm,12,4,40,32],yaw,.11,.08)
  part(4.75+arm/2,-1.85,-.35,arm+.25,12,4.3,[32,48,arm,12,4,48,48],yaw,-.11,-.08)
  part(-2.26,9.92,.74,4.05,12,4.1,[0,16,4,12,4,0,32],yaw,.046,.12)
  part(2.26,9.92,-.74,4.05,12,4.1,[16,48,4,12,4,0,48],yaw,-.046,-.12)
  part(0,-12.1,.15,8.95,8.95,8.95,[0,0,8,8,8,40-8,0],yaw+.16,.035,-.028)
  parts.sort((a,b)=>a.depth-b.depth).forEach(p=>p.draw())
}
drawActor()
