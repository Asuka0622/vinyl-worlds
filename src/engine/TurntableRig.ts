import {
  CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry,
  MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SphereGeometry, TubeGeometry, Vector2, Vector3,
  type BufferGeometry, type Texture,
} from 'three'
import type { BuiltinTrackId, TrackId, TurntableTheme, WorldDefinition } from '../types'
import { labelTexture } from './AlbumArtGenerator'
import { flowerGeometry } from './floralGeometry'
import { WORLDS } from '../worlds/registry'
import { batchStatic, box, canvas, cylinder, physical, standard, surface, TAU, texture } from './geometry'

export const RECORD_HEIGHT = 0.393
export const RECORD_RADIUS = 1.425

const bodyProfile = [
  [1.68, 0.046], [1.78, 0.055], [1.86, 0.080], [1.89, 0.108], [1.874, 0.126],
  [1.82, 0.146], [1.805, 0.172], [1.848, 0.181], [1.907, 0.195],
  [1.927, 0.221], [1.908, 0.248], [1.865, 0.273], [1.814, 0.286], [1.726, 0.297], [0.03, 0.299],
]
const rimSegments = 240
const armSweep = new CatmullRomCurve3([
  new Vector3(0.110, 0.027, -0.152), new Vector3(0, 0.010, 0), new Vector3(-0.20, 0.018, 0.24),
  new Vector3(-0.34, -0.004, 0.51), new Vector3(-0.428, -0.035, 0.76), new Vector3(-0.548, -0.084, 0.956),
])
const liftAxis = new Vector3(1.00, 0, 0.573).normalize()

function outline(angle: number, radius: number): [number, number] {
  const scallop = (0.122 * Math.cos(6 * angle + Math.PI / 6) + 0.012 * Math.cos(12 * angle + Math.PI / 3))
  const r = radius + scallop * radius / 1.9
  return [r * Math.cos(angle), r * Math.sin(angle) * 0.875]
}

function shell(profile: number[][], material: MeshPhysicalMaterial | MeshPhysicalMaterial[]) {
  const geometry = surface(rimSegments, profile.length - 1, (u, v) => {
    const [r, y] = profile[Math.round(v * (profile.length - 1))]
    const [x, z] = outline(u * TAU, r)
    return [x, y, z]
  })
  const mesh = new Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function rimAt(y: number) {
  const next = bodyProfile.findIndex(([, h]) => h >= y)
  const [r0, y0] = bodyProfile[next - 1]
  const [r1, y1] = bodyProfile[next]
  return MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0))
}

function embossedSakura(material: MeshPhysicalMaterial) {
  const motifs = 32
  const studs = new InstancedMesh(new IcosahedronGeometry(1, 0), material, motifs * 7)
  const dot = new Object3D()
  const normal = new Vector3()
  const front = new Vector3(0, 0, 1)
  for (let i = 0; i < motifs; i++) {
    for (let j = 0; j < 7; j++) {
      const petal = j * TAU / 5 + i * 0.54
      const offset = j < 5 ? Math.cos(petal) * 0.007 : j === 5 ? 0 : 0.060
      const y = 0.241 + (j < 5 ? Math.sin(petal) * 0.0065 : j === 5 ? 0 : -0.006)
      const a = (i + 0.31) * TAU / motifs + offset / 1.8
      const [x, z] = outline(a, rimAt(y) + 0.0026)
      const slope = (rimAt(y + 0.001) - rimAt(y - 0.001)) / 0.002
      normal.set(Math.cos(a), -slope, Math.sin(a) / 0.875).normalize()
      dot.position.set(x, y, z)
      dot.quaternion.setFromUnitVectors(front, normal)
      dot.scale.set(j < 5 ? 0.0045 : 0.0031, j < 5 ? 0.0039 : 0.0029, 0.0024)
      dot.updateMatrix()
      studs.setMatrixAt(i * 7 + j, dot.matrix)
    }
  }
  return studs
}

