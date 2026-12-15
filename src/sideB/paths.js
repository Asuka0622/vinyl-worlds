import * as T from 'three'
import { atelier } from './craft.js'
import { paths, stops, RADIUS } from './journey.js'

function lamp(a, m, x, y, z, lights) {
  // Hollow stone hearth: daylight is visible through the four corner stiles.
  const square = (mat, dy, width, height) => a.board(mat, [x, y + dy, z], [width, height, width])
  square(m.stone, 0.06, 0.49, 0.12)
  square(m.stone, 0.17, 0.35, 0.1)
  a.turned(
    m.stone,
    [x, y + 0.2, z],
    [
      [0.19, 0],
      [0.13, 0.09],
      [0.095, 0.46],
      [0.19, 0.63],
      [0.2, 0.67],
    ]
  )
  square(m.stone, 0.91, 0.55, 0.105)
  square(m.slate, 1, 0.45, 0.08)
  for (const s of [-1, 1])
    for (const k of [-1, 1]) {
      a.board(m.stone, [x + 0.19 * s, y + 1.25, z + 0.19 * k], [0.057, 0.48, 0.057])
    }
  a.turned(
    m.ember,
    [x, y + 1.05, z],
    [
      [0.07, 0],
      [0.137, 0.12],
      [0.114, 0.24],
      [0.045, 0.34],
      [0, 0.4],
    ]
  )
  square(m.stone, 1.49, 0.5, 0.088)
  a.put(
    new T.CylinderGeometry(0.094, 0.48, 0.2, 4),
    m.slate,
    [x, y + 1.626, z],
    [1, 1, 1],
    [0, Math.PI / 4, 0]
  )
  a.turned(
    m.brass,
    [x, y + 1.72, z],
    [
      [0.085, 0],
      [0.1, 0.05],
      [0.045, 0.118],
      [0, 0.208],
    ]
  )
  lights.push([x, y + 1.25, z])
}

function bridgePost(a, m, [x, y, z], hero) {
  const r = hero ? 0.096 : 0.073
  a.pole(m.red, [x, y - 0.12, z], [x, y + 0.99, z], r, r, 12)
  for (const h of [0.07, 0.905]) a.pole(m.brass, [x, y + h, z], [x, y + h + 0.044, z], r + 0.016)
  if (hero) {
    a.turned(
      m.brass,
      [x, y + 0.98, z],
      [
        [0.12, 0],
        [0.12, 0.04],
        [0.074, 0.07],
        [0.067, 0.11],
        [0.094, 0.142],
        [0.11, 0.201],
        [0.096, 0.245],
        [0.049, 0.302],
        [0, 0.39],
      ]
    )
  }
}

function rail(a, m, path, s, hero) {
  const { start, end, at } = path
  const n = Math.ceil((end - start) / 1.52)
  const samples = Math.max(8, n * 3)
  for (const height of [0.34, 0.79]) {
    const pts = Array.from({ length: samples + 1 }, (_, i) => {
      const [x, y, z] = at(start + (i * (end - start)) / samples, s * 1.22)
      return [x, y + height, z]
    })
    a.arc(height > 0.5 ? m.red : m.dark, pts, height > 0.5 ? 0.062 : 0.038, samples, 8)
  }
  for (let i = 0; i <= n; i++) {
    const p = at(start + ((end - start) * i) / n, s * 1.22)
    bridgePost(a, m, p, hero || i === 0 || i === n)
    if (hero && i < n) {
      for (let j = 1; j < 4; j++) {
        const [x, y, z] = at(start + ((end - start) * (i + j / 4)) / n, s * 1.22)
        a.pole(m.red, [x, y + 0.34, z], [x, y + 0.79, z], 0.024)
      }
    }
  }
}

function support(a, m, path, u) {
  const yaw = Math.atan2(path.dx, path.dz)
  for (const side of [-0.98, 0.98]) {
    const [x, y, z] = path.at(u, side)
    a.pole(m.dark, [x, -0.7, z], [x, y - 0.25, z], 0.137)
    a.turned(
      m.stone,
      [x, -0.65, z],
      [
        [0.39, 0],
        [0.33, 0.7],
        [0.31, 0.94],
        [0.19, 1.02],
      ]
    )
    if (y > 1.7) {
      // Knee braces carry the arch without crossing the underpass vista.
      const knee = path.kind === 'bridge'
      const [X, Y, Z] = path.at(u, knee ? side * 0.34 : -side)
      a.pole(m.dark, [x, knee ? y - 1.13 : 0.25, z], [X, Y - 0.36, Z], 0.069)
    }
  }
  const [x, y, z] = path.at(u)
  a.board(m.dark, [x, y - 0.3, z], [2.85, 0.17, 0.24], [0, yaw, 0])
}

