import { Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3, type Group, type Object3D } from 'three'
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

// Grade blossom height against a *local* crown, not the entire tree: this
// leaves sunlit tips and dark undersides even on the low, sweeping boughs.
function foliage(island: Group, b: ReturnType<typeof brush>, cherry: boolean) {
  const { rng, jitter, pick, dab } = b
  const matrix = new Matrix4(), p = new Vector3()
  island.traverse(mesh => {
    if (!(mesh instanceof InstancedMesh) || !mesh.instanceColor || !mesh.material.userData?.rim) return
    const frame = localTransform(mesh, island)
    const scale = frame.getMaxScaleOnAxis()
    const late = frame.elements[12] > 0
    const count = cherry ? (late ? 830 : 1690) : 810
    const bins = new Map<number, { low: number, high: number }>()
    const cell = () => Math.floor(p.x * 9) * 128 + Math.floor(p.z * 9)
    if (cherry) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      p.setFromMatrixPosition(matrix).applyMatrix4(frame)
      const key = cell(), bounds = bins.get(key)
      if (!bounds) bins.set(key, { low: p.y, high: p.y })
      else {
        bounds.low = Math.min(bounds.low, p.y)
        bounds.high = Math.max(bounds.high, p.y)
      }
    }
    for (let i = 0; i < count; i++) {
      mesh.getMatrixAt(Math.floor((i + rng()) / count * mesh.count), matrix)
      p.setFromMatrixPosition(matrix).applyMatrix4(frame)
      const { x, y, z } = p
      if (cherry) {
        const { low, high } = bins.get(cell())!
        const t = (y - low + .016) / (high - low + .032) + jitter(.095)
        const sun = t > .67, shade = t < .34
        const r = sun ? .008 + .007 * rng() : scale * (.011 + .013 * rng())
        const color = sun ? pick(['#fff6df', '#ffe4b2', '#fff2ee'])
          : shade ? pick(['#a94772', '#734d85', '#b5658a'])
          : pick(['#ffd0db', '#ffb1cb', '#ff86a8', '#f49fc2'])
        dab({
          x, y: y + (sun ? .006 : shade ? -.005 : 0), z,
          rx: r, ry: r * (.46 + .41 * rng()), roll: jitter(1.12), color,
          opacity: (sun ? .22 : shade ? .145 : .165) * (.68 + .49 * rng()),
          glow: sun ? .57 : shade ? .02 : .16,
          emergeAt: (late ? .755 : .69) + .07 * rng(), drift: .007 * scale,
        })
      } else {
        const tip = y > .71
        dab({
          x, y, z, rx: tip ? .009 + rng() * .008 : .0035 + rng() * .0045,
          ry: tip ? .009 : .013 + .016 * rng(), roll: jitter(tip ? .65 : .17),
          color: tip ? pick(['#c7e6ac', '#8ad4ad']) : pick(['#427965', '#66aa95', '#90c7ac']),
          opacity: .07 + rng() * .078, glow: tip ? .19 : .06, emergeAt: (late ? .76 : .64) + rng() * .06,
        })
      }
    }
  })
}

