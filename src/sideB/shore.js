import * as T from 'three'
import { atelier, randomStream, skin } from './craft.js'

export function addBanks(scene, m) {
  const rand = randomStream(122),
    a = atelier()
  const moss = m.stone.clone()
  moss.color.set(0x74684e)
  const earth = m.stone.clone()
  earth.side = T.DoubleSide
  // Uneven, terraced banks hide the lake edge behind the mist bands.
  const rows = []
  for (let i = 0; i <= 13; i++) {
    const row = []
    for (let j = 0; j <= 144; j++) {
      const v = (j * Math.PI) / 72
      const r = 19.7 + 0.97 * i + 1.27 * Math.cos(v * 4) + 1.76 * Math.sin(v * 7)
      row.push([
        Math.sin(v) * r,
        -0.55 + i * 0.5 + Math.sin(v * 7 + 1.1 * i) * 0.24 + Math.cos(v * 9 - i * 0.6) * 0.42,
        r * Math.cos(v),
      ])
    }
    rows.push(row)
  }
  a.put(skin(rows), earth, [0, 0, 0])
  const sites = [
    [-4.8, 1.81, -10.2, 1.21],
    [3.82, 2.14, -10.44, 1.25],
    [-11.2, 1.6, -3.2, 1.06],
    [-4.2, 1.45, 5.27, 1.25],
    [4.38, 1.82, 4.7, 1.3],
    [5.25, 1.47, -3.77, 1.06],
    [13.23, 2.65, -6.08, 1.19],
    [-4, 1.25, 11.7, 1.18],
    [4, 1.65, 12, 1.05],
    [-11.68, 1.15, 5.75, 0.98],
  ]
  for (let i = 0; i < 21; i++) {
    const th = (i * Math.PI * 2) / 21
    // Leave space beyond the bow for the shoal and its reflection.
    const x = 19.25 * Math.cos(th),
      z = 16.43 * Math.sin(th)
    sites.push([x + (x > 13 && z >= 0 ? 4.7 : 0), 1 + rand() * 2.8, z, 1.05 + rand() * 0.68])
  }
  const pebble = new T.SphereGeometry(1, 12, 8)
  const pos = pebble.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const f = 1 + 0.128 * Math.sin(6 * x + 5 * z) * Math.cos(y * 5) + 0.067 * Math.sin(4 * y + 7 * z)
    pos.setXYZ(i, f * x, y + 0.09 * Math.sin(6 * x - 5 * z), f * z)
  }
  pebble.computeVertexNormals()
  for (const [x, y, z, scale] of sites) {
    const r = scale * 2.18
    a.put(pebble, m.stone, [x, -0.54, z], [r, y + 0.51, r * 0.89])
    a.put(pebble, moss, [x, y * 0.6, z], [r * 0.87, 0.43 * y, r * 0.76])
    for (let j = 0; j < 6; j++) {
      const angle = rand() * 6.28,
        s = 0.36 + 0.46 * rand()
      a.put(
        pebble,
        j % 2 ? m.slate : moss,
        [x + r * 0.84 * Math.cos(angle), -0.1, z + r * 0.77 * Math.sin(angle)],
        [s, s * (0.37 + rand()), 0.9 * s],
        [0, angle, 0]
      )
    }
  }
  a.bake(scene, 'Terraced shoreline')
  return sites
}

