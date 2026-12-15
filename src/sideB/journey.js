// Coordinates are metres; x east, z south. Decks and collision share the same
// profiles, including the two crossings at x=0, z=0 on different floors.
const clamp = (t) => Math.min(1, Math.max(0, t))
const smooth = (t) => t * t * (3 - 2 * t)
export const RADIUS = 1.32
export const stops = {
  home: [0, 9, 3],
  fork: [0, -7, 3],
  door: [-6, -7, 3],
  shrine: [10, -7, 5.4],
  quay: [10, 0, 0.65],
  boat: [15, 0, 0.65],
  light: [0, 0, 0.65],
  bank: [-8, 0, 0.65],
  bend: [-8, 9, 3],
}
function span(from, to, kind = 'board') {
  const [x, z, y] = stops[from],
    [X, Z, Y] = stops[to]
  const length = Math.hypot(X - x, Z - z)
  const dx = (X - x) / length,
    dz = (Z - z) / length
  const end = length - (to === 'door' ? 0 : RADIUS)
  const ramp = kind === 'stairs' ? 0.7 : RADIUS
  const h = (s) => {
    const t = clamp((s - ramp) / (length - 2 * ramp))
    if (kind === 'bridge') return y + 1.25 * Math.sin(t * Math.PI) ** 2
    return y + (Y - y) * (kind === 'stairs' ? t : smooth(t))
  }
  return {
    from,
    to,
    kind,
    x,
    z,
    dx,
    dz,
    length,
    start: RADIUS,
    end,
    h,
    at: (s, side = 0) => [x + dx * s + dz * side, h(s), z + dz * s - dx * side],
  }
}
export const paths = [
  span('home', 'fork', 'bridge'),
  span('fork', 'door'),
  span('fork', 'shrine', 'rise'),
  span('shrine', 'quay', 'stairs'),
  span('quay', 'boat'),
  span('quay', 'light'),
  span('light', 'bank'),
  span('bank', 'bend'),
  span('bend', 'home'),
]
export const targets = {
  door: '推开障子',
  tea: '轻拨风铃',
  shrine: '摇铃祈愿',
  boat: '点灯登舟',
  off: '回到岸上',
  light: '放一盏河灯',
}
export function createJourney() {
  const state = {
    x: 0,
    z: 9,
    h: 3,
    open: 0,
    opened: false,
    aboard: 0,
    visited: new Set(),
    returned: false,
  }
  function action() {
    const { x, z, h } = state
    if (state.aboard > 0) return 'off'
    if (Math.abs(z + 7) < 1.35) {
      if (x < -7.04) return 'tea'
      if (!state.opened && x < -4.15) return 'door'
      if (x > 8.1) return 'shrine'
    }
    if (Math.abs(z) < 1.3 && h < 1) {
      if (x > 13.3) return 'boat'
      if (Math.abs(x) < 1.55) return 'light'
    }
  }
  function interact() {
    const key = action()
    if (!key) return
    if (key === 'door') state.opened = true
    else if (key === 'off') state.aboard = 0
    else {
      if (key === 'boat') state.aboard = 8
      state.visited.add(key)
    }
    return key
  }
  function height(x, z) {
    if (x < -5.66 && Math.abs(z + 7) < 1.35) {
      if (state.open < 0.91 || x < -10.02 || Math.abs(z + 7) > 0.83) return
      // Low table and cushions leave an unobstructed central aisle.
      if (x < -8.52 && z < -7.12) return
      return 3
    }
    if (x > 9.7 && z < -7.44) return // shrine offertory box
    for (const path of paths) {
      const u = x - path.x,
        v = z - path.z
      const s = u * path.dx + v * path.dz,
        across = u * path.dz - v * path.dx
      if (Math.abs(across) > 0.91 || s < -0.89 || s > path.length + 0.89) continue
      const y = path.h(s)
      if (Math.abs(y - state.h) <= 0.29) return y
    }
  }
  function move(dx, dz) {
    if (state.aboard > 0) return
    // Resolve axes independently so a diagonal push slides along the railing.
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.085))
    for (let i = 0; i < steps; i++) {
      const u = state.x + dx / steps,
        v = state.z + dz / steps
      const a = height(u, state.z)
      if (a !== undefined) {
        state.x = u
        state.h = a
      }
      const b = height(state.x, v)
      if (b !== undefined) {
        state.z = v
        state.h = b
      }
    }
    if (state.visited.size === 4 && Math.hypot(state.x, state.z - 9) < 1.2) state.returned = true
  }
  function tick(dt) {
    if (state.opened) state.open = Math.min(1, state.open + dt * 1.3)
    state.aboard = Math.max(0, state.aboard - dt)
  }
  function hint() {
    const { x, z, h, visited, returned } = state
    if (state.aboard) return '船头 · 俯看锦鲤，听水撞上船舷'
    if (returned) return '归桥 · 满湖灯火，为你而亮'
    if (visited.size === 4) return '沿西岸木栈道，回到南侧朱桥'
    if (x < -4 && z < -5) return visited.has('tea') ? '出茶亭，沿桥北端向东登山' : '茶亭 · 门内有只风铃'
    if (x > 7 && z < -5) return visited.has('shrine') ? '向南下石阶，东侧小舟等你' : '神社 · 轻摇铃绪'
    if (h < 1.6)
      return !visited.has('boat')
        ? '沿水岸向东，去看泊岸的船'
        : !visited.has('light')
          ? '低处栈道 · 朱桥下还有一盏灯'
          : '回到桥北，寻找未访的灯影'
    if (z < -4.8) return '桥北 · 西边茶亭，东边山门'
    if (visited.has('light') && !visited.has('shrine')) return '沿朱桥向北，右转去神社'
    return '穿过朱桥，去寻四处声景'
  }
  return { state, action, interact, move, tick, hint }
}
