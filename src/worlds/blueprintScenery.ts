import {
  AdditiveBlending, BoxGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group,
  IcosahedronGeometry, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  OctahedronGeometry, PointLight, ShaderMaterial, TorusGeometry, Vector3,
} from 'three'
import { batchStatic, box, grow, paintVertices, physical, random, smooth, standard, surface, TAU } from '../engine/geometry'
import { ATMOSPHERE_LAYER, mirrorVertex, PlanarMirror } from '../engine/PlanarMirror'
import { surfaceDetail } from '../engine/surfaceDetail'
import { cylinder, contactShadow } from '../engine/geometry'
import { tagInteractive } from '../engine/WorldInteraction'
import type { AudioFeatures, BlueprintV2 } from '../types'
import { curveMesh } from './architecture'
import { walkableFloor } from './exploreNavigation'
import { sampan } from './JiangnanWorld'
import { FallingPetals, PaperCrane } from './sakuraFlora'
import { spiritLantern, trainCar } from './SeaTrainWorld'
import { IslandTerrain, waterSlopesGLSL, type Stream } from './terrain'

type Update = (elapsed: number, growth: number, audio: AudioFeatures) => void
const dummy = new Object3D()

export function torii(accent: string, roof: string) {
  const gate = new Group()
  const lacquer = physical(new Color('#a83b2e').lerp(new Color(accent), .38).getStyle(), .41, .09, .52)
  const beam = standard(roof, .58, .16)
  const footing = standard('#4b5459', .83)
  const leaf = standard('#d4ac6e', .47, .55)
  for (const side of [-1, 1]) {
    const pillar = box(.053, .46, .060, lacquer, side * .166, .275, 0)
    pillar.rotation.z = side * .065
    gate.add(pillar, box(.071, .063, .078, footing, side * .178, .034, 0))
    gate.add(box(.062, .027, .067, leaf, side * .161, .424, 0))
  }
  gate.add(box(.465, .038, .057, lacquer, 0, .374, 0), box(.068, .067, .041, lacquer, 0, .434, 0))
  gate.add(box(.045, .046, .006, leaf, 0, .438, .025))
  for (const [y, color, width] of [[.479, lacquer, .55], [.511, beam, .61]] as const) {
    const points = [-1, -.65, 0, .65, 1].map((x) => new Vector3(x * width / 2, y + .040 * x ** 4, 0))
    gate.add(curveMesh(points, .030, color, 20, 4))
  }
  return batchStatic(gate)
}

export function alpinePine(seed: number, foliage: string, snow: boolean) {
  const rng = random(seed)
  const tree = new Group()
  const bark = standard('#59474a', .86)
  const needles = new MeshStandardMaterial({ vertexColors: true, roughness: .82, side: DoubleSide })
  needles.emissive.set(foliage).multiplyScalar(.13)
  const pine = new Color(foliage)
  const frost = new Color('#e6eff5')
  const trunk = new Mesh(new CylinderGeometry(.017, .042, .69, 9), bark)
  trunk.position.y = .345
  tree.add(trunk)
  for (let i = 0; i < 8; i++) {
    const y = .20 + i * .077
    const base = .276 * (1 - i / 9) ** .88
    const phase = rng() * TAU
    const bough = surface(36, 8, (u, v) => {
      const a = u * TAU + phase
      const flute = 1 + .19 * Math.cos(a * 7 + phase) + .075 * Math.cos(a * 15)
      const r = base * (1 - v * .985) ** 1.42 * flute
      return [Math.cos(a) * r + i * .004, y + v * (.23 - i * .008) - .032 * Math.sin(a * 7 + phase) * (1 - v), Math.sin(a) * r * .83]
    })
    const color = new Color()
    paintVertices(bough, (x, height, z) => color.copy(pine)
      .multiplyScalar(.46 + i * .035 + rng() * .30)
      .lerp(frost, snow ? smooth(y + .022, y + .14, height + Math.sin(53 * x + 46 * z) * .031) * .84 : 0))
    tree.add(new Mesh(bough, needles))
  }
  return batchStatic(tree)
}

export function paving(terrain: IslandTerrain, seed: number, color: string) {
  const rng = random(seed)
  const origin = new Color(color)
  const slabs = new InstancedMesh(new BoxGeometry(1, 1, 1), surfaceDetail(standard('#ffffff', .78, .06), 'pavers', .67), 320)
  const tops: { x: number; z: number; y: number; cos: number; sin: number }[] = []
  const { radius, stream } = terrain
  let count = 0
  for (let row = -3; row < 12; row++) {
    const z = row * .097
    for (let col = -7; col <= 7; col++) {
      const x = col * .119 + (row % 2) * .058
      if (Math.hypot(x, z) > radius * .88 || (stream && Math.abs(x - stream.center(z)) < stream.width(z))) continue
      const path = Math.abs(x - Math.sin(z * 3.4) * .15) < .51 + Math.cos(z * 4) * .13
      if (!path || rng() < .042) continue
      dummy.position.set(x, terrain.height(x, z) + .0003, z)
      dummy.rotation.set(0, (rng() - .5) * .11, 0)
      dummy.scale.set(.111, .012 + rng() * .007, .090)
      dummy.updateMatrix()
      slabs.setMatrixAt(count, dummy.matrix)
      slabs.setColorAt(count++, origin.clone().multiplyScalar(.72 + rng() * .59))
      tops.push({ x, z, y: dummy.position.y + dummy.scale.y * 0.5, cos: Math.cos(dummy.rotation.y), sin: Math.sin(dummy.rotation.y) })
    }
  }
  slabs.count = count
  slabs.receiveShadow = true
  return walkableFloor(slabs, (x, z) => {
    let height = -Infinity
    for (const slab of tops) {
      const dx = x - slab.x
      const dz = z - slab.z
      if (Math.abs(dx * slab.cos - dz * slab.sin) < 0.0555 && Math.abs(dx * slab.sin + dz * slab.cos) < 0.045) {
        height = Math.max(height, slab.y)
      }
    }
    return height
  })
}