function sakura(island: Group) {
  const b = brush(5501)
  const { rng, jitter, pick, dab } = b
  foliage(island, b, true)
  // Keep a clear channel through the winding river for the koi.
  for (let i = 0; i < 320; i++) {
    const z = -1.02 + (i + rng()) / 320 * 2.01
    const x = -.355 + .175 * Math.sin(z * 3.5 - .5) - .17 * z
    const strand = Math.sin(z * 13 + i % 2)
    dab({
      x: x + (i % 2 ? 1 : -1) * (.082 + .031 * strand) + jitter(.023),
      y: .083 + .015 * strand + jitter(.01), z, rx: .016 + rng() * .03, ry: .003 + rng() * .005,
      roll: jitter(.13), color: pick(['#ffcada', '#b7a8d8', '#ffd8b6']),
      opacity: .036 + .05 * rng(), glow: .15, emergeAt: .31 + .16 * rng(),
    })
  }
  const p = new Vector3()
  island.traverse(prop => {
    if ('flame' in prop) {
      const frame = localTransform(prop, island)
      for (let i = 0; i < 40; i++) {
        const a = i * TAU / 40
        const { x, y, z } = p.set(.044 * Math.cos(a), .199 + jitter(.024), .044 * Math.sin(a)).applyMatrix4(frame)
        const r = i % 2 ? .033 : .012
        dab({
          x, y, z, rx: r, ry: 1.21 * r, roll: jitter(.3), color: i % 2 ? '#ff883c' : '#ffe3a5',
          opacity: i % 2 ? .042 : .17, glow: .82, emergeAt: .71 + .10 * rng(), drift: .001,
        })
      }
    }
    // The eleven garden rocks use sculpted, non-uniformly scaled spheres.
    // Follow their actual shoulders rather than a guessed circular outline.
    if (prop instanceof Mesh && !(prop instanceof InstancedMesh) &&
        prop.geometry.type === 'SphereGeometry' && prop.material.customProgramCacheKey?.() === 'strata-garden') {
      const frame = localTransform(prop, island)
      const vertices = prop.geometry.attributes.position
      for (let i = 0; i < 10; i++) {
        const row = 4 + Math.floor(4 * rng())
        const col = Math.floor((i + rng()) * 2.4)
        const { x, y, z } = p.fromBufferAttribute(vertices, row * 25 + col).applyMatrix4(frame)
        dab({ x, y: y + .003, z, rx: .008 + rng() * .009, ry: .003, roll: jitter(.36),
          color: pick(['#dbefc2', '#fbd7b6', '#addcd7']), opacity: .13, glow: .23, emergeAt: .71, drift: 0 })
      }
    }
    if (prop.position.x === .42 && prop.position.z === -.19) {
      const frame = localTransform(prop, island)
      // Follow architecture.ts's offset sliding screens; skip the opening.
      for (let i = 0; i < 270; i++) {
        const eave = i >= 180, u = [-.221, .075, .221][i % 3]
        const { x, y, z } = p.set(eave ? jitter(.39) : u + jitter(.093),
          eave ? .559 + jitter(.015) : .357 + jitter(.16),
          eave ? .304 : u === .075 ? .315 : .29).applyMatrix4(frame)
        dab({
          x, y, z, rx: eave ? .014 : .021, ry: eave ? .005 : .026, roll: jitter(.14),
          color: eave ? '#ffb074' : '#ffac59', opacity: eave ? .069 : .043,
          glow: .42, emergeAt: .7 + rng() * .11, drift: .001,
        })
      }
    }
    if (prop.position.z === .5 && prop.position.y === .094) {
      const frame = localTransform(prop, island)
      for (let i = 0; i < 220; i++) {
        const t = (i + rng()) / 220, rail = i % 4 < 2
        const arch = .025 + .113 * Math.sin(t * Math.PI) ** 1.14
        const { x, y, z } = p.set(.53 * (t - .5), arch + (rail ? .125 : -.028),
          (i % 2 ? -1 : 1) * .134).applyMatrix4(frame)
        dab({ x, y, z, rx: .011 + rng() * .005, ry: rail ? .003 : .006,
          roll: .52 * Math.cos(t * Math.PI), color: rail ? '#ffa061' : '#e47463',
          opacity: rail ? .105 : .064, glow: .29, emergeAt: .68 + .08 * rng(), drift: 0 })
      }
    }
  })
  return b.points
}

function jiangnan(island: Group) {
  const b = brush(1271)
  const { rng, jitter, pick, dab } = b
  foliage(island, b, false)
  // Four offsets of the ink contour: receding layers are paler and higher.
  for (let layer = 0; layer < 4; layer++) for (let i = 0; i < 155; i++) {
    const a = (i + rng()) / 155 * 2.46 - 1.23
    const r = .96 + layer * .061 + jitter(.029)
    const ridge = .16 + .054 * layer + .14 * Math.sin(a * 4.4 + layer * .64) ** 2 + .036 * Math.cos(a * 18)
    dab({
      x: Math.sin(a) * r, z: -Math.cos(a) * r, y: ridge + jitter(.056),
      rx: .031 + rng() * .039, ry: .009 + rng() * .027, roll: .19 * Math.sin(a * 10),
      color: ['#395d69', '#547780', '#729899', '#9bc3bf'][layer],
      opacity: (.038 + rng() * .035) * Math.sin((a + 1.23) / 2.46 * Math.PI),
      glow: .03, emergeAt: .4 + rng() * .19, drift: .012,
    })
  }
  // Mist traces the moving sampan's two wake lanes, then softens at both
  // mouths of the rotated stone arch and along the outer lotus channels.
  const canal = (z: number) => -.32 - .30 * Math.cos((z + .22) * 2.52) + .19 * z
  for (let i = 0; i < 860; i++) {
    const arch = i < 180, lotus = i >= 560, side = i % 2 ? 1 : -1
    const a = rng() * TAU
    const u = jitter(.155), v = side * .15 + jitter(.022)
    const z = arch ? .43 + .399 * u + .917 * v : lotus ? .095 + jitter(.785) : .79 * Math.sin(a)
    const x = arch ? canal(.43) + .917 * u - .399 * v
      : canal(z) + (lotus ? side * .115 : .046 * Math.cos(a) + side * .052) + jitter(.024)
    dab({
      x, y: .083 + jitter(arch ? .012 : .018), z, rx: .016 + .022 * rng(), ry: .003 + .004 * rng(),
      roll: jitter(.13), color: lotus ? pick(['#a0d6bb', '#fbddd9']) : pick(['#bdd4da', '#a9c2d2', '#e3eeeb']),
      opacity: arch ? .046 : .052, glow: lotus ? .22 : .07, emergeAt: (lotus ? .62 : .35) + rng() * .17,
    })
  }
  return b.points
}

