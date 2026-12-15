import {
  CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh,
  MeshStandardMaterial, PointLight, TubeGeometry, Vector2, Vector3, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  batchStatic, beveledBox, box, canvas, cylinder, paintVertices, physical, random, shareTexture, standard, surface, TAU, texture,
} from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import { walkableFloor } from './exploreNavigation'

export function curvedRoof(width: number, depth: number, rise: number, base: number, color: string, gold = false) {
  const roof = new Group()
  const tiles = surfaceDetail(new MeshStandardMaterial({
    vertexColors: true, metalness: 0.17, roughness: 0.49, side: DoubleSide,
  }), 'tile', 0.68)
  const main = new Color(color)
  const dark = new Color(color).multiplyScalar(0.63)
  const light = new Color(color).multiplyScalar(1.50)
  const tileColor = new Color()
  const darkTimber = standard(gold ? '#693c2a' : '#26303c', 0.55, 0.16)
  const fascia = standard(gold ? '#b58442' : '#46566d', 0.44, gold ? 0.49 : 0.17)
  const rafterWood = surfaceDetail(standard(gold ? '#65412c' : '#52372a', 0.73), 'wood', 0.68)
  // Hip panels rise to a short ridge. The eaves gain lift toward the corners.
  for (const direction of [-1, 1]) {
    for (const hip of [false, true]) {
      const count = hip ? Math.max(9, Math.round(depth * 21)) : Math.max(13, Math.round(width * 26))
      const point = (u: number, v: number): [number, number, number] => {
        const sweep = (u * 2 - 1)
        const pitch = 0.13 * v + 0.87 * v ** 1.64
        const curl = Math.pow(Math.abs(sweep), 5) * (1 - v) ** 2.6 * rise * 0.35
        const ridge = Math.pow(0.5 + 0.5 * Math.cos(u * count * TAU), 3)
        const horizontalSeam = Math.pow(0.5 + 0.5 * Math.cos(v * TAU * 7), 10)
        const y = base + rise * pitch + curl + (ridge * 0.009 + horizontalSeam * 0.0025) * (1 - (hip ? v * 0.94 : 0))
        const progress = 1 - (hip ? Math.min(0.997, v) : v)
        const edge = width / 2 * (1 - v * 0.43)
        if (hip) return [direction * edge, y, sweep * depth / 2 * progress]
        return [sweep * edge, y, direction * depth / 2 * (1 - v)]
      }
      const geo = surface(count * 5, 35, point)
      const uv = geo.attributes.uv
      paintVertices(geo, (_x, _y, _z, index) => {
        const u = uv.getX(index)
        const v = uv.getY(index)
        const shade = Math.cos(u * count * TAU) * 0.5 + 0.5
        const row = Math.cos(v * 7 * TAU) * 0.5 + 0.5
        return tileColor.copy(dark).lerp(main, 0.28 + (1 - shade) * 0.68)
          .lerp(light, shade ** 4 * 0.43 + row ** 9 * 0.17)
          .multiplyScalar(0.92 + 0.18 * Math.sin(Math.floor(u * count) * 5.126) ** 2)
      })
      const panel = new Mesh(geo, tiles)
      panel.receiveShadow = panel.castShadow = true
      roof.add(panel)
      const eaves = Array.from({ length: 18 }, (_, i) => new Vector3(...point(i / 17, 0)))
      eaves.forEach((p) => { p.y -= 0.009 })
      roof.add(curveMesh(eaves, 0.011, fascia, 24))
      for (let i = 1; i < count; i++) {
        const [x, y, z] = point(i / count, 0)
        const rolledEnd = new Mesh(new CylinderGeometry(0.009, 0.011, 0.025, 8), darkTimber)
        rolledEnd.position.set(x, y + 0.003, z)
        rolledEnd.rotation.x = hip ? 0 : Math.PI / 2
        rolledEnd.rotation.z = hip ? Math.PI / 2 : 0
        roof.add(rolledEnd)
        if (i % 2 === 0) {
          const inside = new Vector3(...point(i / count, 0.26))
          const outside = new Vector3(x, y, z)
          inside.y -= 0.026
          outside.y -= 0.026
          const rafter = beveledBox(0.015, 0.021, inside.distanceTo(outside) + 0.020, 0.002, rafterWood)
          rafter.position.copy(outside).lerp(inside, 0.49)
          rafter.lookAt(inside)
          roof.add(rafter)
        }
      }
    }
  }
  const length = width * 0.303
  const y = base + rise + 0.028
  const ridge = [new Vector3(-length - 0.032, y + 0.043, 0), new Vector3(-length * 0.78, y, 0),
    new Vector3(0, y - 0.006, 0), new Vector3(length * 0.78, y, 0), new Vector3(length + 0.032, y + 0.043, 0)]
  roof.add(curveMesh(ridge, 0.023, darkTimber, 36))
  roof.add(curveMesh(ridge.map((p) => p.clone().add(new Vector3(0, 0.018, 0))), 0.008, fascia, 34))
  for (const side of [-1, 1]) {
    const cap = new Mesh(new CylinderGeometry(0.029, 0.036, 0.037, 12), fascia)
    cap.position.set(side * (length + 0.033), y + 0.037, 0)
    cap.rotation.z = Math.PI / 2
    roof.add(cap)
    const gableW = width * 0.10
    roof.add(box(0.022, rise * 0.32, depth * 0.23, darkTimber, side * (length + gableW * 0.1), base + rise * 0.77, 0))
    for (let i = -2; i <= 2; i++) {
      roof.add(box(0.024, rise * (0.16 + (2 - Math.abs(i)) * 0.04), 0.008, fascia, side * (length + gableW * 0.12), base + rise * 0.77, i * depth * 0.037))
    }
  }
  return batchStatic(roof)
}

