import {
  BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedMesh, LineSegments, MathUtils, Mesh, MeshStandardMaterial,
  Object3D, PointLight, RingGeometry, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4,
} from 'three'
import type { AudioFeatures } from '../types'
import { ATMOSPHERE_LAYER } from '../engine/PlanarMirror'
import {
  batchStatic, beveledBox, box, cylinder, disposeGroup, grow, paintVertices, physical, random, smooth, spring, standard, surface, TAU,
} from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import { archedBridge, curvedRoof, curveMesh, lattice, warmPaper } from './architecture'
import { floorHeight, solidBox, solidCircle, walkableFloor } from './exploreNavigation'
import { cliffLedges, IslandTerrain, placedRock, shore, StreamWater, terrainPebbles } from './terrain'
import type { ExploreObstacle, ExploreSpot, WorldPlugin } from './WorldInterface'

const canal = {
  center: (z: number) => -0.32 - 0.30 * Math.cos((z + 0.22) * 2.52) + 0.19 * z,
  width: (z: number) => 0.204 + 0.038 * Math.sin(z * 4.8 + 0.4),
}

export function waterPavilion(roof = '#344250', glow?: string) {
  const prop = new Group()
  const plaster = standard('#d4d5c9', 0.79)
  const base = surfaceDetail(physical('#53686c', 0.67, 0.12, 0.37), 'pavers', 0.66)
  const tile = standard('#27323c', 0.60, 0.12)
  const wood = surfaceDetail(standard('#493629', 0.64, 0.06), 'wood', 0.53)
  const paper = warmPaper(glow ?? '#ffb96b', 452, 1.08)
  const red = standard('#a6392a', 0.55)
  const lowGold = standard('#ac7b4e', 0.54, 0.5)
  prop.add(
    box(0.91, 0.055, 0.71, base, 0, 0.027, 0), box(0.83, 0.042, 0.66, tile, 0, 0.068, 0),
    box(0.76, 0.452, 0.55, plaster, 0, 0.309, 0), box(0.782, 0.048, 0.58, base, 0, 0.100, 0),
    box(0.838, 0.04, 0.599, tile, 0, 0.524, 0),
  )
  for (const x of [-0.355, 0.355]) {
    for (const z of [-0.274, 0.274]) prop.add(box(0.031, 0.44, 0.043, wood, x, 0.32, z))
    const window = lattice(0.30, 0.211, [5, 4], paper, wood, 'carved')
    window.rotation.y = Math.sign(x) * Math.PI / 2
    window.position.set(x * 1.098, 0.336, 0)
    prop.add(window)
    for (let i = 0; i < 3; i++) {
      const z = 0.11 + 0.133 * i
      const y = 0.645 - i * 0.073
      const depth = 0.30 + i * 0.25
      prop.add(box(0.050, 0.145, depth, plaster, x * 1.33, y - 0.064, -0.072))
      prop.add(box(0.071, 0.018, depth + 0.028, tile, x * 1.33, y + 0.013, -0.072))
      prop.add(box(0.072, 0.025, 0.048, tile, x * 1.33, y + 0.021, -0.072 + z + 0.025))
    }
  }
  for (const z of [-0.283, 0.283]) {
    for (let i = -1; i <= 1; i++) {
      const width = i === 0 ? 0.176 : 0.159
      const height = i === 0 ? 0.31 : 0.205
      prop.add(beveledBox(width + 0.025, height + 0.021, 0.018, 0.0022, wood, i * 0.217, i === 0 ? 0.30 : 0.359, z * 0.980))
      const door = lattice(i === 0 ? 0.176 : 0.159, i === 0 ? 0.31 : 0.205, [4, 4], paper, wood, 'carved')
      door.position.set(i * 0.217, i === 0 ? 0.30 : 0.359, z)
      door.rotation.y = z < 0 ? Math.PI : 0
      prop.add(door)
    }
  }
  for (const x of [-0.28, 0.28]) {
    const hanging = new Group()
    hanging.position.set(x, 0.388, 0.391)
    const redPaper = physical('#b93a2e', 0.56, 0.02, 0.25)
    redPaper.emissive.set('#c43d24')
    redPaper.emissiveIntensity = 0.87
    const shade = new Mesh(surface(18, 10, (u, v) => {
      const angle = u * TAU
      const r = (0.026 + 0.019 * Math.sin(v * Math.PI)) * (1 + 0.085 * Math.cos(angle * 9))
      return [Math.cos(angle) * r, v * 0.090 - 0.044, Math.sin(angle) * r]
    }), redPaper)
    hanging.add(shade, cylinder(0.027, 0.009, lowGold, -0.044, 16), cylinder(0.028, 0.009, lowGold, 0.048, 16))
    hanging.add(box(0.009, 0.070, 0.010, wood, 0, 0.084, 0))
    // Arched bamboo ribs follow the actual lantern envelope, not a cylinder.
    for (let rib = 0; rib < 9; rib++) {
      const angle = rib * TAU / 9
      const profile = Array.from({ length: 7 }, (_, j) => {
        const radius = (0.026 + 0.019 * Math.sin(Math.PI * j / 6)) * 1.085
        return new Vector3(Math.cos(angle) * radius, 0.015 * j - 0.044, Math.sin(angle) * radius)
      })
      hanging.add(curveMesh(profile, 0.0012, lowGold, 8, 4))
    }
    hanging.add(cylinder(0.0035, 0.019, red, -0.055, 8),
      cylinder(0.0105, 0.006, lowGold, -0.066, 12))
    for (let i = -2; i <= 2; i++) {
      const strand = box(0.003, 0.039 - Math.abs(i) * 0.003, 0.003, red, i * 0.004, -0.083, 0)
      strand.rotation.z = i * 0.07
      hanging.add(strand)
    }
    prop.add(hanging)
  }
  // Layer a dark kick panel, raised field and brass pulls in front of the lit paper.
  for (const side of [-1, 1]) {
    const x = side * 0.044
    prop.add(box(0.085, 0.081, 0.009, wood, x, 0.186, 0.303),
      box(0.069, 0.060, 0.006, red, x, 0.186, 0.309),
      box(0.062, 0.053, 0.005, wood, x, 0.186, 0.313),
      box(0.009, 0.045, 0.007, lowGold, side * 0.013, 0.267, 0.304))
  }
  prop.add(box(0.72, 0.032, 0.14, wood, 0, 0.51, 0.34))
  prop.add(beveledBox(0.43, 0.036, 0.107, 0.003, base, 0, 0.021, 0.440),
    beveledBox(0.40, 0.059, 0.100, 0.003, base, 0, 0.039, 0.375))
  const building = walkableFloor(batchStatic(prop), (x, z) => {
    if (Math.abs(x) < 0.202 && z > 0.325 && z < 0.425) return 0.0685
    if (Math.abs(x) < 0.215 && z > 0.3865 && z < 0.4935) return 0.039
    if (Math.abs(x) < 0.415 && Math.abs(z) < 0.33) return 0.089
    if (Math.abs(x) < 0.455 && Math.abs(z) < 0.355) return 0.0545
    return undefined
  })
  building.add(curvedRoof(1.01, 0.81, 0.245, 0.542, roof))
  const light = new PointLight(glow ?? '#ffae68', 0.47, 1.32, 2)
  light.position.set(0, 0.267, 0.27)
  building.add(light)
  return { mesh: building, light }
}