function glazedFinish(environment: Texture, grain: { value: number }, tint: { value: Color }) {
  const material = new MeshPhysicalMaterial({ envMap: environment, specularIntensity: 0.38, ior: 1.42 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLacquerGrain = grain
    shader.uniforms.uGlazeTint = tint
    shader.vertexShader = 'varying vec3 vLacquerPosition, vLacquerNormal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvLacquerPosition = position;\nvLacquerNormal = normal;',
    )
    shader.fragmentShader = /* glsl */ `
      varying vec3 vLacquerPosition, vLacquerNormal;
      uniform float uLacquerGrain;
      uniform vec3 uGlazeTint;

      vec3 grainNormal(vec3 n, vec3 dx, vec3 dy, vec2 gradient) {
        vec3 tangentX = cross(dy, n);
        vec3 tangentY = cross(n, dx);
        float det = dot(dx, tangentX);
        return normalize(max(abs(det), 1e-9) * n - sign(det) * (gradient.x * tangentX + gradient.y * tangentY));
      }
    ` + shader.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */ `
      #include <roughnessmap_fragment>
      vec2 timber = vLacquerPosition.xz + vec2(0.38, -0.28);
      float ring = length(timber * vec2(1.0, 1.20)) + 0.13 * vLacquerPosition.y
        + 0.048 * sin(timber.x*4.1 + timber.y*2.6) + 0.012 * cos(timber.y*9.0);
      float phase = ring * 57.0 + 0.63 * sin(ring*16.0);
      float grain = sin(phase) * (1.0-smoothstep(0.7, 2.4, fwidth(phase)));
      float grainHeight = uLacquerGrain * (0.00031 * grain + 0.00050 * sin(ring*24.0));
      roughnessFactor += uLacquerGrain * (0.010*grain + 0.009*sin(ring*24.0));
      diffuseColor.rgb *= 1.0 + uLacquerGrain * (0.043*grain + 0.041*sin(ring*24.0));
    `).replace('#include <clearcoat_normal_fragment_maps>', /* glsl */ `
      #include <clearcoat_normal_fragment_maps>
      vec3 dx = dFdx(-vViewPosition);
      vec3 dy = dFdy(-vViewPosition);
      vec2 gradient = vec2(dFdx(grainHeight), dFdy(grainHeight));
      normal = grainNormal(normal, dx, dy, gradient);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = grainNormal(clearcoatNormal, dx, dy, gradient * 0.62);
      #endif
    `).replace('#include <lights_fragment_end>', /* glsl */ `
      #include <lights_fragment_end>
      #ifdef USE_CLEARCOAT
        float deck = smoothstep(0.36, 0.92, abs(normalize(vLacquerNormal).y));
        clearcoatSpecularDirect *= mix(0.66, 0.32, deck) * mix(vec3(1.0), uGlazeTint, 0.36);
        clearcoatSpecularIndirect *= mix(0.46, 0.14, deck) * mix(vec3(1.0), uGlazeTint, 0.60);
      #endif
    `)
  }
  return material
}

function lathe(profile: number[][], material: MeshStandardMaterial, steps = 112) {
  const mesh = new Mesh(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), steps), material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function armTube(points: number[][], radius: number, material: MeshPhysicalMaterial) {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)))
  return new Mesh(new TubeGeometry(curve, 36, radius, 10), material)
}

