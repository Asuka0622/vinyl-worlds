import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const TAU = 2 * Math.PI
export function randomStream(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

// Each channel is generated in place. A single roughness/bump field shares the
// same grain as the dyed colour, but is sampled as data rather than sRGB.
function surface(kind, dye, roughness, relief, repeat = [1, 1]) {
  const stone = kind === 'stone',
    paper = kind === 'paper'
  const random = randomStream(271)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d'),
    pixels = ctx.createImageData(256, 256)
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const u = (x * TAU) / 256,
        v = (y * TAU) / 256
      const knot = Math.hypot(0.5 * (x - 84), y - 151)
      const phase =
        v * 22 +
        1.45 * Math.sin(2 * u + 2 * Math.sin(v)) +
        0.68 * Math.sin(6 * u + v) +
        7 * Math.exp((-knot * knot) / 290)
      const v0 = stone
        ? 185 + 48 * random() + 8 * Math.sin(u * 9 + v * 5) * Math.cos(v * 8)
        : paper
          ? 216 + 19 * random() + 9 * Math.cos(y * 1.57) + 5 * Math.cos(x * 1.57)
          : 211 + 24 * random() + 12 * Math.cos(phase) - 30 * Math.pow(Math.abs(Math.sin(phase * 0.5)), 18)
      pixels.data.set([v0, v0, v0, 255], 4 * (y * 256 + x))
    }
  ctx.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(...repeat)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const field = map.clone()
  field.colorSpace = T.NoColorSpace
  return new T.MeshStandardMaterial({
    color: dye,
    map,
    roughnessMap: field,
    roughness,
    bumpMap: field,
    bumpScale: relief,
  })
}
export function palette() {
  const matte = (color, extras) => new T.MeshStandardMaterial({ color, roughness: 0.78, ...extras })
  return {
    cedar: surface('wood', 0xad704a, 0.96, 0.008),
    dark: surface('wood', 0x623839, 0.89, 0.007),
    red: surface('lacquer', 0xcc3921, 0.51, 0.003),
    stone: surface('stone', 0x8d8587, 0.98, 0.035),
    slate: surface('stone', 0x37334c, 0.78, 0.015),
    straw: surface('paper', 0xd7bd83, 0.98, 0.012, [2, 4]),
    paper: Object.assign(surface('paper', 0xffe4b6, 0.94, 0.002), {
      emissive: new T.Color(0xff9d49),
      emissiveIntensity: 0.52,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
    brass: matte(0xd39a4a, { roughness: 0.29, metalness: 0.67 }),
    cord: matte(0xd7ab6e),
    ink: matte(0x302239),
    white: matte(0xfff4df, { side: T.DoubleSide }),
    ember: new T.MeshBasicMaterial({ color: new T.Color(3.1, 1.34, 0.36), side: T.DoubleSide }),
  }
}

// Static meshes are baked per material, not per plank, rib or post. Use a
// separate batch for each moving assembly (door, bell, boat).
const block = new T.BoxGeometry(),
  soft = new RoundedBoxGeometry(1, 1, 1, 1, 0.055)
const axis = new T.Vector3(0, 1, 0)
export function atelier() {
  const buckets = new Map()
  function put(shape, mat, at, size = [1, 1, 1], rot = [0, 0, 0]) {
    const q = rot.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...rot, 'YXZ'))
    const g = shape.index ? shape.toNonIndexed() : shape.clone()
    const m = new T.Matrix4().compose(new T.Vector3(...at), q, new T.Vector3(...size))
    g.applyMatrix4(m)
    if (!buckets.has(mat)) buckets.set(mat, [])
    buckets.get(mat).push(g)
  }
  const board = (m, p, dims, rot, eased = false) => put(eased ? soft : block, m, p, dims, rot)
  function pole(m, a, b, r, top = r, facets = 10) {
    const v = new T.Vector3(...a),
      w = new T.Vector3(...b)
    const delta = w.clone().sub(v)
    put(
      new T.CylinderGeometry(top, r, delta.length(), facets),
      m,
      v.lerp(w, 0.5).toArray(),
      [1, 1, 1],
      new T.Quaternion().setFromUnitVectors(axis, delta.normalize())
    )
  }
  function arc(m, points, r, segments = 16, sides = 6) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    put(new T.TubeGeometry(curve, segments, r, sides), m, [0, 0, 0])
  }
  function turned(m, p, profile, facets = 16) {
    put(
      new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        facets
      ),
      m,
      p
    )
  }
  function bake(parent, label, cast = true) {
    const batch = new T.Group()
    batch.name = label
    for (const [mat, geos] of buckets) {
      const merged = mergeGeometries(geos)
      const mesh = new T.Mesh(merged, mat)
      mesh.castShadow = cast && !mat.transparent && !mat.isMeshBasicMaterial
      mesh.receiveShadow = !mat.isMeshBasicMaterial
      batch.add(mesh)
      for (const g of geos) g.dispose()
    }
    buckets.clear()
    parent.add(batch)
    return batch
  }
  return { put, board, pole, arc, turned, bake }
}

// Samples wrap the section around a ring of rail/roof cross-sections.
export function skin(grid) {
  const vertices = [],
    uv = [],
    indices = [],
    cols = grid[0].length
  grid.forEach((row, j) =>
    row.forEach((p, i) => {
      vertices.push(...p)
      uv.push(i / (cols - 1), j / (grid.length - 1))
      const a = j * cols + i
      if (j && i) indices.push(a - cols - 1, a - 1, a, a - cols - 1, a, a - cols)
    })
  )
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
