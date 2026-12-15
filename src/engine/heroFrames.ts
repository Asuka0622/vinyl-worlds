import { MathUtils, Vector3 } from 'three'
import type { BuiltinTrackId } from '../types'
import type { GaussianSplat } from './GaussianSplatLayer'
import { random } from './seededRandom'

interface HeroFrame {
  /** Radians from +Z, shared with the distant shore's sightline. */
  azimuth: number
  pitch: number
  distance: number
  height: number
  shift: number
  seed: number
  lens: readonly [string, string, string]
}

export const heroFrames: Record<BuiltinTrackId, HeroFrame> = {
  // Split the bridge and shoji, leaving the tall blossom crown on the left.
  sakura: { azimuth: .17, pitch: 17, distance: 4.32, height: 1.11, shift: -.045, seed: 175,
    lens: ['#7f4266', '#ed9eb3', '#ffedd3'] },
  // Look diagonally through the arch, with a sliver of the canal behind it.
  jiangnan: { azimuth: -.28, pitch: 16, distance: 4.12, height: 1.02, shift: -.025, seed: 349,
    lens: ['#20404f', '#80afa5', '#d0ede4'] },
  // A lower horizon separates the inn's finial from the sunset.
  'sea-train': { azimuth: .41, pitch: 13, distance: 5.04, height: 1.34, shift: .056, seed: 798,
    lens: ['#9f5a62', '#ffab60', '#ffe8ac'] },
  'dragon-palace': { azimuth: -.345, pitch: 18, distance: 4.74, height: 1.21, shift: .02, seed: 604,
    lens: ['#13367a', '#3aceda', '#9afaff'] },
}

export function heroView(track: string, portrait: number, viewportHeight: number): [Vector3, Vector3] {
  const frame = Object.hasOwn(heroFrames, track) ? heroFrames[track as BuiltinTrackId] : heroFrames.sakura
  const { azimuth, pitch, height, shift, distance } = frame
  const clearance = MathUtils.clamp(170 / viewportHeight, .12, .32)
  const target = new Vector3(.63 + shift, height - clearance * 1.26, .09)
  const offset = new Vector3().setFromSphericalCoords(distance, MathUtils.degToRad(90 - pitch), azimuth)
  return [target.clone().addScaledVector(offset, portrait * (1.01 + clearance)), target]
}

/** Four corner sprays in normalized device coordinates. The vertex shader
 * measures blur in short-side units, keeping the island clear even in portrait. */
export function createLensSplats(track: string) {
  if (!Object.hasOwn(heroFrames, track)) return []
  const { lens, seed } = heroFrames[track as BuiltinTrackId]
  const rng = random(seed)
  const mist = track === 'jiangnan'
  const blossoms = track === 'sakura'
  const points: GaussianSplat[] = []
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const side = sx * sy
    const arc = .08 + rng() * .106
    for (let i = 0; i < 30; i++) {
      const t = (i + rng()) / 30
      const lamp = i % 7 === 0
      const wash = !lamp && i % 3 === 0
      const r = wash ? .038 : lamp ? .016 + .012 * rng() : .014 + rng() * .017
      const x = 1.025 - t * arc - .04 * rng()
      const y = .815 + .185 * t + .046 * Math.sin(6 * t + side) - .038 * rng()
      points.push({
        x: sx * x, y: sy * y, z: -1,
        rx: mist ? r * .56 : r, ry: mist ? r * 1.35 : blossoms ? r * .64 : r,
        roll: mist ? -.26 : -side * (.48 + .63 * rng()), phase: rng() * 2 * Math.PI,
        color: lens[lamp ? 2 : wash ? 0 : 1],
        opacity: (lamp ? .115 : wash ? .075 : .049) * (.54 + .46 * rng()) * (side > 0 ? .68 : 1),
        glow: lamp ? .64 : .12, emergeAt: .36 + rng() * .36, drift: lamp ? .016 : .006,
      })
    }
  }
  return points
}
