import {
  MeshBasicMaterial, PlaneGeometry,
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute,
  Group, InstancedMesh, Line, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Matrix4, Object3D, Quaternion,
  Points, RepeatWrapping, SRGBColorSpace, Vector3, type Material, type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
export { random } from './seededRandom'

export const TAU = Math.PI * 2
let shadowMap: Texture | undefined
export function contactShadow(rx: number, rz: number, opacity = .56) {
  if (!shadowMap) {
    const { el, ctx } = canvas(128)
    const shade = ctx.createRadialGradient(64,64,0,64,64,64)
    shade.addColorStop(0,'#080919'); shade.addColorStop(.45,'#08091999'); shade.addColorStop(1,'#08091900')
    ctx.fillStyle = shade; ctx.fillRect(0,0,128,128)
    shadowMap = shareTexture(texture(el))
  }
  const decal = new Mesh(new PlaneGeometry(rx*2,rz*2),new MeshBasicMaterial({ map: shadowMap, transparent:true, opacity, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2 }))
  decal.rotation.x = -Math.PI/2
  decal.position.y = .004
  decal.raycast = () => {}
  return decal
}
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export function smooth(from: number, to: number, value: number) {
  const x = clamp01((value - from) / (to - from))
  return x * x * (3 - 2 * x)
}

export function spring(from: number, to: number, value: number) {
  const x = clamp01((value - from) / (to - from)) - 1
  return 1 + 1.29 * x * x * x + 0.29 * x * x
}

export function canvas(w: number, h = w) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const ctx = el.getContext('2d')!
  return { el, ctx }
}

let textureAnisotropy = 1
const sharedTextures = new WeakSet<Texture>()

export function setTextureAnisotropy(maximum: number) {
  textureAnisotropy = Math.max(1, maximum)
}

export function shareTexture<T extends Texture>(map: T) {
  sharedTextures.add(map)
  return map
}

export function texture(el: HTMLCanvasElement, color = true) {
  const result = new CanvasTexture(el)
  if (color) result.colorSpace = SRGBColorSpace
  result.anisotropy = textureAnisotropy
  result.generateMipmaps = true
  result.minFilter = LinearMipmapLinearFilter
  result.magFilter = LinearFilter
  return result
}

export function repeating(el: HTMLCanvasElement, color = true) {
  const map = texture(el, color)
  map.wrapS = map.wrapT = RepeatWrapping
  return map
}

export const standard = (color: string, roughness = 0.65, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness })

export const physical = (color: string, roughness: number, metalness: number, clearcoat: number) =>
  new MeshPhysicalMaterial({ color, roughness, metalness, clearcoat, clearcoatRoughness: 0.12 })

export function box(w: number, h: number, d: number, material: Material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function beveledBox(w: number, h: number, d: number, radius: number, material: Material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 1, radius), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function cylinder(r: number, h: number, material: Material, y: number, steps = 64) {
  const mesh = new Mesh(new CylinderGeometry(r, r, h, steps), material)
  mesh.position.y = y
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export function surface(
  columns: number, rows: number,
  point: (u: number, v: number) => [number, number, number],
) {
  const positions: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const u = i / columns
      const v = j / rows
      positions.push(...point(u, v))
      uv.push(u, v)
      if (i && j) {
        const a = j * (columns + 1) + i
        const b = a - columns - 1
        indices.push(b - 1, a - 1, b, b, a - 1, a)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const up = new Vector3(0, 1, 0)

export function beamGeometry(start: Vector3, end: Vector3, radius: number, radiusEnd = radius, sides = 7) {
  const axis = end.clone().sub(start)
  const geometry = new CylinderGeometry(radiusEnd, radius, axis.length(), sides)
  const rotation = new Quaternion().setFromUnitVectors(up, axis.normalize())
  return geometry.applyMatrix4(new Matrix4().compose(
    start.clone().lerp(end, 0.5), rotation, new Vector3(1, 1, 1),
  ))
}

export function meshBatch(geometries: BufferGeometry[], material: Material, shadows = true) {
  const combined = mergeGeometries(geometries)
  geometries.forEach((geometry) => geometry.dispose())
  if (!combined) throw new Error('Incompatible geometry in ' + material.type + ' batch.')
  const mesh = new Mesh(combined, material)
  mesh.castShadow = shadows
  mesh.receiveShadow = true
  return mesh
}

export function batchStatic(group: Group) {
  group.updateMatrixWorld(true)
  const inverse = group.matrixWorld.clone().invert()
  const bins = new Map<string, { geometry: BufferGeometry[]; material: Material; shadows: boolean }>()
  group.traverse((child) => {
    if (!(child instanceof Mesh) || Array.isArray(child.material)) return
    const key = `${child.material.uuid}/${child.castShadow}/${child.geometry.index !== null}`
    const entry = bins.get(key) ?? { geometry: [] as BufferGeometry[], material: child.material, shadows: child.castShadow }
    entry.geometry.push(child.geometry.clone().applyMatrix4(inverse.clone().multiply(child.matrixWorld)))
    bins.set(key, entry)
  })
  const merged = new Group()
  for (const entry of bins.values()) merged.add(meshBatch(entry.geometry, entry.material, entry.shadows))
  group.traverse((child) => {
    if (child instanceof Mesh) child.geometry.dispose()
  })
  return merged
}

export function paintVertices(geometry: BufferGeometry, sample: (x: number, y: number, z: number, i: number) => Color) {
  const position = geometry.attributes.position
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const color = sample(position.getX(i), position.getY(i), position.getZ(i), i)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

export function disposeGroup(root: Object3D) {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  root.traverse((child) => {
    if (!(child instanceof Mesh || child instanceof Line || child instanceof Points)) return
    if (child instanceof InstancedMesh) child.dispose()
    geometries.add(child.geometry)
    const list = Array.isArray(child.material) ? child.material : [child.material]
    list.forEach((material) => materials.add(material))
  })
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && (value as Texture).isTexture) textures.add(value as Texture)
    }
    material.dispose()
  }
  for (const map of textures) {
    if (!sharedTextures.has(map)) map.dispose()
  }
  for (const geometry of geometries) geometry.dispose()
  root.clear()
}

export function grow(object: Object3D, amount: number) {
  object.visible = amount > 0.001
  object.scale.set(Math.max(0.001, Math.sqrt(Math.max(0, amount))), Math.max(0.001, amount), Math.max(0.001, Math.sqrt(Math.max(0, amount))))
}
