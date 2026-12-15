import { Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, PointLight, SphereGeometry, TorusGeometry } from 'three'
import { contactShadow, cylinder, disposeGroup, grow, physical, smooth, spring, TAU } from '../engine/geometry'
import { groundProp, tagInteractive, type WorldHit } from '../engine/WorldInteraction'
import type { AudioFeatures } from '../types'
import type { ExploreObstacle, ExploreSpot, WorldPlugin } from './WorldInterface'
import { FishSchool, jellyfish, seaDragon } from './seaLife'
import { coralReef, VoxelBatch, voxelPagoda } from './voxel'

const bridgeHeight=(index:number)=>.36-.012*Math.floor(index*index/25)
const stepHeight=(index:number)=>.12+.02*index

function seabed() {
  const batch=new VoxelBatch()
  for(let ix=-19;ix<=19;ix++) for(let iz=-19;iz<=19;iz++) {
    const radius=Math.hypot(ix,iz)
    if(radius>19.1) continue
    const height=radius<16?.12:radius<18?.086:.055
    batch.add(ix*.065,height/2,iz*.065,.0648,height,.0648,radius<16?'#28405d':'#126176')
  }
  batch.add(0,.24,-.463,.95,.24,.627,'#35516f').add(0,.35,-.463,.98,.02,.63,'#7793a5')
  for(let step=0;step<12;step++) {
    const height=stepHeight(step+1),zpos=.585-step*.05
    for(let tile=-3;tile<=3;tile++) batch.add(tile*.071,height-.015,zpos,.0704,.03,.051,'#c3d5e5')
    batch.add(0,height-.005,zpos+.026,.5,.009,.005,'#effaff')
    for(const side of [-1,1]) {
      const edge=side*.26
      batch.add(edge,height-.02,zpos,.037,.10,.05,'#607d9a')
      batch.add(edge,height+.061,zpos,.033,.022,.051,'#deecf5')
      batch.add(edge,height+.036,zpos,.014,.052,.013,'#9db9d8')
      // Recessed jade border and paired gilt keys run up the outside stair tiles.
      // All inlays stay below 0.001 island units above the tread.
      const x = side * 0.208
      batch.add(x,height,zpos,.038,.0014,.045,'#185468')
      batch.add(x,height+.0007,zpos,.027,.0005,.009,'#edbf72')
      batch.add(x,height+.0007,zpos-.010,.009,.0005,.013,'#edbf72')
      if(step%3===0) {
        batch.add(edge,height+.052,zpos,.041,.122,.042,'#9bb7cd')
        batch.add(edge,height+.117,zpos,.048,.015,.048,'#ffc458')
        batch.add(edge,height+.139,zpos,.024,.03,.024,'#ffba47',true)
      }
    }
  }
  for(let index=-17;index<=17;index++) {
    const height=bridgeHeight(index)
    batch.add(index*.05,height-.025,-.07,.0498,.05,.209,'#7999b2')
    for(const side of [-1,1]) {
      if(side===1 && Math.abs(index)<6) continue
      batch.add(index*.05,height-.055,-.07+side*.096,.05,.016,.021,'#cda359')
      if(Math.abs(index)>6 && index%7===0) batch.add(index*.05,(height+.07)/2,-.07+side*.074,.058,height-.07,.048,'#435a7a')
      batch.add(index*.05,height+.05,-.07+side*.1,.05,.014,.015,'#e9b458')
      if(index%2===0) batch.add(index*.05,height+.025,-.07+side*.1,.024,.1,.024,'#26989e')
    }
  }
  for(const side of [-1,1]) batch.add(side*.79,.174,-.32,.39,.108,.38,'#416186')
  return batch.build()
}