export function curveMesh(points: Vector3[], radius: number, material: Material, segments = 20, sides = 7) {
  const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), segments, radius, sides), material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

const paperTextures = new Map<string, ReturnType<typeof texture>>()

function paperTexture(seed: number, centerGlow: boolean) {
  const key = `${seed}/${centerGlow}`
  const cached = paperTextures.get(key)
  if (cached) return cached
  const { el, ctx } = canvas(512)
  ctx.scale(4, 4)
  const gradient = centerGlow
    ? ctx.createRadialGradient(64, 67, 3, 64, 66, 81)
    : ctx.createRadialGradient(64, 71, 6, 64, 81, 92)
  gradient.addColorStop(0, centerGlow ? '#fff5cf' : '#fff2c0')
  gradient.addColorStop(0.36, centerGlow ? '#ffcf8b' : '#ffc875')
  gradient.addColorStop(0.73, centerGlow ? '#dd8a48' : '#e89245')
  gradient.addColorStop(1, centerGlow ? '#9c532c' : '#ad5829')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const rng = random(seed)
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 3 ? 'rgba(90,39,22,0.085)' : 'rgba(255,229,163,0.11)'
    ctx.fillRect(rng() * 128, rng() * 128, rng() * 2, 0.5 + rng() * 2)
  }
  const paper = shareTexture(texture(el))
  paperTextures.set(key, paper)
  return paper
}

export function warmPaper(color: string, seed = 1, intensity = 1.4, centerGlow = false) {
  const paper = paperTexture(seed, centerGlow)
  return surfaceDetail(new MeshStandardMaterial({
    color: '#edd9bd', map: paper, emissive: color, emissiveMap: paper, emissiveIntensity: intensity, roughness: 0.78,
  }), 'washi', 0.32)
}

export function lattice(w: number, h: number, divisions: [number, number], paper: Material, frame: Material, style: 'shoji' | 'carved' = 'shoji') {
  const panel = new Group()
  panel.add(box(w, h, 0.013, paper))
  const [columns, rows] = divisions
  for (let i = 0; i <= columns; i++) {
    const edge = i === 0 || i === columns
    panel.add(box(edge ? 0.018 : 0.0068, h + 0.013, 0.017, frame, w * (i / columns - 0.5), 0, 0.010))
  }
  for (let i = 0; i <= rows; i++) {
    const edge = i === 0 || i === rows
    panel.add(box(w + 0.014, edge ? 0.017 : 0.0065, 0.018, frame, 0, h * (i / rows - 0.5), 0.010))
  }
  if (style === 'carved') {
    const cell = w / columns
    for (const y of [-h * 0.358, h * 0.358]) {
      for (let i = 0; i < columns; i++) {
        const x = w * ((i + 0.5) / columns - 0.5)
        for (const side of [-1, 1]) {
          for (const rise of [-1, 1]) {
            const cross = box(cell * 0.37, 0.0032, 0.010, frame, x + side * cell * 0.137, y + rise * cell * 0.10, 0.018)
            cross.rotation.z = side * rise * -0.63
            panel.add(cross)
          }
        }
      }
    }
  }
  return panel
}

