import type { Group } from 'three'
import type { AudioFeatures } from '../types'

export interface ExploreSpot {
  id: string
  label: string
  position: [x: number, eyeHeight: number, z: number]
  lookAt: [x: number, y: number, z: number]
}

export type ExploreObstacle = { x: number; z: number } & (
  | { shape: 'circle'; radius: number }
  | { shape: 'box'; halfWidth: number; halfDepth: number; yaw: number }
)

export interface WorldPlugin {
  setBoundless?(enabled: boolean): void
  onInteract?(hit: import('../engine/WorldInteraction').WorldHit): void
  build(group: Group): void
  update(dt: number, elapsed: number, growth: number, audio: AudioFeatures): void
  dispose(): void
  getSurfaceHeight?(x: number, z: number): number
  getExploreSpots?(): readonly ExploreSpot[]
  getWalkRadius?(angle: number): number
  getExploreObstacles?(): readonly ExploreObstacle[]
}