function ruyi() {
  const group=new Group(),gold=physical('#ffb939',.23,.71,.85)
  const light=new MeshBasicMaterial({color:new Color('#ffbf42').multiplyScalar(2.6)})
  const lacquer=physical('#ae211e',.26,.28,.87)
  const marble=physical('#849cb5',.38,.27,.54)
  group.add(cylinder(.354,.028,marble,.002,48),cylinder(.337,.012,gold,.018,48),cylinder(.324,.026,marble,.032,48),cylinder(.303,.009,gold,.047,48))
  group.add(cylinder(.28,.041,gold,.02,28),cylinder(.26,.012,physical('#106685',.24,.42,.7),.046,32),cylinder(.075,1.86,lacquer,.98,16))
  for(const height of [.061,.12,.188,1.74,1.81,1.89]) {
    group.add(cylinder(.088,.049,gold,height,16),cylinder(.092,.009,light,height+.023,16))
  }
  for(const radius of [.12,.209,.253]) {
    const band=new Mesh(new TorusGeometry(radius,.004,5,56),light)
    band.rotation.x=Math.PI/2;band.position.y=.054;group.add(band)
  }
  const waves=new VoxelBatch()
  for(let index=0;index<40;index++) {
    const angle=index*TAU/40, xpos=Math.cos(angle), zpos=Math.sin(angle)
    waves.add(xpos*.289,.056,zpos*.289,.022,.007,.022,'#53f3ef',true)
    if(index%5===0) {
      waves.add(xpos*.316,.084,zpos*.316,.026,.122,.026,'#a66427')
      waves.add(xpos*.316,.133,zpos*.316,.057,.02,.057,'#efb142')
      waves.add(xpos*.316,.166,zpos*.316,.041,.055,.041,'#ffab32',true)
      waves.add(xpos*.316,.201,zpos*.316,.065,.016,.065,'#196878')
      waves.add(xpos*.316,.219,zpos*.316,.027,.023,.027,'#ffc145')
    }
    for(const level of [.105,.214,1.72,1.836]) {
      const relief=.096+.006*Math.cos(angle*8)
      waves.add(xpos*relief,level+.016*Math.sin(angle*8),zpos*relief,.016,.034,.016,'#ffc64e',index%5===0)
    }
  }
  for(let step=0;step<4;step++) waves.add(0,.021-step*.013,.333+step*.042,.19,.035,.044,'#9baec2')
  for(const level of [.085,.166,.231,1.697,1.779,1.865]) group.add(cylinder(.1,.016,gold,level,32))
  for(let curl=0;curl<12;curl++) for(let step=0;step<30;step++) {
    const angle=curl*TAU/12, radius=.041*(1-step/34), turn=step*.31
    const radial=.165+radius*Math.cos(turn), tangent=radius*Math.sin(turn)
    waves.add(radial*Math.cos(angle)-tangent*Math.sin(angle),.056,radial*Math.sin(angle)+tangent*Math.cos(angle),.011,.007,.011,'#ffc74b',true)
  }
  for(let index=0;index<110;index++) waves.add(.077*Math.sin(index*.21),.2+index*.014,.077*Math.cos(index*.21),.008,.009,.008,'#ffcf68',true)
  group.add(waves.build(),contactShadow(.37,.37))
  return tagInteractive(group,'pillar')
}

function shell() {
  const batch=new VoxelBatch()
  for(let rib=-24;rib<=24;rib++) for(let step=0;step<22;step++) {
    const angle=rib*.048, flute=Math.cos(rib*Math.PI/2), phase=step/21
    const radius=phase*(.32-.064*angle*angle+.009*flute)
    const height=.047*Math.sin(phase*Math.PI)+phase*(.014*flute-.019)
    batch.add(Math.sin(angle)*radius,height,Math.cos(angle)*radius,.018,.017,.019,step===21?'#ffdfcd':flute>.5?'#ffb1c8':flute<-.5?'#b15c9e':'#eb729b')
  }
  return batch.build()
}