function teaHouseTransom() {
  const details = new Group()
  const timber = standard('#38221c', 0.71)
  const trim = standard('#7b5138', 0.59, 0.09)
  details.add(box(0.734, 0.046, 0.036, timber, 0, 0.548, 0.272))
  for (let i = -5; i <= 5; i++) {
    details.add(box(0.006, 0.032, 0.010, trim, i * 0.057, 0.548, 0.291))
  }
  const { el, ctx } = canvas(256, 96)
  ctx.fillStyle = '#37231d'
  ctx.fillRect(0, 0, 256, 96)
  ctx.strokeStyle = '#a3774c'
  ctx.lineWidth = 3
  ctx.strokeRect(8, 8, 240, 80)
  ctx.fillStyle = '#ebc88a'
  ctx.font = '61px "Yu Mincho", "MS Mincho", SimSun, serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText('茶亭', 128, 50)
  const plaque = new MeshStandardMaterial({ map: texture(el), roughness: 0.66, emissive: '#9f6c48', emissiveIntensity: 0.045 })
  details.add(box(0.157, 0.060, 0.018, plaque, 0, 0.547, 0.326))

  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.94, side: DoubleSide })
  const shade = new Color()
  const cranberry = new Color('#583d3c')
  for (const side of [-1, 1]) {
    const drape = surface(16, 4, (u, v) => [side * 0.235 + (u - 0.5) * 0.25,
      0.562 - v * (0.050 + 0.008 * Math.sin(u * Math.PI)),
      0.315 + Math.sin(u * TAU * 2.2) * Math.sin(v * 1.7) * 0.009 + v * 0.009,
    ])
    paintVertices(drape, (x, y) => shade.copy(cranberry).multiplyScalar(0.82 + 0.21 * Math.cos(x * 54) + (y > 0.55 ? 0.11 : 0)))
    details.add(new Mesh(drape, cloth))
  }
  return details
}