function courtyard(island: IslandTerrain) {
  const prop = new Group()
  const stone = ['#61787a', '#5d6970', '#798580', '#697c83', '#697477']
    .map((c) => surfaceDetail(physical(c, 0.65, 0.15, 0.40), 'pavers', 0.84))
  const rng = random(3414)
  const tops: { x: number; z: number; height: number; w: number; d: number; cos: number; sin: number }[] = []
  const addSlab = (x: number, z: number, y: number, w: number, h: number, d: number, yaw: number, index: number) => {
    const slab = beveledBox(w, h, d, 0.0022, stone[index], x, y, z)
    slab.rotation.y = yaw
    prop.add(slab)
    tops.push({ x, z, height: y + h / 2, w: w / 2, d: d / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) })
  }
  for (let row = 0; row < 16; row++) {
    const z = -0.12 + row * 0.073
    for (let col = 0; col < 14; col++) {
      const x = -0.54 + col * 0.114 + (row % 2) * 0.052
      if (Math.hypot(x, z) > 1.10 || x < canal.center(z) + canal.width(z) * 0.92) continue
      addSlab(x, z, island.height(x, z) + 0.004 + rng() * 0.004, 0.107, 0.016, 0.066,
        (rng() - 0.5) * 0.046, Math.floor(rng() * stone.length))
    }
  }
  for (let i = 0; i < 41; i++) {
    const z = -0.86 + i * 0.048
    for (const side of [-1, 1]) {
      const x = canal.center(z) + side * canal.width(z) * 1.07
      if (Math.hypot(x, z) > 1.13) continue
      addSlab(x, z, island.height(x, z) - 0.006, 0.073, 0.033, 0.048,
        -Math.atan2(canal.center(z + 0.02) - canal.center(z - 0.02), 0.04), i % stone.length)
    }
  }
  return walkableFloor(batchStatic(prop), (x, z) => {
    let height = -Infinity
    for (const slab of tops) {
      const dx = x - slab.x
      const dz = z - slab.z
      if (Math.abs(dx * slab.cos - dz * slab.sin) < slab.w && Math.abs(dx * slab.sin + dz * slab.cos) < slab.d) {
        height = Math.max(height, slab.height)
      }
    }
    return height
  })
}