export function mirrorShallows(radius: number, color: string) {
  const mirror = new PlanarMirror(new CircleGeometry(radius, 96), {
    textureWidth: 320, textureHeight: 192, clipBias: .001,
    shader: {
      name: 'World blueprint shallows',
      vertexShader: mirrorVertex,
      uniforms: {
        tDiffuse: { value: null }, textureMatrix: { value: null }, color: { value: new Color(color) },
        time: { value: 0 }, growth: { value: 0 }, energy: { value: 0 },
      },
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec3 color;
        uniform float time, growth, energy;
        varying vec2 vUv;
        varying vec4 vReflection;
        varying vec3 vWorld;
        ${waterSlopesGLSL}
        void main() {
          vec2 p = (vUv - 0.5)*2.0;
          float boundary = growth*2.3-length(p)-0.10*sin(p.x*16.0+p.y*11.0)-0.21;
          if (boundary < 0.0) discard;
          vec2 slope = waterSlopes(p*1.3,time*0.85)*(1.0+0.6*energy);
          vec3 eye = normalize(cameraPosition-vWorld);
          float fresnel = pow(1.0-clamp(eye.y+slope.y,0.0,1.0),2.4);
          vec2 uv = vReflection.xy/vReflection.w + slope*vec2(0.028,0.059);
          vec3 reflected = texture2D(tDiffuse,uv).rgb;
          reflected = reflected*0.74+texture2D(tDiffuse,uv+vec2(0.003,0.010)).rgb*0.26;
          vec3 water = color*(0.26 + slope.x*0.18) + reflected*(0.39+0.55*fresnel);
          gl_FragColor = vec4(water,(0.91+0.09*fresnel)*smoothstep(0.0,0.06,boundary));
        }
      `,
    },
  }, 7)
  mirror.rotateX(-Math.PI / 2)
  mirror.position.y = .074
  mirror.material.transparent = true
  mirror.material.depthWrite = false
  mirror.renderOrder = 2
  return mirror
}

function driftingLanterns(root: Group, count: number, seed: number, tint: string, orbit: boolean): Update {
  const rng = random(seed)
  const lights = Array.from({ length: count }, () => {
    const mesh = spiritLantern(tint)
    tagInteractive(mesh,'lantern')
    mesh.traverse((part) => part.layers.set(ATMOSPHERE_LAYER))
    root.add(mesh)
    return { mesh, angle: rng() * TAU, depth: rng(), speed: .15 + rng() * .17 }
  })
  return (time, growth, audio) => {
    for (const { mesh, angle, depth, speed } of lights) {
      const a = angle + time * speed
      const height = orbit ? 1.59 + depth * .52 + Math.sin(a * 1.8) * .11 : .68 + (depth * 1.7 + time * speed) % 1.7
      const r = (orbit ? .99 : .45) + depth * .62
      mesh.position.set(Math.cos(a) * r, height, Math.sin(a) * r * .68)
      mesh.rotation.set(Math.sin(a * 1.58) * .15, a, Math.sin(a * 1.36) * .12)
      grow(mesh, smooth(.41, .93, growth) * ((orbit ? .79 : .54) + depth * .20 + audio.beat * .09))
    }
  }
}

export function worldWeather(root: Group, { atmosphere, seed }: BlueprintV2): Update | undefined {
  const { weather, weatherColor } = atmosphere
  if (weather === 'none') return
  if (weather === 'petals') {
    const petals = new FallingPetals(178, seed, weatherColor)
    root.add(petals.mesh)
    return (time, growth, audio) => {
      petals.mesh.visible = growth > .13
      petals.update(time, smooth(.13, .92, growth), audio)
    }
  }
  if (weather === 'lanterns') return driftingLanterns(root, 8, seed, weatherColor, false)
  if (weather === 'embers') {
    const count = 240
    const rng = random(seed ^ 8219)
    const mat = new MeshBasicMaterial({
      color: new Color(weatherColor).multiplyScalar(2.4),
      transparent: true, opacity: .9, depthWrite: false, blending: AdditiveBlending,
    })
    const mesh = new InstancedMesh(new OctahedronGeometry(1, 0), mat, count)
    mesh.layers.set(ATMOSPHERE_LAYER)
    mesh.frustumCulled = false
    root.add(mesh)
    const sparks = Array.from({ length: count }, () => ({
      x: (rng() - .5) * 2.4, z: (rng() - .5) * 2.1,
      phase: rng() * 11, speed: .35 + rng() * .85, size: .005 + rng() * .014,
      swirl: (rng() - .5) * 2.4,
    }))
    const transform = new Object3D()
    return (time, growth, audio) => {
      mesh.count = Math.floor(count * smooth(.15, .85, growth))
      for (let i = 0; i < mesh.count; i++) {
        const { x, z, phase, speed, size, swirl } = sparks[i]
        const rise = MathUtils.euclideanModulo(phase + time * (speed * (.52 + audio.energy * .75)), 2.5)
        const fade = Math.sin((rise / 2.5) * Math.PI)
        const angle = time * swirl + phase
        transform.position.set(x + Math.sin(angle) * (.09 + rise * .14), .08 + rise, z + Math.cos(angle * .8) * (.09 + rise * .12))
        transform.rotation.set(angle, angle * 1.3, 0)
        const s = size * (.55 + fade * .85 + audio.beat * .45)
        transform.scale.set(s * .65, s * (1.4 + audio.energy * 1.1), s * .65)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      mat.opacity = .68 + audio.beat * .32
    }
  }
  const fireflies = weather === 'fireflies'
  const rain = weather === 'rain'
  const count = fireflies ? 92 : rain ? 280 : 240
  const rng = random(seed ^ 4791)
  const mat = new MeshBasicMaterial({
    color: new Color(weatherColor).multiplyScalar(fireflies ? 2.6 : 1.16),
    transparent: true, opacity: rain ? .32 : .81, depthWrite: false,
  })
  const mesh = new InstancedMesh(rain ? new BoxGeometry(1, 1, 1) : new IcosahedronGeometry(1, 0), mat, count)
  mesh.layers.set(ATMOSPHERE_LAYER)
  mesh.frustumCulled = false
  root.add(mesh)
  const particles = Array.from({ length: count }, () => ({
    x: (rng() - .5) * (fireflies ? 2.78 : 6.6), z: (rng() - .5) * (fireflies ? 2.12 : 5.2),
    phase: rng() * 13, speed: rng(), size: .006 + rng() * .013,
  }))
  const transform = new Object3D()
  return (time, growth, audio) => {
    mesh.count = Math.floor(count * smooth(.16, .88, growth))
    for (let i = 0; i < mesh.count; i++) {
      const { x, z, phase, speed, size } = particles[i]
      const wave = time * (.51 + speed) + phase
      const height = fireflies ? .18 + speed * .94 + Math.sin(wave * 1.39) * .16
        : MathUtils.euclideanModulo(phase - time * (rain ? 2.9 + speed * 1.7 : .22 + speed * .46), 3.1) - .05
      const drift = rain ? height * -.15 : Math.sin(wave) * (.11 + audio.treble * .11)
      transform.position.set(x + drift, height, z + Math.cos(wave * .72) * (rain ? .035 : .18))
      transform.rotation.set(0, wave, rain ? .14 : 0)
      if (rain) transform.scale.set(.0026, size * (4.0 + 1.8 * audio.energy), .0025)
      else transform.scale.setScalar(size * (fireflies ? .39 + .56 * Math.sin(wave * 2.33) ** 4 : .68 + speed * .43))
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mat.opacity = rain ? .28 + audio.energy * .22 : .73 + audio.beat * .23
  }
}

export function worldOrbiters(root: Group, blueprint: BlueprintV2, terrain: IslandTerrain): Update | undefined {
  const { atmosphere, terrain: { radius }, palette, seed } = blueprint
  if (atmosphere.orbiters === 'cranes') {
    const birds = [new PaperCrane(false), new PaperCrane(true)]
    birds.forEach((bird) => { root.add(bird.bird) })
    return (time, growth, audio) => birds.forEach((bird, index) => {
      bird.update(time, index, audio)
      bird.bird.position.y -= .21
      grow(bird.bird, smooth(.52, .98, growth))
    })
  }
  if (atmosphere.orbiters === 'sky-lanterns') return driftingLanterns(root, 4, seed ^ 781, palette.glow, true)
  if (atmosphere.orbiters === 'boat') {
    const boat = sampan()
    tagInteractive(boat,'boat')
    root.add(boat)
    return (time, growth, audio) => {
      const a = time * .43
      const z = Math.sin(a) * radius * .66
      const x = terrain.stream?.center(z) ?? Math.cos(a) * radius * .77
      const afloat = terrain.stream || blueprint.terrain.mode === 'mirror-sea' ? .079 : terrain.height(x, z) - .017
      const direction = terrain.stream
        ? Math.atan2(terrain.stream.center(z + .025) - terrain.stream.center(z - .025), .05) + (Math.cos(a) < 0 ? Math.PI : 0)
        : Math.atan2(-Math.sin(a) * .77, Math.cos(a) * .66)
      boat.position.set(x, afloat + Math.sin(time * 1.62) * .009, z)
      boat.rotation.set(.04 * Math.sin(a * 6), direction, .07 * Math.sin(a * 3))
      grow(boat, smooth(.46, .96, growth) * (.76 + audio.bass * .023))
    }
  }
  if (atmosphere.orbiters === 'sea-train') {
    const r = radius * .83
    const railY = blueprint.terrain.mode === 'mirror-sea' ? .087 : .126
    const rails = new Group()
    const iron = standard('#526571', .41, .68)
    for (const offset of [-.045, .045]) {
      const rail = new Mesh(new TorusGeometry(r + offset, .006, 5, 118), iron)
      rail.rotateX(-Math.PI / 2)
      rail.position.y = railY
      rails.add(rail)
    }
    const wood = standard('#4e423a', .67)
    for (let i = 0; i < 76; i++) {
      const a = i * TAU / 76
      const tie = box(.15, .009, .022, wood, r * Math.cos(a), railY - .007, r * Math.sin(a))
      tie.rotation.y = -a
      rails.add(tie)
    }
    const track = batchStatic(rails)
    const cars = [trainCar(true), trainCar(false)]
    let phase=0, last=0, surge=0
    cars.forEach(car=>tagInteractive(car,'train',()=>{surge=1.3}))
    root.add(track, ...cars)
    return (time, growth, audio) => {
      track.visible = growth > .47
      track.scale.y = smooth(.33, .91, growth)
      const delta=Math.max(0,time-last);last=time;phase+=delta*surge;surge=Math.max(0,surge-delta)
      cars.forEach((car, i) => {
        const a = time * .51 + phase - i * .39
        car.position.set(Math.cos(a) * r, railY + Math.sin(time * 5 + i) * .0014 + audio.beat * .002, Math.sin(a) * r)
        car.rotation.y = -a
        grow(car, smooth(.55, .96, growth) * .79)
      })
    }
  }
}

export class LavaStream {
  readonly mesh: Mesh<ReturnType<typeof surface>, ShaderMaterial>
  private readonly uniforms: { time: { value: number }; growth: { value: number }; energy: { value: number }; color: { value: Color } }

  constructor(stream: Stream, radius: number, color: string) {
    this.uniforms = {
      time: { value: 0 }, growth: { value: 0 }, energy: { value: 0 }, color: { value: new Color(color) },
    }
    const geo = surface(24, 58, (u, v) => {
      const z = (v * 2 - 1) * (radius * .97)
      const edge = Math.sqrt(Math.max(.0001, radius * radius - z * z))
      const half = Math.min(stream.width(z) * 1.05, edge)
      const x = MathUtils.clamp(stream.center(z) + (u * 2 - 1) * half, -edge * .98, edge * .98)
      return [x, .056, z]
    })
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vUv = uv;
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float time, growth, energy;
        uniform vec3 color;
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          float reveal = growth * 2.15 - (vPos.z + 1.2) * 0.85;
          if (reveal < 0.0) discard;
          float flow = vUv.y * 8.0 - time * (0.9 + energy * 1.1);
          float vein = sin(flow * 2.6 + sin(vUv.x * 11.0 + time * 1.4)) * 0.5 + 0.5;
          float core = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float hot = smoothstep(0.18, 0.88, vein * 0.72 + core * 0.55);
          vec3 crust = vec3(0.12, 0.04, 0.03);
          vec3 magma = mix(color * 1.4, vec3(1.0, 0.86, 0.34) * 1.9, hot * (0.72 + energy * 0.45));
          vec3 outColor = mix(crust, magma, smoothstep(0.08, 0.78, hot + core * 0.35));
          gl_FragColor = vec4(outColor, smoothstep(0.0, 0.08, reveal));
        }
      `,
    })
    this.mesh = new Mesh(geo, mat)
    this.mesh.renderOrder = 2
  }

  update(elapsed: number, growth: number, audio: AudioFeatures) {
    this.mesh.visible = growth > .06
    this.uniforms.time.value = elapsed
    this.uniforms.growth.value = growth
    this.uniforms.energy.value = audio.bass + audio.beat * 0.65
  }
}

