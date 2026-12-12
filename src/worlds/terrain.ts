import {
  Group,
  Color, DoubleSide, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from 'three'
import { canvas, paintVertices, physical, random, repeating, standard, surface, TAU } from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import { batchStatic, box, contactShadow, meshBatch } from '../engine/geometry'
import type { AudioFeatures } from '../types'

export interface Stream {
  center(z: number): number
  width(z: number): number
}

export const growthGLSL = /* glsl */ `
  float growthEdge(vec2 p) {
    vec2 bay = (p-vec2(0.22,-0.06))*vec2(3.25,2.80);
    return 0.34 + p.x * 0.27 - p.y * 0.22 + 0.24*exp(-dot(bay,bay))
      + sin(p.x*8.2 + p.y*6.1) * 0.043 + sin(p.y*20.0 - p.x*16.2) * 0.020;
  }
`

export const waterSlopesGLSL = /* glsl */ `
  vec2 waterSlopes(vec2 p, float t) {
    vec2 bend = vec2(sin(dot(p, vec2(3.1,4.2)) - t*0.47), cos(dot(p, vec2(-4.5,2.9)) + t*0.36));
    vec2 q = p + 0.086*bend;
    float a = sin(dot(q,vec2(12.2,19.5)) - t*1.8 + bend.x*0.8);
    float b = cos(dot(q,vec2(-16.2,11.7)) + t*1.4 + bend.y*1.3);
    float c = sin(dot(q,vec2(26.0,-21.8)) - t*2.2 + bend.x*bend.y*1.7);
    float detail = 1.0 - smoothstep(0.65, 2.0, length(fwidth(q))*26.0);
    return vec2(0.51,0.86)*a*0.061 + vec2(-0.81,0.58)*b*0.036 + vec2(0.77,-0.64)*c*0.018*detail;
  }
`

const reveal = (growth: number) => Math.min(1.2, Math.max(-0.18, (growth - 0.07) * 4.02 - 0.57))

export function shore(angle: number, radius: number) {
  return radius * (1 + 0.042 * Math.sin(angle * 3 + 0.8) + 0.028 * Math.sin(angle * 5 - 0.22) + 0.019 * Math.cos(angle * 8 + 0.6))
}

export function terrainHeight(x: number, z: number, stream?: Stream) {
  const wet = stream ? Math.abs(x - stream.center(z)) / stream.width(z) : 5
  const bank = Math.min(1, Math.max(0, (wet - 0.50) / 0.66))
  const relief = 0.009 * Math.sin(x * 14 + z * 1.6) * Math.cos(z * 12) + 0.005 * Math.sin(z * 31 + x * 22)
  const ridge = Math.max(0, Math.min(1,(Math.hypot(x,z)-.78)*3.1))
  return 0.035 + bank * (0.081 + ridge * (.032 + .027*Math.sin(9*x+4*z))) + relief * (0.45 + bank * 0.55 + ridge*bank)
}

const mossTexture = (seed: number) => {
  const { el, ctx } = canvas(512)
  const rng = random(seed)
  ctx.fillStyle = '#aaacaa'
  ctx.fillRect(0, 0, el.width, el.height)
  for (let i = 0; i < 38000; i++) {
    const value = Math.floor(88 + rng() * 161)
    ctx.fillStyle = 'rgba(' + value + ',' + value + ',' + value + ',' + (0.23 + rng() * 0.55) + ')'
    const x = rng() * el.width
    const y = rng() * el.height
    ctx.fillRect(x, y, 0.6 + rng() * 3.6, 0.45 + rng() * 2.1)
  }
  return el
}

function clipTerrain(material: MeshStandardMaterial, uniform: { value: number }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrowth = uniform
    shader.vertexShader = 'varying vec2 vSite;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSite = position.xz;',
    )
    shader.fragmentShader = 'varying vec2 vSite; uniform float uGrowth;\n' + growthGLSL + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
        float soilEdge = uGrowth - growthEdge(vSite);
        if (soilEdge < 0.0) discard;
        float fibres = sin(vSite.x*203.0 + sin(vSite.y*85.0))*sin(vSite.y*151.0);
        diffuseColor.rgb *= (0.97 + fibres*0.075);
        diffuseColor.rgb += vec3(0.042,0.088,0.071)*exp(-soilEdge*41.0)*(0.65 + 0.35*fibres);
      `,
    )
  }
}

export class IslandTerrain {
  readonly ground: Mesh
  readonly rim: Mesh
  private readonly growth = { value: 1.2 }

  constructor(
    readonly radius: number,
    readonly stream: Stream | undefined,
    colors: { ground: string; damp: string; rim: string },
    seed: number,
  ) {
    const top = surface(144, 44, (u, v) => {
      const a = TAU * u
      const r = shore(a, radius) * (1 - v * 0.9999)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      return [x, this.height(x, z), z]
    })
    const uv = top.attributes.uv
    const p = top.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 1.51, p.getZ(i) * 1.51)
    const damp = new Color(colors.damp)
    const bankShade = damp.clone().multiplyScalar(0.54).lerp(new Color('#424e3d'), 0.15)
    const green = new Color(colors.ground)
    const tan = new Color('#9e9874')
    const color = new Color()
    const rng = random(seed)
    paintVertices(top, (x, y, z) => {
      const moss = 0.46 + 0.18 * Math.sin(x * 18.0 + Math.sin(z * 14.0)) + 0.14 * Math.cos(z * 12 - x * 7) + rng() * 0.20
      const gravel = rng() > 0.94 ? 0.36 * rng() : 0
      const bank = this.stream ? Math.abs(x - this.stream.center(z)) / this.stream.width(z) : 2
      const wet = Math.max(0, 1 - bank * 0.76)
      return color.copy(damp).lerp(green, moss * Math.min(1, y * 13)).lerp(tan, gravel).lerp(bankShade, wet * 0.78)
        .multiplyScalar(0.75 + rng() * 0.64)
    })
    const image = mossTexture(seed)
    const surfaceMaterial = surfaceDetail(new MeshStandardMaterial({
      vertexColors: true, map: repeating(image), roughness: 0.91,
    }), 'moss', 0.75)
    clipTerrain(surfaceMaterial, this.growth)
    this.ground = new Mesh(top, surfaceMaterial)
    this.ground.receiveShadow = true

    const rimGeo = surface(144, 7, (u, v) => {
      const a = u * TAU
      const r = shore(a, radius)
      const bevel = 1 - (0.064 * (1 - v) ** 3 + 0.019 * Math.sin(v * Math.PI * 2))
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      return [x * bevel, 0.009 + (this.height(x, z) - 0.009) * v, z * bevel]
    })
    const soil = new Color(colors.rim)
    const soilMoss = new Color(colors.ground)
    paintVertices(rimGeo, (x, y, z) => color.copy(soil).lerp(soilMoss, Math.max(0, y - 0.060) * 5.8)
      .multiplyScalar(0.78 + rng() * 0.46 + Math.sin(x * 28 + z * 44) * 0.20))
    const rimMaterial = surfaceDetail(new MeshStandardMaterial({
      color: '#ffffff', vertexColors: true, side: DoubleSide, roughness: 0.84,
    }), 'stone', 0.54)
    clipTerrain(rimMaterial, this.growth)
    this.rim = new Mesh(rimGeo, rimMaterial)
    this.rim.receiveShadow = true
  }

  height(x: number, z: number) {
    return terrainHeight(x, z, this.stream)
  }

  walkHeight(x: number, z: number) {
    return this.ground.visible ? this.height(x, z) * this.ground.scale.y : 0
  }

  update(growth: number) {
    this.growth.value = reveal(growth)
    const rise = 0.24 + 0.76 * Math.min(1, growth / 0.38)
    this.ground.visible = this.rim.visible = growth > 0.11
    this.ground.scale.y = this.rim.scale.y = rise
    return this.growth.value
  }
}

export class StreamWater {
  readonly mesh: Mesh
  private readonly material: ShaderMaterial

  constructor(stream: Stream, radius: number, color: string, lanterns: Vector4[] = []) {
    const lights = Array.from({ length: 4 }, (_, i) => lanterns[i] ?? new Vector4(0, 0, 0, 0))
    this.material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uAudio: { value: 0 }, uGrowth: { value: 1.2 }, uRadius: { value: radius },
        uWater: { value: new Color(color) }, uLights: { value: lights },
      },
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vSite;
        varying vec2 vUv;
        varying vec3 vEye;
        void main() {
          vSite = position.xz;
          vUv = uv;
          vec3 eye = cameraPosition - (modelMatrix * vec4(position,1.0)).xyz;
          vEye = vec3(dot(eye,normalize(modelMatrix[0].xyz)), eye.y, dot(eye,normalize(modelMatrix[2].xyz)));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vSite;
        varying vec2 vUv;
        varying vec3 vEye;
        uniform float uTime, uAudio, uGrowth, uRadius;
        uniform vec3 uWater;
        uniform vec4 uLights[4];
        ${growthGLSL}
        ${waterSlopesGLSL}
        void main() {
          float angle = atan(vSite.y,vSite.x);
          float shore = uRadius*(1.0+0.042*sin(angle*3.0+0.8)+0.028*sin(angle*5.0-0.22)+0.019*cos(angle*8.0+0.6));
          vec2 p = vSite;
          vec2 slope = waterSlopes(p * 1.42, uTime + p.y * 0.25) * (1.0+uAudio*0.39);
          if (length(vSite)>shore-0.004 || uGrowth < growthEdge(vSite)) discard;
          vec3 normal = normalize(vec3(-slope.x,1.0,-slope.y));
          vec3 eye = normalize(vEye);
          float fresnel = 0.035 + 0.86*pow(1.0-clamp(dot(eye,normal),0.0,1.0),4.0);
          float bank = smoothstep(0.39,1.0,abs(vUv.x-0.5)*2.0);
          float depth = 0.60 + 0.17*sin(p.y*8.4 + sin(p.x*7.2)) + 0.09*cos(p.x*19.0-p.y*9.0);
          vec3 water = uWater*(0.67+depth*0.40)*(1.0-bank*0.49);
          float sheen = pow(max(0.0,dot(normal,normalize(eye+vec3(-0.30,0.69,-0.62)))),15.0);
          water += vec3(0.045,0.105,0.159)*fresnel + vec3(0.034,0.091,0.107)*sheen*(0.52+slope.x*2.3);
          for (int i=0;i<4;i++) {
            vec2 d = uLights[i].xy - p;
            vec3 lamp = normalize(vec3(d.x,max(0.03,uLights[i].z),d.y));
            float reflected = pow(max(0.0,dot(normal,normalize(lamp+eye))),22.0);
            float pool = exp(-dot(d*vec2(2.65,2.19),d*vec2(2.65,2.19)));
            water += vec3(0.88,0.38,0.11) * pool * (0.046+reflected*0.63) * uLights[i].w;
          }
          gl_FragColor = vec4(water,0.49+fresnel*0.33-bank*0.14);
        }
      `,
    })
    this.mesh = new Mesh(surface(12, 125, (u, v) => {
      const z = (v * 2 - 1) * radius * 1.08
      return [stream.center(z) + (u * 2 - 1) * stream.width(z) * 0.88, 0.066, z]
    }), this.material)
    this.mesh.renderOrder = 2
  }

  update(elapsed: number, growth: number, audio: AudioFeatures) {
    this.material.uniforms.uTime.value = elapsed
    this.material.uniforms.uGrowth.value = reveal(growth)
    this.material.uniforms.uAudio.value = audio.treble
    this.mesh.visible = growth > 0.12
    this.mesh.scale.y = 0.24 + 0.76 * Math.min(1, growth / 0.38)
  }
}