export function addPaths(scene, m, lights) {
  const a = atelier()
  for (const path of paths) {
    const { kind, start, end, dx, dz, h, at } = path
    const angle = Math.atan2(dx, dz),
      stairs = kind === 'stairs'
    const n = stairs ? 24 : Math.ceil((end - start) / 0.29)
    const step = (end - start) / n
    for (let i = 0; i < n; i++) {
      const u = start + step * (i + 0.5)
      const [x, y, z] = at(u)
      const slope = Math.atan2(h(u + step / 2) - h(u - step / 2), step)
      const height = stairs ? 0.27 : 0.185
      a.board(
        stairs ? m.stone : i % 7 === 2 ? m.dark : m.cedar,
        [x, y - height / 2, z],
        [2 * RADIUS, height, stairs ? step + 0.01 : step / Math.cos(slope) - 0.007],
        [stairs ? 0 : -slope, angle, 0]
      )
      if (stairs) a.board(m.slate, [x, y - 0.03, z + step * 0.46], [2.54, 0.045, 0.035])
      for (const s of [-1, 1]) {
        const [u1, , v] = at(u, s * 1.21)
        a.board(
          kind === 'bridge' ? m.red : m.dark,
          [u1, y - 0.21, v],
          [0.14, 0.27, step / Math.cos(slope) + 0.008],
          [-slope, angle, 0]
        )
      }
    }
    for (const s of [-1, 1]) rail(a, m, path, s, kind === 'bridge')
    if (kind === 'bridge') {
      for (const u of [2.6, 6.6, 11.4, 15.4]) support(a, m, path, u)
      for (const s of [-1, 1])
        for (const z of [6, 3, -3]) {
          const [x, y] = at(9 - z, s * 1.29)
          lamp(a, m, x, y, z, lights)
        }
    } else {
      for (let u = start + 0.25; u < end; u += 2.38) support(a, m, path, u)
    }
  }
  // Junction pads: rail only the outer perimeter, never across a branch.
  for (const [key, [x, z, h]] of Object.entries(stops)) {
    if (key === 'door') continue
    const stairs = key === 'shrine' || key === 'quay'
    for (let i = 0; i < 9; i++) {
      const dz = ((i + 0.5) / 9 - 0.5) * RADIUS * 2
      const y = stairs ? paths[3].h(z + dz + 7) : h
      a.board(
        stairs ? m.stone : m.cedar,
        [x, y - 0.108, z + dz],
        [2 * RADIUS, 0.216, (2 * RADIUS) / 9 - 0.006]
      )
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const u = x + 1.025 * sx,
          v = z + 1.025 * sz
        a.pole(m.dark, [u, -0.4, v], [u, h - 0.18, v], 0.115)
      }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const open = paths.some(
        (p) =>
          (p.from === key && p.dx === dx && p.dz === dz) || (p.to === key && p.dx === -dx && p.dz === -dz)
      )
      if (open || (key === 'boat' && dz === 1) || key === 'light' || (key === 'shrine' && dz === -1)) continue
      const edge = (s) => [x + 1.22 * dx + s * dz, h, z + 1.22 * dz - s * dx]
      for (const side of [-1.2, 1.2]) bridgePost(a, m, edge(side), true)
      for (const y of [0.35, 0.8]) {
        const p = edge(-1.2),
          q = edge(1.2)
        p[1] += y
        q[1] += y
        a.pole(m.red, p, q, 0.05)
      }
    }
  }
  for (const [x, y, z] of [
    [-1.31, 3, 8.51],
    [1.31, 3, 8.51],
    [-1.1, 3, -7.95],
    [1.1, 3, -7.95],
    [-4.48, 3, -8.16],
    [9.03, 5.4, -7.97],
    [11.05, 0.65, 0.9],
    [-8.96, 0.65, -0.94],
    [-8.9, 3, 9.97],
  ]) {
    lamp(a, m, x, y, z, lights)
  }
  a.bake(scene, 'The vermilion crossing • cedar decks, stone steps and giboshi')
}