export function sampan() {
  const prop = new Group()
  const gunwale = surfaceDetail(standard('#70503b', 0.61, 0.12), 'wood', 0.66)
  const hullMaterial = surfaceDetail(physical('#392b2c', 0.47, 0.14, 0.67), 'wood', 0.58)
  hullMaterial.side = DoubleSide
  const canopyMat = surfaceDetail(physical('#192a30', 0.51, 0.16, 0.44), 'tatami', 0.50)
  canopyMat.side = DoubleSide
  const bamboo = surfaceDetail(standard('#a18055', 0.67, 0.08), 'wood', 0.44)
  const light = warmPaper('#ffba61', 314, 1.77)
  const outline = (u: number, v: number): [number, number, number] => {
    const a = u * Math.PI
    const z = (v - 0.5) * 0.428
    const profile = Math.sin(Math.PI * v) ** 0.65
    return [Math.cos(a) * 0.089 * profile, 0.075 - Math.sin(a) * 0.078 * profile + Math.pow(Math.abs(z) / 0.214, 4) * 0.025, z]
  }
  prop.add(new Mesh(surface(18, 32, outline), hullMaterial))
  for (const side of [0, 1]) {
    prop.add(curveMesh(Array.from({ length: 25 }, (_, i) => new Vector3(...outline(side, i / 24))), 0.008, gunwale, 28))
  }
  const canopy = (u: number, v: number): [number, number, number] => {
    const a = u * Math.PI
    return [0.071 * Math.cos(a), 0.092 + (0.084 + 0.0018 * Math.cos(v * TAU * 10)) * Math.sin(a), -0.14 + v * 0.235]
  }
  prop.add(new Mesh(surface(29, 40, canopy), canopyMat))
  for (let rib = 0; rib <= 10; rib++) {
    const v = rib / 10
    const points = Array.from({ length: 15 }, (_, i) => new Vector3(...canopy(i / 14, v)))
    prop.add(curveMesh(points.map((p) => new Vector3(p.x * 0.952, p.y - 0.0033, p.z)), rib % 5 === 0 ? 0.0041 : 0.0026, bamboo, 17, 5))
    if (rib % 5 === 0) prop.add(curveMesh(points, 0.004, gunwale, 16, 5))
  }
  for (let plank = 0; plank < 8; plank++) {
    const z = (plank / 7 - 0.5) * 0.29
    prop.add(beveledBox(0.137 - 0.29 * Math.abs(z), 0.009, 0.037, 0.0015, gunwale, 0, 0.056, z))
  }
  prop.add(box(0.007, 0.11, 0.007, bamboo, 0.016, 0.127, 0.159), box(0.041, 0.046, 0.038, light, 0.013, 0.154, 0.177))
  prop.add(box(0.046, 0.010, 0.044, gunwale, 0.013, 0.179, 0.177))
  const lantern = new Group()
  lantern.position.set(-0.017, 0.113, 0.048)
  lantern.add(box(0.025, 0.035, 0.025, light), box(0.030, 0.005, 0.031, gunwale, 0, 0.018),
    box(0.030, 0.004, 0.030, gunwale, 0, -0.018), box(0.004, 0.031, 0.004, gunwale, 0, 0.033))
  for (const x of [-0.013, 0.013]) {
    for (const z of [-0.013, 0.013]) lantern.add(box(0.0035, 0.038, 0.0035, gunwale, x, 0, z))
  }
  const oar = new Group()
  oar.position.set(0.077, 0.075, -0.047)
  oar.rotation.set(-0.13, -0.51, -0.09)
  oar.add(beveledBox(0.008, 0.008, 0.216, 0.0032, bamboo),
    beveledBox(0.031, 0.006, 0.068, 0.0026, gunwale, 0, -0.002, -0.124))
  prop.add(lantern, oar, box(0.115, 0.009, 0.031, gunwale, 0, 0.079, -0.099))
  const boat = batchStatic(prop)
  const innerLight = new PointLight('#ffbb71', 0.023, 0.32, 2)
  innerLight.position.set(-0.017, 0.119, 0.061)
  boat.add(innerLight)
  return Object.assign(boat, { innerLight })
}