export function terrainGrasses(terrain: IslandTerrain, count: number, seed: number, palette: string[]) {
  const shape = surface(2, 1, (u, v) => [(u - 0.5) * (1 - 0.95 * v) * 0.66, v * (1 - Math.abs(u - 0.5) * 0.28), v * v * 0.39])
  const leaves = new InstancedMesh(shape, new MeshStandardMaterial({
    color: '#ffffff', roughness: 0.90, side: DoubleSide, emissive: '#284233', emissiveIntensity: 0.29,
  }), count)
  const rng = random(seed)
  const dummy = new Object3D()
  const colors = palette.map((c) => new Color(c))
  let i = 0
  while (i < count) {
    const radius = Math.sqrt(rng()) * terrain.radius
    const angle = rng() * TAU
    const x = radius * Math.cos(angle)
    const z = radius * Math.sin(angle)
    const h = terrain.height(x, z)
    if (h < 0.087 || radius > shore(angle, terrain.radius) * 0.99) continue
    const cluster = 0.48 + 0.37 * Math.sin(x * 26.1) * Math.cos(z * 22.5)
    const blades = 2 + Math.floor(rng() * 5)
    for (let j = 0; j < blades && i < count; j++, i++) {
      const length = (0.026 + rng() * rng() * 0.039) * (0.67 + cluster)
      dummy.position.set(x + (rng() - 0.5) * 0.037, h - 0.005, z + (rng() - 0.5) * 0.037)
      dummy.rotation.set(0, rng() * TAU, 0)
      dummy.scale.set(length * 0.35, length, length)
      dummy.updateMatrix()
      leaves.setMatrixAt(i, dummy.matrix)
      leaves.setColorAt(i, colors[Math.floor(rng() * colors.length)])
    }
  }
  leaves.receiveShadow = true
  return leaves
}

