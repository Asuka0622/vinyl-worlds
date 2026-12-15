import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3, type Group, type Object3D } from 'three'
import type { GaussianSplat } from '../engine/GaussianSplatLayer'
import { random } from '../engine/seededRandom'

const TAU = 2 * Math.PI

function brush(seed: number) {
  const rng = random(seed)
  const points: GaussianSplat[] = []
  const jitter = (radius: number) => (rng() * 2 - 1) * radius
  const pick = (colors: string[]) => colors[Math.floor(rng() * colors.length)]
  function dab(p: Omit<GaussianSplat, 'phase'> & { phase?: number }) {
    points.push({ ...p, phase: p.phase ?? rng() * TAU })
  }
  return { rng, points, jitter, pick, dab }
}

// Work in island space before grow() folds the props. Never invert the parent:
// the incoming record can already be scaled to zero partway through a crossfade.
function localTransform(node: Object3D, island: Group) {
  const transform = new Matrix4(), local = new Matrix4()
  for (let o: Object3D | null = node; o && o !== island; o = o.parent) {
    transform.premultiply(o.matrixAutoUpdate ? local.compose(o.position, o.quaternion, o.scale) : o.matrix)
  }
  return transform
}

// groundProp marks the tree materials with a rim shader. Sample those actual
// flower and leaf matrices rather than surrounding each trunk with a sphere.
function foliage(island: Group, b: ReturnType<typeof brush>, cherry: boolean) {
  const { rng, jitter, pick, dab } = b
  const matrix = new Matrix4(), p = new Vector3()
  island.traverse(mesh => {
    if (!(mesh instanceof InstancedMesh) || !mesh.instanceColor || !mesh.material.userData?.rim) return
    const frame = localTransform(mesh, island)
    const scale = frame.getMaxScaleOnAxis()
    const count = cherry ? Math.round(460 * scale * scale / 5) * 5 : 220
    const late = frame.elements[12] > 0
    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(Math.floor((i + rng()) / count * mesh.count), matrix)
      p.setFromMatrixPosition(matrix).applyMatrix4(frame)
      const { x, y, z } = p
      if (cherry) {
        const warm = i % 4 === 0
        const r = scale * (warm ? .034 + .012 * rng() : .015 + .020 * rng())
        dab({
          x, y, z, rx: r, ry: r * (.55 + .3 * rng()), roll: jitter(.85),
          color: warm ? '#ffb89e' : pick(['#ffd4df', '#ffeaf4', '#f490ba', '#ecb5d6']),
          opacity: warm ? .045 : .10 + .08 * rng(), glow: warm ? .26 : .14,
          emergeAt: (late ? .76 : .69) + .06 * rng(), drift: .009 * scale,
        })
      } else {
        // Long vertical washes follow the hanging leaves; broader tips catch light.
        const tip = y > .71
        dab({
          x, y, z, rx: tip ? .024 : .007 + rng() * .008, ry: tip ? .016 : .024 + .022 * rng(),
          roll: jitter(tip ? .65 : .22), color: pick(['#76b895', '#568c78', '#bbe2ba', '#88cbb9']),
          opacity: .075 + rng() * .055, glow: .08, emergeAt: (late ? .76 : .64) + rng() * .06,
        })
      }
    }
  })
}

function sakura(island: Group) {
  const b = brush(5501)
  const { rng, jitter, pick, dab } = b
  foliage(island, b, true)
  // Follow the winding centerline in SakuraWorld, leaving the koi visible.
  for (let i = 0; i < 110; i++) {
    const z = -1.02 + (i + rng()) / 110 * 2.01
    const x = -.355 + .175 * Math.sin(z * 3.5 - .5) - .17 * z
    dab({
      x: x + jitter(.09), y: .094 + jitter(.019), z, rx: .035 + rng() * .056, ry: .005 + rng() * .01,
      roll: jitter(.13), color: pick(['#ffcada', '#b7a8d8', '#ffd8b6']),
      opacity: .045 + .042 * rng(), glow: .15, emergeAt: .31 + .16 * rng(),
    })
  }
  // Tea pavilion's rotated front eave; keep the open doorway free of haze.
  for (let i = 0; i < 40; i++) {
    const u = (i % 2 ? -1 : 1) * (.21 + rng() * .26)
    const v = .34 + jitter(.054)
    dab({
      x: .42 + Math.cos(-.16) * u + Math.sin(-.16) * v,
      z: -.19 + Math.cos(-.16) * v - Math.sin(-.16) * u,
      y: .585 + jitter(.065), rx: .032 + .022 * rng(), ry: .011 + .016 * rng(),
      roll: jitter(.32), color: i % 3 ? '#ffbd81' : '#ffcbd2', opacity: .042,
      glow: .32, emergeAt: .64 + rng() * .13, drift: .004,
    })
  }
  island.traverse(prop => {
    if (!('flame' in prop)) return // gardenLantern's exposed paper material
    const frame = localTransform(prop, island)
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10
      const { x, y, z } = new Vector3(.04 * Math.cos(a), .199 + jitter(.012), .04 * Math.sin(a)).applyMatrix4(frame)
      const r = i % 2 ? .063 : .021
      dab({
        x, y, z, rx: r, ry: .81 * r, roll: jitter(.3), color: i % 2 ? '#ff853f' : '#ffce82',
        opacity: i % 2 ? .072 : .17, glow: .87, emergeAt: .71 + .10 * rng(), drift: .002,
      })
    }
  })
  return b.points
}

