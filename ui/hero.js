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
// Batch visible faces in one depth-tested draw. The same geometry is used in
// the canvas fallback and in wardrobe thumbnails.
function depthRenderer(){
  const gl=actor.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true})
  if(!gl)return null
  const program=gl.createProgram()
  function compile(type,src){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,src);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
  }
  compile(gl.VERTEX_SHADER,'attribute vec3 p;attribute vec2 uv;varying vec2 v;void main(){v=uv;gl_Position=vec4(p,1.);}')
  compile(gl.FRAGMENT_SHADER,'precision highp float;uniform sampler2D tex;varying vec2 v;void main(){vec4 c=texture2D(tex,v);if(c.a<0.05)discard;gl_FragColor=c;}')
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  for(const [name,n,offset] of [['p',3,0],['uv',2,12]]){
    const loc=gl.getAttribLocation(program,name)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc,n,gl.FLOAT,false,20,offset)
  }
  const vertices=[],side=512
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST)
  const atlas=surface(side),g=atlas.getContext('2d')
  let cache=new WeakMap(),x=0,y=0,line=0,dirty=false
  return {
    begin(){
      if(y>side-80){x=y=line=0;cache=new WeakMap();g.clearRect(0,0,side,side)}
      vertices.length=0
    },
    quad(tile,a,b,c){
      const w=tile.width,h=tile.height
      if(!cache.has(tile)){
        if(x+w>side){x=0;y+=line;line=0}
        g.drawImage(tile,x,y);cache.set(tile,[x,y])
        line=Math.max(line,h+2);x+=w+2;dirty=true
      }
      const [u,v]=cache.get(tile)
      const point=(p,i,j)=>vertices.push(p[0]*2/actor.width-1,1-p[1]*2/actor.height,-p[2]/48,(u+(i?w-.015:.015))/side,(v+(j?h-.015:.015))/side)
      const d=b.map((value,i)=>value+c[i]-a[i])
      point(a,0,0);point(b,w,0);point(c,0,h)
      point(b,w,0);point(c,0,h);point(d,w,h)
    },
    finish(){
      if(dirty){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);dirty=false}
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STREAM_DRAW)
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/5)
    }
  }
}
let renderer=depthRenderer()
actor.addEventListener('webglcontextlost',e=>e.preventDefault())
actor.addEventListener('webglcontextrestored',()=>{renderer=depthRenderer();drawActor()})
function drawActor(){drawModel(actor,currentSkin,slim,wingsOn,yaw,capeTexture,beat)}
function drawModel(actor,currentSkin,slim=false,wingsOn=false,yaw=-.33,cape=null,flap=0){
  const gpu=actor===document.querySelector('#actor')?renderer:null
  const ctx=gpu?null:actor.getContext('2d')
  const s=actor.width/64
  if(gpu)gpu.begin()
  else{
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,actor.width,actor.height)
    ctx.imageSmoothingEnabled=false
  }
  function paint(tile,a,b,c){
    if(gpu)return gpu.quad(tile,a,b,c)
    ctx.setTransform((b[0]-a[0])/tile.width,(b[1]-a[1])/tile.width,(c[0]-a[0])/tile.height,(c[1]-a[1])/tile.height,a[0],a[1])
    ctx.drawImage(tile,0,0)
  }
  const parts=[]
  function part(x,y,z,w,h,d,uv,angle=yaw,roll=0,tilt=0,texture=currentSkin){
    if(uv.length===7){
      const [u,v,W,A,L,O,P]=uv
      const pad=A===8?.84:.56
      part(x,y,z,w,h,d,[u,v,W,A,L],angle,roll,tilt,texture)
      part(x,y,z,w+pad,h+pad,d+pad,[O,P,W,A,L],angle,roll,tilt,texture)
      return
    }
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
    const [U,V,W,A,L]=uv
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
        const key=[u,v,width,height,shade].join()
        let tile=cache.get(key)
        if(!tile){
          tile=surface(width,height)
          const g=tile.getContext('2d')
          g.drawImage(texture,u,v,width,height,0,0,width,height)
          g.globalCompositeOperation='source-atop'
          g.fillStyle=shade<0?'rgba(246,227,255,.13)':'rgba(13,5,41,'+shade+')'
          g.fillRect(0,0,width,height)
          cache.set(key,tile)
        }
        paint(tile,points[a],points[f],points[k])
      }
    }})
  }
  // Pixel feathers pivot around the shoulder blades. Give the silhouette
  // actual side faces so it stays visible even edge-on.
  function makeFeathers(){
    const colors=document.body.classList.contains('christmas')?['#124839','#267159','#419879','#7ac7a0','#bdeed3','#fff1b7','#fffce5','#ffffff']:['#321d61','#532498','#7635ce','#9956ff','#b98aff','#d6b7ff','#f4e3ff','#ffffff']
    const front=surface(24,18),g=front.getContext('2d')
    const edge=surface(1),fill=edge.getContext('2d')
    fill.fillStyle=colors[2];fill.fillRect(0,0,1,1)
    const grid=Array.from({length:24},()=>Array(18).fill(false))
    for(let i=5;i>=0;i--){
      const len=[24,22,19,16,13,10][i]
      for(let x=0;x<len;x++){
        const top=5+i*2-Math.round(Math.sin(x/len*1.52)*(5-i*.45))
        for(let dy=0;dy<Math.min(3,len-x);dy++){
          const tint=Math.round(2.4+5.7*x/len-dy*1.25-i*.18)
          g.fillStyle=colors[Math.max(0,Math.min(7,tint))]
          g.fillRect(x,top+dy,1,1)
          grid[x][top+dy]=true
        }
      }
    }
    const sides=[]
    for(let x=0;x<24;x++)for(let y=0;y<18;y++)if(grid[x][y]){
      for(const d of [-1,1]){
        const a=x+(d>0),b=y+(d>0)
        if(!grid[x+d]?.[y])sides.push([a,y,a,y+1])
        if(!grid[x][y+d])sides.push([x,b,x+1,b])
      }
    }
    return {front,edge,sides}
  }
  function wing(sign){
    feathers??=makeFeathers()
    const c=Math.cos(yaw),b=Math.sin(yaw)
    const pitch=.115*flap, fold=.31+.19*flap
    const C=Math.cos(fold),B=Math.sin(fold)
    function point(u,v,w){
      const span=.92*u*Math.cos(pitch)+(v-8)*.8*Math.sin(pitch)
      const x=sign*((cape?4.95:2.9)+span*C+w*B)
      const y=-5.4+(v-7)*.8*Math.cos(pitch)-.92*u*Math.sin(pitch)
      const z=-3.12-span*B+w*C
      const Z=z*c-x*b
      return [(32+x*c+z*b)*s,(20+y*.994+Z*.11)*s,Z-y*.11]
    }
    parts.push({depth:point(10,8,0)[2],draw(){
      const facing=C*c-sign*B*b>0?.46:-.46
      if(gpu)for(const [x,y,a,b] of feathers.sides)
        gpu.quad(feathers.edge,point(x,y,-.46),point(a,b,-.46),point(x,y,.46))
      paint(feathers.front,point(0,0,facing),point(24,0,facing),point(0,18,facing))
    }})
  }
  if(wingsOn){wing(-1);wing(1)}
  if(cape)part(0,.15,-4.35,10,16,1,[0,0,10,16,1],yaw+Math.PI,0,.16+flap*.045,cape)
  const arm=slim?3:4
  part(0,-2,0,8.1,12.08,4.06,[16,16,8,12,4,16,32])
  part(-4.75-arm/2,-1.85,.35,arm+.1,12,4.1,[40,16,arm,12,4,40,32],yaw,.11,.08)
  part(4.75+arm/2,-1.85,-.35,arm+.1,12,4.1,[32,48,arm,12,4,48,48],yaw,-.11,-.08)
  part(-2.26,9.92,.74,4.05,12,4.1,[0,16,4,12,4,0,32],yaw,.046,.12)
  part(2.26,9.92,-.74,4.05,12,4.1,[16,48,4,12,4,0,48],yaw,-.046,-.12)
  part(0,-12.1,.15,8.28,8.28,8.28,[0,0,8,8,8,32,0],yaw+.16,.035,-.028)
  parts.sort((a,b)=>a.depth-b.depth).forEach(p=>p.draw())
  gpu?.finish()
}
drawActor()