export function terrainPebbles(terrain: IslandTerrain, count: number, seed: number, bankPebbles = 0) {
  const pebble = new IcosahedronGeometry(1, 0)
  const stones = new InstancedMesh(pebble, standard('#e1e2d7', 0.72, 0.08), count)
  const rng = random(seed)
  const dummy = new Object3D()
  const color = new Color()
  for (let i = 0; i < count; i++) {
    const angle = rng() * TAU
    const radius = shore(angle, terrain.radius) * Math.sqrt(rng()) * 0.98
    let x = radius * Math.cos(angle)
    let z = radius * Math.sin(angle)
    const atBank = i < bankPebbles && terrain.stream
    if (atBank) {
      z = (rng() * 2 - 1) * terrain.radius * 0.82
      x = atBank.center(z) + (i % 2 ? 1 : -1) * atBank.width(z) * (0.59 + rng() * 0.49)
    }
    const size = 0.008 + rng() * rng() * (atBank ? 0.019 : 0.030)
    dummy.position.set(x, terrain.height(x, z), z)
    dummy.rotation.set(rng() * 0.5, rng() * TAU, rng() * 0.28)
    dummy.scale.set(size * 1.68, size * (0.36 + rng() * 0.32), size)
    dummy.updateMatrix()
    stones.setMatrixAt(i, dummy.matrix)
    color.setHSL((atBank ? 0.32 : 0.47) + 0.12 * rng(), 0.08 + rng() * 0.19, 0.13 + rng() * 0.35)
    stones.setColorAt(i, color)
  }
  stones.receiveShadow = true
  return stones
}

