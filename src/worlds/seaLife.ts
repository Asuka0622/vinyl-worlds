import { CatmullRomCurve3, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, OctahedronGeometry, SphereGeometry, Vector3 } from 'three'
import { random, TAU } from '../engine/geometry'
import { tagInteractive } from '../engine/WorldInteraction'
import { VoxelBatch } from './voxel'

export function seaDragon() {
  const batch=new VoxelBatch()
  const path=new CatmullRomCurve3([
    [.92,.32,-.5],[1.09,.94,-.44],[.69,1.57,-.62],[.05,1.36,-.89],[-.47,1.68,-.7],
    [-.89,1.49,-.44],[-.96,1.24,-.17],[-.69,1.18,.06],[-.46,1.39,.12],
  ].map(([x,y,z])=>new Vector3(x,y,z)))
  path.getSpacedPoints(130).forEach(({x,y,z},index)=>{
    const size=.04+.101*Math.min(1,index/52)
    batch.add(x,y,z,size,size,size,index%4?'#0ba8ac':'#28dfcc')
    batch.add(x,y-size*.37,z+.012,size*.9,size*.36,size,'#ffd875')
    if(index%3===0) batch.add(x,y+size*.61,z,.038,size*.53,.032,'#fabc41',true)
    for(const side of [-1,1]) batch.add(x,y+.022,z+side*size*.49,.042,.04,.022,index%2?'#00778c':'#53e5cc')
  })
  batch.add(-.425,1.4,.12,.21,.177,.195,'#12b5af').add(-.29,1.37,.12,.162,.083,.143,'#77e5c9')
  batch.add(-.304,1.307,.12,.175,.024,.138,'#fecd75')
  for(const side of [-1,1]) {
    batch.add(-.37,1.43,.12+side*.099,.049,.036,.021,'#ffc834',true)
    batch.add(-.36,1.43,.12+side*.111,.012,.029,.007,'#13162b')
    batch.add(-.257,1.42,.12+side*.045,.027,.022,.022,'#086a70')
    for(let index=0;index<12;index++) {
      batch.add(-.46-index*.014,1.48+index*.015,.12+side*(.058+index*.005),.028,.024,.021,'#ffb82d')
      batch.add(-.25+index*.018,1.36-.074*Math.sin(index*.44),.12+side*(.06+index*.013),.022,.032,.012,'#ffdb85')
      if(index<6) batch.add(-.5-index*.028,1.48,.12+side*.059,.033,.021,.019,'#ffba3b')
    }
  }
  return tagInteractive(batch.build(),'creature')
}

export class FishSchool {
  private rng=random(318)
  private swimmers=Array.from({length:42},(_,index)=>{
    const angle=index%3*TAU/3+this.rng()*.38
    return {point:new Vector3(Math.cos(angle),.32+this.rng()*.37,Math.sin(angle)),velocity:new Vector3(-Math.sin(angle),0,Math.cos(angle)).multiplyScalar(.28),force:new Vector3()}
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
      force.set(-point.z*.42+point.x*(1.08-radius)*4,(.59+.24*Math.sin(time+point.x*3)-point.y)*2,point.x*.42+point.z*(1.08-radius)*4).addScaledVector(velocity,-1.45)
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