function teaRoom(cedar: Material, glow: string) {
  const room = new Group()
  const tatami = surfaceDetail(standard('#a59a61', 0.94), 'tatami', 0.62)
  const binding = surfaceDetail(standard('#343746', 0.96), 'washi', 0.24)
  const lacquer = surfaceDetail(physical('#774831', 0.53, 0.03, 0.40), 'wood', 0.56)
  const ceramic = physical('#719584', 0.35, 0.04, 0.58)
  const tea = physical('#957948', 0.23, 0, 0.48)
  for (const x of [-0.162, 0.162]) {
    for (const z of [-0.165, 0, 0.165]) {
      room.add(beveledBox(0.319, 0.009, 0.161, 0.002, tatami, x, 0.150, z))
      for (const edge of [-0.153, 0.153]) room.add(box(0.011, 0.003, 0.161, binding, x + edge, 0.155, z))
    }
  }
  const table = new Group()
  table.position.set(-0.065, 0, -0.072)
  const tabletop = new Mesh(new CylinderGeometry(0.101, 0.096, 0.013, 32), lacquer)
  tabletop.position.y = 0.216
  table.add(tabletop)
  for (const x of [-0.058, 0.058]) {
    for (const z of [-0.052, 0.052]) table.add(beveledBox(0.015, 0.059, 0.016, 0.0024, lacquer, x, 0.181, z))
  }
  const pot = new Mesh(new LatheGeometry([
    [0, 0], [0.017, 0], [0.023, 0.005], [0.027, 0.014], [0.026, 0.024], [0.021, 0.033],
    [0.019, 0.035], [0.020, 0.038], [0.012, 0.043], [0.0045, 0.044], [0.0045, 0.052], [0, 0.052],
  ].map(([x, y]) => new Vector2(x, y)), 24), ceramic)
  pot.position.set(0, 0.223, -0.018)
  table.add(pot)
  table.add(curveMesh([
    new Vector3(-0.023, 0.240, -0.018), new Vector3(-0.032, 0.243, -0.018),
    new Vector3(-0.043, 0.253, -0.018), new Vector3(-0.047, 0.260, -0.018),
  ], 0.0056, ceramic, 10, 7))
  table.add(curveMesh([
    new Vector3(0.020, 0.253, -0.018), new Vector3(0.038, 0.257, -0.018),
    new Vector3(0.044, 0.244, -0.018), new Vector3(0.025, 0.237, -0.018),
  ], 0.0037, ceramic, 12, 6))
  const cupProfile = [[0, 0], [0.009, 0], [0.011, 0.004], [0.015, 0.016], [0.014, 0.018],
    [0.012, 0.017], [0.009, 0.005], [0, 0.005]].map(([x, y]) => new Vector2(x, y))
  for (const x of [-0.044, 0.044]) {
    const cup = new Mesh(new LatheGeometry(cupProfile, 20), ceramic)
    cup.position.set(x, 0.223, 0.048)
    const liquid = cylinder(0.0115, 0.002, tea, 0.234, 16)
    liquid.position.x = x
    liquid.position.z = 0.048
    table.add(cup, liquid)
  }
  // Recessed foot rings and a thin glazed lip catch the shoji light at eye level.
  for (const x of [-0.044, 0.044]) {
    const saucer = new Mesh(new LatheGeometry([
      [0, 0], [0.013, 0], [0.022, 0.0023], [0.022, 0.0034],
      [0.019, 0.0032], [0.010, 0.0006], [0, 0.0006],
    ].map(([r, y]) => new Vector2(r, y)), 20), lacquer)
    saucer.position.set(x, 0.2226, 0.048)
    table.add(saucer)
  }
  const trayRim = new Mesh(new LatheGeometry([
    [0.094, 0.222], [0.098, 0.222], [0.099, 0.224], [0.097, 0.225], [0.094, 0.222],
  ].map(([r, y]) => new Vector2(r, y)), 48), tea)
  table.add(trayRim)
  room.add(table)

  const andon = new Group()
  andon.position.set(0.039, 0.156, -0.141)
  andon.add(box(0.048, 0.098, 0.046, warmPaper(glow, 173, 1.68, true), 0, 0.059, 0))
  for (const x of [-0.026, 0.026]) {
    for (const z of [-0.025, 0.025]) andon.add(box(0.006, 0.115, 0.006, cedar, x, 0.059, z))
  }
  for (const y of [0.012, 0.060, 0.110]) {
    for (const side of [-1, 1]) andon.add(box(0.057, 0.005, 0.006, cedar, 0, y, side * 0.026),
      box(0.006, 0.005, 0.049, cedar, side * 0.026, y, 0))
  }
  andon.add(beveledBox(0.061, 0.009, 0.056, 0.002, cedar, 0, 0.118, 0), box(0.064, 0.008, 0.061, cedar, 0, 0.003, 0))
  room.add(andon)

  const { el, ctx } = canvas(224, 480)
  ctx.fillStyle = '#404951'
  ctx.fillRect(0, 0, 224, 480)
  ctx.fillStyle = '#c4a77a'
  ctx.fillRect(17, 39, 190, 381)
  ctx.fillStyle = '#e9d9b2'
  ctx.fillRect(23, 47, 178, 365)
  ctx.font = '87px "Yu Mincho", "MS Mincho", SimSun, serif'
  ctx.fillStyle = '#3e3530'
  ctx.textAlign = 'center'
  for (const [i, character] of [...'花月静'].entries()) ctx.fillText(character, 112, 139 + i * 100)
  ctx.fillStyle = '#ae5645'
  ctx.fillRect(153, 365, 22, 24)
  const ink = surfaceDetail(new MeshStandardMaterial({ map: texture(el), roughness: 0.91 }), 'washi', 0.25)
  room.add(box(0.113, 0.242, 0.004, ink, -0.067, 0.393, -0.249),
    box(0.131, 0.009, 0.011, lacquer, -0.067, 0.271, -0.247),
    box(0.117, 0.008, 0.012, cedar, -0.067, 0.516, -0.249))
  for (const x of [-0.154, 0.018]) room.add(box(0.019, 0.382, 0.022, cedar, x, 0.339, -0.254))
  return room
}

export const teaDoorX = -0.073

