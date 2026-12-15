import type { BuiltinTrackId } from '../types'
import type { GaussianSplat } from './GaussianSplatLayer'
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

/** Fixed in stage space, not on the rotating record. Heights are relative to
 * WorldOcean. Bands overlap in radius; the gaps between banks open sight lines
 * to the existing ridges and the moon, even at a walker's low eye height. */
export function createBackdropSplats(theme: string): GaussianSplat[] {
  if (!Object.hasOwn(shores, theme)) return []
  const palette = shores[theme as BuiltinTrackId]
  const rng = random(palette.seed)
  const splats: GaussianSplat[] = []
  const signed = () => 2 * rng() - 1
  const ring = (count: number, emit: (az: number) => void) => {
    for (let i = 0; i < count; i++) emit((i + rng()) * 2 * Math.PI / count)
  }
  const add = (az: number, r: number, h: number, rx: number, ry: number, color: string,
    opacity: number, roll = 0, glow = 0) => {
    splats.push({
      x: r * Math.sin(az), y: h, z: -r * Math.cos(az), rx, ry, color, opacity, roll, glow,
      phase: rng() * Math.PI * 2, emergeAt: .03 + .24 * Math.max(0, 1 - r / 13) + .12 * rng(),
    })
  }
  const abyss = theme === 'dragon-palace'
  const sunset = theme === 'sea-train'
  // Raking light along the water. Never fill the middle of the island.
  ring(96, az => {
    const r = 2.1 + 2.2 * rng()
    const ripple = .5 + .5 * Math.sin(7 * az + 2 * Math.cos(3 * az))
    add(az, r, .045 + .1 * ripple, .15 + .23 * rng(), .022 + .048 * rng(),
      palette.mist, .046 + .093 * ripple, .08 * signed(), abyss ? .42 : .1)
  })

  // A wash, twelve overlapping brush marks, then four flecks at each crest.
  // Vary the footprint as well as the colour so these read as different biomes.
  ring(32, az => {
    const radius = (theme === 'sakura' ? 5.6 : 4.1) + rng() * 3.8
    const height = .25 + .36 * rng()
    const base = sunset ? .07 + .26 * rng() : .05
    add(az, radius, base + height * .18, .095 * radius, height * .26, palette.shadow, theme === 'sakura' ? .14 : .25)
    for (let j = 0; j < 16; j++) {
      const u = signed(), arch = 1 - u * u
      const a = az + .088 * u, r = radius + .46 * signed()
      const size = r * (.011 + .014 * rng())
      const tip = j >= 12
      const tone = tip ? palette.light : rng() < .29 ? palette.shadow : palette.crest
      if (theme === 'sakura') {
        const y = height * (.26 + .34 * arch + .16 * signed())
        const petal = tip ? size * .68 : size * 1.35
        add(a, r, base + y, petal * 2.15, petal * .46, tone, tip ? .15 : .17, .14 * signed(), tip ? .14 : 0)
      } else if (theme === 'jiangnan') {
        const peak = height * (1.52 - 1.09 * Math.abs(u))
        if (tip) add(a, r, base + .4 * peak, size * 2.5, .034, palette.mist, .17, .05 * signed())
        else add(a, r, base + .45 * peak, size, .39 * peak, tone, .29, -.19 * u)
      } else if (sunset) {
        const rim = height * (.19 + .31 * arch + .12 * signed())
        add(a, r, base + rim, size * 2.13, size * (tip ? .17 : .52), tone,
          tip ? .26 : .17, .07 * signed(), tip ? .38 : .06)
      } else {
        if (tip) add(a, r, base + height * rng() * 1.8, .022, .034, tone, .44, .3 * signed(), 1.18)
        else add(a, r, base + height * arch, size * .9, size * 1.74, tone, .23, -.37 + .13 * signed())
      }
    }
  })

  // Low ribbons lap at the feet of the first ridge. Higher veils cross the
  // distant ridges at a different depth to preserve parallax during exploration.
  ring(160, az => {
    const r = 7.1 + 3.6 * rng()
    const sweep = .5 + .5 * Math.cos(5 * az + 1.7 * Math.sin(9 * az))
    add(az, r, .11 + .68 * sweep, .36 + .42 * rng(), .067 + .12 * rng(),
      palette.mist, .08 + .09 * rng(), .11 * signed(), abyss ? .34 : .05)
  })
  ring(100, az => {
    const r = 10 + 11 * rng()
    const y = r * (.066 + .093 * rng() + .037 * Math.sin(5 * az))
    if (abyss) add(az, r, y, .023 * r, .094 * r, palette.sky, .14, -.39 + .09 * signed(), .32)
    else add(az, r, y, .068 * r, (.009 + rng() * .015) * r, palette.sky, .17,
      signed() * (sunset ? .045 : .13), sunset ? .24 : .03)
  })
  return splats
}
