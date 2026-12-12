import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { TAU } from './geometry'

export function flowerGeometry(petals = 5, pointed = false, canopy = false) {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const blush = new Color('#df968f')
  const cream = new Color('#fff5ea')
  const pearl = new Color('#ffffff')
  const gold = new Color('#f3c68b')
  for (let i = 0; i < petals; i++) {
    const angle = i * TAU / petals
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    const vertex = positions.length / 3
    const outline = pointed
      ? [[0, 0, 0], [-0.32, 0.10, 0.51], [-0.21, 0.35, 0.78], [0, 0.70, 1.10], [0.21, 0.35, 0.78], [0.32, 0.10, 0.51], [0, 0.23, 0.55]]
      : [[0, 0, 0], [-0.32, 0.06, 0.60], [-0.16, 0.19, 1.00], [0, 0.17, 0.88], [0.16, 0.22, 1.02], [0.34, 0.07, 0.61], [0, -0.03, 0.54]]
    if (canopy) outline.pop()
    outline.forEach(([x, y, z], j) => {
      positions.push(x * c + z * s, y, z * c - x * s)
      const color = j === 0 ? blush : !canopy && j === outline.length - 1 ? cream : pearl
      colors.push(color.r, color.g, color.b)
    })
    if (canopy) {
      for (let j = 1; j < outline.length - 1; j++) indices.push(vertex, vertex + j, vertex + j + 1)
    } else {
      const center = vertex + outline.length - 1
      for (let j = 0; j < outline.length - 1; j++) {
        indices.push(center, vertex + j, vertex + (j + 1) % (outline.length - 1))
      }
    }
  }
  if (!canopy) {
    const center = positions.length / 3
    positions.push(0, 0.13, 0)
    colors.push(gold.r, gold.g, gold.b)
    for (let i = 0; i < 6; i++) {
      const angle = i * TAU / 6
      positions.push(Math.cos(angle) * 0.16, 0.086, Math.sin(angle) * 0.16)
      colors.push(blush.r, blush.g, blush.b)
      indices.push(center, center + 1 + (i + 1) % 6, center + 1 + i)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function petalGeometry() {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    0, 0, -0.73, -0.32, 0.03, -0.17, -0.44, 0.19, 0.34,
    -0.16, 0.28, 0.59, 0.04, 0.25, 0.47, 0.24, 0.34, 0.61,
    0.42, 0.23, 0.22, 0.29, 0.05, -0.29, 0.03, 0.06, 0.02,
  ], 3))
  geometry.setIndex([8, 0, 1, 8, 1, 2, 8, 2, 3, 8, 3, 4, 8, 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 0])
  geometry.computeVertexNormals()
  return geometry
}
