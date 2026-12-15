// Side B is intentionally isolated from record playback and the miniature scene.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const scene=new T.Scene(), camera=new T.PerspectiveCamera(67,1,.04,115)
const renderer=new T.WebGLRenderer({antialias:true})
document.body.append(renderer.domElement)
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix()
}
onresize=resize; resize()
scene.background=new T.Color(0xffcfbc); scene.fog=new T.FogExp2(0xefafb3,.034)
scene.add(new T.HemisphereLight(0xffeee8,0xcb92bc,1.65))
const sun=new T.DirectionalLight(0xffd9ab,2);sun.position.set(-10,15,-10);scene.add(sun)
let seed=70
const r=()=> (seed=seed*16807%2147483647)/2147483647
const batch=new Map(), wood=0x552634, red=0xb83927, gold=0xffcf7a, roof=0x29223d
const cube=new T.BoxGeometry(), ball=new T.IcosahedronGeometry(1), rock=new T.IcosahedronGeometry()
function piece(x,y,z,w,h,d,col,shape=cube,angle=0,live=false){
  const m=new T.Mesh(shape,new T.MeshLambertMaterial({color:col,flatShading:true}))
  m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.y=angle
  if(live){scene.add(m);return m}
  m.updateMatrix()
  if(!batch.has(col))batch.set(col,[])
  const g=shape.index?shape.toNonIndexed():shape.clone()
  batch.get(col).push(g.applyMatrix4(m.matrix))
}
function lamp(x,y,z){
  piece(x,y+.5,z,.12,1,.12,wood)
  piece(x,y+1.18,z,.41,.52,.41,gold)
  piece(x,y+1.48,z,.63,.1,.63,roof)
  piece(x,y+.92,z,.52,.09,.52,red)
  for(const s of [-.2,.2])for(const t of [-.2,.2])piece(x+s,y+1.2,z+t,.035,.54,.035,wood)
  for(let i=0;i<8;i++)piece(x,y-.55-i*.16,z,.45*r(),.045,.12,gold)
}
for(let i=0;i<46;i++){
  const t=i*.14,x=39*Math.cos(t),z=39*Math.sin(t)
  piece(x,0,z,11,6+15*r(),11,i%2?0x6e5882:0x483e64,rock)
}
function tree(x,y,z){
  piece(x,y-1,z,3,1.35,2.4,0x42465b,rock)
  piece(x,y+1.8,z,.42,5,.44,wood)
  for(let k=0;k<9;k++){
    const a=k*2.4,u=x+1.65*Math.cos(a),v=z+1.65*Math.sin(a),h=y+3.7+r()*1.6
    const b=new T.Vector3(u-x,h-y-2,v-z),g=cube.clone()
    g.scale(.18,b.length(),.18).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.clone().normalize()))
    piece((x+u)/2,y+2+b.y/2,(z+v)/2,1,1,1,wood,g)
    piece(u,h,v,1.45,.88,1.35,0xc85378,rock)
    for(let j=0;j<10;j++)piece(u+r()*2.6-1.3,h+r(),v+r()*2.6-1.3,.46+r()*.44,.42,.6,[0xff94ae,0xffbdcb,0xe86c94][j%3],rock)
  }
}
for(let i=0;i<24;i++)tree(Math.cos(i*.27)*17,1,Math.sin(i*.27)*15)
for(const p of [[-4,2,-10],[4,2,-11],[15,2,-9],[-11,1,4],[4,2,11],[-4,2,12]])tree(...p)
piece(0,-.28,0,90,.3,90,0x33617b)
for(let i=0;i<1300;i++)piece(r()*42-21,-.12,r()*38-19,.18+r()*.75,.01,.025,i%3?0x618497:0xe5afa9)
// Nodes are x,z,height. Upper deck and low tunnel cross without sharing nodes.
const routes=[
 [[0,9,3],[0,-7,3]],[[0,-7,3],[-9,-7,3]],
 [[0,-7,3],[7,-7,5],[10,-7,5],[10,0,.6],[0,0,.6],[-8,0,.6],[-8,9,3],[0,9,3]]
]
const lanes=[]
for(const path of routes)for(let i=1;i<path.length;i++){
  const [x,z,y]=path[i-1],[X,Z,Y]=path[i],dx=X-x,dz=Z-z,l=Math.hypot(dx,dz),a=Math.atan2(dx,dz),n=Math.ceil(l/.32)
  lanes.push({x,z,y,dx,dz,l,dy:Y-y})
  for(let j=0;j<n;j++){
    const f=(j+.5)/n,u=x+dx*f,v=z+dz*f,h=y+(Y-y)*f
    piece(u,h-.16,v,2.58,.32,l/n-.008,j%3?0x9a594d:0xab6651,cube,a)
    for(const s of [-1,1]){
      const U=u+s*1.19*dz/l,V=v-s*1.19*dx/l
      if(Math.min(f,1-f)*l<1.28)continue
      piece(U,h+.79,V,.11,.1,l/n+.02,red,cube,a)
      piece(U,h+.34,V,.07,.08,l/n+.02,wood,cube,a)
      if(j%4===0){
        piece(U,h+.4,V,.13,1,.13,red);piece(U,h+.94,V,.16,.09,.16,gold)
        if(Math.abs(U)>1.45||Math.abs(V)>1.45)piece(U,(h-.2)/2,V,.21,h+.25,.21,wood)
      }
    }
  }
  for(const [u,v,h] of [path[i-1],path[i]])piece(u,h-.19,v,2.6,.32,2.6,0x925344)
}
for(const [x,y,z] of [[1,3,8],[-1,3,8],[1,3,3],[-1,3,-3],[1.13,3,-5.55],[-4,3,-5.9],[8.8,5,-8.1],[11,.6,1],[-9,.6,1],[-9,3,8]]) lamp(x,y,z)
// Pavilion faces east; separate moving shoji, fixed jambs outside collision corridor.
for(const x of [-10.3,-6])for(const z of [-8.35,-5.65])piece(x,4.55,z,.21,3.2,.21,red)
for(let i=0;i<8;i++)piece(-8.1,6.1+i*.19,-7,5.8-i*.37,.22,4.4-i*.43,roof)
for(const z of [-8.35,-5.65])piece(-8.2,4.4,z,4.2,2.8,.08,wood)
piece(-10.3,4.4,-7,.1,2.8,2.65,gold)
lamp(-9.68,3,-7.78)
const panel=new T.Group();scene.add(panel)
function slat(z,y,w,h,c){panel.add(piece(c===wood?-5.94:-6,y,z,.09,h,w,c,cube,0,true))}
slat(-7,4.5,2.68,3,0xffddb2)
for(let j=0;j<=8;j++)slat(-8.34+j*.335,4.5,.036,3,wood)
for(let j=0;j<=6;j++)panel.add(piece(-5.94,3+.5*j,-7,.035,.045,2.68,wood,cube,0,true))
for(const z of [-8.22,-5.78]){piece(7,6.8,z,.27,3.7,.27,red);piece(7,5.3,z,.32,.6,.32,roof)}
piece(7,8,-7,.24,.18,4,red);piece(7,8.6,-7,.45,.33,4.8,roof)
piece(7,8.33,-7,.32,.5,.45,gold)
for(const [col,gs] of batch){
  scene.add(new T.Mesh(mergeGeometries(gs),new T.MeshLambertMaterial({color:col,emissive:col===gold?0xff9221:0,flatShading:true})))
}
batch.clear()
const beacon=piece(0,1.72,-.86,.31,.5,.31,gold,ball,0,true)
const glow=new T.PointLight(0xff9239,4,5);glow.position.copy(beacon.position);scene.add(glow)
const petals=new Float32Array(1200)
for(let i=0;i<petals.length;i+=3){petals[i]=r()*26-13;petals[i+1]=r()*11;petals[i+2]=r()*26-13}
const buffer=new T.BufferGeometry();buffer.setAttribute('position',new T.BufferAttribute(petals,3))
scene.add(new T.Points(buffer,new T.PointsMaterial({size:.062,color:0xffefef})))
const btn=document.querySelector('#act'), sound=document.querySelector('#sound'), walk=document.querySelector('#walk'), hint=document.querySelector('footer')
let x=0,z=9,h=3,yaw=0,pitch=-.08,started=false,opened=false,discovered=false,lit=false,muted=false
let ctx,master,tone,beat=0,next=0
function note(freq,t,volume,bus){
  const o=ctx.createOscillator(),g=ctx.createGain()
  o.type='triangle';o.frequency.value=freq
  o.connect(g).connect(bus);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(volume,t+.016);g.gain.exponentialRampToValueAtTime(.0001,t+1.7)
  o.start(t);o.stop(t+1.8)
}
function bell(){
  if(!ctx)return
  ;[880,1320,1760].forEach((v,i)=>note(v,ctx.currentTime+i*.16,.095,master))
}
function music(){
  if(!window.AudioContext)return
  ctx=new AudioContext();master=ctx.createGain();master.gain.value=muted?0:1
  master.connect(ctx.destination);tone=ctx.createBiquadFilter();tone.frequency.value=3400;tone.connect(master)
  next=ctx.currentTime+.05
  setInterval(()=>{
    next=Math.max(next,ctx.currentTime)
    while(next<ctx.currentTime+.15){
      const f=[293.66,440,523.25,587.33,659.25,587.33,440,392,293.66,392,440,523.25,392,440,329.63,293.66][beat%16]
      note(f,next,.088,tone);note(f*3,next,.023,tone)
      if(beat%4===0)note(beat%8===0?146.83:98,next,.1,tone)
      beat++;next+=.4
    }
  },45)
}
sound.onclick=()=>{
  muted=!muted;sound.textContent=muted?'声音 · 关':'声音 · 开'
  if(ctx){ctx.resume();master.gain.setTargetAtTime(muted?0:1,ctx.currentTime,.02)}
}
const atDoor=()=>Math.abs(x+6)<1.85&&Math.abs(z+7)<1.3&&(!opened||Math.abs(x+6)>.46)
const atLight=()=>Math.abs(x)<1.5&&Math.abs(z)<1.2&&h<1
btn.onclick=()=>{
  if(!started){started=true;walk.hidden=false;music()}
  else if(atDoor()){
    opened=!opened
    if(ctx)tone.frequency.setTargetAtTime(opened?460:3400,ctx.currentTime,.21)
    bell()
  }else if(atLight()){lit=true;bell()}
}
const pressed=new Set()
let stickX=0,stickZ=0,finger=null,look=null
onkeydown=e=>{
  if(e.code==='KeyE'&&!e.repeat&&!btn.hidden)btn.click()
  pressed.add(e.code)
}
onkeyup=e=>pressed.delete(e.code)
function release(){stickX=stickZ=0;finger=null;walk.firstElementChild.style.transform=''}
onblur=()=>{pressed.clear();release();look=null}
walk.onpointerdown=e=>{walk.setPointerCapture(e.pointerId);finger=e.pointerId;walk.onpointermove(e)}
walk.onpointermove=e=>{
  if(e.pointerId!==finger)return
  const b=walk.getBoundingClientRect(),u=e.clientX-b.x-43,v=e.clientY-b.y-43,l=Math.max(28,Math.hypot(u,v))
  stickX=u/l;stickZ=v/l;walk.firstElementChild.style.transform='translate('+28*stickX+'px,'+28*stickZ+'px)'
}
walk.onlostpointercapture=e=>{if(e.pointerId===finger)release()}
const view=renderer.domElement
view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);look=[e.pointerId,e.clientX,e.clientY]}
view.onpointermove=e=>{
  if(look?.[0]!==e.pointerId)return
  yaw-=(e.clientX-look[1])*.006;pitch=T.MathUtils.clamp(pitch-(e.clientY-look[2])*.006,-1.22,1.1)
  look=[e.pointerId,e.clientX,e.clientY]
}
view.onlostpointercapture=()=>look=null
function move(u,v){
  if(panel.position.z<2.15&&Math.abs(u+6)<.25&&Math.abs(v+7)<1.3)return
  let best=.91,level
  for(const a of lanes){
    const f=T.MathUtils.clamp(((u-a.x)*a.dx+(v-a.z)*a.dz)/(a.l*a.l),0,1)
    const distance=Math.hypot(u-a.x-f*a.dx,v-a.z-f*a.dz),Y=a.y+f*a.dy
    if(distance<best&&Math.abs(Y-h)<.25){best=distance;level=Y}
  }
  if(level!==undefined){x=u;z=v;h=level}
}
let last=performance.now()
function draw(now){
  const dt=Math.min(.08,(now-last)/1000);last=now
  const key=c=>Number(pressed.has(c))
  yaw+=(key('ArrowLeft')-key('ArrowRight'))*dt*1.65
  const a=stickX+key('KeyD')-key('KeyA'),b=stickZ+key('KeyS')-key('KeyW'),d=dt*3.35/Math.max(1,Math.hypot(a,b))
  if(started){
    move(x+d*(a*Math.cos(yaw)+b*Math.sin(yaw)),z);move(x,z+d*(b*Math.cos(yaw)-a*Math.sin(yaw)))
    if(!discovered&&h>4.75&&x>7){discovered=true;bell()}
    const label=atDoor()?(opened?'合上障子':'推开障子'):atLight()?(lit?'再听一次':'点亮河灯'):''
    btn.hidden=!label;btn.textContent=label
    const msg=lit?(z>7&&Math.abs(x)<1.5?'归桥 · 河灯已亮': '沿木栈道回到桥头') :
      atLight()?'桥下 · 听灯':h<1.5?'顺着水面，寻找桥下的金光':
      x>6&&z< -5?'神社 · 向右下方望，沿坡道去桥底':x< -5&&z< -5?(opened?'茶亭 · 留意音乐的变化':'茶亭 · 门后有另一种声音'):
      z< -5?'西侧茶亭　 /　 东侧山门':'穿过朱桥 · 拖动看向四周'
    if(hint.textContent!==msg)hint.textContent=msg
  }
  panel.position.z=T.MathUtils.damp(panel.position.z,opened?2.72:0,6,dt)
  const pulse=.5+.5*Math.sin(now*.004)
  beacon.material.emissive.setHex(lit?0xaaffea:0xff9d22)
  beacon.scale.setScalar(lit?.53:.31+pulse*.07);glow.intensity=lit?10:2+pulse*4
  for(let i=1;i<petals.length;i+=3)petals[i]=(petals[i]+11-dt*(.5+i%5*.13))%11
  buffer.attributes.position.needsUpdate=true
  camera.position.set(x,h+1.51,z);camera.rotation.set(pitch,yaw,0,'YXZ')
  renderer.render(scene,camera)
  requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