function seaTrain() {
  const { rng, jitter, pick, points, dab } = brush(1113)
  // Every ten-sample curl keeps six points on Balanced, including its apex.
  for (const side of [-1, 1]) for (let i = 0; i < 84; i++) {
    const a = (i + rng()) * TAU / 84
    const spread = .014 + .032 * rng(), crest = .009 + .031 * rng()
    const phase = rng() * TAU
    for (let j = 0; j < 10; j++) {
      const t = j / 9, theta = a + .056 * t + jitter(.003)
      const r = 1.113 + side * (.079 + spread * Math.sin(t * 2.45)) + jitter(.005)
      const sz = .0038 + .005 * (1 - t) ** 2
      dab({
        x: r * Math.cos(theta), y: .085 + crest * Math.sin(t * 2.8), z: r * Math.sin(theta),
        rx: sz * (2.9 - 1.8 * t), ry: sz * .69, roll: side * t * .56, phase: phase + t * .23,
        color: pick(['#aadaed', '#e5faff', '#fff4d4']), opacity: .092 + t * .14,
        glow: .16, emergeAt: .33 + .11 * rng(), drift: .003 + t * .006,
      })
    }
  }
  // Paired paper lamps below each tier of the bathhouse eaves, in inn space.
  const cs = Math.cos(-.12), sn = Math.sin(-.12)
  for (const [w, d, top, offset] of [[.88, .66, .50, 0], [.75, .58, .90, -.035],
    [.59, .47, 1.275, -.045], [.41, .37, 1.524, -.049]]) {
    for (const side of [-1, 1]) for (let i = 0; i < 45; i++) {
      const core = i < 15
      const u = side * w * .39 + jitter(core ? .015 : .045)
      const v = offset + .5 * d + .095 + jitter(.014)
      dab({
        x: -.075 + cs * u + sn * v, y: .052 + top - .067 + jitter(core ? .025 : .047),
        z: -.157 + cs * v - sn * u, rx: core ? .009 : .022, ry: core ? .014 : .024,
        roll: jitter(.18), color: core ? '#ffe4a2' : '#ff8947',
        opacity: core ? .107 : .024, glow: core ? .86 : .34, emergeAt: .73 + .091 * rng(), drift: .001,
      })
    }
  }
  for (let band = 0; band < 11; band++) {
    const a = -1 + .2 * band, height = .32 + rng() * .65, phase = TAU * rng()
    for (let i = 0; i < 60; i++) {
      const q = (i + rng()) / 60, t = a + .5 * (q - .5), r = 1.07 + jitter(.06)
      const rim = i % 3 === 0
      dab({
        x: Math.sin(t) * r, y: height + .024 * Math.sin(5 * q + phase) + (rim ? -.018 : jitter(.022)),
        z: -Math.cos(t) * r, rx: .032 + rng() * .045, ry: rim ? .005 : .015, roll: jitter(.055),
        color: rim ? '#ffc58a' : pick(['#ef8f80', '#f9b17b', '#d289a8']),
        opacity: (.025 + rng() * .024) * Math.sin(q * Math.PI),
        glow: .27, emergeAt: .48 + .20 * rng(), drift: .023, phase,
      })
    }
  }
  for (let i = 0; i < 500; i++) {
    const a = (i + rng()) * TAU / 500, r = .81 + jitter(.17), sparkle = i % 3 === 0
    dab({
      x: Math.sin(a) * r, y: .109 + jitter(.025), z: Math.cos(a) * r,
      rx: sparkle ? .008 : .042, ry: sparkle ? .003 : .008, roll: jitter(.08),
      color: sparkle ? '#ffe8a3' : '#ffb85f', opacity: sparkle ? .21 : .05, glow: .57, emergeAt: .29 + .17 * rng(),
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
    for (let ray = 0; ray < 5; ray++) for (let i = 0; i < 40; i++) {
      const t = (i + rng()) / 40
      const fan = (ray - 2) * (.038 - .026 * t)
      dab({
        x: x + .52 * t + fan + jitter(.009), y: .26 + t * 1.63, z: z - .20 * t + fan * .6 + jitter(.013),
        rx: .01 + .021 * (1 - t), ry: .072 + .028 * rng(), roll: -.31 + jitter(.022), phase,
        color: i % 3 ? '#5dd5f1' : '#8ea2ff', opacity: (.011 + .007 * (1 - Math.abs(ray - 2) / 2)) * Math.sin(t * Math.PI),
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
    for (let i = 0; i < 48; i++) {
      const index = Math.floor((i + rng()) / 48 * mesh.count)
      mesh.getMatrixAt(index, matrix)
      mesh.getColorAt(index, color)
      p.setFromMatrixPosition(matrix).applyMatrix4(frame)
      const r = frame.getMaxScaleOnAxis() * (.009 + rng() * .015)
      dab({
        x: p.x, y: p.y, z: p.z, rx: r, ry: .77 * r, roll: jitter(.62),
        color: color.clone().multiplyScalar(.46), opacity: .13 + .075 * rng(),
        glow: .65, emergeAt: .48 + rng() * .19, drift: .005,
      })
    }
  })
  // Small satellite medusae: keep cap, luminous rim and trailing filaments
  // phase-locked to the same current, including on the balanced tier.
  for (let i = 0; i < 10; i++) {
    const a = (i + rng()) * TAU / 10
    const x = Math.cos(a) * 1.04, y = .53 + rng() * .87, z = Math.sin(a) * 1.04
    const r = .019 + rng() * .013
    const motion = { phase: rng() * TAU, drift: .084 + rng() * .054, emergeAt: .62 + .18 * rng() }
    const color = i % 2 ? '#82f6ff' : '#dd93ff'
    // A translucent dome, a brighter scalloped lip and four curling tails.
    for (let j = 0; j < 36; j++) {
      const lip = j >= 24, theta = j * 2.39996
      const radial = lip ? 1 : Math.sqrt((j + .5) / 24)
      const elevation = .71 * Math.sqrt(1 - radial ** 2)
      dab({
        x: x + radial * r * Math.cos(theta), y: y + r * elevation, z: z + radial * r * Math.sin(theta),
        rx: r * (lip ? .23 : .36), ry: r * (lip ? .12 : .22), roll: jitter(.35),
        color: lip ? '#d3faff' : color, glow: .81, opacity: lip ? .29 : .095, ...motion,
      })
    }
    for (let j = 0; j < 4; j++) {
      const angle = j * TAU / 4 + a
      for (let k = 0; k < 6; k++) {
        const wobble = r * .23 * Math.sin(angle + k * 1.18)
        dab({
          x: x + .64 * r * Math.cos(angle) + wobble, y: y - (k + .5) * r * .47,
          z: z + .64 * r * Math.sin(angle), rx: r * .089, ry: .36 * r,
          roll: .44 * Math.cos(angle + k * 1.18), color,
          glow: .77, opacity: .31 - k * .04, ...motion,
        })
      }
    }
  }
  for (let i = 0; i < 700; i++) {
    const a = rng() * TAU, r = .41 + .74 * rng(), size = .0035 + rng() ** 2 * .0045
    dab({
      x: Math.cos(a) * r, y: .21 + rng() * 1.39, z: Math.sin(a) * r, rx: size, ry: size * 1.2,
      roll: jitter(1), color: pick(['#7be9ff', '#c593f9', '#64ffda']), glow: .65,
      opacity: .115 + .13 * rng(), emergeAt: .48 + rng() * .34, drift: .028 + .09 * rng(),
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
