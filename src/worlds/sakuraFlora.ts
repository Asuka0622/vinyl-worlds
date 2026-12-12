import {
  BufferGeometry, CatmullRomCurve3, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh,
  Mesh, MeshStandardMaterial, Object3D, Sphere, Vector3,
} from 'three'
import { flowerGeometry, petalGeometry } from '../engine/floralGeometry'
import { meshBatch, paintVertices, random, surface, TAU } from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import { ATMOSPHERE_LAYER } from '../engine/PlanarMirror'
import type { AudioFeatures } from '../types'

const vector = (p: number[]) => new Vector3(p[0], p[1], p[2])
const up = new Vector3(0, 1, 0)

interface BlossomBounce {
  position: { value: Vector3 }
  strength: { value: number }
}

export function cherryTree(seed: number, flowers: number, options?: { sweep?: boolean; bounce?: BlossomBounce; foliage?: string }) {
  const rng = random(seed)
  const bark = surfaceDetail(new MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }), 'bark', 0.87)
  const limbs: BufferGeometry[] = []
  const twigs: BufferGeometry[] = []
  const crowns: { at: Vector3; direction: Vector3; spread: number; drape: number }[] = []
  const low = new Color('#20191e')
  const high = new Color('#4f423e')
  const tint = new Color()

  function branch(points: Vector3[], radius: number, tip: number, density: number, sides: number, major = true) {
    const curve = new CatmullRomCurve3(points)
    const frames = curve.computeFrenetFrames(density, false)
    const step = curve.getSpacedPoints(density)
    const phase = rng() * TAU
    const geometry = surface(sides, density, (u, v) => {
      const i = Math.round(v * density)
      const a = (1 - u) * TAU
      const knot = 1 + 0.17 * Math.cos(a * 3 + v * 6 + phase) + 0.11 * Math.sin(a * 5 - v * 9)
      const r = (tip + (radius - tip) * (1 - v) ** 1.18) * knot
      const point = step[i].clone()
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r)
      return [point.x, point.y, point.z]
    })
    const uv = geometry.attributes.uv
    paintVertices(geometry, (x, y, z, i) => tint.copy(low).lerp(high, 0.21 + 0.35 * Math.sin(uv.getX(i) * 24.0 + phase + Math.sin(y * 14) * 0.70) +
      0.13 * Math.sin(y * 43 + x * 37 + z * 29) + rng() * 0.36))
    const repeat = Math.max(0.65, curve.getLength() / 0.58)
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * repeat + phase / TAU)
    const batch = major ? limbs : twigs
    batch.push(geometry)
    return curve
  }

  const trunk = branch([
    [0, 0, 0], [0.035, 0.16, 0.008], [-0.014, 0.36, -0.025], [0.032, 0.57, -0.053],
    [-0.092, 0.78, -0.020], [-0.061, 1.01, -0.079], [-0.192, 1.22, -0.112], [-0.197, 1.39, -0.085],
  ].map(vector), 0.084, 0.006, 38, 13)
  for (let i = 0; i < 7; i++) {
    const a = rng() * 0.56 + i * TAU / 7
    const tip = new Vector3(Math.cos(a) * (0.14 + rng() * 0.11), -0.002, Math.sin(a) * (0.16 + rng() * 0.10))
    const buttress = tip.clone().multiplyScalar(0.43)
    buttress.y = 0.044
    branch([new Vector3(0.015, 0.127, 0), buttress, tip], 0.033, 0.003, 12, 7)
  }
  const arms = [
    [0.31, -0.59, 0.65, 0.24, 0.14], [0.40, 0.57, 0.88, 0.17, 0.07], [0.53, -0.60, 1.07, -0.20, 0.01],
    [0.53, 0.39, 1.23, -0.35, 0], [0.61, 0.43, 1.19, 0.31, 0], [0.68, -0.51, 1.34, 0.12, 0.03],
    [0.76, 0.17, 1.46, -0.25, 0], [0.81, -0.41, 1.50, -0.16, 0], [0.87, -0.15, 1.61, 0.07, 0],
  ]
  if (options?.sweep) arms.push(
    [0.36, -0.23, 0.78, 0.62, 0.66], [0.45, 0.27, 0.83, 0.67, 0.56], [0.51, -0.49, 0.90, 0.49, 0.40],
  )
  for (const [start, x, y, z, drape] of arms) {
    const joint = trunk.getPointAt(start)
    const end = new Vector3(x, y + (rng() - 0.5) * 0.09, z)
    const delta = end.clone().sub(joint)
    const bend = joint.clone().addScaledVector(delta, 0.34)
      .add(new Vector3((rng() - 0.5) * 0.12, 0.08, (rng() - 0.5) * 0.13))
    const dip = joint.clone().addScaledVector(delta, 0.71)
    dip.y += drape * 0.27 - 0.039
    const major = branch([joint, bend, dip, end], 0.042 - 0.024 * start, 0.0042, 20, 9)
    for (let fork = 0; fork < 5; fork++) {
      const at = 0.35 + fork * 0.156
      const base = major.getPointAt(at)
      const direction = major.getTangentAt(Math.min(1, at))
      const heading = (fork % 2 ? -1 : 1) * (0.63 + rng() * 0.9)
      const side = direction.clone().applyAxisAngle(up, heading)
      side.y = 0.15 + rng() * 0.73 - drape * (0.59 + rng() * 0.39)
      side.normalize()
      const reach = 0.12 + rng() * 0.184
      const middle = base.clone().addScaledVector(side, reach * 0.56)
      middle.y -= 0.034
      const twigTip = base.clone().addScaledVector(side, reach)
      const twig = branch([base, middle, twigTip], 0.0084 - at * 0.003, 0.0013, 8, 5, false)
      crowns.push({ at: twigTip, direction: side, spread: 0.067 + rng() * 0.067, drape })
      if (fork > 0) crowns.push({ at: twig.getPointAt(0.62), direction: side, spread: 0.04 + rng() * 0.067, drape })
      for (let t = 0; t < 2; t++) {
        const littleBase = twig.getPointAt(0.46 + t * 0.24)
        const twigHeading = side.clone().applyAxisAngle(up, (t ? 1 : -1) * (0.52 + rng()))
        const littleTip = littleBase.clone().addScaledVector(twigHeading, 0.057 + rng() * 0.115)
        littleTip.y += 0.024 - drape * (0.029 + rng() * 0.075)
        branch([littleBase, littleBase.clone().lerp(littleTip, 0.56), littleTip], 0.0028, 0.00055, 4, 4, false)
        crowns.push({ at: littleTip, direction: twigHeading, spread: 0.051 + rng() * 0.054, drape })
      }
    }
  }

  const tree = new Group()
  tree.add(meshBatch(limbs, bark))
  const fineBranches = meshBatch(twigs, bark, false)
  fineBranches.layers.set(ATMOSPHERE_LAYER)
  tree.add(fineBranches)
  const petalMaterial = new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, color: '#ffffff', roughness: 0.82,
    emissive: '#bc789f', emissiveIntensity: 0.12,
  })
  const bounce = options?.bounce ?? {position:{value:new Vector3()},strength:{value:0}}
  if (bounce) {
    petalMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uShojiPosition = bounce.position
      shader.uniforms.uShojiStrength = bounce.strength
      shader.vertexShader = 'varying vec3 vBlossomWorld;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvBlossomWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;',
      )
      shader.fragmentShader = /* glsl */ `
        varying vec3 vBlossomWorld;
        uniform vec3 uShojiPosition;
        uniform float uShojiStrength;
      ` + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        vec3 backlight = normalize(mat3(viewMatrix)*vec3(.49,.65,-.83));
        float rim = pow(1.-abs(clamp(dot(normal,normalize(vViewPosition)),-1.,1.)),2.);
        totalEmissiveRadiance += vec3(1.,.61,.24)*(.18+rim)*max(0.,dot(-normal,backlight))*.68;
        vec3 toShoji = uShojiPosition - vBlossomWorld;
        float height = -toShoji.y;
        float spill = exp(-dot(toShoji,toShoji)*1.26) * smoothstep(0.03,0.24,height) * (1.0-smoothstep(0.64,1.35,height));
        float transmission = 0.54 + 0.46 * max(0.0,-dot(normal,normalize(mat3(viewMatrix)*toShoji)));
        totalEmissiveRadiance += vec3(1.0,0.27,0.085) * uShojiStrength * spill * transmission * (0.19 + 0.87*diffuseColor.r);
      `)
    }
  }
  const blossoms = new InstancedMesh(flowerGeometry(5, false, true), petalMaterial, flowers)
  const palette = ['#f7bdd4', '#f4d4e5', '#e99cbd', '#fff1f6', '#f8cddb', '#d190af', '#efbabd'].map((c) => new Color(c))
  const shadowRose = new Color('#be779a')
  if (options?.foliage) {
    const color = new Color(options.foliage)
    const linen = new Color('#fff6e9')
    palette.forEach((swatch, i) => swatch.copy(color).multiplyScalar(0.77 + 0.055 * i).lerp(linen, (i % 4) * 0.13))
    shadowRose.copy(color).multiplyScalar(0.63)
    petalMaterial.emissive.copy(color)
  }
  const transform = new Object3D()
  for (let i = 0; i < flowers; i++) {
    const crown = crowns[i % crowns.length]
    const along = (rng() - 0.59) * crown.spread * 2.4
    const a = rng() * TAU
    const radius = Math.sqrt(rng()) * crown.spread * (0.73 + rng() * 0.49)
    transform.position.copy(crown.at).addScaledVector(crown.direction, along)
    transform.position.x += Math.cos(a) * radius
    transform.position.z += Math.sin(a) * radius * 0.87
    transform.position.y += (rng() + rng() - 0.89) * crown.spread * 0.92 - crown.drape * radius * rng()
    transform.rotation.set((rng() - 0.48) * 2.82, rng() * TAU, (rng() - 0.50) * 2.5)
    const size = 0.018 + rng() ** 1.6 * 0.021
    transform.scale.setScalar(size)
    transform.updateMatrix()
    blossoms.setMatrixAt(i, transform.matrix)
    tint.copy(palette[Math.floor(rng() * palette.length)]).lerp(shadowRose, Math.max(0, crown.at.y - transform.position.y) * 1.55)
    blossoms.setColorAt(i, tint)
  }
  blossoms.receiveShadow = false
  blossoms.layers.set(ATMOSPHERE_LAYER)
  tree.add(blossoms)
  return tree
}

export class PaperCrane {
  readonly bird = new Group()
  private swoop=-10
  private clock=0
  private readonly vertices: Float32BufferAttribute
  private readonly folds: { side: number; indices: number[]; rest: Vector3[] }[] = []

  constructor(coral: boolean) {
    const palette = (coral ? ['#ce8495', '#f1acae', '#f9c7ba', '#ed9fa5', '#cf7d8b', '#b47084']
      : ['#d3d6e0', '#f9eee0', '#fff7e7', '#ecebf0', '#b5c4d6', '#aab8cc']).map((color) => new Color(color))
    const positions: number[] = []
    const colors: number[] = []
    const faces: number[] = []
    const vertex = (x: number, y: number, z: number, tone: number) => {
      const index = positions.length / 3
      const color = palette[tone]
      positions.push(x, y, z)
      colors.push(color.r, color.g, color.b)
      return index
    }
    // Cross-sections run continuously from the raised tail through the body to the bent neck.
    const rings = [
      [-0.161, 0.045, 0.019, 0.018, 0.009], [-0.109, 0.023, 0.031, 0.021, 0.019],
      [-0.061, 0.010, 0.043, 0.041, 0.033], [0.044, 0.012, 0.040, 0.032, 0.037],
      [0.074, 0.027, 0.018, 0.022, 0.016], [0.091, 0.073, 0.011, 0.015, 0.013],
      [0.107, 0.115, 0.012, 0.012, 0.012], [0.132, 0.107, 0.008, 0.008, 0.009],
    ].map(([z, y, half, ridge, belly]) => [
      vertex(-half, y - belly * 0.22, z, 0), vertex(-half, y + ridge * 0.25, z, 1),
      vertex(0, y + ridge, z, 2), vertex(half, y + ridge * 0.25, z, 3),
      vertex(half, y - belly * 0.22, z, 4), vertex(0, y - belly, z, 5),
    ])
    const tail = vertex(0, 0.076, -0.204, 1)
    const beak = vertex(0, 0.084, 0.167, 2)
    const front = rings[rings.length - 1]
    for (let edge = 0; edge < 6; edge++) {
      const next = (edge + 1) % 6
      faces.push(tail, rings[0][edge], rings[0][next], front[edge], beak, front[next])
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let edge = 0; edge < 6; edge++) {
        const next = (edge + 1) % 6
        const a = rings[i][edge], b = rings[i][next]
        const c = rings[i + 1][edge], d = rings[i + 1][next]
        if (i !== 2 || (edge !== 0 && edge !== 3)) {
          faces.push(a, c, b, b, c, d)
          continue
        }
        // The wing roots reuse the torso's indices. Only the vertices beyond the hinge move.
        const side = edge === 0 ? -1 : 1
        const opening = [a, c, d, b]
        const rest = opening.map((_, j) => {
          const leading = j === 1 || j === 2
          const upper = side === 1 ? j < 2 : j >= 2
          return new Vector3(side * (leading ? 0.112 : 0.160), upper ? 0.030 : 0.020, leading ? 0.028 : -0.120)
        })
        const rim = rest.map((point, j) => vertex(point.x, point.y, point.z, side === 1 ? [3, 2, 4, 5][j] : [5, 4, 2, 1][j]))
        const tip = new Vector3(side * 0.248, 0.037, -0.044)
        const point = vertex(tip.x, tip.y, tip.z, 1)
        for (let j = 0; j < rim.length; j++) {
          const k = (j + 1) % rim.length
          faces.push(opening[j], opening[k], rim[j], opening[k], rim[k], rim[j], rim[j], rim[k], point)
        }
        this.folds.push({ side, indices: [...rim, point], rest: [...rest, tip] })
      }
    }
    const geometry = new BufferGeometry()
    this.vertices = new Float32BufferAttribute(positions, 3).setUsage(DynamicDrawUsage)
    geometry.setAttribute('position', this.vertices)
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    geometry.boundingSphere = new Sphere(new Vector3(), 0.31)
    const material = new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.83,
      emissive: coral ? '#a95148' : '#b9c5c7', emissiveIntensity: 0.085,
    })
    this.bird.add(new Mesh(geometry, material))
    tagInteractive(this.bird,'creature',()=>{this.swoop=this.clock})
  }

  update(time: number, index: number, audio: AudioFeatures) {
    const speed = index ? 0.61 : 0.54
    const a = time * speed + (index ? 2.3 : 0.21)
    const x = Math.sin(a) * (index ? 1.24 : 1.12)
    const z = Math.cos(a) * 0.69 + Math.sin(a * 2) * 0.30 - 0.20
    this.bird.position.set(x, 2.04 + index * 0.22 + Math.sin(a * 1.65) * 0.119, z)
    const dx = Math.cos(a) * 1.15
    const dz = -Math.sin(a) * 0.69 + Math.cos(a * 2) * 0.60
    this.bird.rotation.set(Math.cos(a * 1.65) * 0.14, Math.atan2(dx, dz), Math.sin(a) * 0.18)
    this.clock=time
    const dive=Math.min(1,Math.max(0,(time-this.swoop)/1.4))
    this.bird.position.y-=Math.sin(Math.PI*dive)*.55
    const flap = Math.sin(time * 8.4 + index * 2.4 + dive*TAU*3) * (0.48 + audio.treble * 0.14) + 0.17
    for (const { side, indices, rest } of this.folds) {
      const cosine = Math.cos(flap)
      const sine = Math.sin(flap) * side
      const hingeX = side * 0.040
      for (let i = 0; i < rest.length; i++) {
        const { x, y, z } = rest[i]
        this.vertices.setXYZ(indices[i], hingeX + (x - hingeX) * cosine - (y - 0.013) * sine,
          0.013 + (x - hingeX) * sine + (y - 0.013) * cosine, z)
      }
    }
    this.vertices.needsUpdate = true
  }
}

export class FallingPetals {
  readonly mesh: InstancedMesh
  private readonly transform = new Object3D()
  private readonly particles: { x: number; z: number; phase: number; size: number; speed: number }[]

  constructor(count: number, seed: number, tint?: string) {
    const rng = random(seed)
    this.mesh = new InstancedMesh(petalGeometry(), new MeshStandardMaterial({
      color: tint ?? '#f7cad5', side: DoubleSide, roughness: 0.70, emissive: tint ?? '#d5849f', emissiveIntensity: 0.15,
    }), count)
    this.mesh.frustumCulled = false
    this.mesh.layers.set(ATMOSPHERE_LAYER)
    this.particles = Array.from({ length: count }, (_, i) => {
      const near = i < count * 0.50
      const base = new Color().setHSL(0.92 + rng() * 0.07, 0.19 + rng() * 0.31, 0.43 + rng() * 0.34)
      if (tint) base.setScalar(0.54 + rng() * 0.46)
      this.mesh.setColorAt(i, base)
      return {
        x: (rng() - 0.57) * (near ? 3.2 : 10.8), z: (rng() - 0.48) * (near ? 2.2 : 7.3),
        phase: rng() * 23.0, size: 0.007 + rng() * rng() * 0.021, speed: 0.18 + rng() * 0.32,
      }
    })
  }

  update(time: number, growth: number, audio: AudioFeatures) {
    this.mesh.count = Math.floor(this.particles.length * Math.min(1, 0.12 + growth * 0.88))
    for (let i = 0; i < this.mesh.count; i++) {
      const p = this.particles[i]
      const a = time * (0.57 + p.speed) + p.phase
      const y = ((p.phase + 120 - time * p.speed) % 2.59 + 2.59) % 2.59 - 0.38
      const breeze = 0.51 + audio.treble * 0.40
      this.transform.position.set(p.x + Math.sin(a) * breeze, y, p.z + Math.cos(a * 0.86) * 0.42)
      this.transform.rotation.set(a * 2.06, a * 1.76, Math.sin(a * 1.12) * 1.22)
      this.transform.scale.setScalar(p.size)
      this.transform.updateMatrix()
      this.mesh.setMatrixAt(i, this.transform.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
import { tagInteractive } from '../engine/WorldInteraction'