export function willow(seed: number, tint?: string) {
  const rng = random(seed)
  const tree = new Group()
  const frame = standard('#473e36', 0.91)
  const twigs = standard('#536449', 0.85)
  const main = new Group()
  const base = new Vector3(0, 0, 0)
  const trunk = curveMesh([base, new Vector3(-0.033, 0.17, -0.015), new Vector3(0.039, 0.43, -0.045),
    new Vector3(-0.026, 0.60, 0), new Vector3(0.081, 0.80, -0.027)], 0.040, frame, 20, 8)
  main.add(trunk)
  const sprays: CatmullRomCurve3[] = []
  for (let i = 0; i < 13; i++) {
    const a = i * TAU / 13
    const length = 0.22 + rng() * 0.23
    const half = new Vector3(Math.cos(a) * length * 0.48, 0.73 + rng() * 0.14, Math.sin(a) * length * 0.48)
    const end = new Vector3(Math.cos(a) * length, 0.61 + rng() * 0.17, Math.sin(a) * length)
    main.add(curveMesh([new Vector3(0, 0.42 + rng() * 0.27, -0.02), half, end], 0.012, frame, 12, 6))
    for (let twig = 0; twig < 5; twig++) {
      const root = end.clone().lerp(half, rng() * 0.70)
      const spin = a + (rng() - 0.5) * 0.95
      const points = [root, root.clone().add(new Vector3(Math.cos(spin) * 0.075, 0.008, Math.sin(spin) * 0.073)),
        root.clone().add(new Vector3(Math.cos(spin) * 0.14, -0.16, Math.sin(spin) * 0.14)),
        root.clone().add(new Vector3(Math.cos(spin) * 0.15, -(0.26 + rng() * 0.29), Math.sin(spin) * 0.15))]
      main.add(curveMesh(points, 0.0024, twigs, 9, 4))
      sprays.push(new CatmullRomCurve3(points))
    }
  }
  const leaf = surface(2, 3, (u, v) => [(u - 0.5) * Math.sin(v * Math.PI) * 0.28, 0.16 * Math.sin(v * Math.PI), v])
  const leafTint = new Color()
  const young = new Color('#e2f5d2')
  const mature = new Color('#92b3a0')
  paintVertices(leaf, (x, _y, z) => leafTint.copy(mature).lerp(young, 0.82 * z + (Math.abs(x) < 0.006 ? 0.14 : 0)))
  const jade = new MeshStandardMaterial({
    side: DoubleSide, color: '#ffffff', vertexColors: true, roughness: 0.72, emissive: '#527a66', emissiveIntensity: 0.12,
  })
  jade.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `
      #include <emissivemap_fragment>
      float backlight = 1.0 - abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.48,0.69,0.51) * (0.11+0.28*backlight);
    `)
  }
  const leaves = new InstancedMesh(leaf, jade, sprays.length * 24)
  const transform = new Object3D()
  const ink = ['#487c67', '#69a385', '#80b297', '#a2c7a2', '#50967a', '#9bb98a'].map((c) => new Color(c))
  if (tint) {
    const foliage = new Color(tint)
    ink.forEach((color) => color.lerp(foliage, 0.68))
    jade.emissive.lerp(foliage, 0.38)
  }
  sprays.forEach((spray, i) => {
    for (let j = 0; j < 24; j++) {
      const at = 0.13 + 0.84 * j / 24
      const p = spray.getPointAt(at)
      const length = 0.036 + rng() * 0.047
      transform.position.copy(p)
      transform.rotation.set(0.32 + rng() * 0.87, j * Math.PI + rng() * 1.45, (rng() - 0.5) * 1.08)
      transform.scale.set(length * 0.77, length, length)
      transform.updateMatrix()
      leaves.setMatrixAt(i * 24 + j, transform.matrix)
      const color = ink[(i + Math.floor(rng() * 3) + Math.floor(at * 4)) % ink.length]
      leaves.setColorAt(i * 24 + j, color)
    }
  })
  tree.add(batchStatic(main), leaves)
  return tree
}