export function obsidianSpire(accent: string, glow: string, seed: number) {
  const rng = random(seed)
  const group = new Group()
  const rockMat = surfaceDetail(physical('#1b161d', .42, .22, .55), 'stone', .85)
  const lavaMat = new MeshBasicMaterial({ color: new Color(glow).lerp(new Color(accent), .35).multiplyScalar(2.1) })
  const spires = [
    [0, 0, .14, .72, 0, 0],
    [-.12, .06, .085, .44, .18, -.16],
    [.11, -.05, .078, .39, -.15, .19],
  ] as const
  for (const [x, z, r, h, rx, rz] of spires) {
    const cluster=new Group();cluster.position.set(x,0,z);cluster.rotation.set(rx,rng()*TAU,rz)
    for(let index=0;index<7;index++) {
      const angle=index*TAU/6, height=index?h*(.39+rng()*.49):h
      const shaft=new Group()
      if(index) shaft.position.set(Math.cos(angle)*r*.72,0,Math.sin(angle)*r*.72)
      shaft.add(cylinder(r*.43,height*.56,rockMat,height*.28,6),cylinder(r*.377,.013,lavaMat,height*.56,6),cylinder(r*.404,height*.44,rockMat,height*.78+.008,6))
      shaft.add(box(.005,height*.48,.006,lavaMat,0,height*.32,r*.43))
      cluster.add(shaft)
    }
    group.add(cluster)
  }
  for(let index=0;index<21;index++) {
    const chip=new Mesh(new IcosahedronGeometry(.022+rng()*.037),rockMat)
    chip.position.set(Math.sin(index*2.4)*.19,.021,Math.cos(index*2.4)*.19);group.add(chip)
  }
  const basalt=batchStatic(group)
  const light = new PointLight(glow, .85, 1.35, 2)
  light.position.set(0, .28, .08)
  basalt.add(light)
  return basalt
}

