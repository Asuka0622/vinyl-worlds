import {
  Group,
  Color, DoubleSide, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from 'three'
import { canvas, paintVertices, physical, random, repeating, standard, surface, TAU } from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import { batchStatic, beveledBox, contactShadow, meshBatch, smooth } from '../engine/geometry'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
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
  vec2 waveDeriv(vec2 p, vec2 dir, float freq, float speed, float t, float amp) {
    float ph = dot(p, dir) * freq - t * speed;
    float s = sin(ph);
    float c = cos(ph);
    // Sharper crests, broader troughs (trochoidal approximation).
    float d = c * (1.0 + 0.35 * s);
    return dir * (d * amp);
  }
  vec2 waterSlopes(vec2 p, float t) {
    float fw = length(fwidth(p));
    float midFade = 1.0 - smoothstep(0.08, 0.45, fw);
    float fineFade = 1.0 - smoothstep(0.02, 0.16, fw);
    // Gentle domain warp breaks up long-range periodicity.
    vec2 w = vec2(
      sin(dot(p, vec2(1.73, 2.41)) - t * 0.31) + 0.5 * cos(dot(p, vec2(-2.87, 1.19)) + t * 0.23),
      cos(dot(p, vec2(-2.11, 1.97)) + t * 0.27) + 0.5 * sin(dot(p, vec2(1.37, -2.63)) - t * 0.19)
    );
    vec2 q = p + 0.095 * w;
    vec2 s = vec2(0.0);
    // Primary long swells (5 non-aligned directions).
    s += waveDeriv(q, normalize(vec2( 0.86,  0.51)),  5.2, 0.92, t, 0.024);
    s += waveDeriv(q, normalize(vec2(-0.63,  0.78)),  7.6, 1.14, t, 0.019);
    s += waveDeriv(q, normalize(vec2( 0.29, -0.96)), 10.4, 1.38, t, 0.014) * midFade;
    // Mid wind ripples.
    s += waveDeriv(q, normalize(vec2(-0.92, -0.39)), 16.8, 1.85, t, 0.011) * midFade;
    s += waveDeriv(q, normalize(vec2( 0.54,  0.84)), 23.5, 2.24, t, 0.008) * fineFade;
    // Capillary micro-ripples for crisp glittering highlights.
    s += waveDeriv(p + 0.04 * w, normalize(vec2(-0.41, 0.91)), 39.0, 2.9, t, 0.0055) * fineFade;
    s += waveDeriv(p - 0.03 * w, normalize(vec2( 0.95,-0.31)), 54.0, 3.4, t, 0.0038) * fineFade;
    return s;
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
          vec2 flow = p * 1.55 + vec2(0.0, -uTime * 0.09);
          vec2 slope = waterSlopes(flow, uTime * 1.08) * (1.15 + uAudio * 0.35);
          if (length(vSite)>shore-0.004 || uGrowth < growthEdge(vSite)) discard;
          vec3 normal = normalize(vec3(-slope.x * 1.35, 1.0, -slope.y * 1.35));
          vec3 eye = normalize(vEye);
          float ndotv = clamp(dot(eye, normal), 0.0, 1.0);
          float fresnel = 0.03 + 0.92 * pow(1.0 - ndotv, 5.0);
          float bank = smoothstep(0.45, 1.0, abs(vUv.x - 0.5) * 2.0);
          float caustic = 0.5 + 0.5 * sin(flow.x * 22.0 + sin(flow.y * 19.0 + uTime * 1.3))
                                    * cos(flow.y * 24.0 - sin(flow.x * 17.0 - uTime * 1.1));
          caustic = pow(caustic, 3.0) * (1.0 - bank * 0.6);
          vec3 shallowTint = uWater * vec3(1.18, 1.28, 1.14);
          vec3 deepTint = uWater * vec3(0.42, 0.55, 0.66);
          vec3 water = mix(deepTint, shallowTint, bank * 0.68 + 0.22);
          water += shallowTint * caustic * 0.28;
          vec3 skyRefl = mix(uWater * 0.7 + vec3(0.08, 0.14, 0.20), vec3(0.36, 0.42, 0.52), fresnel);
          water = mix(water, skyRefl, 0.18 + 0.62 * fresnel);
          vec3 keyDir = normalize(vec3(-0.34, 0.72, -0.60));
          float specBroad = pow(max(0.0, dot(normal, normalize(eye + keyDir))), 24.0);
          float specSharp = pow(max(0.0, dot(normal, normalize(eye + keyDir))), 180.0);
          water += vec3(0.14, 0.22, 0.28) * specBroad * 0.42 + vec3(0.85, 0.88, 0.94) * specSharp * 0.55;
          for (int i=0;i<4;i++) {
            vec2 d = uLights[i].xy - p;
            vec3 lamp = normalize(vec3(d.x, max(0.035, uLights[i].z), d.y));
            float reflected = pow(max(0.0, dot(normal, normalize(lamp + eye))), 38.0);
            float pool = exp(-dot(d * vec2(2.75, 2.25), d * vec2(2.75, 2.25)));
            water += vec3(0.95, 0.46, 0.16) * pool * (0.06 + reflected * 0.85) * uLights[i].w;
          }
          gl_FragColor = vec4(water, 0.52 + fresnel * 0.36 - bank * 0.18);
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
  const pebble = new SphereGeometry(1, 8, 6)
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
    color.setHSL((atBank ? 0.32 : 0.47) + 0.12 * rng(), 0.08 + rng() * 0.19, 0.045 + rng() * 0.13)
    stones.setColorAt(i, color)
  }
  stones.receiveShadow = true
  return stones
}