function lotus() {
  const prop = new Group()
  const petal = new MeshStandardMaterial({ side: DoubleSide, vertexColors: true, roughness: 0.64,
    emissive: '#e78c54', emissiveIntensity: 0.25 })
  const gold = new MeshStandardMaterial({ color: '#fbe0a0', emissive: '#ffc05b', emissiveIntensity: 2.10, roughness: 0.63 })
  const rootTone = new Color('#853849')
  const edgeTone = new Color('#f6ccb8')
  const shade = new Color()
  for (const inner of [false, true]) {
    const count = inner ? 7 : 10
    for (let i = 0; i < count; i++) {
      const geo = surface(6, 9, (u, v) => {
        const edge = u * 2 - 1
        const w = (inner ? 0.013 : 0.018) * Math.sin(v * Math.PI) ** 0.84
        return [edge * w, 0.009 + v ** 1.8 * (inner ? 0.039 : 0.025) + edge * edge * w * 0.33,
          0.005 + v * (inner ? 0.032 : 0.055)]
      })
      paintVertices(geo, (x, _y, z) => shade.copy(rootTone).lerp(edgeTone, smooth(0.006, 0.054, z))
        .multiplyScalar(0.89 + 0.11 * Math.cos(x * 850 + z * 48)))
      const leaf = new Mesh(geo, petal)
      leaf.rotation.y = (i + Number(inner) * 0.47) * TAU / count
      prop.add(leaf)
    }
  }
  const green = physical('#4d7c65', 0.38, 0.22, 0.54)
  const leaf = new Mesh(new CylinderGeometry(0.057, 0.050, 0.014, 14), green)
  const core = new Mesh(new SphereGeometry(0.011, 14, 8), gold)
  core.scale.y = 0.72
  core.position.y = 0.035
  prop.add(leaf, core)
  for (let i = 0; i < 9; i++) {
    const angle = i * TAU / 9
    const stamen = cylinder(0.0018, 0.014, gold, 0.039, 6)
    stamen.position.x = Math.cos(angle) * 0.012
    stamen.position.z = Math.sin(angle) * 0.012
    prop.add(stamen)
  }
  return Object.assign(batchStatic(prop), { core: gold })
}

