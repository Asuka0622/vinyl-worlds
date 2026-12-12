import { AdditiveBlending, Box3, Camera, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, Raycaster, RingGeometry, Vector2, Vector3 } from 'three'
import { contactShadow, disposeGroup } from './geometry'

export type InteractionKind = 'water'|'tree'|'building'|'creature'|'pillar'|'lantern'|'train'|'boat'|'clam'|'fire'|'stone'
export type WorldHit = { kind:InteractionKind; target:Object3D; point:Vector3; localPoint:Vector3 }
const tags = new WeakMap<Object3D,{kind:InteractionKind; handler?:(hit:WorldHit)=>void}>()
export function tagInteractive<T extends Object3D>(object:T,kind:InteractionKind,handler?:(hit:WorldHit)=>void) {
  tags.set(object,{kind,handler})
  return object
}

export function groundProp(object:Object3D,kind:InteractionKind,radius:number,offset=.014) {
  tagInteractive(object,kind)
  for(const side of radius<0?[-1,1]:[0]) {
    const shadow=contactShadow(Math.abs(radius),Math.abs(radius)*.83)
    shadow.position.set(side*.29,offset,0)
    object.add(shadow)
  }
  if(kind==='tree') object.traverse(child=>{
    if(!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return
    const material=child.material
    if(material.userData.rim) return
    material.userData.rim=true
    const compile=material.onBeforeCompile.bind(material)
    const cacheKey=material.customProgramCacheKey()+'-foliage'
    material.customProgramCacheKey=()=>cacheKey
    material.onBeforeCompile=(shader,renderer)=>{
      compile(shader,renderer)
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight += diffuseColor.rgb * vec3(1.,.78,.52)*.32*pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
        #include <opaque_fragment>`)
    }
  })
}

export class WorldInteraction {
  private effects=new Group()
  private ray=new Raycaster()
  private pulses:{hit:WorldHit; age:number; ring:Mesh<RingGeometry,MeshBasicMaterial>; burst?:InstancedMesh; origin:Vector3}[]=[]
  private undo:(()=>void)[]=[]
  constructor(canvas:HTMLCanvasElement,camera:Camera,island:Group,dispatch:(hit:WorldHit)=>void) {
    island.add(this.effects)
    this.ray.layers.enableAll()
    let down:PointerEvent|undefined, hover=0
    const pick=(event:PointerEvent)=>{
      const rect=canvas.getBoundingClientRect()
      this.ray.setFromCamera(new Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera)
      const meshes:Mesh[]=[]
      island.traverseVisible(child=>{if(child instanceof Mesh && child.parent!==this.effects) meshes.push(child)})
      const contact=this.ray.intersectObjects(meshes,false)[0]
      if(!contact) return
      let target=contact.object
      while(!tags.has(target) && target.parent && target.parent!==island) target=target.parent
      const tag=tags.get(target)
      const point=contact.point
      return {kind:tag?.kind??'stone',target:tag?target:contact.object,point,localPoint:island.worldToLocal(point.clone())} satisfies WorldHit
    }
    const dragged=(event:PointerEvent)=>down && Math.hypot(event.clientX-down.clientX,event.clientY-down.clientY)>=6
    canvas.addEventListener('pointerdown',event=>{down=event.isPrimary && !event.button?event:undefined; canvas.style.cursor=''})
    canvas.addEventListener('pointercancel',()=>{down=undefined})
    canvas.addEventListener('pointermove',event=>{
      if(dragged(event)) down=undefined
      if(event.buttons || event.timeStamp-hover<65) return
      hover=event.timeStamp; canvas.style.cursor=pick(event)?'pointer':''
    })
    canvas.addEventListener('pointerup',event=>{
      const click=down?.pointerId===event.pointerId && !dragged(event)
      down=undefined
      if(!click) return
      const hit=pick(event)
      if(!hit) return
      const {kind,target,localPoint}=hit
      const ring=new Mesh(new RingGeometry(.968,1,80),new MeshBasicMaterial({color:kind==='pillar'?0xffb328:0xa8faff,transparent:true,side:DoubleSide,depthWrite:false,blending:AdditiveBlending}))
      ring.position.copy(localPoint); ring.rotation.x=-Math.PI/2; ring.scale.setScalar(.001)
      if(kind==='pillar') ring.material.depthTest=false
      this.effects.add(ring)
      const origin=localPoint.clone()
      let burst:InstancedMesh|undefined
      if(kind==='tree'||kind==='clam') {
        if(kind==='tree') {
          const bounds=new Box3().setFromObject(target)
          bounds.getCenter(origin); origin.y+=(bounds.max.y-origin.y)*.48; island.worldToLocal(origin)
        }
        burst=new InstancedMesh(new OctahedronGeometry(.012),new MeshBasicMaterial({color:kind==='tree'?0xffbec9:0xdeffff}),48)
        burst.frustumCulled=false; this.effects.add(burst)
      }
      this.pulses.push({hit,ring,age:0,burst,origin})
      dispatch(hit); tags.get(target)?.handler?.(hit)
    })
  }
  restore() { for(const reset of this.undo.reverse()) reset(); this.undo.length=0 }
  reset() { this.restore(); this.pulses.length=0; disposeGroup(this.effects) }
  update(dt:number) {
    this.pulses=this.pulses.filter(pulse=>{
      const {hit,ring,burst,origin}=pulse
      const {target,kind}=hit
      const age=pulse.age+=dt, progress=age/1.2
      if(progress>=1){
        ring.removeFromParent(); disposeGroup(ring)
        if(burst){burst.removeFromParent(); disposeGroup(burst)}
        return false
      }
      ring.scale.setScalar(progress*(kind==='pillar'?2.7:.64))
      ring.material.opacity=Math.exp(-2*progress)*(1-progress)
      const angle=target.rotation.z
      if(kind==='tree'||kind==='boat') {
        target.rotation.z+=Math.sin(age*21)*Math.exp(-3*age)*.16
        this.undo.push(()=>{target.rotation.z=angle})
      }
      if(kind!=='stone' && kind!=='water' && kind!=='tree') {
        const seen=new Set()
        target.traverse(child=>{
          if(!(child instanceof Mesh)||seen.has(child.material)) return
          const mat=child.material
          seen.add(mat)
          if(!(mat instanceof MeshStandardMaterial || mat instanceof MeshBasicMaterial)) return
          const color=mat instanceof MeshStandardMaterial?mat.emissive:mat.color
          const old=color.clone(), strength=.6*(1-progress)**2
          color.multiplyScalar(1+strength); color.r+=strength*.42; color.g+=strength*.16
          this.undo.push(()=>color.copy(old))
        })
      }
      if(burst){
        const particle=new Object3D()
        for(let index=0;index<48;index++){
          const phase=index*2.4, spread=(.15+index%8*.068)*age
          particle.position.copy(origin).add(new Vector3(Math.cos(phase)*spread,age*(.42+index%6*.07)-(kind==='tree'?.79:0)*age*age,Math.sin(phase)*spread))
          particle.rotation.set(phase+age*6,phase,age*8); particle.scale.set(1,kind==='tree'?.28:1,1).multiplyScalar(1-progress)
          particle.updateMatrix(); burst.setMatrixAt(index,particle.matrix)
        }
        burst.instanceMatrix.needsUpdate=true
      }
      return true
    })
  }
}