export function fireBrazier(glow: string) {
  const group = new Group()
  const iron = surfaceDetail(standard('#231e24', .45, .72), 'stone', .4)
  const bowl = new Mesh(new CylinderGeometry(.088, .052, .062, 10), iron)
  bowl.position.y = .145
  bowl.castShadow = true
  group.add(bowl)
  const bronze=physical('#bf7943',.35,.81,.32)
  const hardware=new Group()
  hardware.add(cylinder(.09,.028,iron,.014,8),cylinder(.075,.012,bronze,.033,8),cylinder(.093,.011,bronze,.174,12))
  for(const side of [-1,1]) {
    const handle=new Mesh(new TorusGeometry(.026,.005,6,14),bronze);handle.position.set(side*.094,.148,0);hardware.add(handle)
  }
  for(let index=0;index<12;index++) {
    const angle=index*TAU/12,flute=box(.007,.068,.008,bronze,.071*Math.sin(angle),.145,.071*Math.cos(angle))
    flute.rotation.set(.49,angle,0,'YXZ');hardware.add(flute)
  }
  group.add(batchStatic(hardware))
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3
    const leg = new Mesh(new CylinderGeometry(.011, .014, .15, 6), iron)
    leg.position.set(Math.cos(a) * .058, .072, Math.sin(a) * .058)
    leg.rotation.set(Math.sin(a) * .22, 0, -Math.cos(a) * .22)
    group.add(leg)
  }
  const coal = new Mesh(
    new IcosahedronGeometry(.062, 1),
    new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(1.9) }),
  )
  coal.scale.set(1, .38, 1)
  coal.position.y = .172
  group.add(coal)

  const flames = new Group()
  flames.position.y = .18
  const outerMat = new MeshBasicMaterial({
    color: new Color('#ff5a1f').multiplyScalar(1.9), transparent: true, opacity: .88, blending: AdditiveBlending, depthWrite: false,
  })
  const innerMat = new MeshBasicMaterial({
    color: new Color('#ffe07a').multiplyScalar(2.4), transparent: true, opacity: .94, blending: AdditiveBlending, depthWrite: false,
  })
  const f1 = new Mesh(new ConeGeometry(.052, .19, 7), outerMat)
  f1.position.y = .09
  const f2 = new Mesh(new ConeGeometry(.034, .14, 6), innerMat)
  f2.position.set(.01, .068, -.008)
  const f3 = new Mesh(new ConeGeometry(.028, .12, 6), outerMat)
  f3.position.set(-.016, .06, .012)
  f3.rotation.z = .18
  flames.add(f1, f2, f3)
  group.add(flames)
  group.userData.flameGroup = flames
  const sparks=new InstancedMesh(new OctahedronGeometry(.004),innerMat,15);sparks.frustumCulled=false;group.add(sparks)
  group.userData.animate=(time:number)=>{
    flames.rotation.z=.13*Math.sin(time*7)
    for(let index=0;index<15;index++) {
      const phase=(time*.86+index*.613)%1
      dummy.position.set(.05*Math.cos(index+phase*4),.216+phase*.28,.04*Math.sin(index));dummy.scale.set(1-phase,2*(1-phase),1-phase);dummy.updateMatrix();sparks.setMatrixAt(index,dummy.matrix)
    }
    sparks.instanceMatrix.needsUpdate=true
  }

  const light = new PointLight(glow, 1.35, 1.65, 2)
  light.position.y = .29
  group.add(light)
  return group
}