export function teaPavilion(roof = '#395477', glow?: string) {
  const group = new Group()
  const cedar = surfaceDetail(standard('#46261f', 0.68), 'wood', 0.75)
  const rail = surfaceDetail(standard('#704030', 0.61), 'wood', 0.62)
  const frame = surfaceDetail(standard('#3f251b', 0.63), 'wood', 0.48)
  const footing = surfaceDetail(standard('#515b58', 0.84), 'stone', 0.66)
  const paper = warmPaper(glow ?? '#ffb464', 331, 1.3, true)
  group.add(
    box(0.83, 0.048, 0.61, footing, 0, 0.024, 0),
    beveledBox(0.91, 0.058, 0.733, 0.005, cedar, 0, 0.074, 0),
    box(0.87, 0.033, 0.736, rail, 0, 0.117, 0),
  )
  for (let i = 0; i < 16; i++) {
    group.add(beveledBox(0.0515, 0.012, 0.736, 0.0024, i % 5 ? cedar : rail, (i - 7.5) * 0.054, 0.138, 0))
  }
  for (const x of [-0.352, 0.352]) {
    for (const z of [-0.267, 0.267]) {
      group.add(box(0.037, 0.48, 0.037, rail, x, 0.359, z), box(0.051, 0.024, 0.052, cedar, x, 0.572, z))
    }
  }
  const back = lattice(0.671, 0.338, [10, 4], paper, frame)
  back.position.set(0, 0.355, -0.271)
  back.rotation.y = Math.PI
  group.add(back, box(0.68, 0.031, 0.030, rail, 0, 0.171, -0.271))
  for (const x of [-0.221, 0.075, 0.221]) {
    const panel = lattice(0.220, 0.357, [3, 5], paper, frame)
    panel.position.set(x, 0.357, x === 0.075 ? 0.295 : 0.270)
    group.add(panel)
    if (x === 0.075) group.add(beveledBox(0.011, 0.024, 0.003, 0.001, rail, x - 0.093, 0.274, 0.316))
  }
  for (const z of [-0.271, 0.271]) group.add(box(0.79, 0.048, 0.049, cedar, 0, 0.585, z))
  for (const z of [0.264, 0.287, 0.310]) {
    group.add(box(0.687, 0.006, 0.007, rail, 0, 0.157, z), box(0.688, 0.009, 0.008, frame, 0, 0.541, z))
  }
  for (const x of [-0.354, 0.354]) {
    group.add(box(0.041, 0.049, 0.56, cedar, x, 0.581, 0))
    const window = lattice(0.487, 0.324, [7, 4], paper, frame)
    window.position.set(x, 0.355, 0)
    window.rotation.y = Math.sign(x) * Math.PI / 2
    group.add(window)
    group.add(box(0.036, 0.023, 0.49, rail, x, 0.185, 0))
  }
  const treads = Array.from({ length: 3 }, (_, i) => ({ width: 0.45 - i * 0.039, z: 0.551 - i * 0.072, y: 0.040 + i * 0.032 }))
  for (const [i, tread] of treads.entries()) {
    group.add(box(tread.width, 0.036 + i * 0.031, 0.079, i % 2 ? rail : cedar, 0, 0.020 + i * 0.017, tread.z))
    group.add(beveledBox(tread.width, 0.009, 0.083, 0.002, rail, 0, tread.y, tread.z))
  }
  for (const x of [-0.371, 0.371]) {
    group.add(box(0.053, 0.032, 0.49, cedar, x, 0.158, 0.039))
    for (const z of [0.260, 0.304, 0.347]) group.add(box(0.018, 0.095, 0.018, rail, x, 0.190, z))
    group.add(box(0.024, 0.018, 0.13, rail, x, 0.237, 0.309))
  }
  // A pair of suspended wind bells flanks the opening. Keep the door axis clear.
  for (const x of [-0.252, 0.252]) {
    const bell = new Mesh(new LatheGeometry([
      [0.018, 0], [0.016, 0.005], [0.015, 0.016], [0.011, 0.024],
      [0.004, 0.028], [0, 0.028],
    ].map(([r, y]) => new Vector2(r, y)), 16), rail)
    bell.castShadow = bell.receiveShadow = true
    bell.position.set(x, 0.471, 0.333)
    group.add(bell, box(0.002, 0.135, 0.002, frame, x, 0.518, 0.333),
      box(0.013, 0.011, 0.067, cedar, x, 0.585, 0.307))
    const tag = box(0.015, 0.053, 0.0018, paper, x, 0.426, 0.333)
    tag.rotation.y = x * 1.4
    group.add(tag)
  }
  group.add(teaHouseTransom(), teaRoom(cedar, glow ?? '#ffb464'))
  const pavilion = walkableFloor(batchStatic(group), (x, z) => {
    if (Math.abs(x) < 0.328 && Math.abs(z) < 0.251) return 0.1565
    if (Math.abs(x) < 0.432 && Math.abs(z) < 0.368) return 0.144
    let height: number | undefined
    for (const tread of treads) if (Math.abs(x) < tread.width / 2 && Math.abs(z - tread.z) < 0.0415) height = tread.y + 0.0045
    return height
  })
  pavilion.add(curvedRoof(1.06, 0.84, 0.266, 0.594, roof))
  const light = new PointLight(glow ?? '#ffb16b', 0.52, 1.67, 2)
  light.position.set(-0.076, 0.275, 0.377)
  const insideLight = new PointLight(glow ?? '#ffbd7e', 0.11, 0.80, 2)
  insideLight.position.set(0.026, 0.271, -0.113)
  pavilion.add(light, insideLight)
  return { pavilion, light, paper }
}

