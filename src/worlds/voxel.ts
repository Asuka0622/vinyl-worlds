import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three'
import { canvas, paintVertices, random, texture } from '../engine/geometry'

export class VoxelBatch {
  private cells:{matrix:Matrix4;color:Color;lit:boolean}[]=[]
  private rng=random(771)
  add(x:number,y:number,z:number,width:number,height:number,depth:number,tint:string,lit=false) {
    const matrix=new Matrix4().makeScale(width,height,depth).setPosition(x,y,z)
    this.cells.push({matrix,color:new Color(tint).multiplyScalar((.88+.21*this.rng())*(lit?2.35:1)),lit})
    return this
  }
  build() {
    const group=new Group()
    const occupied=new Set<number>()
    const key=(xpos:number,height:number,zpos:number)=>Math.round(xpos*40)*1048576+Math.round(height*40)*1024+Math.round(zpos*40)
    for(const {matrix} of this.cells) {
      const elements=matrix.elements
      occupied.add(key(elements[12],elements[13],elements[14]))
    }
    for(const lit of [false,true]) {
      const cells=this.cells.filter(cell=>cell.lit===lit)
      if(!cells.length) continue
      const geometry=new BoxGeometry(), normals=geometry.attributes.normal
      const cube=paintVertices(geometry,(_,height,__,index)=>{
        const light=normals.getY(index)*.19-normals.getX(index)*.09+normals.getZ(index)*.055
        return new Color(.92+light,.93+light*.8,1-light*.23).multiplyScalar(.92+height*.19)
      })
      const mesh=new InstancedMesh(cube,lit?new MeshBasicMaterial({vertexColors:true}):new MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.2}),cells.length)
      cells.forEach(({matrix,color},index)=>{
        const elements=matrix.elements, height=elements[13]
        const center=key(elements[12],height,elements[14])
        let shade=0
        if(!lit) {
          for(const offset of [-1048576,1048576,-1,1]) {
            if(occupied.has(center+offset)) shade+=.033
            if(occupied.has(center+offset+1024)) shade+=.056
          }
          if(occupied.has(center+1024) || occupied.has(center+2048)) shade+=.19
          shade+=.15*Math.exp(-Math.max(0,height)*4)
        }
        mesh.setMatrixAt(index,matrix);mesh.setColorAt(index,color.clone().multiplyScalar(1-shade))
      })
      mesh.castShadow=mesh.receiveShadow=!lit
      group.add(mesh)
    }
    return group
  }
}

const gold='#ffbb43', jade='#089bb2', timber='#a32c21'
function eaves(batch:VoxelBatch,base:number,span:number,depth:number) {
  const unit=.022
  for(let row=0;row<=depth;row++) {
    const half=span-depth+row, slope=row/depth
    for(let column=-half;column<=half;column++) {
      const corner=Math.pow(Math.abs(column)/half,5)
      const lift=(span>15?.154:.106)*corner*slope**2
      const height=base+(span>15?.225:.166)*(1-slope)**2+lift+.032*corner*(1-slope)
      const edge=row===depth || Math.abs(column)===half || !row
      for(const sign of row?[-1,1]:[1]) {
        const xpos=column*unit,zpos=row*unit*sign
        batch.add(xpos,height,zpos,unit,.042,unit,edge?gold:column%2?jade:'#086482',edge&&column%6===0)
        if(!edge && column%2===0) batch.add(xpos,height+.022,zpos,.008,.01,.023,'#25c3c5')
        if(edge && row>0) batch.add(xpos,height+.026,zpos,.022,.012,.022,'#ffd576')
        if(row===depth){
          batch.add(xpos,height-.03,zpos,.022,.026,.022,'#084257')
          if(column%3===0) batch.add(xpos,height-.055,zpos,.014,.037,.014,gold,true)
        }
        if(row===depth && Math.abs(column)===half) for(let tip=0;tip<5;tip++) {
          batch.add(xpos+Math.sign(column)*tip*.012,height+.029+tip*tip*.004,zpos+sign*tip*.009,.019,.024,.018,gold,tip===4)
        }
      }
    }
  }
}