export function neonTower(accent: string, roof: string, glow: string, seed: number) {
  const rng = random(seed)
  const group = new Group()
  const bodyMat = surfaceDetail(physical(roof || '#1b2038', .24, .45, .85),'tile',.36)
  const winA = new MeshBasicMaterial({ color: new Color(accent).multiplyScalar(1.85) })
  const winB = new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(1.95) })
  const towers = [
    [0, 0, .18, .68, .16],
    [-.14, .05, .11, .42, .12],
    [.13, -.04, .12, .49, .11],
  ] as const
  for (const [x, z, w, h, d] of towers) {
    const b = box(w, h, d, bodyMat, x, h / 2, z)
    b.castShadow = b.receiveShadow = true
    group.add(b)
    group.add(box(w*.76,.064,d*.74,bodyMat,x,h+.031,z),box(w*.54,.042,d*.52,bodyMat,x,h+.082,z))
    for(let vent=-2;vent<=2;vent++) group.add(box(.006,.015,d*.38,bodyMat,x+vent*.012,h+.109,z))
    for(const side of [-1,1]) {
      group.add(box(.008,h*.31,.008,winA,x+side*w*.48,h+.022,z-d*.46))
      group.add(box(.023,h*.47,.009,winB,x+side*w*.38,h*.64,z+d*.56))
      for(let glyph=0;glyph<6;glyph++) group.add(box(.016,.007,.011,bodyMat,x+side*w*.38,h*(.46+.064*glyph),z+d*.58))
    }
    group.add(box(w,.008,.008,winA,x,h*1.155+.022,z-d*.46))
    const rows = Math.max(3, Math.floor(h / .08))
    for (let r = 1; r < rows; r++) {
      if (rng() < .2) continue
      for(let bay=-2;bay<=2;bay++) for(const side of [-1,1]) if(rng()>.23) group.add(box(w*.13,.024,.006,r%2?winA:winB,x+bay*w*.17,r*.072,z+side*d*.5))
      group.add(box(w*1.074,.009,d*1.086,bodyMat,x,r*.072+.019,z))
    }
  }
  // Rooftop antenna + glowing beacon
  const mast = new Mesh(new CylinderGeometry(.005, .009, .24, 6), standard('#8da5c4', .3, .8))
  mast.position.set(0, .79, 0)
  const tip = new Mesh(new IcosahedronGeometry(.016, 0), winB)
  tip.position.set(0, .91, 0)
  group.add(mast, tip)
  const light = new PointLight(accent, 1.05, 1.45, 2)
  light.position.set(0, .52, .14)
  const block=batchStatic(group)
  for(const [xpos,zpos,width,,depth] of towers) {
    const shade=contactShadow(width,depth,.73)
    shade.position.set(xpos,.009,zpos);block.add(shade)
  }
  block.add(light);return block
}