export function placedRock(color: string, scale: Vector3, seed: number, cap?: string) {
  const rng = random(seed)
  const tone = new Color(color)
  const top = cap ? new Color(cap) : null
  const rock = new Mesh(paintVertices(new IcosahedronGeometry(1, 1), (x, y, z) => {
    const face = tone.clone().multiplyScalar(0.59 + rng() * 0.56)
    return top ? face.lerp(top, Math.min(0.88, Math.max(0, (y - 0.19 + Math.sin(x * 6 + z * 5) * 0.18) * 1.46))) : face
  }),
    surfaceDetail(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.79, metalness: 0.05 }), 'stone', 0.67))
  rock.scale.copy(scale)
  rock.castShadow = rock.receiveShadow = true
  return rock
}

export function lotusCluster() {
  const group=new Group(), pad=physical('#248269',.28,.04,.6)
  const petals=[physical('#ee689f',.38,.02,.38),physical('#ffb4ce',.32,.02,.42),physical('#fff2de',.25,.02,.39)]
  const heart=standard('#ffd264')
  for(let flower=0;flower<5;flower++) {
    const angle=flower*2.4, radius=flower?.095:0
    const xpos=Math.sin(angle)*radius,zpos=Math.cos(angle)*radius
    const leaf=new Mesh(surface(22,4,(u,v)=>[Math.sin(u*6)*.068*v,.006*v*v+.002*Math.sin(u*20)*v,Math.cos(u*6)*.063*v]),pad)
    pad.side=DoubleSide;leaf.position.set(xpos,.002+flower*.001,zpos);leaf.rotation.y=angle;group.add(leaf)
    if(flower>2) continue
    for(let layer=0;layer<3;layer++) for(let index=0;index<8;index++) {
      const petal=new Mesh(new SphereGeometry(1,8,5),petals[layer])
      const turn=index*TAU/8+layer*.37, spread=.024-layer*.006
      petal.position.set(xpos+spread*Math.sin(turn),.029+layer*.007,zpos+spread*Math.cos(turn))
      petal.scale.set(.014,.033-layer*.004,.006);petal.rotation.set(1.14-layer*.34,turn,0,'YXZ');group.add(petal)
    }
    const bud=new Mesh(new SphereGeometry(.012,8,6),heart);bud.position.set(xpos,.052,zpos);group.add(bud)
  }
  return batchStatic(group)
}