export function voxelPagoda(palace=false,drum=false) {
  const batch=new VoxelBatch(), width=palace?.89:.318, depth=palace?.49:.29
  for(let tier=0;tier<(palace?2:4);tier++) {
    const base=tier*(palace?.37:.239), height=palace&&!tier?.33:.201
    const span=width-tier*(palace?.106:.029), side=depth-tier*.028
    batch.add(0,base+.02,0,span+.054,.04,side+.055,'#536780')
    batch.add(0,base+.047,0,span+.035,.016,side+.04,gold)
    batch.add(0,base+height*.54,0,span-.04,height*.78,side-.04,drum?'#ff7929':'#ffac48',true)
    for(const sign of [-1,1]) for(let bay=-1;bay<=1;bay++) {
      const xpos=bay*span*.42, zpos=sign*(side/2+.047)
      batch.add(xpos,base+height-.049,zpos,.008,.082,.008,gold)
      batch.add(xpos,base+height-.096,zpos,.027,.046,.027,'#ff8124',true)
      batch.add(xpos,base+height-.122,zpos,.031,.009,.031,gold)
    }
    for(const sign of [-1,1]) {
      for(let index=0;index<=Math.round(span/.031);index++) {
        const xpos=span*(index/Math.round(span/.031)-.5)
        batch.add(xpos,base+height*.5,sign*side/2,index%4?.006:.025,height,.025,index%4?'#6a3327':timber)
        if(!(index%4)) batch.add(xpos,base+height-.039,sign*side/2,.041,.023,.041,gold)
      }
      for(let index=-4;index<=4;index++) batch.add(sign*span/2,base+height*.5,index*side/8,.026,height,index%2?.008:.023,timber)
      for(const level of [.35,.77,.96]) batch.add(0,base+height*level,sign*side/2,span,.013,.032,level===.96?gold:'#70312b')
    }
    eaves(batch,base+height+.028,(palace?28:12)-tier*2+(palace?0:tier),(palace?16:10)-tier)
  }
  for(let finial=0;finial<5;finial++) batch.add(0,(palace?.84:1.1)+finial*.029,0,.066-finial*.012,.031,.066-finial*.012,gold,finial===4)
  const group=batch.build()
  const {el,ctx}=canvas(384,120)
  ctx.fillStyle='#062437';ctx.fillRect(0,0,384,120);ctx.strokeStyle=ctx.fillStyle='#ffcf67';ctx.lineWidth=8;ctx.strokeRect(6,6,372,108)
  ctx.font='bold 86px KaiTi, SimSun, serif';ctx.textAlign='center';ctx.fillText(palace?'水晶宫':drum?'鼓 樓':'鐘 樓',192,88)
  const plaque=new Mesh(new PlaneGeometry(.192,.06),new MeshBasicMaterial({map:texture(el)}))
  plaque.position.set(0,palace?.246:.167,depth/2+.024);group.add(plaque)
  return group
}

export function coralReef(seed=45) {
  const batch=new VoxelBatch(),rng=random(seed)
  for(let branch=0;branch<15;branch++) {
    const angle=branch*2.4, length=7+Math.floor(rng()*12)
    const kelp=branch%3===0
    for(let step=0;step<length;step++) {
      const spread=.024+step*.008+Math.sin(step*.6)*.014
      const xpos=Math.cos(angle)*spread,zpos=Math.sin(angle)*spread
      const color=kelp?'#12b29b':['#fa3555','#ff7981','#da429c','#fa9246','#9c52cb'][(seed+branch)%5]
      batch.add(xpos,step*.014,zpos,.018,.021,.019,color,step===length-1)
      if(!kelp&&step%5===3) for(let fork=1;fork<=4;fork++) batch.add(xpos+fork*.009,step*.014+fork*.009,zpos,.013,.016,.015,color,fork===4)
    }
  }
  for(let index=0;index<7;index++) {
    const height=.09+rng()*.24
    for(let step=0;step<height/.018;step++) {
      const size=height-step*.018<.045?.016:.032
      batch.add(.07+Math.sin(index*7)*(.046+step*.005),step*.018,.065+index*.01,size,.019,size,index%2?'#20ddec':'#297fd2',height-step*.018<.048)
    }
  }
  const reef=batch.build()
  reef.userData.animate=(time:number)=>{reef.rotation.z=.049*Math.sin(time*1.6+seed)}
  return reef
}