export function lighthouse(accent: string, glow: string) {
  const group = new Group()
  const white = surfaceDetail(standard('#dfe7ee', .62, .05), 'stone', .4)
  const stripe = surfaceDetail(standard(accent || '#b83c38', .56, .08), 'stone', .35)
  const dark = standard('#243040', .48, .55)
  const rock = surfaceDetail(standard('#3c4752', .85), 'stone', .7)
  const base = new Mesh(new CylinderGeometry(.16, .20, .09, 10), rock)
  base.position.y = .045
  group.add(base)
  for (let i = 0; i < 4; i++) {
    const seg = new Mesh(new CylinderGeometry(.095 - i * .011, .106 - i * .011, .14, 14), i % 2 ? stripe : white)
    seg.position.y = .155 + i * .14
    seg.castShadow = seg.receiveShadow = true
    group.add(seg)
  }
  const gallery = new Mesh(new CylinderGeometry(.092, .082, .022, 14), dark)
  gallery.position.y = .655
  const lantern = new Mesh(new CylinderGeometry(.056, .056, .085, 12), new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(2.1) }))
  lantern.position.y = .708
  const copper=physical('#aa623b',.32,.73,.54)
  const dome = new Mesh(new ConeGeometry(.072, .078, 12), copper)
  dome.position.y = .785
  group.add(gallery, lantern, dome)
  const masonry=new Group()
  for(let level=0;level<20;level++) masonry.add(cylinder(.107-level*.0022,.003,rock,.091+level*.028,16))
  for(let index=0;index<14;index++) {
    const angle=index*TAU/14
    const post=cylinder(.003,.055,dark,.687,5);post.position.set(.088*Math.sin(angle),.687,.088*Math.cos(angle));masonry.add(post)
    const pane=cylinder(.003,.089,copper,.71,5);pane.position.set(.057*Math.sin(angle),.71,.057*Math.cos(angle));masonry.add(pane)
    const stone=new Mesh(new IcosahedronGeometry(.049+index%3*.011),rock);stone.position.set(.164*Math.sin(angle),.039,.164*Math.cos(angle));masonry.add(stone)
  }
  for(const height of [.683,.711,.745]) {
    const rail=new Mesh(new TorusGeometry(height===.745?.062:.089,.003,5,24),dark);rail.rotation.x=Math.PI/2;rail.position.y=height;masonry.add(rail)
  }
  for(let step=0;step<5;step++) masonry.add(box(.085,.022,.037,white,0,.011+step*.019,.249-step*.032))
  const arch=new Mesh(new CircleGeometry(.03,16),dark);arch.position.set(0,.169,.106)
  masonry.add(arch,box(.06,.084,.014,dark,0,.128,.1),cylinder(.006,.063,copper,.837,6))
  for(let index=0;index<6;index++) masonry.add(cylinder(.058,.003,lantern.material,.675+index*.012,20))
  group.add(batchStatic(masonry))

  const beamGroup = new Group()
  beamGroup.position.y = .708
  const beamMat = new MeshBasicMaterial({
    color: new Color(glow).multiplyScalar(1.4), transparent: true, opacity: .24, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  })
  for (const dir of [-1, 1]) {
    const cone = new Mesh(new ConeGeometry(.16, .78, 12, 1, true), beamMat)
    cone.rotation.z = dir * Math.PI / 2
    cone.position.x = dir * .41
    beamGroup.add(cone)
  }
  group.add(beamGroup)
  group.userData.beamGroup = beamGroup
  const light = new PointLight(glow, 1.3, 1.75, 2)
  light.position.y = .72
  group.add(light)
  return group
}