export class DragonPalaceWorld implements WorldPlugin {
  private root=new Group()
  private floor=seabed()
  private dragon=seaDragon()
  private pillar=ruyi()
  private clam=new Group()
  private lid=shell()
  private pearl=new Mesh(new SphereGeometry(.068,32,24),new MeshPhysicalMaterial({color:'#fff6fd',emissive:'#f4b1ea',emissiveIntensity:.58,iridescence:1,roughness:.19,clearcoat:1}))
  private glow=new PointLight('#ffbc47',.32,.95)
  private fish=new FishSchool()
  private jellies=[jellyfish(),jellyfish(),jellyfish()]
  private reefs:Group[]=[]
  private buildings:Group[]=[]
  private bubbles=new InstancedMesh(new SphereGeometry(.007,6,4),new MeshBasicMaterial({color:'#91efff',transparent:true,opacity:.65,depthWrite:false}),115)
  private dummy=new Object3D()
  private open=0
  private pulse=0
  setBoundless(enabled:boolean) { this.fish.openWater=enabled }
  build(group:Group) {
    group.add(this.root)
    tagInteractive(this.floor,'water')
    this.pillar.position.set(.57,.12,.53)
    this.glow.position.set(.57,.38,.53)
    this.clam.position.set(-.49,.17,.51)
    this.pearl.position.set(0,.082,.144)
    const pearlLight=new PointLight('#ff9ac9',.049,.43)
    pearlLight.position.set(0,.112,.179)
    this.clam.add(shell().rotateZ(Math.PI),this.lid,this.pearl,pearlLight,contactShadow(.25,.22))
    tagInteractive(this.clam,'clam')
    this.root.add(this.floor,this.pillar,this.glow,this.clam,this.dragon,this.fish.mesh,...this.jellies,this.bubbles)
    for(const side of [0,-1,1]) {
      const hall=voxelPagoda(!side,side===1)
      hall.position.set(side*.79,side?.228:.36,side?-.32:-.49)
      groundProp(hall,'building',side?.26:.57,.003)
      this.root.add(hall);this.buildings.push(hall)
    }
    for(let index=0;index<25;index++) {
      const angle=index*TAU/25,reef=coralReef(57+index)
      reef.position.set(Math.sin(angle)*1.09,.079,Math.cos(angle)*1.09)
      reef.rotation.y=angle;reef.scale.setScalar(.6+.48*Math.sin(index*3.84)**2)
      tagInteractive(reef,'tree');this.reefs.push(reef);this.root.add(reef)
    }
    this.bubbles.raycast=()=>{};this.bubbles.frustumCulled=false
  }
  onInteract(hit:WorldHit) {
    this.fish.scatter(hit.localPoint)
    if(hit.kind==='clam') this.open=1
    if(hit.kind==='pillar') this.pulse=1
  }
  update(dt:number,time:number,growth:number,audio:AudioFeatures) {
    this.root.visible=growth>.015
    grow(this.floor,smooth(.01,.38,growth))
    this.buildings.forEach((hall,index)=>grow(hall,spring(.32+index*.04,.76+index*.04,growth)))
    grow(this.pillar,spring(.42,.93,growth));grow(this.clam,spring(.4,.8,growth));grow(this.dragon,spring(.6,1,growth))
    this.dragon.position.y=.037*Math.sin(time*1.39)
    this.open=Math.max(0,this.open-dt*.59);this.pulse=Math.max(0,this.pulse-dt*.85)
    this.lid.rotation.x=-1.04-.058*Math.sin(time*2)-.61*Math.sin(Math.PI*this.open)
    this.pearl.scale.setScalar(1+.12*Math.sin(time*3)+this.open*.41+audio.beat*.17)
    this.pearl.material.emissiveIntensity=.61+.57*this.open
    this.pearl.material.emissiveIntensity += 0.26 * audio.treble
    this.glow.intensity=smooth(.42,.85,growth)*(.23+audio.bass*.18+this.pulse*2)
    this.reefs.forEach(reef=>{reef.visible=growth>.25;reef.scale.y=smooth(.25,.67,growth)*reef.scale.x;reef.userData.animate(time)})
    this.fish.mesh.visible=this.bubbles.visible=growth>.59
    this.fish.update(Math.min(dt,.04),time)
    this.jellies.forEach((jelly,index)=>{
      const angle=time*.21+index*2.2
      jelly.position.set(Math.cos(angle)*1.17,.74+.25*Math.sin(time*1.3+index),Math.sin(angle)*1.12)
      grow(jelly,smooth(.61,.95,growth)*(1+.14*Math.sin(time*4+index)))
    })
    for(let index=0;index<this.bubbles.count;index++) {
      const phase=(index*.617+time*(.12+.018*(index%6)))%1
      this.dummy.position.set(Math.sin(index*12.38+phase*.12)*1.07,.12+phase*1.61,Math.cos(index*3.74)*.84)
      if(index<26 && this.open>0) this.dummy.position.set(-.49+.117*Math.sin(index*4+phase),.26+phase*(1-this.open+.17),.65+.089*Math.cos(index*7))
      this.dummy.scale.setScalar(Math.sin(phase*Math.PI)*(.57+index%4*.22));this.dummy.updateMatrix();this.bubbles.setMatrixAt(index,this.dummy.matrix)
    }
    this.bubbles.instanceMatrix.needsUpdate=true
  }
  getWalkRadius(){return 1.19}
  getSurfaceHeight(x:number,z:number){
    if(Math.abs(x)<.25 && z>=.01 && z<=.61) return stepHeight(12-Math.floor((z-.01)/.05))
    if(Math.hypot(x-.57,z-.53)<.34) return .17
    if(Math.abs(x)<.875 && Math.abs(z+.07)<.105) return Math.max(.12,bridgeHeight(Math.round(x/.05)))
    if(Math.abs(x)<.475 && Math.abs(z+.463)<.314) return .36
    if(Math.abs(Math.abs(x)-.79)<.195 && Math.abs(z+.32)<.19) return .228
    const radius=Math.hypot(x,z)
    return radius<1.04?.12:radius<1.17?.086:.055
  }
  getExploreObstacles():ExploreObstacle[]{return [
    {shape:'box',x:0,z:-.49,halfWidth:.39,halfDepth:.23,yaw:0},
    ...[-.79,.79].map(x=>({shape:'circle' as const,x,z:-.32,radius:.17})),
    {shape:'circle',x:.57,z:.53,radius:.11},{shape:'circle',x:-.49,z:.64,radius:.17},
  ]}
  getExploreSpots():ExploreSpot[]{return [
    {id:'ruyi',label:'定海神针',position:[.03,.19,.95],lookAt:[.57,.57,.53]},
    {id:'hall',label:'水晶宫阶',position:[-.04,.15,.62],lookAt:[0,.81,-.49]},
    {id:'bridge',label:'钟鼓石桥',position:[-.5,.17,-.06],lookAt:[.74,.59,-.23]},
    {id:'reef',label:'龙腾珊瑚礁',position:[-.9,.16,.42],lookAt:[-.37,1.42,-.23]},
  ]}
  dispose(){this.root.removeFromParent();disposeGroup(this.root)}
}