function jiangnan(island: Group) {
  const b = brush(1271)
  const { rng, jitter, pick, dab } = b
  foliage(island, b, false)
  // Successive washes on the rear bank like overlapping ink brush strokes.
  for (let i = 0; i < 120; i++) {
    const a = (i + rng()) / 120 * 2.46 - 1.23
    const r = 1.04 + jitter(.083)
    const ridge = .19 + .24 * Math.sin(a * 5.4 + .5) ** 2 + .055 * Math.cos(a * 18)
    dab({
      x: Math.sin(a) * r, z: -Math.cos(a) * r, y: ridge + jitter(.112),
      rx: .078 + rng() * .075, ry: .021 + rng() * .051, roll: .31 * Math.sin(a * 10),
      color: pick(['#395d69', '#729899', '#8eb1b4']), opacity: .055 + rng() * .039,
      glow: .03, emergeAt: .4 + rng() * .19, drift: .024,
    })
  }
  // The canal, the two mouths of the stone arch and the drifting lotus lanes.
  for (let i = 0; i < 200; i++) {
    const arch = i < 40, lotus = i >= 140
    const side = i % 2 ? 1 : -1
    const z = arch ? .43 + side * .135 + jitter(.05) : lotus ? .095 + jitter(.785) : jitter(.97)
    const center = -.32 - .30 * Math.cos((z + .22) * 2.52) + .19 * z
    dab({
      x: center + (lotus ? side * .115 + jitter(.024) : jitter(arch ? .07 : .13)),
      y: .090 + jitter(arch ? .012 : .021), z, rx: .042 + .046 * rng(), ry: .004 + .009 * rng(),
      roll: jitter(.1), color: lotus ? '#a0d6bb' : pick(['#bdd4da', '#a9c2d2', '#e3eeeb']),
      opacity: arch ? .052 : .075, glow: lotus ? .22 : .07, emergeAt: (lotus ? .62 : .35) + rng() * .17,
    })
  }
  return b.points
}

function seaTrain() {
  const { rng, jitter, pick, points, dab } = brush(1113)
  // Two irregular broken wakes just outside the rails at 1.046 and 1.181.
  // Six samples per curl keep the thin spray represented under 3-of-5 thinning.
  for (const side of [-1, 1]) for (let i = 0; i < 48; i++) {
    const a = (i + rng()) * TAU / 48
    const spread = .018 + .031 * rng(), crest = .009 + .035 * rng()
    const phase = rng() * TAU
    for (let j = 0; j < 6; j++) {
      const t = j / 5, theta = a + .068 * t
      const r = 1.113 + side * (.079 + spread * Math.sin(t * 2.45))
      const sz = .005 + .009 * (1 - t) ** 2
      dab({
        x: r * Math.cos(theta), y: .085 + crest * Math.sin(t * 2.2), z: r * Math.sin(theta),
        rx: sz * (2.8 - 1.6 * t), ry: sz * .72, roll: side * t * .56, phase: phase + t * .23,
        color: pick(['#99dbed', '#e5faff', '#fff5df']), opacity: .10 + t * .14,
        glow: .16, emergeAt: .33 + .11 * rng(), drift: .004 + t * .008,
      })
    }
  }
  // Shelf clouds behind the inn. Alternate broad peach veils and lit edges.
  for (let band = 0; band < 7; band++) {
    const a = -.99 + .33 * band, height = .34 + rng() * .62
    for (let i = 0; i < 20; i++) {
      const t = a + jitter(.21), r = 1.07 + jitter(.12)
      dab({
        x: Math.sin(t) * r, y: height + jitter(.056), z: -Math.cos(t) * r,
        rx: .075 + rng() * .08, ry: i % 3 ? .030 : .011, roll: jitter(.11),
        color: pick(['#ef8f80', '#f9b17b', '#d289a8', '#ffc58a']), opacity: .033 + rng() * .039,
        glow: .27, emergeAt: .48 + .20 * rng(), drift: .032,
      })
    }
  }
  for (let i = 0; i < 110; i++) {
    const a = (i + rng()) * TAU / 110, r = .81 + jitter(.17)
    dab({
      x: Math.sin(a) * r, y: .109 + jitter(.022), z: Math.cos(a) * r,
      rx: .073 + .052 * rng(), ry: .006 + .015 * rng(), roll: jitter(.08),
      color: '#ffb85f', opacity: .046 + .047 * rng(), glow: .63, emergeAt: .29 + .17 * rng(),
    })
  }
  return points
}