export function gardenLantern(tall = 1, glow = '#ffaf4e') {
  const frame = surfaceDetail(standard('#503d34', 0.72, 0.12), 'wood', 0.58)
  const tile = surfaceDetail(standard('#364653', 0.65, 0.20), 'stone', 0.69)
  const glaze = warmPaper(glow, 641, 1.82, true)
  const group = new Group()
  group.scale.y = tall
  group.add(box(0.083, 0.019, 0.08, tile, 0, 0.009, 0), box(0.025, 0.164, 0.027, frame, 0, 0.087, 0))
  group.add(box(0.079, 0.015, 0.079, tile, 0, 0.166, 0))
  const flame = new Mesh(new LatheGeometry([[0, 0], [0.010, 0.002], [0.014, 0.011], [0.008, 0.027],
    [0.003, 0.040], [0, 0.044]].map(([x, y]) => new Vector2(x, y)), 14), glaze)
  flame.position.y = 0.176
  group.add(flame, cylinder(0.017, 0.007, tile, 0.177, 14),
    box(0.047, 0.049, 0.006, glaze, 0, 0.199, -0.024), box(0.006, 0.049, 0.047, glaze, 0.024, 0.199, 0))
  for (const x of [-0.03, 0.03]) {
    for (const z of [-0.03, 0.03]) group.add(box(0.009, 0.061, 0.009, frame, x, 0.198, z))
    group.add(box(0.0038, 0.058, 0.005, frame, 0, 0.198, x), box(0.005, 0.058, 0.0038, frame, x, 0.198, 0))
    group.add(box(0.059, 0.004, 0.006, frame, 0, 0.196, x), box(0.006, 0.004, 0.059, frame, x, 0.196, 0))
  }
  group.add(box(0.085, 0.014, 0.086, tile, 0, 0.229, 0))
  const cap = new Mesh(new CylinderGeometry(0.021, 0.064, 0.034, 4), tile)
  cap.position.y = 0.247
  cap.rotation.y = Math.PI / 4
  group.add(cap, cylinder(0.014, 0.019, frame, 0.271, 8))
  const lantern = batchStatic(group)
  lantern.scale.y = tall
  return Object.assign(lantern, { flame: glaze })
}

function bridgeRail(span: number, z: number, height: number, arch: (p: number) => number, material: Material) {
  const corner = [[-0.010, -0.008], [-0.010, 0.008], [-0.006, 0.013], [0.006, 0.013],
    [0.011, 0.008], [0.011, -0.008], [0.006, -0.013], [-0.006, -0.013]]
  const rail = new Mesh(surface(8, 34, (u, v) => {
    const [y, offset] = corner[Math.round(u * 8) % 8]
    return [span * (v - 0.5), arch(v) + height + y, z + offset]
  }), material)
  rail.castShadow = rail.receiveShadow = true
  return rail
}

