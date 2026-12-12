import { CatmullRomCurve3, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, OctahedronGeometry, SphereGeometry, Vector3 } from 'three'
import { random, TAU } from '../engine/geometry'
import { tagInteractive } from '../engine/WorldInteraction'
import { VoxelBatch } from './voxel'

export function seaDragon() {
  const batch=new VoxelBatch()
  const path=new CatmullRomCurve3([
    [.48,.56,-1.03],[.97,.38,-.83],[1.16,.84,-.38],[.94,1.36,-.48],[.41,1.61,-.94],[-.27,1.49,-1.02],
    [-.91,1.68,-.61],[-1.09,1.47,-.22],[-.84,1.34,.04],[-.46,1.39,.12],
  ].map(([x,y,z])=>new Vector3(x,y,z)))
  path.getSpacedPoints(218).forEach((point,index)=>{
    const phase=index/218, tangent=path.getTangentAt(phase)
    const across=new Vector3().crossVectors(tangent,new Vector3(0,1,0)).normalize()
    const up=new Vector3().crossVectors(across,tangent).normalize()
    const radius=.008+.052*Math.sin(phase*2.1)**.86
    const size=.009+radius*.46
    batch.add(point.x,point.y,point.z,radius*1.32,radius*1.32,radius*1.32,'#087581')
    for(let scale=0;scale<12;scale++) {
      const turn=scale*TAU/12, elevation=Math.cos(turn)
      const spot=point.clone().addScaledVector(up,elevation*radius).addScaledVector(across,Math.sin(turn)*radius)
      const tint=elevation<-.64?'#ffe09a':(scale+index)%5===0?'#52dbc5':elevation>.45?'#127888':'#0ba6a5'
      batch.add(spot.x,spot.y,spot.z,size,size,size,tint)
    }
    if(index%4===0) for(let crest=0;crest<4;crest++) {
      const tip=point.clone().addScaledVector(up,radius*(1.18+crest*.24)).addScaledVector(tangent,-crest*.009)
      batch.add(tip.x,tip.y,tip.z,.032-crest*.006,.021,.022-crest*.004,'#f7ba43',crest===3)
    }
  })
  batch.add(-.425,1.4,.12,.21,.177,.195,'#12b5af').add(-.29,1.37,.12,.162,.083,.143,'#77e5c9')
  batch.add(-.304,1.307,.12,.175,.024,.138,'#fecd75')
  for(const side of [-1,1]) {
    for(let tuft=0;tuft<6;tuft++) {
      batch.add(-.43-tuft*.022,1.45-tuft*.018,.12+side*(.085+tuft*.009),.075,.032,.034,tuft%2?'#06a7ad':'#f7bc50')
      batch.add(-.55-tuft*.008,1.57+tuft*.021,.12+side*.085,.019,.023,.017,'#ffd17c')
    }
    batch.add(-.36,1.46,.12+side*.092,.083,.016,.035,'#ffcb64')
    batch.add(-.265,1.326,.12+side*.06,.016,.041,.015,'#fff1cb')
    for(let curl=0;curl<38;curl++) {
      batch.add(-.25+curl*.008,1.38-.064*Math.sin(curl*.155),.12+side*(.065+.005*curl),.011,.012,.012,'#ffd981',curl%6===0)
    }
    batch.add(-.37,1.43,.12+side*.099,.049,.036,.021,'#ffc834',true)
    batch.add(-.36,1.43,.12+side*.111,.012,.029,.007,'#13162b')
    batch.add(-.257,1.42,.12+side*.045,.027,.022,.022,'#086a70')
    for(let index=0;index<12;index++) {
      batch.add(-.46-index*.014,1.48+index*.015,.12+side*(.058+index*.005),.028,.024,.021,'#ffb82d')
      if(index<6) batch.add(-.5-index*.028,1.48,.12+side*.059,.033,.021,.019,'#ffba3b')
    }
  }
  return tagInteractive(batch.build(),'creature')
}

