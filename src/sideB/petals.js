import * as T from 'three'
import { randomStream } from './craft.js'

export function addPetals(scene) {
  const rand = randomStream(9654)
  // Split-tip silhouette with a raised midrib instead of a square point sprite.
  const edge = [
    [0, -0.68],
    [-0.34, -0.2],
    [-0.47, 0.22],
    [-0.32, 0.51],
    [-0.115, 0.59],
    [0, 0.41],
    [0.115, 0.59],
    [0.32, 0.51],
    [0.47, 0.22],
    [0.34, -0.2],
  ]
  const vertices = [0, 0, 0.11],
    indices = []
  edge.forEach(([x, y], i) => {
    vertices.push(x, y, x * x * 0.26)
    indices.push(0, i + 1, ((i + 1) % edge.length) + 1)
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const count = 632,
    burstCount = 215
  const petals = new T.InstancedMesh(
    g,
    new T.MeshLambertMaterial({
      side: T.DoubleSide,
      emissive: 0x5f2435,
    }),
    count + burstCount
  )
  petals.frustumCulled = false
  petals.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(petals)
  const data = Array.from({ length: petals.count }, (_, i) => {
    petals.setColorAt(i, new T.Color([0xfba8c6, 0xffdfdf, 0xffc5d4, 0xfff4ea][i % 4]).multiplyScalar(1.24))
    return [rand() * 32 - 16, rand() * 25 - 12.5, 13 * rand(), 0.58 + 0.47 * rand(), 0.043 + 0.05 * rand()]
  })
  const o = new T.Object3D()
  const source = new T.Vector3()
  let age = 100
  function gust(x, h, z) {
    source.set(x, h + 1.55, z)
    age = 0
  }
  function update(t, dt) {
    age += dt
    const wind = Math.exp(-0.95 * age)
    petals.count = count + (age < 4.2 ? burstCount : 0)
    for (let i = 0; i < petals.count; i++) {
      const [x, z, p, v, size] = data[i]
      const phase = t * v + p
      if (i >= count) {
        const f = age / 4.2,
          spread = 0.64 + 4.7 * f
        o.position.set(
          source.x + Math.sin(p * 5) * spread + f * 2,
          source.y + Math.sin(p * 9) * 0.64 + f * 3.8 * v - f * f * 4,
          source.z + Math.cos(p * 5) * spread
        )
        o.scale.setScalar(size * Math.sin(Math.PI * Math.sqrt(f)) * 1.54)
        o.rotation.set(phase * 2.7, phase * 3.2, p + age * 2)
      } else {
        const y = 10 - (phase % 13),
          wet = y < 0
        const px = x + Math.cos(phase * 0.93) + wind * Math.sin(p) * 0.7
        const py = wet ? 0.029 + 0.016 * Math.sin(t * 2 + p) : y
        const pz = z + 0.79 * Math.sin(phase * 0.77)
        // Keep ambient petals outside the roofed tea pavilion interior.
        const insideTeahouse = px > -10.85 && px < -5.75 && pz > -9.55 && pz < -4.45 && py < 7.25
        o.position.set(px, py, pz)
        o.rotation.set(wet ? -Math.PI / 2 : phase * 1.81, wet ? 0 : phase * 2.06, phase * 0.69)
        o.scale.setScalar(insideTeahouse ? 0 : size * Math.min(1, 3 + y, 10 - y))
      }
      o.updateMatrix()
      petals.setMatrixAt(i, o.matrix)
    }
    petals.instanceMatrix.needsUpdate = true
    return wind
  }
  return { update, gust }
}