export function archedBridge(kind: 'vermilion' | 'stone', span = 0.57, width = 0.24) {
  const stone = kind === 'stone'
  const group = new Group()
  const finish = stone ? 'stone' : 'wood'
  const beam = surfaceDetail(standard(stone ? '#657476' : '#9a3425', stone ? 0.74 : 0.53, 0.12), finish, 0.60)
  const trim = surfaceDetail(standard(stone ? '#83918c' : '#b94c39', 0.57, 0.12), finish, 0.48)
  const caps = standard(stone ? '#596668' : '#d5a75a', 0.40, stone ? 0.10 : 0.68)
  const plankColors = stone ? ['#667370', '#727f79', '#667c7e', '#788783'] : ['#62362b', '#794236', '#714035', '#6a3528']
  const treads = plankColors.map((color) => surfaceDetail(standard(color, 0.71), stone ? 'pavers' : 'wood', 0.78))
  const rise = stone ? 0.142 : 0.113
  const arch = (p: number) => 0.025 + rise * Math.max(0, Math.sin(p * Math.PI)) ** 1.14
  const slope = (p: number) => rise * 1.14 * Math.PI / span * Math.cos(p * Math.PI) * Math.max(0, Math.sin(p * Math.PI)) ** 0.14
  const steps = stone ? 15 : 19
  const thickness = stone ? 0.033 : 0.022
  for (let i = 0; i < steps; i++) {
    const p = (i + 0.5) / steps
    const length = span / steps * (stone ? 0.963 : 0.90)
    const board = beveledBox(length, thickness, width, stone ? 0.0023 : 0.0015, treads[i % 4], span * (p - 0.5))
    const { position, normal } = board.geometry.attributes
    const direction = new Vector3()
    for (let v = 0; v < position.count; v++) {
      const at = p + position.getX(v) / span
      position.setY(v, position.getY(v) + arch(at))
      direction.fromBufferAttribute(normal, v)
      direction.x -= direction.y * slope(at)
      direction.normalize()
      normal.setXYZ(v, direction.x, direction.y, direction.z)
    }
    group.add(board)
    if (stone) {
      for (const z of [-1, 1]) {
        const block = box(length * 0.99, 0.048, 0.032, treads[(i + 1) % 4], span * (p - 0.5), arch(p) - 0.020, z * width * 0.42)
        block.rotation.z = Math.atan(slope(p))
        group.add(block)
      }
    }
  }
  for (const z of [-width * 0.51, width * 0.51]) {
    const profile = (height: number) => Array.from({ length: 18 }, (_, i) => new Vector3(span * (i / 17 - 0.5), arch(i / 17) + height, z))
    group.add(curveMesh(profile(-0.014), stone ? 0.020 : 0.018, beam))
    group.add(stone ? curveMesh(profile(0.086), 0.011, trim) : bridgeRail(span, z, 0.116, arch, trim))
    if (!stone) group.add(curveMesh(profile(0.064), 0.0065, beam))
    for (let i = 0; i < 7; i++) {
      const p = i / 6
      const major = i % 2 === 0
      const h = stone ? 0.085 : 0.126
      const x = span * (p - 0.5)
      group.add(box(major ? 0.025 : 0.012, h, major ? 0.023 : 0.009, beam, x, arch(p) + h * 0.47, z))
      // Projecting, layered joints replace the flat rectangular rail silhouettes.
      const collar = major ? 0.031 : 0.018
      group.add(box(collar, 0.009, collar - 0.002, trim, x, arch(p) + 0.014, z))
      if (major) {
        group.add(box(0.028, 0.005, 0.027, caps, x, arch(p) + h - 0.018, z))
        const stud = cylinder(0.0048, 0.003, caps, arch(p) + h * 0.53, 10)
        stud.position.set(x, arch(p) + h * 0.53, z - Math.sign(z) * 0.012)
        stud.rotation.x = Math.PI / 2
        group.add(stud)
      }
      if (major) {
        group.add(beveledBox(0.034, 0.010, 0.033, 0.0024, caps, x, arch(p) + h, z))
        if (!stone) {
          const finial = new Mesh(new LatheGeometry([[0.011, 0], [0.010, 0.004], [0.006, 0.008], [0.012, 0.014],
            [0.011, 0.019], [0.005, 0.024], [0.002, 0.029], [0, 0.031]].map(([r, y]) => new Vector2(r, y)), 12), caps)
          finial.position.set(x, arch(p) + h + 0.004, z)
          finial.castShadow = finial.receiveShadow = true
          group.add(finial)
        }
      }
    }
  }
  return walkableFloor(batchStatic(group), (x, z) => Math.abs(x) < span / 2 && Math.abs(z) < width / 2
    ? arch(x / span + 0.5) + thickness / 2 : undefined)
}