export class FishSchool {
  openWater=false
  private rng=random(318)
  private swimmers=Array.from({length:72},(_,index)=>{
    const angle=index%3*TAU/3+this.rng()*.38
    return {orbit:index%3,point:new Vector3(Math.cos(angle),.32+this.rng()*.37,Math.sin(angle)),velocity:new Vector3(-Math.sin(angle),0,Math.cos(angle)).multiplyScalar(.28),force:new Vector3()}
  })
  readonly mesh=new InstancedMesh(new OctahedronGeometry(1),new MeshBasicMaterial(),this.swimmers.length*2)
  private dummy=new Object3D()
  private delta=new Vector3()
  constructor(){
    this.mesh.frustumCulled=false
    tagInteractive(this.mesh,'creature')
    this.swimmers.forEach((_,index)=>{
      const color=new Color(index%3?'#ff9632':'#78e7ff').multiplyScalar(1.72)
      this.mesh.setColorAt(index*2,color);this.mesh.setColorAt(index*2+1,color)
    })
  }
  scatter(hit:Vector3){
    for(const fish of this.swimmers){
      this.delta.subVectors(fish.point,hit)
      const distance=Math.hypot(this.delta.x,this.delta.z)
      this.delta.y*=.19
      fish.velocity.addScaledVector(this.delta.normalize(),2.7*Math.exp(-2*distance))
    }
  }
  update(dt:number,time:number){
    for(const fish of this.swimmers){
      const {point,velocity,force}=fish
      const radius=Math.max(.01,Math.hypot(point.x,point.z))
      const orbit=this.openWater?1.04+fish.orbit*.55:1.03
      force.set(-point.z*.42+point.x*(orbit-radius)*4,(.59+.24*Math.sin(time+point.x*3)-point.y)*2,point.x*.42+point.z*(orbit-radius)*4).addScaledVector(velocity,-1.45)
      for(const other of this.swimmers){
        if(other===fish) continue
        const distance=this.delta.subVectors(other.point,point).length()
        if(distance>.32) continue
        if(distance<.11) force.addScaledVector(this.delta,-1.5*(.11-distance)/Math.max(.001,distance*.11))
        force.addScaledVector(other.velocity,1.0).addScaledVector(velocity,-1.0).addScaledVector(this.delta,.8)
      }
    }
    this.swimmers.forEach(({velocity,point,force},index)=>{
      velocity.addScaledVector(force,dt).clampLength(.1,1.7);point.addScaledVector(velocity,dt)
      if(!this.openWater) {
        const clamp=Math.min(1,1.22/Math.max(.01,Math.hypot(point.x,point.z)))
        point.x*=clamp;point.z*=clamp
      }
      const dummy=this.dummy
      dummy.position.copy(point);dummy.lookAt(this.delta.copy(point).add(velocity));dummy.scale.set(.013,.021,.052)
      dummy.updateMatrix();this.mesh.setMatrixAt(index*2,dummy.matrix)
      dummy.translateZ(-.049);dummy.translateX(.009*Math.sin(index+time*12));dummy.scale.set(.006,.019,.016)
      dummy.updateMatrix();this.mesh.setMatrixAt(index*2+1,dummy.matrix)
    })
    this.mesh.instanceMatrix.needsUpdate=true
    this.mesh.boundingSphere=null
  }
}

export function jellyfish() {
  const group=new Group()
  group.add(new Mesh(new SphereGeometry(.067,14,8,0,TAU,0,1.74),new MeshBasicMaterial({color:0x75efff,transparent:true,opacity:.59,depthWrite:false})))
  const strands=new VoxelBatch()
  for(let index=0;index<7;index++) for(let step=0;step<13;step++) {
    const angle=index*TAU/7
    strands.add(Math.cos(angle)*.042+.01*Math.sin(step*.6),-step*.011,Math.sin(angle)*.042,.005,.014,.005,step%4?'#679fdb':'#ff93ef',step%4===0)
  }
  group.add(strands.build())
  return tagInteractive(group,'creature')
}