const geology = new ImprovedNoise()
type Biome = 'garden' | 'lava' | 'abyss' | 'snow'

export function stoneMaterial(biome: Biome = 'garden', waterline = .06) {
  const material = surfaceDetail(new MeshStandardMaterial({ vertexColors: true, flatShading: false,
    roughness: biome === 'lava' ? .47 : .87, metalness: biome === 'lava' ? .26 : .06 }), 'stone', .91)
  material.onBeforeCompile = shader => {
    shader.uniforms.waterline = { value: waterline }
    shader.vertexShader = 'varying float rockHeight;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrockHeight=position.y;')
    shader.fragmentShader = 'varying float rockHeight; uniform float waterline;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float dry=smoothstep(waterline-.015,waterline+.035,rockHeight);
        roughnessFactor=mix(.19,roughnessFactor,dry);
        diffuseColor.rgb=mix(vec3(.011,.017,.021),diffuseColor.rgb,.13+.87*dry);`)
    if (biome === 'lava') shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.19,.028,.004)*(1.-dry)*(.55-.42*normal.y);')
  }
  material.customProgramCacheKey = () => 'strata-' + biome
  return material
}

export function sculptedRock(seed: number, biome: Biome = 'garden', tint = '#414c50') {
  const rock = new SphereGeometry(1, 24, 18), points = rock.attributes.position
  const fissures = new Float32Array(points.count), offset = seed * 3.713
  for (let index = 0; index < points.count; index++) {
    const xpos = points.getX(index), height = points.getY(index), zpos = points.getZ(index)
    const fold = geology.noise(xpos + offset, height * 1.4, zpos + .42)
    const bed = height + .085 * fold + .067 * xpos
    let ridge = 0
    for (let octave = 0; octave < 4; octave++) {
      const frequency = 1.55 * 2.07 ** octave
      const sample = geology.noise(xpos * frequency + offset, bed * frequency * 1.45, zpos * frequency)
      ridge += (1 - Math.abs(sample)) ** 3 * .52 ** octave
    }
    const seam = Math.exp(-8 * (1 + Math.sin(bed * 16 + offset)))
    fissures[index] = Math.min(1, .76 * seam + .55 * Math.max(0, 1 - ridge))
    const span = 1 + .26 * fold + .16 * (ridge - .8) - .085 * seam
    const shelf = .79 * Math.tanh(height * 1.52) + .037 * Math.sin(bed * 16 + offset)
    points.setXYZ(index, xpos * span + .17 * height, shelf + .13 * fold + .045 * ridge, zpos * span)
  }
  rock.computeVertexNormals()
  const normals = rock.attributes.normal, average = new Vector3(), other = new Vector3()
  for (let row = 0; row <= 18; row++) {
    const first = row * 25, last = first + 24
    average.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, last)).normalize()
    for (const index of [first,last]) normals.setXYZ(index, average.x, average.y, average.z)
  }
  const dark = new Color(biome === 'lava' ? '#130f18' : biome === 'abyss' ? '#091829' : '#364045')
  const light = new Color(biome === 'lava' ? '#322631' : biome === 'abyss' ? '#183950' : '#4b5657')
  if (biome === 'garden') light.lerp(new Color(tint), .09)
  const moss = new Color('#354f34'), tips = new Color('#4c6642'), snow = new Color('#dce8ef')
  const color = new Color(), cap = new Color()
  return paintVertices(rock, (xpos, height, zpos, index) => {
    const grain = geology.noise(xpos*9, height*13+offset, zpos*9) + .44*geology.noise(xpos*24+offset,height*25,zpos*24)
    color.copy(dark).lerp(light, .5 + .26*Math.sin(height*29+grain*3) + .22*grain)
    const ledge = smooth(.65,.87,normals.getY(index))*smooth(.24,.57,height+grain*.32)
    if (biome === 'garden') color.lerp(cap.copy(moss).lerp(tips,.5+.52*grain),ledge)
    if (biome === 'snow') color.lerp(snow,ledge)
    return color.multiplyScalar((1-.45*fissures[index])*(1+.22*grain))
  })
}

export function placedRock(color: string, scale: Vector3, seed: number, cap?: string) {
  const biome = cap === 'lava' ? 'lava' : cap === '#e5eff7' ? 'snow' : 'garden'
  const rock = new Mesh(sculptedRock(seed, biome, color), stoneMaterial(biome, -.48))
  rock.scale.copy(scale)
  rock.castShadow = rock.receiveShadow = true
  return rock
}

export function lotusCluster() {
  const group=new Group(), pads=['#17463b','#28584a','#244939'].map(tone=>physical(tone,.47,.02,.25))
  const petals=['#cb8593','#efbcc0','#ffebda'].map(tone=>physical(tone,.46,.01,.17))
  for(const petal of petals) { petal.transparent=true; petal.opacity=.91 }
  const heart=standard('#ffd264')
  for(let flower=0;flower<5;flower++) {
    const pad=pads[flower%3]
    const angle=flower*2.4, radius=flower?.095:0
    const xpos=Math.sin(angle)*radius,zpos=Math.cos(angle)*radius
    const leaf=new Mesh(surface(22,4,(u,v)=>[Math.sin(u*6)*.068*v,.006*v*v+.002*Math.sin(u*20)*v,Math.cos(u*6)*.063*v]),pad)
    pad.side=DoubleSide;leaf.position.set(xpos,.002+flower*.001,zpos);leaf.rotation.y=angle;group.add(leaf)
    if(flower>2) continue
    for(let layer=0;layer<3;layer++) for(let index=0;index<8;index++) {
      const petal=new Mesh(new SphereGeometry(1,8,5),petals[layer])
      const turn=index*TAU/8+layer*.37, spread=.017-layer*.0042
      petal.position.set(xpos+spread*Math.sin(turn),.021+layer*.005,zpos+spread*Math.cos(turn))
      petal.scale.set(.01,.023-layer*.0028,.0042);petal.rotation.set(1.14-layer*.34,turn,0,'YXZ');group.add(petal)
    }
    const bud=new Mesh(new SphereGeometry(.0084,10,7),heart);bud.position.set(xpos,.037,zpos);group.add(bud)
  }
  return batchStatic(group)
}

function shorePlants(roots: Vector3[], seed: number) {
  const rng = random(seed), dummy = new Object3D()
  const blade = surface(2, 7, (across, along) => [
    (across-.5)*Math.sin(Math.PI*along)**.65, along-.72*along**3, along**1.4+.045*Math.abs(across-.5),
  ])
  const base = new Color('#163b30'), tip = new Color('#9a994e')
  paintVertices(blade, (_,__,___,index) => base.clone().lerp(tip,(index/23)**1.7))
  const plants = new InstancedMesh(blade, new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.84}), roots.length*44)
  let cursor = 0
  for (const root of roots) for (let leaf=0;leaf<44;leaf++) {
    const angle=leaf*2.4+rng()*.45, reed=leaf<9, fern=leaf>=27
    const length=.052+rng()*.09
    dummy.position.copy(root)
    dummy.position.x+=.029*Math.sin(angle); dummy.position.z+=.029*Math.cos(angle)
    dummy.rotation.set(reed?-.98:fern?.32:-.48+rng()*.52,angle,0,'YXZ')
    dummy.scale.set(reed?.003:fern?.009:.018,length,reed?length*1.25:length*.79)
    dummy.updateMatrix();plants.setMatrixAt(cursor,dummy.matrix)
    plants.setColorAt(cursor++,new Color().setScalar(.5+.64*rng()))
  }
  plants.receiveShadow=true
  return plants
}

export function createOuterShoreline(theme:{stone:string;biome:Biome;lotus:boolean;sparse:boolean}) {
  const group=new Group(), rng=random(9381), rocks=[], roots:Vector3[]=[]
  const blooms=theme.lotus?lotusCluster():undefined
  for(let index=0;index<(theme.sparse?8:34);index++) {
    const angle=index*2.4, radius=(theme.sparse?2.4:1.14)+rng()**3*2.9
    const xpos=Math.cos(angle)*radius,zpos=Math.sin(angle)*radius
    const size=(.072+rng()*.16)*(zpos>.5?.67:1.18)
    for(let layer=0;layer<5;layer++) {
      const span=size*(1-layer*.134)
      const center=new Vector3(xpos+size*.65*Math.sin(layer*2),size*(.18+layer*.12),zpos+size*.49*Math.cos(layer*3))
      const rock=sculptedRock(index*5+layer,theme.biome,theme.stone).scale(span*1.24,span*.83,span)
        .rotateY(angle+layer).translate(center.x,center.y,center.z)
      rocks.push(rock)
      if(blooms && layer>=3) roots.push(new Vector3().fromBufferAttribute(rock.attributes.position,0).setY(rock.attributes.position.getY(0)-.011))
    }
    if(blooms && index%2===0) {
      const cluster=blooms.clone()
      cluster.position.set(xpos+.24,.002,zpos+.16); cluster.rotation.y=angle; cluster.scale.setScalar(.5+rng()*.55)
      group.add(cluster)
    }
  }
  const coast=batchStatic(group)
  coast.add(meshBatch(rocks,stoneMaterial(theme.biome,.014)))
  if(roots.length) coast.add(shorePlants(roots,9381))
  return coast
}

export function cliffLedges(terrain:IslandTerrain,seed:number,stone:string,biome:Biome='garden') {
  const rng=random(seed),group=new Group(),pieces=[], roots:Vector3[]=[]
  for(let index=0;index<42;index++) {
    const angle=index*TAU/42, radius=shore(angle,terrain.radius)*(.91+rng()*.056)
    const xpos=radius*Math.cos(angle),zpos=radius*Math.sin(angle)
    if(terrain.stream && Math.abs(xpos-terrain.stream.center(zpos))<terrain.stream.width(zpos)+.085) continue
    const height=terrain.height(xpos,zpos)
    for(let layer=0;layer<3;layer++) {
      const size=.13+rng()*.08-layer*.023
      const rock=sculptedRock(seed+index*3+layer,biome,stone)
        .scale(size,.049+rng()*.076,size*.72).rotateY(-angle+1.57+rng()*.39).translate(xpos,height-.109+layer*.048,zpos)
      pieces.push(rock)
      if(biome==='garden' && layer===2 && index%5!==0) {
        const root=new Vector3().fromBufferAttribute(rock.attributes.position,0)
        root.y-=.012; roots.push(root)
      }
    }
    const shade=contactShadow(.16,.13);shade.position.set(xpos,height+.003,zpos);group.add(shade)
  }
  if(pieces.length) group.add(meshBatch(pieces,stoneMaterial(biome)))
  if(biome==='lava'||biome==='abyss') return group
  const steps=new Group(), curb=surfaceDetail(standard('#374541',.87),'stone',.94)
  const treads=['#485356','#545f60','#505858'].map(tone=>surfaceDetail(standard(tone,.81),'pavers',.97))
  for(let index=0;index<8;index++) {
    const zpos=terrain.radius*(.77-index*.071),xpos=.29+.047*Math.sin(index*.47)
    if(terrain.stream && Math.abs(xpos-terrain.stream.center(zpos))<terrain.stream.width(zpos)+.08) continue
    const width=.187+rng()*.012, top=.132+index*.0075+rng()*.002, depth=terrain.radius*.071
    const slab=beveledBox(width,.053,depth,.004,treads[index%3],xpos,top-.0265,zpos)
    slab.rotation.y=rng()*.046-.023;steps.add(slab)
    for(const sign of [-1,1]) {
      const edge=xpos+sign*(width*.5+.01)
      steps.add(beveledBox(.026,.066,depth*.99,.004,curb,edge,top-.014,zpos))
      if(index%3===1 && biome==='garden') roots.push(new Vector3(edge+sign*.02,top-.018,zpos))
    }
  }
  if(roots.length) group.add(shorePlants(roots,seed))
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