export function wagasa(tint?: string) {
  const umbrella = new Group()
  const lacquer = surfaceDetail(standard('#59402a', 0.67, 0.15), 'wood', 0.61)
  const ribs = surfaceDetail(standard('#d4a772', 0.66, 0.09), 'wood', 0.46)
  const paper = surfaceDetail(new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, emissive: tint ?? '#9c3338', emissiveIntensity: tint ? 0.15 : 0.30,
    roughness: 0.66, transparent: true, opacity: 0.95,
  }), 'washi', 0.31)
  const r = 0.23
  const height = 0.44
  const ribsCount = 28
  const peak = (t: number) => height + 0.073 * (1 - t ** 1.58)
  const geo = surface(ribsCount * 5, 16, (u, v) => {
    const a = u * TAU
    const facet = 1 - 0.016 * (1 - Math.cos(a * ribsCount))
    return [Math.cos(a) * r * v * facet, peak(v) + 0.003 * Math.cos(a * ribsCount) * v, Math.sin(a) * r * v * facet]
  })
  const c = new Color()
  const dark = tint ? new Color(tint).multiplyScalar(0.71) : new Color('#bd555e')
  const light = tint ? new Color(tint).lerp(new Color('#fff1d6'), 0.36) : new Color('#ef918a')
  paintVertices(geo, (x, _y, z) => {
    const distance = Math.hypot(x, z)
    const angle = Math.atan2(z, x)
    return c.copy(dark).lerp(light, 0.17 + 0.30 * Math.sin(angle * 10 + 1) ** 2)
      .multiplyScalar(distance > r * 0.83 ? 0.74 : 1.02 + 0.16 * Math.sin(distance * 45))
  })
  const foil = new Mesh(geo, paper)
  foil.castShadow = true
  umbrella.add(foil, cylinder(0.009, 0.51, ribs, 0.253, 12), cylinder(0.012, 0.079, lacquer, 0.039, 12))
  for (const y of [0.115, 0.227, 0.398]) umbrella.add(cylinder(0.0104, 0.006, lacquer, y, 12))
  umbrella.add(cylinder(0.018, 0.026, lacquer, 0.326, 14), cylinder(0.021, 0.007, ribs, 0.340, 14))
  for (let i = 0; i < ribsCount; i++) {
    const a = i * TAU / ribsCount
    const points = [0, 0.37, 0.73, 1].map((t) => new Vector3(Math.cos(a) * r * t, peak(t) - 0.005, Math.sin(a) * r * t))
    umbrella.add(curveMesh(points, 0.0029, ribs, 9, 5))
    if (i % 2 === 0) umbrella.add(curveMesh([
      new Vector3(Math.cos(a) * 0.014, 0.333, Math.sin(a) * 0.014),
      new Vector3(Math.cos(a) * 0.084, 0.394, Math.sin(a) * 0.084),
      new Vector3(Math.cos(a) * r * 0.63, peak(0.63) - 0.008, Math.sin(a) * r * 0.63),
    ], 0.0022, lacquer, 5, 5))
  }
  const seam = Array.from({ length: 81 }, (_, i) => new Vector3(Math.cos(i / 80 * TAU) * r, peak(1), Math.sin(i / 80 * TAU) * r))
  umbrella.add(curveMesh(seam, 0.0042, lacquer, 80, 4))
  umbrella.add(cylinder(0.012, 0.029, lacquer, peak(0) + 0.004, 12), cylinder(0.022, 0.022, lacquer, peak(0) - 0.017, 16))
  const result = batchStatic(umbrella)
  result.rotation.set(0.13, -0.18, 0.25)
  return result
}

export function waterBasin(stone = '#46585f', tint = '#287d88') {
  const rock = surfaceDetail(physical(stone, 0.64, 0.14, 0.33), 'stone', 0.76)
  const water = physical(tint, 0.16, 0.32, 1)
  const base = new Group()
  const bowl = new Mesh(new LatheGeometry([
    [0, 0.003], [0.089, 0.003], [0.126, 0.025], [0.126, 0.072], [0.112, 0.080],
    [0.094, 0.075], [0.089, 0.051], [0, 0.050],
  ].map(([x, y]) => new Vector2(x, y)), 28), rock)
  bowl.castShadow = true
  base.add(bowl, cylinder(0.094, 0.004, water, 0.057, 32))
  const plinth = new Mesh(new RoundedBoxGeometry(0.24, 0.029, 0.18, 2, 0.012), rock)
  plinth.position.y = 0.006
  base.add(plinth)
  return batchStatic(base)
}
