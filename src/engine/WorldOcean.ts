import { BoxGeometry, CircleGeometry, Color, ConeGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry, Vector3 } from 'three'
import type { WorldDefinition } from '../types'
import { createOuterShoreline, waterSlopesGLSL } from '../worlds/terrain'
import { coralReef } from '../worlds/voxel'
import { ATMOSPHERE_LAYER, mirrorVertex, PlanarMirror } from './PlanarMirror'
import { disposeGroup, meshBatch, paintVertices, random, surface, TAU } from './geometry'
import { tagInteractive } from './WorldInteraction'

const oceanShader = {
  name: 'Horizon', vertexShader: mirrorVertex,
  uniforms: {
    tDiffuse: {value:null}, textureMatrix:{value:null}, color:{value:null},
    lake:{value:new Color()}, horizon:{value:new Color()}, sun:{value:new Color()},
    clock:{value:0}, biome:{value:0}, impulses:{value:Array.from({length:4},()=>new Vector3(0,0,-20))},
  },
  fragmentShader: `
    varying vec4 vReflection;
    varying vec3 vWorld;
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform vec3 lake,horizon,sun,impulses[4];
    uniform float clock,biome;
    ${waterSlopesGLSL}
    float hash(vec2 cell){return fract(sin(dot(cell,vec2(41.3,73.1)))*4173.51);}
    void main(){
      vec2 site=(vUv-.5)*vec2(190.,-190.);
      vec3 eye=normalize(cameraPosition-vWorld);
      float radius=length(site), dist=length(cameraPosition-vWorld);
      vec2 slope=waterSlopes(site,clock)+.32*waterSlopes(site*3.7,clock*1.44);
      float rings=0.;
      for(int index=0;index<4;index++){
        vec2 delta=site-impulses[index].xy;
        float age=clock-impulses[index].z, wave=length(delta)-age*.67;
        float crest=sin(78.*wave)*exp(-90.*wave*wave-1.65*age);
        slope+=delta/max(length(delta),.001)*crest*.31;
        rings+=max(0.,crest);
      }
      if(biome==1.){
        vec2 tile=site*3.2;
        float seed=hash(floor(tile)), age=fract(clock*.73+seed);
        float wave=length(fract(tile)-.25-.5*vec2(seed,fract(seed*12.)))-age*.27;
        rings+=exp(-wave*wave*1200.)*(1.-age)*.45;
      }
      vec3 normalDir=normalize(vec3(slope.x,1.,slope.y));
      float fresnel=pow(1.-clamp(dot(normalDir,eye),0.,1.),3.);
      vec2 coord=vReflection.xy/max(.001,vReflection.w)+slope*.063;
      vec3 reflection=texture2D(tDiffuse,clamp(coord,.002,.998)).rgb;
      float lane=dot(normalize(eye.xz+vec2(.0001)),normalize(vec2(-.34,1.)));
      float sparkle=pow(max(0.,dot(normalDir,normalize(eye+normalize(vec3(.34,.31,-1.))))),170.);
      float glitter=pow(max(0.,lane),36.)*pow(max(0.,slope.y*6.+.22),4.);
      vec3 water=mix(lake,mix(horizon,reflection,.81),.31+.52*fresnel);
      water+=vec3(.046,.073,.09)*(.48+.52*sin(site.y*2.+slope.x*5.+sin(site.x*2.+clock*.18)));
      water+=sun*(sparkle*2.2+.24*glitter+.23*rings);
      vec2 warped=site+.052*slope;
      float filaments=abs(sin(warped.x*8.+sin(warped.y*6.+clock*.32))+cos(warped.y*9.+sin(warped.x*5.-clock*.27)));
      if(biome==2.) {
        water=lake*.75+reflection*.052+vec3(.014,.32,.49)*(.039+.17*exp(-filaments*11.)+rings)*exp(-radius*.47);
        water+=horizon*.65*smoothstep(1.5,7.,radius)*(.87+.13*sin(site.x*2.+clock*.23));
      }
      if(biome==3.) water=vec3(.021,.012,.024)+reflection*.09+vec3(1.8,.16,.012)*(exp(-filaments*28.)+.14*exp(-filaments*5.)+rings)*(.58+.34*sin(site.y*4.+clock));
      water*=.55+.45*smoothstep(1.,1.65,radius);
      gl_FragColor=vec4(mix(water,horizon,smoothstep(3.,32.,dist)),1.);
    }`,
}