function crag(stone:string,moss:string,seed:number) {
  const rock=new IcosahedronGeometry(1,1), positions=rock.attributes.position
  for(let index=0;index<positions.count;index++) {
    const xpos=positions.getX(index), height=positions.getY(index), zpos=positions.getZ(index)
    const fracture=1+.14*Math.sin(xpos*7+zpos*9+seed)+.07*Math.cos(height*13+seed)
    positions.setXYZ(index,xpos*fracture+.24*height,Math.min(.67,height*fracture),zpos*fracture)
  }
  rock.computeVertexNormals()
  return paintVertices(rock,(xpos,height,zpos)=>new Color(stone)
    .lerp(new Color(moss),Math.max(0,Math.min(1,(height-.29+.18*Math.sin(seed+xpos*5+zpos*6))*3)))
    .multiplyScalar(.74+.42*height+.14*Math.sin(seed+xpos*12+zpos*4)))
}

export function createOuterShoreline(theme:{stone:string;moss:string;lotus:boolean;sparse:boolean}) {
  const group=new Group(), rng=random(9381), rocks=[], leaves=[]
  const blooms=theme.lotus?lotusCluster():undefined
  for(let index=0;index<(theme.sparse?8:34);index++) {
    const angle=index*2.4, radius=(theme.sparse?2.4:1.14)+rng()**3*2.9
    const xpos=Math.cos(angle)*radius,zpos=Math.sin(angle)*radius
    const size=(.072+rng()*.16)*(zpos>.5?.67:1.18)
    for(let layer=0;layer<5;layer++) {
      const span=size*(1-layer*.134)
      rocks.push(crag(theme.stone,theme.moss,index+layer).scale(span*1.24,span*.83,span)
        .rotateY(angle+layer).translate(xpos+size*.65*Math.sin(layer*2),size*(.18+layer*.12),zpos+size*.49*Math.cos(layer*3)))
    }
    if(blooms) {
      for(let leaf=0;leaf<26;leaf++) {
        const turn=leaf*2.4
        leaves.push(new IcosahedronGeometry(1,0).scale(.013,.019+rng()*.056,.012).rotateZ(.2+rng()).rotateY(turn)
          .translate(xpos+size*.4*Math.cos(turn),size*.87,zpos+size*.4*Math.sin(turn)))
      }
      if(index%2===0) {
        const cluster=blooms.clone()
        cluster.position.set(xpos+.24,.002,zpos+.16); cluster.rotation.y=angle; cluster.scale.setScalar(.5+rng()*.55)
        group.add(cluster)
      }
    }
  }
  group.add(meshBatch(rocks,surfaceDetail(new MeshStandardMaterial({vertexColors:true,flatShading:true}),'stone',.78)))
  if(leaves.length) group.add(meshBatch(leaves,standard(theme.moss)))
  return batchStatic(group)
}