function inlayBand(id: Exclude<BuiltinTrackId, 'sakura'>) {
  const { el, ctx } = canvas(2048, 96)
  const theme = WORLDS[id].turntable
  ctx.strokeStyle = theme.trim
  ctx.fillStyle = theme.trim
  ctx.lineWidth = id === 'jiangnan' ? 3.6 : 2.2
  for (let i = 0; i <= 48; i++) {
    const x = i * 2048 / 48
    if(id==='dragon-palace') {
      for(const radius of [12,18,24,30]) {
        ctx.beginPath();ctx.arc(x,66,radius,Math.PI,TAU);ctx.stroke()
      }
      ctx.fillRect(x-1,24,3,4)
      continue
    }
    if (id === 'sea-train') {
      ctx.beginPath()
      ctx.moveTo(x - 14, 64)
      ctx.bezierCurveTo(x + 1, 44, x - 3, 27, x + 9, 33)
      ctx.bezierCurveTo(x + 17, 34, x + 10, 50, x + 4, 46)
      ctx.quadraticCurveTo(x + 12, 60, x + 19, 64)
      ctx.stroke()
      continue
    }
    ctx.save()
    ctx.translate(x, 48)
    for (let petal = 0; petal < 5; petal++) {
      ctx.rotate(TAU / 5)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(-7, -10, -4, -18)
      ctx.lineTo(0, -15)
      ctx.lineTo(4, -18)
      ctx.quadraticCurveTo(7, -10, 0, 0)
      ctx.stroke()
    }
    ctx.restore()
    if (id === 'jiangnan') {
      ctx.beginPath()
      ctx.moveTo(x + 9, 63)
      ctx.quadraticCurveTo(x + 18, 82, x + 44, 61)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(x + 21, 66, 7, 3, -0.65, 0, TAU)
      ctx.fill()
    }
  }
  return texture(el)
}

function customEtching() {
  const { el, ctx } = canvas(1536, 96)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  for (let i = 0; i <= 64; i++) {
    const x = i * 24
    const h = i % 4 === 0 ? 20 : 8
    ctx.beginPath()
    ctx.moveTo(x - 8, 48)
    ctx.lineTo(x, 48 - h)
    ctx.lineTo(x + 8, 48)
    ctx.lineTo(x, 48 + h)
    ctx.closePath()
    ctx.stroke()
  }
  return texture(el)
}