export function addBoat(scene, m) {
  const a = atelier(),
    hull = m.dark.clone()
  hull.side = T.DoubleSide
  // Open hull carved from longitudinal ribs; the keel narrows at both ends.
  const ribs = []
  for (let i = 0; i <= 22; i++) {
    const t = (i - 11) / 11,
      w = 0.62 * (1 - 0.91 * t ** 4),
      lift = 0.22 * t ** 4
    ribs.push([
      [-w, 0.53 + lift, t * 1.6],
      [-w * 0.7, 0.04 + lift, t * 1.6],
      [0, -0.09 + lift, t * 1.6],
      [0.7 * w, 0.04 + lift, t * 1.6],
      [w, 0.53 + lift, t * 1.6],
    ])
    if (i > 1 && i < 21) a.board(m.cedar, [0, 0.208 + lift, t * 1.6], [1.51 * w, 0.06, 0.136])
  }
  a.put(skin(ribs), hull, [0, 0, 0])
  for (const i of [0, 4])
    a.arc(
      m.cedar,
      ribs.map((r) => r[i]),
      0.047,
      28
    )
  for (const z of [-0.76, 0.37]) a.board(m.cedar, [0, 0.39, z], [1.04, 0.064, 0.265], undefined, true)
  a.pole(m.cord, [0.43, 0.62, -0.85], [0.76, 0.24, 1.23], 0.035)
  a.board(m.cedar, [0.785, 0.19, 1.38], [0.177, 0.046, 0.47], [0.16, 0.2, 0], true)
  a.pole(m.dark, [0, 0.47, 1.2], [0, 1.53, 1.2], 0.031)
  a.pole(m.brass, [0, 1.53, 1.2], [0, 1.53, 1.44], 0.025)
  const boat = a.bake(scene, 'Moored skiff')
  const shade = new T.Mesh(
    new T.SphereGeometry(0.158, 16, 14),
    new T.MeshStandardMaterial({ color: 0xe5954c })
  )
  shade.position.set(0, 1.2, 1.2)
  shade.scale.y = 1.34
  boat.add(shade)
  for (const side of [-1, 1]) {
    a.pole(m.ink, [0, 1.18 + side * 0.185, 1.2], [0, 1.23 + side * 0.185, 1.2], 0.102)
  }
  a.bake(boat, 'Lantern caps')
  boat.position.set(15, 0, 2.15)
  return (t, lit) => {
    shade.material.emissive.setRGB(2.74 * lit, 1.13 * lit, 0.218 * lit)
    boat.position.y = 0.033 * Math.sin(1.59 * t)
    boat.rotation.z = 0.042 * Math.sin(t * 0.91)
    boat.rotation.x = 0.016 * Math.cos(t * 1.67)
  }
}

export function addLanterns(scene, m, lights) {
  const a = atelier()
  a.board(m.dark, [0, 0, 0], [0.46, 0.08, 0.46])
  a.board(m.brass, [0, 0.398, 0], [0.383, 0.027, 0.383])
  for (const x of [-0.175, 0.175])
    for (const z of [-0.175, 0.175]) {
      a.board(m.dark, [x, 0.225, z], [0.022, 0.367, 0.022])
    }
  const frames = a.bake(scene, 'Floating light template', false)
  scene.remove(frames)
  const parts = frames.children.map(({ geometry, material }) => new T.InstancedMesh(geometry, material, 16))
  const paper = new T.InstancedMesh(new T.BoxGeometry(0.342, 0.354, 0.342), new T.MeshBasicMaterial(), 16)
  parts.push(paper)
  for (const mesh of parts) {
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const glow = new T.Color(),
    item = new T.Object3D()
  lights.push([0, 1.06, -1.38])
  return (t, progress) => {
    for (let i = 0; i < 16; i++) {
      const sign = i < 8 ? -1 : 1,
        k = i % 8
      const x = sign * (0.35 + 0.48 * Math.sin(k * 1.74 + t * 0.35))
      const z = sign * (1.6 + k * 0.95 + 0.5 * Math.sin(t * 0.25))
      item.position.set(x, 0.075 + 0.035 * Math.sin(1.72 * t + k), z)
      item.rotation.set(
        0.052 * Math.sin(t + i),
        i * 0.24 + 0.21 * Math.sin(0.6 * t + i),
        0.08 * Math.cos(t + k)
      )
      item.updateMatrix()
      parts[0].setMatrixAt(i, item.matrix)
      parts[1].setMatrixAt(i, item.matrix)
      item.position.y += 0.213
      item.updateMatrix()
      paper.setMatrixAt(i, item.matrix)
      const power = T.MathUtils.smoothstep(progress * 9 - k, 0, 1)
      const f = 0.94 + 0.055 * Math.sin(3 * t + k)
      paper.setColorAt(i, glow.setRGB(0.29 + 2.63 * f * power, 0.115 + 1.05 * f * power, 0.05 + 0.21 * power))
    }
    for (const part of parts) part.instanceMatrix.needsUpdate = true
    paper.instanceColor.needsUpdate = true
  }
}