export function clocktower(roof: string, glow: string) {
  const group = new Group()
  const stone = surfaceDetail(standard('#3a3e4d', .78, .12), 'stone', .72)
  const slate = standard(roof || '#242b3c', .52, .25)
  const gold = standard('#d8b068', .32, .78)
  const faceMat = new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(1.9) })
  const shaft = box(.20, .58, .20, stone, 0, .29, 0)
  shaft.castShadow = shaft.receiveShadow = true
  const belfry = box(.23, .14, .23, stone, 0, .63, 0)
  const spire = new Mesh(new ConeGeometry(.165, .36, 4), slate)
  spire.rotation.y = Math.PI / 4
  spire.position.y = .88
  const finial = new Mesh(new CylinderGeometry(.004, .009, .10, 6), gold)
  finial.position.y = 1.09
  group.add(shaft, belfry, spire, finial)
  const details=new Group(), hands:Group[]=[]
  for(const height of [.04,.16,.51,.557,.699]) details.add(box(.246,.018,.246,slate,0,height,0))
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    const dial = new Mesh(new CircleGeometry(.066, 18), faceMat)
    dial.position.set(Math.sin(a) * .117, .63, Math.cos(a) * .117)
    dial.rotation.y = a
    const rim = new Mesh(new TorusGeometry(.068, .006, 6, 18), gold)
    rim.position.copy(dial.position)
    rim.rotation.y = a
    group.add(dial, rim)
    const facade=new Group();facade.rotation.y=a;details.add(facade)
    facade.add(box(.037,.74,.043,stone,.103,.37,.102))
    const peak=new Mesh(new ConeGeometry(.036,.146,5),slate);peak.position.set(.103,.805,.102);facade.add(peak)
    const rib=box(.008,.397,.008,gold,0,.881,.059);rib.rotation.x=-.317;facade.add(rib)
    for(const offset of [-.046,0,.046]) {
      const point=new Mesh(new ConeGeometry(.017,.067,4),faceMat);point.position.set(offset,.434,.102)
      facade.add(box(.024,.215,.006,faceMat,offset,.302,.101),point,box(.004,.23,.008,slate,offset,.309,.106))
    }
    for(let tick=0;tick<12;tick++) {
      const turn=tick*TAU/12,marker=box(.004,.01,.004,slate,.055*Math.sin(turn),.63+.055*Math.cos(turn),.119)
      marker.rotation.z=-turn;facade.add(marker)
    }
    const clock=new Group();clock.position.copy(dial.position);clock.rotation.y=a;group.add(clock)
    for(const length of [.032,.051]) {
      const pivot=new Group();pivot.add(box(.006,length,.004,slate,0,length*.5,.006));clock.add(pivot);hands.push(pivot)
    }
  }
  group.add(batchStatic(details))
  group.userData.animate=(time:number)=>hands.forEach((hand,index)=>{hand.rotation.z=index%2?-time*.68:1.22-time*.68/12})
  const light = new PointLight(glow, 1.0, 1.45, 2)
  light.position.set(0, .63, .16)
  group.add(light)
  return group
}

export function crystalMonolith(accent: string, glow: string, seed: number) {
  const rng = random(seed)
  const group = new Group()
  const crystal = physical(accent, .14, .18, .92)
  crystal.emissive = new Color(glow)
  crystal.emissiveIntensity = .72
  crystal.transparent=true;crystal.opacity=.84
  const body = new Mesh(new OctahedronGeometry(.13, 0), crystal)
  body.scale.set(.75, 2.75, .75)
  body.position.y = .40
  body.rotation.set((rng() - .5) * .14, rng() * TAU, (rng() - .5) * .14)
  body.castShadow = true
  const plinth = new Mesh(new CylinderGeometry(.14, .17, .07, 6), surfaceDetail(standard('#232531', .55, .45), 'stone', .6))
  plinth.position.y = .035
  group.add(plinth, body)

  const ringGroup = new Group()
  ringGroup.position.y = .42
  const ring = new Mesh(
    new TorusGeometry(.19, .009, 8, 36),
    new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(1.85) }),
  )
  ring.rotation.x = Math.PI * .38
  ringGroup.add(ring)
  group.add(ringGroup)
  group.userData.ringGroup = ringGroup
  const alloy=physical('#d4a759',.23,.84,.5)
  const inner=new Mesh(new TorusGeometry(.158,.008,8,48),alloy);inner.position.y=.42;group.add(inner)
  const outer=new Mesh(new TorusGeometry(.199,.005,7,48),alloy);outer.rotation.x=1.23;ringGroup.add(outer)
  const shards=new Group()
  for(let index=0;index<11;index++) {
    const angle=index*TAU/11, shard=new Mesh(new OctahedronGeometry(.041),plinth.material)
    shard.scale.y=1.5+rng()*2.4;shard.position.set(.136*Math.sin(angle),.144,.136*Math.cos(angle));shard.rotation.set(.44,angle,.12,'YXZ');shards.add(shard)
  }
  const debris=batchStatic(shards);group.add(debris)
  group.userData.animate=(time:number,audio:AudioFeatures)=>{
    inner.rotation.set(.82,-time*1.29,.58,'YXZ');inner.scale.setScalar(1+audio.beat*.18)
    debris.position.y=.023*Math.sin(time*2);debris.rotation.y=time*.17;body.rotation.y=time*.48;body.position.y=.42+.037*Math.cos(time*2)
  }
  const light = new PointLight(glow, 1.15, 1.55, 2)
  light.position.y = .44
  group.add(light)
  return group
}

