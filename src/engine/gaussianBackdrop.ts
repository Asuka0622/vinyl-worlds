import type { BuiltinTrackId } from '../types'
import type { GaussianSplat } from './GaussianSplatLayer'
import { heroFrames } from './heroFrames'
import { random } from './seededRandom'

interface Shore {
  seed: number
  mist: string
  shadow: string
  crest: string
  light: string
  sky: string
}

const shores: Record<BuiltinTrackId, Shore> = {
  sakura: { seed: 763, mist: '#e0afb9', shadow: '#71567e', crest: '#e088a5', light: '#ffd9cb', sky: '#ab85af' },
  jiangnan: { seed: 191, mist: '#bed9cf', shadow: '#224454', crest: '#497976', light: '#a1c8b6', sky: '#80a09c' },
  'sea-train': { seed: 512, mist: '#ffbf82', shadow: '#975c76', crest: '#ed8467', light: '#ffda98', sky: '#ee996a' },
  'dragon-palace': { seed: 594, mist: '#228fa6', shadow: '#102e56', crest: '#4061b2', light: '#58f5df', sky: '#296699' },
}

/** Four continuous washes in stage space. WorldOcean is the height datum; its
 * mirror excludes atmosphere, so waterline tints stay cheap and never double up.
 * 200 + 320×4 + 360 + 160 = 2,000 instances, 1,200 with the 3/5 prefix. */
export function createBackdropSplats(theme: string): GaussianSplat[] {
  if (!Object.hasOwn(shores, theme)) return []
  const id = theme as BuiltinTrackId
  // Camera offset points toward +Z; our polar frame looks down -Z.
  const bearing = -heroFrames[id].azimuth
  const palette = shores[id]
  const rng = random(palette.seed)
  const splats: GaussianSplat[] = []
  const signed = () => 2 * rng() - 1
  const abyss = id === 'dragon-palace'
  const sunset = id === 'sea-train'
  const ink = id === 'jiangnan'
  const tau = 2 * Math.PI
  const phase = rng() * tau
  // Invertible periodic warp: ~twice as many samples behind the island, no
  // abrupt edges. Jitter within a stratum rather than painting isolated clumps.
  const sweep = (count: number, emit: (az: number, weight: number) => void) => {
    for (let i = 0; i < count; i++) {
      const u = tau * (i + .5 + .34 * signed()) / count
      const az = bearing + u - .46 * Math.sin(u)
      // Compensate for local sample density. Lift the sides of the composition,
      // leaving a soft opening on the viewing axis for the island silhouette.
      const center = Math.exp(-12 * (1 - Math.cos(az - bearing)))
      emit(az, (1 - .46 * Math.cos(u)) * (1 - .38 * center))
    }
  }
  const add = (az: number, r: number, h: number, rx: number, ry: number, color: string,
    opacity: number, roll = 0, glow = 0, drift = .012) => {
    splats.push({
      x: r * Math.sin(az), y: h, z: -r * Math.cos(az), rx, ry, color, opacity, roll, glow, drift,
      phase: rng() * tau, emergeAt: .03 + .24 * Math.max(0, 1 - r / 13) + .12 * rng(),
    })
  }

  // Broken glints carried away from the rim; keep the hero's foreground clear
  // of bright strokes on the near side of the water.
  sweep(200, (a, w) => {
    const tide = .5 + .5 * Math.sin(5 * a + Math.cos(3 * a) + phase)
    const r = 2.12 + 1.17 * tide + .36 * signed()
    const farSide = .5 + .5 * Math.cos(a - bearing)
    add(a, r, .042 + .043 * tide + .014 * signed(), .18 + .14 * rng(), .019 + .026 * rng(),
      rng() < .21 ? palette.light : palette.mist, w * (.023 + .056 * farSide) * (.5 + tide),
      .025 * signed(), abyss ? .36 : .08, .007)
  })

  // The four strokes share one meandering spine. Their footprints overlap even
  // at balanced density. Four is coprime to five so thinning keeps every role.
  sweep(320, (a, w) => {
    const shelf = .5 + .5 * Math.cos(4 * a + phase + .8 * Math.sin(7 * a))
    const fold = .5 + .5 * Math.sin(13 * a + phase + .55 * Math.sin(23 * a))
    const r = 4.75 + 1.02 * Math.cos(3 * a + phase) + .35 * fold + .13 * signed()
    const level = sunset ? .13 + .14 * shelf : .043
    const height = ink ? .12 + .54 * shelf + .23 * fold
      : abyss ? .14 + .37 * shelf + .18 * fold
      : sunset ? .06 + .15 * shelf + .052 * fold
      : .08 + .21 * shelf + .11 * fold
    const alpha = w * (.48 + .52 * shelf)
    const width = r * (.027 + .016 * rng())
    const crest = level + height
    const slant = .047 * signed()
    add(a, r, level + height * .26, width * 1.65, height * .25, palette.shadow, .16 * alpha, slant)
    add(a, r - .17, .053 + .056 * fold, width * 1.88, .031 + .02 * rng(),
      palette.mist, .103 * alpha, .018 * signed(), abyss ? .25 : .04, .008)
    if (ink) {
      // Wash from the foot of a ridge to its dry-brush tip.
      add(a, r, level + height * .53, width, .29 * height, palette.crest, .19 * alpha, -.16 * Math.cos(13 * a))
      add(a, r + .11, crest * .82, width * 1.3, .047, palette.sky, .081 * alpha, slant)
    } else if (abyss) {
      add(a, r, level + .62 * height, width * .61, height * .42, palette.crest, .138 * alpha, -.36 + slant, .28)
      add(a, r - .12, crest * (.65 + .43 * rng()), width * .29, .026, palette.light, .14 * alpha, -.21, .68)
    } else if (sunset) {
      add(a, r, level + .61 * height, width * 1.7, .31 * height, palette.crest, .131 * alpha, slant, .07)
      add(a, r - .13, crest, width * 1.44, .014 + .013 * rng(), palette.light, .125 * alpha, slant, .26)
    } else {
      add(a, r, level + .62 * height, width * 1.13, .24 * height, palette.crest, .214 * alpha, slant, .065)
      add(a, r - .08, crest + .026 * signed(), width * .71, .024 + .026 * rng(),
        rng() < .35 ? palette.light : palette.mist, .146 * alpha, .11 * signed(), .12)
    }
  })

  // Widen and desaturate with depth. The mist at the feet of the mountains
  // and the higher stratus layer have different wavelengths for walk parallax.
  sweep(360, (a, w) => {
    const r = 7.4 + 1.35 * Math.sin(3 * a + phase) + .65 * signed()
    const swell = .5 + .5 * Math.sin(5 * a + 1.7 * Math.cos(2 * a + phase))
    const y = .12 + (.26 + .28 * rng()) * swell + .064 * signed()
    add(a, r, y, r * (.047 + .029 * rng()), .06 + .066 * rng(),
      palette.mist, w * (.047 + .044 * rng()), .043 * signed(), abyss ? .24 : .045, .024)
  })
  sweep(160, (a, w) => {
    const r = 11.6 + 6.8 * rng()
    const y = r * (.075 + .031 * Math.cos(5 * a + phase) + .022 * signed())
    if (abyss) add(a, r, y, .024 * r, .084 * r, palette.sky, .084 * w, -.39 + .06 * signed(), .28)
    else add(a, r, y, .072 * r, (.009 + rng() * .01) * r, palette.sky, .087 * w,
      .044 * signed(), sunset ? .2 : .03, .036)
  })
  return splats
}