function grooveSurface() {
  const vinyl = new MeshPhysicalMaterial({
    color: '#090e19', metalness: 0.13, roughness: 0.36,
    clearcoat: 0.39, clearcoatRoughness: 0.28, anisotropy: 0.31,
  })
  vinyl.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vGroove;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvGroove = position.xy;',
    )
    shader.fragmentShader = 'varying vec2 vGroove;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float grooveRadius = length(vGroove);
      float groovePhase = grooveRadius * 116.0;
      float cut = (0.5 + 0.5 * cos(groovePhase * 6.28318)) * (1.0 - smoothstep(0.18, 0.75, fwidth(groovePhase)));
      float band = 0.5 + 0.5 * sin(grooveRadius * 42.0 + 0.7 * sin(grooveRadius * 24.0));
      float arc = pow(0.5 + 0.5 * cos(atan(vGroove.y, vGroove.x) * 2.0 - 0.6), 8.0);
      float leadIn = pow(0.5 + 0.5*cos(grooveRadius * 192.0), 11.0);
      diffuseColor.rgb *= (0.65 + 0.30 * band + 1.68 * cut * arc + 0.3 * cut);
      diffuseColor.rgb += vec3(0.008,0.011,0.017) * leadIn * (0.46 + arc);
      `,
    ).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += band * 0.10 - cut * 0.09;')
  }
  const surface = new Mesh(new CircleGeometry(RECORD_RADIUS, 192), vinyl)
  surface.rotation.x = -Math.PI / 2
  surface.position.y = RECORD_HEIGHT
  surface.receiveShadow = true
  return surface
}

const bodyColor = new Color()
const shoulderColor = new Color()
const trimColor = new Color()
const metalColor = new Color()
const armColor = new Color()
const glazeColor = new Color()

function sculptedBlossom(petals: BufferGeometry, center: BufferGeometry, material: MeshPhysicalMaterial, gold: MeshPhysicalMaterial) {
  const bloom = new Group()
  const cup = new Mesh(petals, material)
  const curled = new Mesh(petals, material)
  curled.rotation.y = TAU / 10
  curled.position.y = 0.13
  curled.scale.set(0.57, 1.24, 0.57)
  bloom.add(cup, curled)
  for (let i = 0; i < 5; i++) {
    const angle = i * TAU / 5
    const stamen = new Mesh(center, gold)
    stamen.position.set(Math.cos(angle) * 0.125, 0.27 + (i % 2) * 0.071, Math.sin(angle) * 0.125)
    stamen.scale.set(0.043, 0.071, 0.043)
    bloom.add(stamen)
  }
  return bloom
}

export class TurntableRig {
  readonly root = new Group()
  readonly record = new Group()
  readonly island = new Group()
  readonly tonearm = new Group()
  private readonly swing = new Group()
  private readonly grain = { value: 1 }
  private readonly glazeTint = { value: new Color() }
  private readonly body: MeshPhysicalMaterial
  private readonly shoulder: MeshPhysicalMaterial
  private readonly trim = physical('#c7975b', 0.31, 0.64, 0.32)
  private readonly metal = physical('#af844d', 0.40, 0.60, 0.33)
  private readonly arm = physical('#d5a568', 0.25, 0.65, 0.48)
  private readonly counterweight = physical('#461420', 0.23, 0.15, 0.70)
  private readonly felt = standard('#090e16', 0.91)
  private readonly label = physical('#ffffff', 0.64, 0, 0.08)
  private readonly inlays = new Map<TrackId, Mesh>()
  private readonly ornaments = new Map<TrackId, Group>()
  private readonly customInlay: Mesh
  private readonly customInk = physical('#e0b687', .38, .54, .38)
  private readonly shaftOrnaments: Group
  private cue = 1

  constructor(environment: Texture) {
    this.body = glazedFinish(environment, this.grain, this.glazeTint)
    this.shoulder = glazedFinish(environment, this.grain, this.glazeTint)
    this.root.position.set(0.63, 0, 0.09)
    const plinth = shell(bodyProfile, [this.body, this.shoulder])
    const row = rimSegments * 6
    plinth.geometry.addGroup(0, row * 6, 0)
    plinth.geometry.addGroup(row * 6, row * 6, 1)
    plinth.geometry.addGroup(row * 12, row * (bodyProfile.length - 13), 0)
    this.root.add(plinth)
    for (const [y, thickness] of [[0.086, 0.0017], [0.117, 0.0019], [0.217, 0.0025], [0.270, 0.0019], [0.293, 0.0007]]) {
      const groove = shell([
        [rimAt(y - thickness) + 0.0015, y - thickness],
        [rimAt(y) + 0.0040, y],
        [rimAt(y + thickness) + 0.0015, y + thickness],
      ], this.trim)
      groove.castShadow = false
      this.root.add(groove)
    }
    for (const id of Object.keys(WORLDS) as BuiltinTrackId[]) {
      const paint = physical(id === 'sakura' ? '#ca9659' : '#ffffff', 0.43, id === 'jiangnan' ? 0.03 : 0.50, 0.28)
      paint.transparent = true
      paint.depthWrite = false
      if (id !== 'sakura') paint.map = inlayBand(id)
      const band = id === 'sakura' ? embossedSakura(paint) : id === 'jiangnan'
        ? shell(bodyProfile.slice(8, 13).map(([radius, y]) => [radius + 0.008, y]), paint)
        : shell(bodyProfile.slice(2, 5).map(([radius, y]) => [radius + 0.006, y]), paint)
      band.castShadow = false
      this.inlays.set(id, band)
      this.root.add(band)
    }
    this.customInk.map = customEtching()
    this.customInk.transparent = true
    this.customInk.depthWrite = false
    this.customInlay = shell(bodyProfile.slice(8, 13).map(([radius, y]) => [radius + .009, y]), this.customInk)
    this.customInlay.castShadow = this.customInlay.visible = false
    this.root.add(this.customInlay)
    for (const [x, z] of [[-1.01, -0.76], [1.01, -0.76], [-0.86, 0.95], [0.86, 0.95]]) {
      const foot = cylinder(0.18, 0.056, this.felt, 0.033, 36)
      foot.position.set(x, 0.033, z)
      this.root.add(foot)
    }
    this.root.add(
      lathe([[0.05, 0.288], [1.47, 0.288], [1.52, 0.302], [1.534, 0.313], [1.534, 0.339], [1.52, 0.354], [1.46, 0.363], [0.05, 0.363]], this.felt),
      lathe([[1.522, 0.305], [1.543, 0.314], [1.543, 0.322], [1.531, 0.325]], this.trim),
      lathe([[1.490, 0.354], [1.520, 0.356], [1.518, 0.366], [1.482, 0.372]], this.metal),
    )
    this.root.add(this.record)
    this.record.add(
      lathe([[0.04, 0.361], [1.432, 0.361], [1.445, 0.372], [1.445, 0.383], [1.425, RECORD_HEIGHT - 0.0015]], physical('#070a10', 0.24, 0.30, 0.6)),
      grooveSurface(),
    )
    const labelPlane = new Mesh(new CircleGeometry(0.275, 80), this.label)
    labelPlane.rotation.x = -Math.PI / 2
    labelPlane.position.y = RECORD_HEIGHT + 0.0009
    labelPlane.receiveShadow = true
    const spindle = cylinder(0.018, 0.019, this.metal, RECORD_HEIGHT + 0.011, 24)
    this.record.add(labelPlane, spindle, this.island)
    this.island.position.y = RECORD_HEIGHT + 0.001

    const pod = new Group()
    pod.position.set(1.88, 0, -0.53)
    pod.add(
      lathe([[0, 0.024], [0.34, 0.024], [0.40, 0.043], [0.39, 0.078], [0.35, 0.095], [0, 0.095]], this.body, 80),
      lathe([[0.32, 0.067], [0.40, 0.077], [0.44, 0.102], [0.47, 0.151], [0.48, 0.205], [0.47, 0.244], [0.43, 0.265], [0, 0.266]], this.shoulder, 80),
      lathe([[0.447, 0.127], [0.459, 0.139], [0.462, 0.146], [0.454, 0.148]], this.trim, 80),
      lathe([[0.468, 0.235], [0.483, 0.248], [0.473, 0.256], [0.435, 0.267]], this.trim, 80),
      lathe([[0, 0.267], [0.15, 0.268], [0.176, 0.292], [0.176, 0.31], [0.12, 0.332], [0, 0.332]], this.metal, 64),
      cylinder(0.109, 0.085, this.trim, 0.373),
      cylinder(0.077, 0.096, this.body, 0.456),
      cylinder(0.091, 0.020, this.arm, 0.419, 48),
      cylinder(0.082, 0.014, this.trim, 0.495, 40),
    )
    this.root.add(pod)
    this.tonearm.position.set(0, 0.52, 0)
    pod.add(this.tonearm)
    this.tonearm.add(this.swing)
    const tube = new Mesh(new TubeGeometry(armSweep, 48, 0.017, 10), this.arm)
    tube.castShadow = true
    const counter = new Group()
    counter.position.set(0.071, 0.021, -0.103)
    counter.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0.43, 0.62, -0.68).normalize())
    counter.add(
      lathe([[0, -0.01], [0.032, 0.0], [0.059, 0.041], [0.073, 0.098], [0.067, 0.157],
        [0.049, 0.214], [0.027, 0.259], [0.011, 0.285], [0, 0.297]], this.counterweight, 36),
      lathe([[0.028, 0.003], [0.046, 0.015], [0.052, 0.030], [0.052, 0.037]], this.trim, 36),
    )
    const headshell = box(0.048, 0.027, 0.092, this.counterweight, -0.554, -0.089, 0.966)
    headshell.rotation.y = -0.51
    headshell.rotation.x = 0.15
    const needleLength = 0.027
    const needle = new Mesh(new ConeGeometry(0.006, needleLength, 10), this.metal)
    needle.rotation.z = Math.PI
    needle.position.set(-0.573, RECORD_HEIGHT - this.tonearm.position.y + needleLength / 2, 1.00)
    this.shaftOrnaments = this.makeShaftOrnaments()
    this.swing.add(tube, counter, headshell, needle, this.shaftOrnaments)
    const hits = new Mesh(new SphereGeometry(1, 12, 8), physical('#ffffff', 1, 0, 0))
    hits.material.colorWrite = hits.material.depthWrite = false
    hits.scale.set(0.24, 0.20, 0.60)
    hits.position.set(-0.29, 0.03, 0.42)
    hits.rotation.y = -0.51
    this.swing.add(hits)

    for (const id of Object.keys(WORLDS) as BuiltinTrackId[]) {
      const bloom = this.makeOrnaments(id)
      this.ornaments.set(id, bloom)
      pod.add(bloom)
    }
    this.select(WORLDS.sakura)
    this.setCue(1)
  }

  private makeOrnaments(id: BuiltinTrackId) {
    const group = new Group()
    const theme = WORLDS[id].turntable
    const flower = new MeshPhysicalMaterial({
      color: theme.ornament, vertexColors: true, side: DoubleSide,
      roughness: 0.54, clearcoat: 0.40, emissive: theme.ornament, emissiveIntensity: 0.18,
    })
    const stem = physical(id === 'jiangnan' ? '#577764' : '#6b3e36', 0.43, 0.22, 0.6)
    if (id === 'sea-train') {
      const compass = cylinder(0.119, 0.034, this.trim, 0.325, 56)
      compass.position.x = 0.22
      const face = cylinder(0.097, 0.035, this.body, 0.329, 56)
      face.position.x = 0.22
      group.add(compass, face)
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8
        const tick = box(0.011, 0.002, i % 2 ? 0.026 : 0.064, this.trim, 0.22 + 0.04 * Math.sin(a), 0.348, 0.04 * Math.cos(a))
        tick.rotation.y = a
        group.add(tick)
      }
      return batchStatic(group)
    }
    const sculpt = flowerGeometry(id === 'sakura' ? 5 : 8, id === 'jiangnan')
    const center = new IcosahedronGeometry(1, 0)
    const count = id === 'sakura' ? 9 : 7
    for (let i = 0; i < count; i++) {
      const a = i * 2.29 + 0.4
      const x = Math.cos(a) * (0.13 + (i % 4) * 0.037)
      const z = Math.sin(a) * (0.14 + (i % 3) * 0.033)
      const y = 0.350 + (i % 4) * 0.043
      group.add(armTube([[x * 0.52, 0.265, z * 0.6], [x, y - 0.022, z], [x + 0.011, y, z + 0.011]], 0.009, stem))
      const bud = id === 'sakura' ? sculptedBlossom(sculpt, center, flower, this.trim) : new Mesh(sculpt, flower)
      bud.position.set(x + 0.011, y, z + 0.011)
      bud.scale.setScalar(0.049 + (i % 3) * 0.014)
      bud.rotation.set(0.29 + (i % 3) * 0.31, i * 1.5, 0.41 - i * 0.12)
      group.add(bud)
    }
    return batchStatic(group)
  }

  private makeShaftOrnaments() {
    const detail = new Group()
    const petals = flowerGeometry()
    const center = new IcosahedronGeometry(1, 0)
    const pink = new MeshPhysicalMaterial({
      color: '#f2aec4', side: DoubleSide, vertexColors: true, roughness: 0.53,
      clearcoat: 0.30, emissive: '#984d67', emissiveIntensity: 0.28,
    })
    for (const [at, reach, size, angle] of [[0.32, -0.051, 0.041, 0.22], [0.55, 0.056, 0.047, -0.49], [0.71, -0.038, 0.032, 0.72]]) {
      const stem = armSweep.getPointAt(at)
      const tip = stem.clone().add(new Vector3(reach, 0.035, reach * 0.49))
      const joint = stem.clone().lerp(tip, 0.48).add(new Vector3(0, 0.002, 0.013))
      detail.add(armTube([stem.toArray(), joint.toArray(), tip.toArray()], 0.0048, this.arm))
      const bloom = sculptedBlossom(petals, center, pink, this.trim)
      bloom.position.copy(tip)
      bloom.scale.setScalar(size)
      bloom.rotation.set(0.46, angle, -0.37)
      detail.add(bloom)
    }
    return batchStatic(detail)
  }

  select({ track, turntable }: WorldDefinition) {
    this.label.map?.dispose()
    this.label.map = labelTexture(track, turntable.label)
    this.label.needsUpdate = true
    this.applyTheme(turntable, turntable, 1)
  }

  applyTheme(from: TurntableTheme, to: TurntableTheme, t: number) {
    this.body.color.set(from.body).lerp(bodyColor.set(to.body), t)
    this.shoulder.color.set(from.shoulder).lerp(shoulderColor.set(to.shoulder), t)
    this.trim.color.set(from.trim).lerp(trimColor.set(to.trim), t)
    this.metal.color.set(from.metal).lerp(metalColor.set(to.metal), t)
    this.arm.color.set(from.arm).lerp(armColor.set(to.arm), t)
    this.customInk.color.set(from.ornament).lerp(armColor.set(to.ornament), t)
    this.glazeTint.value.set(from.glazeTint).lerp(glazeColor.set(to.glazeTint), t)
    this.grain.value = MathUtils.lerp(from.woodGrain, to.woodGrain, t)
    for (const surface of [this.body, this.shoulder]) {
      surface.roughness = MathUtils.lerp(from.roughness, to.roughness, t)
      surface.clearcoat = MathUtils.lerp(from.clearcoat, to.clearcoat, t)
      surface.clearcoatRoughness = MathUtils.lerp(from.clearcoatRoughness, to.clearcoatRoughness, t)
      surface.envMapIntensity = MathUtils.lerp(from.environment, to.environment, t)
    }
    this.counterweight.color.copy(this.shoulder.color).multiplyScalar(1 + this.grain.value * 0.57)
    this.body.metalness = MathUtils.lerp(from.bodyMetalness, to.bodyMetalness, t)
    this.shoulder.metalness = this.body.metalness * 1.32
    this.trim.metalness = MathUtils.lerp(from.trimMetalness, to.trimMetalness, t)
  }

  fadeDetails(from: TrackId, to: TrackId, t: number) {
    for (const [id, band] of this.inlays) {
      const opacity = from === to ? Number(id === to) : id === from ? 1 - t : id === to ? t : 0
      band.visible = opacity > 0.01
      if (band.visible) (band.material as MeshPhysicalMaterial).opacity = opacity * (id === 'sakura' ? 0.90 : 1)
      const ornament = this.ornaments.get(id)!
      const size = Math.max(0.001, opacity)
      ornament.visible = opacity > 0.02
      ornament.position.y = 0.267 * (1 - size)
      ornament.scale.setScalar(size)
    }
    const custom = MathUtils.lerp(Number(!this.inlays.has(from)), Number(!this.inlays.has(to)), t)
    this.customInk.opacity = custom
    this.customInlay.visible = custom > .01
    this.shaftOrnaments.visible = (from === 'sakura' && t < 0.5) || (to === 'sakura' && t >= 0.5)
  }

  setCue(down: number) {
    this.cue = down
    this.swing.quaternion.setFromAxisAngle(liftAxis, -MathUtils.degToRad(9) * (1 - MathUtils.smoothstep(down, 0, 1)))
  }

  get cuePosition() { return this.cue }

  updateSpin(radians: number) { this.record.rotation.y = radians }

  get hitObjects(): Object3D[] { return [this.tonearm] }
}