function rainField(count: number) {
  const rng = random(7014)
  const geometry = new BufferGeometry()
  const positions = new Float32Array(count * 6)
  const lengths = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.52) * 9.2
    const z = (rng() - 0.5) * 6.5
    const y = rng() * 3.8
    positions.set([x, y, z, x, y, z], i * 6)
    lengths[i * 2 + 1] = 0.027 + rng() * 0.059
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aTrail', new Float32BufferAttribute(lengths, 1))
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, strength: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute float aTrail;
      varying float depth;
      void main() {
        vec3 p = position;
        float speed = 1.81 + fract(abs(p.z)*12.3) * 0.7;
        p.y = mod(p.y-time*speed,3.8)-0.35 + aTrail;
        p.x += p.y*0.12;
        vec4 view = modelViewMatrix * vec4(p,1.0);
        depth = view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float strength;
      varying float depth;
      void main() {
        gl_FragColor = vec4(0.30,0.48,0.55, strength * (0.05+0.16*smoothstep(-9.0,-3.0,depth)));
      }
    `,
  })
  const mesh = new LineSegments(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.layers.set(ATMOSPHERE_LAYER)
  return mesh
}

class RainRipples {
  readonly mesh: InstancedMesh<RingGeometry, ShaderMaterial>
  private readonly drops: { x: number; z: number; start: number; speed: number }[]
  private readonly transform = new Object3D()
  private readonly alpha: InstancedBufferAttribute

  constructor() {
    const rng = random(4431)
    const geometry = new RingGeometry(0.91, 1.0, 30)
    this.drops = Array.from({ length: 39 }, () => {
      const z = (rng() - 0.5) * 1.86
      return { z, x: canal.center(z) + (rng() - 0.5) * canal.width(z) * 1.28, start: rng(), speed: 0.55 + rng() * 0.9 }
    })
    this.alpha = new InstancedBufferAttribute(new Float32Array(this.drops.length), 1)
    geometry.setAttribute('ringOpacity', this.alpha)
    this.mesh = new InstancedMesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */ `
        attribute float ringOpacity;
        varying float opacity;
        void main() {
          opacity=ringOpacity;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
        }
      `,
      fragmentShader: 'varying float opacity; void main(){gl_FragColor=vec4(0.33,0.67,0.64,opacity);}',
    }), this.drops.length)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.transform.rotation.x = -Math.PI / 2
  }

  update(time: number, treble: number) {
    for (const [i, drop] of this.drops.entries()) {
      const phase = (time * drop.speed + drop.start) % 1
      this.transform.position.set(drop.x, 0.0675, drop.z)
      this.transform.scale.setScalar(0.006 + phase * 0.078)
      this.transform.updateMatrix()
      this.mesh.setMatrixAt(i, this.transform.matrix)
      this.alpha.setX(i, (1 - phase) ** 1.75 * (0.42 + treble * 0.30))
    }
    this.alpha.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true
  }
}

export class JiangnanWorld implements WorldPlugin {
  private readonly root = new Group()
  private readonly stone = new IslandTerrain(1.19, canal, { ground: '#697d7d', damp: '#455b61', rim: '#394b53' }, 846)
  private readonly bowReflection = new Vector4(0, 0, 0, 0)
  private readonly bowPosition = new Vector3()
  private readonly water = new StreamWater(canal, 1.19, '#246d69', [
    new Vector4(0.12, 0.20, 0.30, 0.62), new Vector4(-0.52, 0.53, 0.19, 0.27),
    new Vector4(-0.56, 0.03, 0.18, 0.25), this.bowReflection,
  ])
  private readonly pavilion = waterPavilion()
  private readonly bridge = archedBridge('stone', 0.64, 0.285)
  private readonly pavers = courtyard(this.stone)
  private readonly courts = walkableFloor(new Group(), (x, z) => floorHeight(this.pavers, x, z))
  private readonly willows = [willow(1271), willow(932)]
  private readonly boat = sampan()
  private readonly lanterns = [lotus(), lotus(), lotus(), lotus(), lotus()]
  private readonly rain = rainField(570)
  private readonly ripples = new RainRipples()
  private readonly props: { object: Object3D; start: number }[] = []
  private readonly obstacles: ExploreObstacle[] = []
  private readonly spots: readonly ExploreSpot[] = [
    { id: 'bluestone-bridge', label: '青石拱桥', position: [canal.center(0.43) - 0.02, 0.157, 0.432], lookAt: [-0.441, 0.104, 0.026] },
    { id: 'water-pavilion', label: '水亭廊前', position: [0.181, 0.168, 0.293], lookAt: [0.262, 0.454, -0.048] },
    { id: 'willow-bank', label: '垂柳岸边', position: [-0.865, 0.128, -0.145], lookAt: [-0.386, 0.211, 0.338] },
    { id: 'courtyard', label: '青石庭院', position: [0.708, 0.253, 0.619], lookAt: [0.115, 0.366, -0.261] },
  ]

  private mount(object: Object3D, x: number, z: number, start: number) {
    object.position.set(x, this.stone.height(x, z) - 0.011, z)
    this.props.push({ object, start })
    groundProp(object,this.willows.some(tree=>tree===object)?'tree':'building',object===this.bridge?-.13:object===this.pavilion.mesh?.55:.18)
    this.root.add(object)
  }

  build(group: Group) {
    this.root.name = 'Jiangnan water town'
    tagInteractive(this.water.mesh,'water')
    tagInteractive(this.boat,'boat')
    this.lanterns.forEach(lantern=>tagInteractive(lantern,'lantern'))
    const courts = this.courts
    courts.add(this.pavers, terrainPebbles(this.stone, 310, 643))
    courts.add(cliffLedges(this.stone,846,'#59676b','garden'))
    this.props.push({ object: courts, start: 0.35 })
    this.mount(this.pavilion.mesh, 0.26, -0.23, 0.43)
    this.pavilion.mesh.rotation.y = -0.19
    const bridge = this.bridge
    bridge.rotation.y = -0.41
    this.mount(bridge, canal.center(0.43), 0.43, 0.47)
    bridge.position.y = 0.094
    this.mount(this.willows[0], -0.76, -0.32, 0.49)
    this.mount(this.willows[1], 0.69, -0.35, 0.61)
    const rocks = new Group()
    const pathRock = placedRock('#5d7475', new Vector3(0.18, 0.09, 0.135), 543)
    rocks.add(pathRock)
    this.mount(rocks, 0.88, 0.16, 0.44)
    this.obstacles.push(solidBox(this.pavilion.mesh, 0.385, 0.277),
      solidBox(this.pavilion.mesh, 0.028, 0.288, -0.471, -0.072),
      solidBox(this.pavilion.mesh, 0.028, 0.288, 0.471, -0.072),
      solidCircle(-0.76, -0.32, 0.054), solidCircle(0.69, -0.35, 0.054), solidCircle(0.88, 0.16, 0.111))
    this.root.add(courts, this.stone.ground, this.stone.rim, this.water.mesh, this.rain, this.ripples.mesh, this.boat, ...this.lanterns)
    group.add(this.root)
  }

  getSurfaceHeight(x: number, z: number) {
    return Math.max(this.stone.walkHeight(x, z), floorHeight(this.courts, x, z),
      floorHeight(this.bridge, x, z), floorHeight(this.pavilion.mesh, x, z))
  }

  getExploreSpots() { return this.spots }
  getExploreObstacles() { return this.obstacles }
  getWalkRadius(angle: number) { return shore(angle, this.stone.radius) - 0.045 }

  private boatPosition(angle: number) {
    const z = 0.79 * Math.sin(angle)
    const x = canal.center(z) + Math.cos(angle) * 0.046
    return new Vector2(x, z)
  }

  update(_dt: number, time: number, growth: number, audio: AudioFeatures) {
    this.stone.update(growth)
    this.water.update(time, growth, audio)
    for (const { object, start } of this.props) grow(object, spring(start, start + 0.36, growth))
    this.willows[0].rotation.z = Math.sin(time * 0.74) * (0.024 + audio.mid * 0.035)
    this.willows[1].rotation.x = Math.cos(time * 0.87) * (0.034 + audio.treble * 0.025)
    const angle = time * 0.24 + 0.38
    const p = this.boatPosition(angle)
    const next = this.boatPosition(angle + 0.012)
    this.boat.position.set(p.x, 0.062 + 0.005 * Math.sin(time * 2), p.y)
    this.boat.rotation.set(0.035 * Math.sin(time * 1.73), Math.atan2(next.x - p.x, next.y - p.y), Math.sin(time * 2.1) * 0.035)
    const afloat = smooth(0.49, 0.80, growth)
    grow(this.boat, afloat)
    this.boat.innerLight.intensity = afloat * (0.021 + Math.sin(time * 3.8) * 0.004)
    this.boat.updateMatrix()
    this.bowPosition.set(0.013, 0.154, 0.177).applyMatrix4(this.boat.matrix)
    this.bowReflection.set(this.bowPosition.x, this.bowPosition.z, this.bowPosition.y - 0.066, afloat * 0.71)
    this.lanterns.forEach((lotus, i) => {
      const z = -0.69 + ((time * (0.018 + i * 0.003) + i * 0.37) % 1.57)
      lotus.position.set(canal.center(z) + (i % 2 ? -0.107 : 0.123), 0.063 + 0.004 * Math.sin(time * 2.5 + i), z)
      lotus.rotation.y = time * 0.39 + i
      lotus.core.emissiveIntensity = 1.85 + 0.27 * Math.sin(time * 2.6 + i)
      grow(lotus, spring(0.57 + i * 0.027, 0.89 + i * 0.023, growth))
    })
    this.pavilion.light.intensity = smooth(0.5, 0.86, growth) * (0.43 + audio.bass * 0.38 + 0.039 * Math.cos(time * 3.9))
    this.boat.innerLight.intensity += afloat * audio.mid * 0.006
    this.rain.material.uniforms.time.value = time
    this.rain.material.uniforms.strength.value = 0.83 + audio.treble * 0.50
    this.ripples.mesh.visible = growth > 0.40
    this.ripples.update(time, MathUtils.clamp(audio.treble, 0, 1))
  }

  dispose() {
    this.root.removeFromParent()
    disposeGroup(this.root)
  }
}
import { groundProp, tagInteractive } from '../engine/WorldInteraction'
