import * as T from 'three'
import { atelier, skin } from './craft.js'

// Ridged, swept irimoya eaves. The roof skin, exposed edge and clay ribs use
// the same continuous profile, so they don't separate at the upturned corners.
function roof(a, m, center, width, depth, rise, turn = false) {
  const [x, y, z] = center
  const roofMat = m.slate.clone()
  roofMat.side = T.DoubleSide
  const profile = (u, v) => {
    const h = y + rise * ((1 - Math.abs(v)) ** 1.65 + 0.218 * u ** 4 * v * v)
    const p = u * width * (0.75 + 0.25 * Math.abs(v))
    return turn ? [x + v * depth, h, z + p] : [x + p, h, z + v * depth]
  }
  const line = (get, n = 14) => Array.from({ length: n + 1 }, (_, i) => get(i / n))
  for (const s of [-1, 1]) {
    const rows = line((f) => line((t) => profile(2 * t - 1, s * f), 22), 10)
    a.put(skin(rows), roofMat, [0, 0, 0])
    const edge = rows.at(-1)
    a.arc(m.dark, edge, 0.102, 30)
    a.arc(
      m.red,
      edge.map(([x, y, z]) => [x, y - 0.132, z]),
      0.053,
      30
    )
    for (let i = -13; i <= 13; i++) {
      const rib = line((f) => profile(i / 13, s * f), 8)
      a.arc(m.slate, rib, 0.035, 9, 6)
      const [rx, ry, rz] = rib.at(-1)
      a.pole(m.brass, [rx, ry, rz], [rx + (turn ? s * 0.055 : 0), ry, rz + (turn ? 0 : s * 0.055)], 0.041)
    }
  }
  a.arc(
    m.slate,
    line((f) => profile(f * 2 - 1, 0)),
    0.115,
    12
  )
}