function dragonPalace(island: Group) {
  const { rng, jitter, pick, points, dab } = brush(577)
  // Tilt each column in 3D, not just screen space: its path parallax survives
  // a walk around the stairs. Fade out the ends before the surface/floor.
  for (const [x, z] of [[-.89, -.49], [-.57, .56], [.27, -.82], [.73, .25]]) {
    const phase = rng() * TAU
    for (let i = 0; i < 35; i++) {
      const t = (i + rng()) / 35
      dab({
        x: x + .52 * t + jitter(.021), y: .26 + t * 1.63, z: z - .20 * t + jitter(.026),
        rx: .028 + .056 * (1 - t), ry: .107 + .045 * rng(), roll: -.31 + jitter(.06), phase,
        color: i % 3 ? '#5dd5f1' : '#8ea2ff', opacity: .029 * Math.sin(t * Math.PI),
        glow: .44, emergeAt: .43 + t * .18, drift: .018,
      })
    }
  }
  // coralReef's animated voxel batches split off the luminous tips. Their
  // instance colors are already HDR, so attenuate before applying the halo.
  const color = new Color()
  const matrix = new Matrix4(), p = new Vector3()
  island.traverse(mesh => {
    if (!(mesh instanceof InstancedMesh) || !mesh.instanceColor ||
      !(mesh.material instanceof MeshBasicMaterial) || !mesh.parent?.userData.animate) return
    const frame = localTransform(mesh, island)
    for (let i = 0; i < 15; i++) {
      const index = Math.floor((i + rng()) / 15 * mesh.count)
      mesh.getMatrixAt(index, matrix)
      mesh.getColorAt(index, color)
      p.setFromMatrixPosition(matrix).applyMatrix4(frame)
      const r = frame.getMaxScaleOnAxis() * (.024 + rng() * .027)
      dab({
        x: p.x, y: p.y, z: p.z, rx: r, ry: .77 * r, roll: jitter(.62),
        color: color.clone().multiplyScalar(.46), opacity: .15 + .09 * rng(),
        glow: .65, emergeAt: .48 + rng() * .19, drift: .005,
      })
    }
  })
  // Small satellite medusae: keep cap, luminous rim and trailing filaments
  // phase-locked to the same current, including on the balanced tier.
  for (let i = 0; i < 8; i++) {
    const a = (i + rng()) * TAU / 8
    const x = Math.cos(a) * 1.04, y = .53 + rng() * .87, z = Math.sin(a) * 1.04
    const r = .014 + rng() * .015
    const motion = { phase: rng() * TAU, drift: .084 + rng() * .054, emergeAt: .62 + .18 * rng() }
    const color = i % 2 ? '#82f6ff' : '#dd93ff'
    dab({ x, y, z, rx: r, ry: .68 * r, roll: 0, color, glow: 1, opacity: .54, ...motion })
    for (let j = 0; j < 4; j++) {
      const angle = j * TAU / 4 + a
      const u = x + r * Math.cos(angle), v = z + r * Math.sin(angle)
      dab({
        x: u, y: y - .35 * r, z: v, rx: .52 * r, ry: .18 * r, roll: 0,
        color: '#d3faff', glow: .96, opacity: .42, ...motion,
      })
      for (let k = 1; k <= 3; k++) {
        dab({
          x: u + r * .26 * Math.sin(angle + k * 1.8), y: y - k * r, z: v,
          rx: r * .097, ry: .55 * r, roll: jitter(.31), color,
          glow: .87, opacity: .43 - k * .083, ...motion,
        })
      }
    }
  }
  for (let i = 0; i < 200; i++) {
    const a = rng() * TAU, r = .41 + .74 * rng(), size = .0045 + rng() ** 2 * .006
    dab({
      x: Math.cos(a) * r, y: .21 + rng() * 1.39, z: Math.sin(a) * r, rx: size, ry: size * 1.2,
      roll: jitter(1), color: pick(['#7be9ff', '#c593f9', '#64ffda']), glow: .65,
      opacity: .18 + .14 * rng(), emergeAt: .48 + rng() * .34, drift: .028 + .09 * rng(),
    })
  }
  return points
}

export function createWorldSplats(theme: string, island: Group): GaussianSplat[] {
  switch (theme) {
    case 'sakura': return sakura(island)
    case 'jiangnan': return jiangnan(island)
    case 'sea-train': return seaTrain()
    case 'dragon-palace': return dragonPalace(island)
    default: return []
  }
}
