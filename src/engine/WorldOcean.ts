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
    float valueNoise(vec2 p){
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    float causticNet(vec2 p, float t){
      vec2 a=p*3.6+vec2(t*.18,-t*.13);
      vec2 b=p*4.9+vec2(-t*.15,t*.21);
      float c1=abs(sin(a.x+sin(a.y*1.3+t*.4))+cos(a.y+cos(a.x*1.2-t*.35)));
      float c2=abs(sin(b.y-sin(b.x*1.1-t*.3))+cos(b.x+sin(b.y*1.4+t*.25)));
      return pow(clamp(1.-min(c1,c2)*.55,0.,1.),4.5);
    }
    void main(){
      vec2 site=(vUv-.5)*vec2(190.,-190.);
      vec3 eye=normalize(cameraPosition-vWorld);
      float radius=length(site), dist=length(cameraPosition-vWorld);
      float angle=atan(site.y,site.x);
      // Organic island contour matching IslandTerrain shore().
      float shoreR=1.18*(1.+.042*sin(angle*3.+.8)+.028*sin(angle*5.-.22)+.019*cos(angle*8.+.6));
      float shoreDist=max(0.,radius-shoreR);

      // Multi-scale organic water normals, calmed near horizon to prevent specular shimmer.
      float farCalm=1./(1.+dist*.045);
      vec2 slope=(waterSlopes(site*.62,clock*.86)+.52*waterSlopes(site*1.85,clock*1.12))*farCalm;

      // Interactive click ripples.
      float rings=0.;
      for(int index=0;index<4;index++){
        vec2 delta=site-impulses[index].xy;
        float dLen=length(delta);
        float age=clock-impulses[index].z, wave=dLen-age*.67;
        float crest=sin(62.*wave)*exp(-75.*wave*wave-1.55*age);
        slope+=delta/max(dLen,.001)*crest*.24;
        rings+=max(0.,crest);
      }
      // Jiangnan gentle raindrop rings.
      if(biome==1.){
        for(int layer=0;layer<2;layer++){
          vec2 tile=site*(layer==0?2.6:4.1)+float(layer)*17.3;
          float seed=hash(floor(tile)), age=fract(clock*(layer==0?.62:.84)+seed);
          vec2 off=fract(tile)-.22-.56*vec2(seed,fract(seed*13.7));
          float r=length(off), wave=r-age*.30;
          float ring=exp(-wave*wave*950.)*(1.-age)*(1.-age)*smoothstep(.02,.12,age);
          slope+=off/max(r,.001)*ring*.16;
          rings+=ring*.42;
        }
      }

      vec3 normalDir=normalize(vec3(-slope.x,1.,-slope.y));
      float ndotv=clamp(dot(normalDir,eye),0.,1.);
      // Physical Schlick Fresnel (F0 = 0.02 for clear water).
      float fresnel=0.02+0.98*pow(1.-ndotv,5.);
      // Subtle planar reflection with crisp, non-smeary ripple refraction.
      vec2 reflOffset=slope*(.024+0.014*smoothstep(0.,4.,shoreDist))/(1.+dist*.04);
      vec2 coord=vReflection.xy/max(.001,vReflection.w)+reflOffset;
      vec3 reflection=texture2D(tDiffuse,clamp(coord,.003,.997)).rgb;

      // Beer-Lambert depth absorption: luminous translucent shallows -> deep mirror lake.
      float depthFactor=1.-exp(-shoreDist*1.35);
      vec3 shallowColor=lake*vec3(1.25,1.52,1.42)+vec3(.02,.07,.08);
      vec3 deepColor=lake*vec3(.34,.48,.62);
      vec3 body=mix(shallowColor,deepColor,depthFactor);
      // Subtle seabed caustics visible only in the clear shallows near shore.
      float shallowCaustic=causticNet(site+slope*.25,clock)*(1.-depthFactor)*smoothstep(0.,.18,shoreDist);
      body+=shallowColor*shallowCaustic*.48;

      // Soft contact darkening right at the rock waterline + delicate lapping foam edge.
      float contactAO=.74+.26*smoothstep(0.,.34,shoreDist);
      float foamNoise=valueNoise(site*7.5+vec2(clock*.18,-clock*.14))*0.65+valueNoise(site*17.0-clock*.24)*0.35;
      float lapWave=.035+.025*sin(clock*1.5-shoreDist*28.+angle*5.);
      float shoreFoam=smoothstep(lapWave+.09,lapWave,shoreDist)*smoothstep(.38,.78,foamNoise)*smoothstep(0.,.02,shoreDist);

      // Combine refracted water body and Fresnel sky/scene reflection.
      vec3 envRefl=mix(reflection,horizon*.72+lake*.28,.16+.18*smoothstep(2.,18.,dist));
      vec3 water=mix(body*contactAO,envRefl,clamp(.14+.82*fresnel,0.,0.95));
      // Add subtle sunlit/moonlit dual-lobe specular + micro-glitter path.
      vec3 sunDir=normalize(vec3(.34,.32,-1.));
      vec3 halfVec=normalize(eye+sunDir);
      float ndoth=max(0.,dot(normalDir,halfVec));
      float specBroad=pow(ndoth,34.)*.22;
      float specCrisp=pow(ndoth,240.)*1.65;
      float lane=pow(max(0.,dot(normalize(eye.xz+vec2(.0001)),normalize(vec2(-.34,1.)))),28.);
      float microGlint=lane*pow(max(0.,dot(normalize(vec3(-slope.x*2.4,1.,-slope.y*2.4)),halfVec)),75.)*.55;
      water+=sun*(specBroad+specCrisp+microGlint+.22*rings);
      water=mix(water,mix(horizon,vec3(.92,.95,.98),.55),shoreFoam*.34);

      // Biome 2: Dragon Palace abyssal luminous currents & seabed caustics.
      vec2 warped=site+.06*slope;
      float filaments=abs(sin(warped.x*7.2+sin(warped.y*5.4+clock*.28))+cos(warped.y*8.1+sin(warped.x*4.7-clock*.24)));
      if(biome==2.) {
        float cNet=causticNet(site*.85,clock*.75);
        vec3 abyssBody=lake*.55+vec3(.01,.18,.31)*(.12+.55*cNet+.22*exp(-filaments*10.)+rings)*exp(-shoreDist*.26);
        vec3 abyssRefl=mix(reflection*.42,horizon*.55,.45);
        water=mix(abyssBody*contactAO,abyssRefl,.12+.48*fresnel);
        water+=sun*(specCrisp*.55+.16*rings);
        water+=horizon*.48*smoothstep(2.2,9.5,radius)*(.88+.12*sin(site.x*1.6+clock*.19));
      }
      // Biome 3: Volcanic glowing magma fissures beneath dark cooled basalt crust.
      if(biome==3.) {
        float crust=smoothstep(.15,.72,valueNoise(warped*3.5+clock*.05));
        float crack=exp(-filaments*24.)+.18*exp(-filaments*5.5);
        water=vec3(.018,.011,.02)+reflection*.08*crust+vec3(1.9,.22,.02)*(crack+rings*.6)*(.62+.38*sin(site.y*3.2+clock*.9));
      }

      // Smooth exponential atmospheric mist into the distant horizon + anti-banding dither.
      float fog=1.-exp(-max(0.,dist-3.8)*.048);
      vec3 finalColor=mix(water,horizon,clamp(fog,0.,1.));
      finalColor+=(hash(gl_FragCoord.xy)-.5)*.0022;
      gl_FragColor=vec4(max(vec3(0.),finalColor),1.);
    }`,
}

export class WorldOcean {
  readonly worldExtension = new Group()
  private readonly surface = new PlanarMirror(new CircleGeometry(95,128), {
    textureWidth:1024, textureHeight:640, clipBias:.001, shader:oceanShader,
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
      biome:mode==='snow-island'?'snow':lava?'lava':abyss?'abyss':'garden',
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