function shoji(a, m, x, middle, width, height) {
  a.board(m.paper, [x, 3 + height * 0.5, middle], [0.021, height, width])
  for (let n = 0; n <= 5; n++) {
    a.board(
      m.dark,
      [x + 0.021, 3 + height * 0.5, middle + (n / 5 - 0.5) * width],
      [0.048, height, n === 0 || n === 5 ? 0.066 : 0.021]
    )
  }
  for (let n = 0; n <= 9; n++) {
    a.board(m.dark, [x + 0.02, 3 + (n * height) / 9, middle], [0.047, 0.026, width])
  }
  a.board(m.dark, [x, 3.125, middle], [0.07, 0.25, width])
}
function addTeahouse(scene, m, lights) {
  const a = atelier(),
    panels = []
  const mid = -8.27
  a.board(m.dark, [mid, 2.82, -7], [4.7, 0.32, 4.84])
  for (let n = 0; n < 4; n++)
    for (const s of [-1, 1]) {
      a.board(m.straw, [mid + 1.1 * s, 2.985, -8.65 + 1.1 * n], [2.17, 0.048, 1.06])
    }
  for (const x of [-10.48, -6.06])
    for (const z of [-9.24, -4.76]) {
      a.pole(m.dark, [x, -0.3, z], [x, 5.87, z], 0.118)
      for (const h of [3.15, 5.42, 5.58]) a.pole(m.brass, [x, h, z], [x, h + 0.058, z], 0.13)
    }
  for (const s of [-1, 1]) {
    const z = -7 + s * 2.22
    a.board(m.dark, [mid, 3.36, z], [4.36, 0.72, 0.12])
    a.board(m.dark, [mid, 5.65, z], [4.67, 0.26, 0.2])
    for (let i = 0; i < 14; i++) a.board(m.cedar, [-10.43 + 0.336 * i, 4.63, z], [0.043, 1.86, 0.08])
    shoji(a, m, -6.14, -7 + s * 1.66, 1.12, 2.62)
    const door = atelier()
    shoji(door, m, -6.02, -7 + s * 0.55, 1.1, 2.62)
    door.board(m.brass, [-5.96, 4.08, -7 + s * 0.15], [0.03, 0.22, 0.042])
    panels.push([s, door.bake(scene, 'Sliding paper screen')])
  }
  shoji(a, m, -10.48, -7, 4.42, 2.66)
  for (let i = 0; i < 12; i++) a.board(m.dark, [mid, 5.7, -9.42 + i * 0.44], [5.12, 0.135, 0.09])
  a.board(m.dark, [mid, 5.78, -7], [4.86, 0.11, 4.9])
  roof(a, m, [mid, 5.97, -7], 2.94, 2.9, 1.47, true)
  // Lacquer tray, porcelain pot, sake cups and cushions.
  const tx = -9.29,
    tz = -7.87
  a.board(m.dark, [tx, 3.43, tz], [1.56, 0.093, 0.91], undefined, true)
  for (const s of [-1, 1]) {
    a.board(m.cedar, [tx + s * 0.65, 3.21, tz], [0.13, 0.42, 0.75])
    a.board(m.red, [tx + s * 0.42, 3.065, tz + 0.81], [0.62, 0.12, 0.55], undefined, true)
    a.turned(
      m.white,
      [tx + s * 0.44, 3.48, tz + 0.21],
      [
        [0.048, 0],
        [0.072, 0.08],
        [0.066, 0.086],
        [0.046, 0.036],
      ]
    )
  }
  a.turned(
    m.ink,
    [tx, 3.48, tz],
    [
      [0.106, 0],
      [0.164, 0.1],
      [0.157, 0.185],
      [0.086, 0.245],
      [0, 0.245],
    ]
  )
  a.turned(
    m.brass,
    [tx, 3.726, tz],
    [
      [0.08, 0],
      [0.02, 0.026],
      [0.02, 0.051],
      [0, 0.057],
    ]
  )
  a.arc(
    m.ink,
    [
      [tx - 0.08, 3.59, tz],
      [tx - 0.2, 3.62, tz],
      [tx - 0.29, 3.72, tz],
    ],
    0.038
  )
  a.arc(
    m.cord,
    [
      [tx, 3.69, tz - 0.11],
      [tx, 3.95, tz],
      [tx, 3.69, tz + 0.11],
    ],
    0.022
  )
  a.pole(m.white, [tx + 0.57, 3.48, tz - 0.2], [tx + 0.57, 3.81, tz - 0.2], 0.038)
  a.turned(
    m.ember,
    [tx + 0.57, 3.8, tz - 0.2],
    [
      [0.01, 0],
      [0.033, 0.05],
      [0, 0.145],
    ]
  )
  lights.push([tx + 0.57, 3.94, tz - 0.2], [-8.3, 5.22, -6.3])
  a.bake(scene, 'Tea house • tatami, screens and low table')

  const b = atelier()
  b.pole(m.cord, [0, 0, 0], [0, -0.34, 0], 0.009)
  b.turned(
    m.brass,
    [0, -0.57, 0],
    [
      [0.114, 0],
      [0.12, 0.05],
      [0.112, 0.13],
      [0.082, 0.173],
      [0, 0.195],
    ]
  )
  b.pole(m.ink, [0, -0.48, 0], [0, -0.7, 0], 0.004)
  b.board(m.red, [0, -0.842, 0], [0.008, 0.3, 0.078])
  const chime = b.bake(scene, 'Fūrin')
  chime.position.set(-7.9, 5.69, -6.45)
  const mist = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vUv;void main(){vec2 q=2.*vUv-1.;gl_FragColor=vec4(1.,.84,.78,.18*exp(-4.*dot(q,q)));}`,
    }),
    14
  )
  mist.frustumCulled = false
  scene.add(mist)
  const o = new T.Object3D()
  return (time, open, ring) => {
    for (const [sign, p] of panels) p.position.z = sign * open * open * (3 - 2 * open) * 1.082
    chime.rotation.x = 0.044 * Math.sin(2 * time) + ring * 0.41 * Math.sin(16 * time)
    for (let i = 0; i < mist.count; i++) {
      const life = (time * 0.54 + i / mist.count) % 1
      o.position.set(
        tx - 0.27 + 0.075 * Math.sin(i + time) * life,
        3.73 + life * 0.76,
        tz + 0.094 * life * Math.sin(life * 7 + time)
      )
      o.scale.setScalar(0.18 * Math.sin(life * Math.PI))
      o.rotation.y = Math.PI / 2
      o.updateMatrix()
      mist.setMatrixAt(i, o.matrix)
    }
    mist.instanceMatrix.needsUpdate = true
  }
}

function addShrine(scene, m, lights) {
  const a = atelier()
  // East-facing approach; pillars straddle the ramp cleanly outside the ±1.22m rails.
  for (const s of [-1, 1]) {
    const z = -7 + s * 1.56
    a.pole(m.stone, [7, 4.9, z], [7, 5.75, z], 0.27, 0.21)
    a.pole(m.red, [7, 5.62, z], [7, 8.98, z - 0.11 * s], 0.177, 0.136, 18)
    for (const y of [5.7, 5.79, 8.34])
      a.pole(m.brass, [7, y, z - 0.045 * s], [7, y + 0.045, z - 0.045 * s], 0.181)
  }
  a.board(m.red, [7, 8.18, -7], [0.17, 0.21, 4.24])
  a.board(m.ink, [7, 8.53, -7], [0.23, 0.71, 0.45])
  for (const [mat, r, y] of [
    [m.red, 0.15, 8.84],
    [m.slate, 0.174, 9.045],
  ]) {
    a.arc(
      mat,
      Array.from({ length: 17 }, (_, i) => [7, y + 0.25 * ((i - 8) / 8) ** 4, -9.52 + i * 0.315]),
      r,
      24,
      12
    )
  }
  for (let strand = 0; strand < 3; strand++) {
    const pts = Array.from({ length: 54 }, (_, i) => {
      const t = i / 53,
        phase = t * 44 + strand * 2.094
      return [
        6.87 + 0.02 * Math.cos(phase),
        7.98 - 0.34 * Math.sin(t * Math.PI) + 0.02 * Math.sin(phase),
        -8.5 + t * 3.0,
      ]
    })
    a.arc(m.cord, pts, 0.023, 54, 5)
  }
  for (let i = 0; i < 5; i++) {
    const z = -8.04 + i * 0.52,
      y = 7.96 - 0.335 * Math.sin(((z + 8.5) * Math.PI) / 3.0)
    for (let j = 0; j < 4; j++)
      a.board(
        m.white,
        [6.86, y - 0.052 - j * 0.078, z + 0.055 * (j % 2)],
        [0.012, 0.13, 0.088],
        [j % 2 ? 0.55 : -0.55, 0, 0]
      )
  }
  for (const x of [8.48, 11.52]) {
    for (const z of [-10.28, -8.28]) a.pole(m.dark, [x, -0.4, z], [x, 4.56, z], 0.19)
    a.pole(m.dark, [x, 1.83, -8.28], [x, 4.46, -10.28], 0.104)
  }
  a.board(m.stone, [10, 4.96, -9.28], [3.75, 0.84, 2.56])
  a.board(m.dark, [10, 6.46, -9.29], [3.04, 2.13, 1.61])
  for (const s of [-1, 1]) {
    const x = 10 + s * 1.38
    a.pole(m.red, [x, 5.34, -8.24], [x, 7.66, -8.24], 0.123)
    a.board(m.paper, [10 + s * 0.61, 6.55, -8.466], [1, 1.49, 0.06])
    for (let i = 0; i < 5; i++)
      a.board(m.red, [10 + s * (0.137 + i * 0.239), 6.56, -8.396], [0.034, 1.57, 0.085])
    a.turned(
      m.ember,
      [x, 6.21, -8],
      [
        [0.09, 0],
        [0.196, 0.12],
        [0.196, 0.34],
        [0.09, 0.49],
      ]
    )
    lights.push([x, 6.4, -7.78])
  }
  a.board(m.red, [10, 7.54, -8.18], [3.53, 0.244, 0.24])
  roof(a, m, [10, 7.76, -9.18], 2.33, 1.66, 1.29)
  a.board(m.dark, [10, 5.79, -8.02], [1.25, 0.69, 0.61], undefined, true)
  for (let i = 0; i < 8; i++) a.board(m.cedar, [9.44 + i * 0.16, 6.18, -8.02], [0.091, 0.07, 0.68])
  a.bake(scene, 'East torii • suzu and guardian shrine')
  const bell = atelier()
  bell.turned(
    m.brass,
    [0, -0.36, 0],
    [
      [0.18, 0],
      [0.19, 0.06],
      [0.145, 0.09],
      [0.12, 0.24],
      [0.048, 0.32],
      [0, 0.35],
    ]
  )
  for (const s of [-1, 1])
    bell.arc(
      s === 1 ? m.red : m.cord,
      Array.from({ length: 42 }, (_, i) => [
        s * 0.027 * Math.sin(i * 0.72),
        -0.25 - i * 0.023,
        s * 0.027 * Math.cos(i * 0.72),
      ]),
      0.031,
      44,
      6
    )
  bell.turned(
    m.cord,
    [0, -1.39, 0],
    [
      [0.08, 0],
      [0.048, 0.14],
      [0.09, 0.195],
      [0.015, 0.244],
    ]
  )
  const rig = bell.bake(scene, 'Prayer rope')
  rig.position.set(10, 7.6, -7.94)
  return (t, ring) => {
    rig.rotation.z = 0.185 * ring * Math.sin(10 * t)
  }
}
export function addArchitecture(scene, m, lights) {
  const tea = addTeahouse(scene, m, lights)
  const shrine = addShrine(scene, m, lights)
  return (t, open, chime, bell) => {
    tea(t, open, chime)
    shrine(t, bell)
  }
}