export function alpineCabin(roof: string, glow: string) {
  const group = new Group()
  const timber = surfaceDetail(standard('#5a3d2b', .78, .05), 'wood', .72)
  const roofMat = surfaceDetail(standard(roof || '#364454', .68, .12), 'tile', .55)
  const stone = surfaceDetail(standard('#595c61', .85, .04), 'stone', .65)
  const warm = new MeshBasicMaterial({ color: new Color(glow).multiplyScalar(1.85) })
  const body = box(.34, .22, .26, timber, 0, .13, 0)
  body.castShadow = body.receiveShadow = true
  const porch = box(.36, .035, .34, timber, 0, .02, .03)
  const chimney = box(.068, .28, .068, stone, .11, .28, -.06)
  group.add(porch, body, chimney,box(.357,.054,.286,stone,0,.027,0),box(.082,.023,.082,stone,.11,.425,-.06))
  for(let row=0;row<9;row++) {
    const height=.058+row*.021
    for(const side of [-1,1]) {
      const log=cylinder(.013,.376,timber,height,8);log.rotation.z=Math.PI/2;log.position.z=side*.128
      const cross=cylinder(.013,.304,timber,height+.009,8);cross.rotation.x=Math.PI/2;cross.position.x=side*.166
      group.add(log,cross)
      const tile=box(.039,.015,.369,roofMat,side*(.016+row*.024),.387-row*.018,0);tile.rotation.z=-side*.635;group.add(tile)
    }
    group.add(box(.338-row*.037,.019,.258,timber,0,.237+row*.016,0))
  }
  for(const side of [-1,1]) {
    for(let index=0;index<6;index++) {
      const rafter=box(.27,.018,.015,timber,side*.107,.296,index*.071-.177);rafter.rotation.z=-side*.635;group.add(rafter)
      group.add(box(.009,.061,.009,timber,side*(.059+index*.021),.066,.193))
    }
    group.add(box(.121,.01,.013,timber,side*.114,.101,.193),box(.016,.22,.016,timber,side*.16,.139,.18))
  }
  for (const x of [-.085, .085]) {
    group.add(box(.068,.068,.012,warm,x,.145,.144),box(.006,.078,.007,timber,x,.145,.153),box(.078,.006,.007,timber,x,.145,.153))
  }
  group.add(box(.052, .11, .012, timber, 0, .09, .132))
  const light = new PointLight(glow, 1.1, 1.5, 2)
  light.position.set(0, .16, .20)
  const chalet=batchStatic(group)
  const smoke=new InstancedMesh(new IcosahedronGeometry(.019,1),new MeshBasicMaterial({color:'#e2e5ed',transparent:true,opacity:.21,depthWrite:false}),8)
  smoke.frustumCulled=false;smoke.raycast=()=>{};chalet.add(light,smoke)
  chalet.userData.animate=(time:number)=>{
    for(let index=0;index<8;index++) {
      const phase=(time*.37+index/8)%1
      dummy.position.set(.11+phase*.13+.021*Math.sin(index+time),.446+phase*.32,-.06);dummy.scale.setScalar(.24+Math.sin(phase*Math.PI)*1.54);dummy.updateMatrix();smoke.setMatrixAt(index,dummy.matrix)
    }
    smoke.instanceMatrix.needsUpdate=true
  }
  return chalet
}

export function concertStage(accent:string,glow:string) {
  const frame=new Group(), steel=surfaceDetail(physical('#181c34',.24,.69,.84),'tile',.35)
  const led=new MeshBasicMaterial({color:new Color(accent).multiplyScalar(2.4)})
  const trim=new MeshBasicMaterial({color:new Color(glow).multiplyScalar(1.94)})
  frame.add(box(.86,.072,.44,steel,0,.036,0))
  for(let index=-8;index<=8;index++) frame.add(box(.004,.003,.43,led,index*.05,.074,0))
  for(let index=-4;index<=4;index++) frame.add(box(.84,.003,.004,trim,0,.074,index*.05))
  for(const radius of [.288,.315,.35]) {
    const arc=new Mesh(new TorusGeometry(radius,.009,6,48,Math.PI),radius===.315?trim:led);arc.position.set(0,.242,-.135);frame.add(arc)
  }
  for(let index=0;index<32;index++) {
    const angle=index*Math.PI/31,bar=box(.077,.009,.016,steel,.319*Math.cos(angle),.242+.319*Math.sin(angle),-.135)
    bar.rotation.z=angle+(index%2?.46:-.46);frame.add(bar)
  }
  for(const side of [-1,1]) {
    frame.add(box(.113,.384,.14,steel,.353*side,.243,-.067))
    for(let index=0;index<3;index++) {
      const cone=new Mesh(new TorusGeometry(.039,.005,7,18),index%2?led:trim);cone.position.set(.353*side,.142+index*.11,.008);frame.add(cone)
    }
  }
  const group=batchStatic(frame)
  const beams=Array.from({length:6},(_,index)=>{
    const beam=new Mesh(new ConeGeometry(.131,.95,14,1,true).rotateX(Math.PI).translate(0,.475,0),new MeshBasicMaterial({color:index%2?accent:glow,transparent:true,blending:AdditiveBlending,depthWrite:false,side:DoubleSide}))
    beam.position.set((index-2.5)*.124,.076,-.045);beam.raycast=()=>{};group.add(beam);return beam
  })
  group.userData.animate=(time:number,audio:AudioFeatures)=>{
    led.color.set(accent).multiplyScalar(1.6+audio.beat*2)
    beams.forEach((beam,index)=>{
      beam.rotation.set(.33*Math.cos(time+index),0,Math.sin(time*1.65+index)*(.59+audio.bass*.36));beam.material.opacity=.084+.16*audio.energy+.12*audio.beat
    })
  }
  return group
}