export function cliffLedges(terrain:IslandTerrain,seed:number,stone:string,moss:string) {
  const rng=random(seed),group=new Group(),pieces=[]
  const material=surfaceDetail(standard(stone,.83),'stone',.72)
  for(let index=0;index<42;index++) {
    const angle=index*TAU/42, radius=shore(angle,terrain.radius)*(.91+rng()*.056)
    const xpos=radius*Math.cos(angle),zpos=radius*Math.sin(angle)
    if(terrain.stream && Math.abs(xpos-terrain.stream.center(zpos))<terrain.stream.width(zpos)+.085) continue
    const height=terrain.height(xpos,zpos)
    for(let layer=0;layer<3;layer++) {
      const size=.13+rng()*.08-layer*.023
      pieces.push(crag(stone,layer===2?moss:stone,index+layer)
        .scale(size,.049+rng()*.076,size*.72).rotateY(-angle+1.57+rng()*.39).translate(xpos,height-.109+layer*.048,zpos))
    }
    const shade=contactShadow(.16,.13);shade.position.set(xpos,height+.003,zpos);group.add(shade)
  }
  if(pieces.length) group.add(meshBatch(pieces,surfaceDetail(new MeshStandardMaterial({vertexColors:true,flatShading:true}),'stone',.67)))
  const steps=new Group()
  for(let index=0;index<8;index++) {
    const zpos=terrain.radius*(.77-index*.071),xpos=.29+.047*Math.sin(index*.47)
    if(terrain.stream && Math.abs(xpos-terrain.stream.center(zpos))<terrain.stream.width(zpos)+.08) continue
    const slab=box(.185+rng()*.023,.046+index*.007,terrain.radius*.079,material,xpos,.108+index*.004,zpos)
    slab.rotation.y=rng()*.12-.06;steps.add(slab)
  }
  group.add(batchStatic(steps));return group
}

export function riverPebbles(terrain: IslandTerrain, stream: Stream, count: number) {
  const material = surfaceDetail(physical('#ffffff', 0.49, 0.08, 0.52), 'stone', 0.37)
  const bed = new InstancedMesh(new SphereGeometry(1, 9, 6), material, count)
  const rng = random(1725)
  const pebble = new Object3D()
  const colors = ['#555750', '#697174', '#777774', '#68746a', '#899187'].map((tone) => new Color(tone))
  for (let i = 0; i < count; i++) {
    const z = (rng() * 2 - 1) * terrain.radius * 0.84
    const bank = (i % 2 ? 1 : -1) * (0.12 + rng() ** 0.60 * 0.65)
    const x = stream.center(z) + stream.width(z) * bank
    const size = 0.006 + rng() ** 1.5 * 0.020
    pebble.position.set(x, terrain.height(x, z) + size * 0.09, z)
    pebble.rotation.y = rng() * TAU
    pebble.scale.set(size * 1.36, size * (0.33 + rng() * 0.23), size * (0.59 + rng() * 0.48))
    pebble.updateMatrix()
    bed.setMatrixAt(i, pebble.matrix)
    bed.setColorAt(i, colors[i % colors.length])
  }
  bed.receiveShadow = true
  return bed
}