export class WorldOcean {
  readonly worldExtension = new Group()
  private readonly surface = new PlanarMirror(new CircleGeometry(95,128), {
    textureWidth:768, textureHeight:448, clipBias:.001, shader:oceanShader,
  }, 2)
  private readonly scenery = new Group()
  private readonly horizon = new Color()
  private readonly dummy = new Object3D()
  private readonly motes = new InstancedMesh(new SphereGeometry(1,6,4),new MeshBasicMaterial(),160)
  private readonly lanterns = new InstancedMesh(new SphereGeometry(1,8,6),new MeshBasicMaterial(),36)
  private ripple = 0

  constructor() {
    this.worldExtension.name = 'worldExtension'
    this.surface.rotation.x = -Math.PI/2
    this.surface.layers.set(ATMOSPHERE_LAYER)
    this.motes.frustumCulled = false
    this.motes.raycast = () => {}
    this.motes.layers.set(ATMOSPHERE_LAYER)
    this.lanterns.frustumCulled=false
    this.worldExtension.add(tagInteractive(this.surface,'water'),this.scenery,this.motes,tagInteractive(this.lanterns,'lantern'))
  }

  configure(world: WorldDefinition) {
    disposeGroup(this.scenery)
    const {sky,track,blueprint} = world
    const mode = blueprint?.version === 2 ? blueprint.terrain.mode : undefined
    const abyss = world.musicProfile?.style === 'dragon'
    const lava = mode === 'volcanic' || world.cover?.style === 'inferno'
    const city = world.cover?.style === 'cyber-city'
    const train = track.id === 'sea-train'
    const uniforms = this.surface.material.uniforms
    uniforms.biome.value = lava ? 3 : abyss ? 2 : track.id === 'jiangnan' ? 1 : 0
    uniforms.lake.value.set(blueprint?.palette.water ?? (track.id === 'sakura' ? '#164057' : track.id === 'jiangnan' ? '#14544f' : sky.lake))
    uniforms.sun.value.set(sky.moon)
    this.horizon.set(track.id==='sakura'?'#6995ab':sky.horizon)
    for (const impulse of uniforms.impulses.value) impulse.z = -20
    this.surface.position.y = train ? .056 : abyss ? .039 : .046
    this.motes.material.color.set(lava ? '#ff6319' : abyss ? '#68eeff' : track.accent).multiplyScalar(1.8)
    this.lanterns.visible=!lava
    this.lanterns.material.color.set(city?track.accent:'#ffb963').multiplyScalar(2.6)
    const rng = random(blueprint?.seed ?? 417)
    const coast = createOuterShoreline({stone:blueprint?.palette.rim ?? (abyss?'#123657':'#605e61'),
      moss:mode==='snow-island'?'#eaf5ff':lava?'#382633':abyss?'#166789':city?'#293148':'#588150',
      lotus: !lava && !abyss && !city && !train && mode!=='snow-island', sparse:train || mode==='mirror-sea'})
    coast.position.y = this.surface.position.y
    this.scenery.add(coast)
    const outcrops=[]
    if (abyss) for (let index=0;index<21;index++) {
      const reef=coralReef(371+index), angle=index*2.4, radius=1.38+rng()*1.62
      reef.position.set(Math.sin(angle)*radius,.04,Math.cos(angle)*radius)
      reef.scale.setScalar(.65+rng()*1.2)
      for(let ledge=0;ledge<3;ledge++) {
        const span=reef.scale.x*(.27-ledge*.043)
        outcrops.push(new IcosahedronGeometry(1,1).scale(span,.087,span*.76).rotateY(angle+ledge*.33)
          .translate(reef.position.x,.009+ledge*.027,reef.position.z))
      }
      reef.position.y=.118
      this.scenery.add(reef)
    }
    if(outcrops.length) this.scenery.add(meshBatch(outcrops,new MeshBasicMaterial({color:'#0b3048'}),false))
    for (let layer=0;layer<3;layer++) {
      const shapes=[]
      for (let index=0;index<36;index++) {
        const angle=(index+rng())*TAU/36, radius=(abyss?6:10)+layer*7+rng()*4
        const xpos=Math.sin(angle)*radius, zpos=Math.cos(angle)*radius, height=.8+rng()**2*(3+layer)
        if (city || (abyss && index%2===0)) {
          shapes.push(new BoxGeometry(.76,height,.76).translate(xpos,height/2,zpos))
          if(abyss) for (let tier=0;tier<4;tier++) {
            const span=1.04-tier*.13
            shapes.push(surface(36,6,(around,out)=>{
              const turn=around*TAU, scale=span*out/Math.max(Math.abs(Math.sin(turn)),Math.abs(Math.cos(turn)))
              return [xpos+Math.cos(turn)*scale,height-tier*.53+.61*(1-out)**2+.19*out**4*Math.sin(2*turn)**6,zpos+Math.sin(turn)*scale]
            }))
          }
          shapes.push(new ConeGeometry(.12,.92,6).translate(xpos,height+.54,zpos))
        } else shapes.push(new IcosahedronGeometry(1,1).scale(1.8+rng()*2,height,1.6).rotateY(angle).translate(xpos,-.24,zpos))
      }
      const tint=new Color(sky.mountain).lerp(this.horizon,.29+layer*.24)
      const ridge=meshBatch(shapes.map(shape=>shape.index?shape.toNonIndexed():shape),new MeshBasicMaterial({vertexColors:true,side:DoubleSide}),false)
      paintVertices(ridge.geometry,(_,height)=>tint.clone().lerp(this.horizon,.72*Math.exp(-Math.max(0,height)*1.28)))
      ridge.raycast=()=>{}
      this.scenery.add(ridge)
    }
  }

  disturb(point:Vector3) {
    const uniforms=this.surface.material.uniforms
    uniforms.impulses.value[this.ripple++%4].set(point.x,point.z,uniforms.clock.value)
  }

  update(time:number,growth:number,tint:Color,weight:number) {
    const uniforms=this.surface.material.uniforms
    uniforms.clock.value=time
    uniforms.horizon.value.copy(this.horizon).lerp(tint,weight)
    this.scenery.children.forEach(child=>child.userData.animate?.(time))
    if(this.lanterns.visible) {
      for(let index=0;index<this.lanterns.count;index++) {
        const angle=index*2.4+time*.009, radius=3.9+index%7*.56
        this.dummy.position.set(Math.cos(angle)*radius,.43+.34*Math.sin(index*34+time*.31),Math.sin(angle)*radius)
        this.dummy.rotation.set(0,angle,0)
        this.dummy.scale.set(.022,.036,.022).multiplyScalar(growth*(1+.15*Math.sin(time+index)))
        this.dummy.updateMatrix();this.lanterns.setMatrixAt(index,this.dummy.matrix)
      }
      this.lanterns.boundingSphere=null
      this.lanterns.instanceMatrix.needsUpdate=true
    }
    for(let index=0;index<this.motes.count;index++) {
      const phase=(time*.079+index*.618)%1, angle=index*2.4+time*.028, radius=1.3+index%39*.097
      this.dummy.position.set(Math.cos(angle)*radius,.052+phase**2*1.9,Math.sin(angle)*radius)
      this.dummy.scale.setScalar(.008*growth*Math.sin(phase*Math.PI))
      if(uniforms.biome.value===0) this.dummy.scale.y*=.31
      this.dummy.rotation.set(phase*4,angle,phase*7)
      this.dummy.updateMatrix(); this.motes.setMatrixAt(index,this.dummy.matrix)
    }
    this.motes.instanceMatrix.needsUpdate=true
  }
}
