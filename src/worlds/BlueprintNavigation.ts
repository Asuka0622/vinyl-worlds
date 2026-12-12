import { MathUtils, Vector2 } from 'three'
import { TAU } from '../engine/geometry'
import type { WorldBlueprint } from '../types'
import { canWalk, solidCircle } from './exploreNavigation'
import { shore, terrainHeight, type Stream } from './terrain'
import type { ExploreObstacle, ExploreSpot } from './WorldInterface'

const buildingFootprints: Record<string, readonly [number, number]> = {
  pavilion: [0.355, 0.281], 'hui-pavilion': [0.460, 0.291], bathhouse: [0.46, 0.334],
  'neon-tower': [0.22, 0.20], clocktower: [0.16, 0.16], cabin: [0.22, 0.20],
  'concert-stage':[.43,.22], 'voxel-pagoda':[.17,.17],
}
const trunkRadii: Record<string, number> = {
  tree: 0.091, 'sakura-tree': 0.091, 'willow-tree': 0.056, 'pine-tree': 0.048,
  'obsidian-spire': 0.16, brazier: 0.095, lighthouse: 0.16, 'crystal-monolith': 0.15,
  'coral-reef':.105,'lotus-cluster':0,
}

export class BlueprintNavigation {
  readonly radius: number
  readonly groundRadius: number
  readonly mirror: boolean
  readonly stream?: Stream
  private readonly obstacles: ExploreObstacle[] = []
  private readonly spots: ExploreSpot[] = []

  constructor(blueprint: WorldBlueprint) {
    const { terrain } = blueprint
    this.radius = MathUtils.clamp(terrain.radius, 0.52, 1.25)
    this.mirror = blueprint.version === 2 && blueprint.terrain.mode === 'mirror-sea'
    this.groundRadius = this.mirror ? this.radius * 0.65 : this.radius
    const river = terrain.stream
    if (river && !this.mirror) this.stream = {
      center: (z: number) => Math.sin(z * 2.5) * MathUtils.clamp(river.bend, -0.42, 0.42),
      width: () => MathUtils.clamp(river.width, 0.06, 0.26),
    }
    const placed = blueprint.objects.slice(0, 80).filter(({ position: [x, z] }) => Number.isFinite(x) && Number.isFinite(z)
      && Math.hypot(x, z) <= terrain.radius)
    for (const { kind, position: [x, z], scale: size, rotation } of placed) {
      const scale = MathUtils.clamp(size ?? 1, 0.12, 1.8)
      const yaw = rotation ?? 0
      const building = buildingFootprints[kind]
      if (building) {
        this.obstacles.push({ shape: 'box', x, z, halfWidth: building[0] * scale, halfDepth: building[1] * scale, yaw })
        if (kind === 'bathhouse') {
          this.obstacles.push({ shape: 'box', x: x - 0.48 * scale * Math.cos(yaw) - 0.114 * scale * Math.sin(yaw),
            z: z + 0.48 * scale * Math.sin(yaw) - 0.114 * scale * Math.cos(yaw), halfWidth: 0.17 * scale, halfDepth: 0.25 * scale, yaw })
        }
      } else if (trunkRadii[kind]) {
        this.obstacles.push(solidCircle(x, z, trunkRadii[kind] * scale))
      } else if (kind === 'rock' || kind === 'basin') {
        this.obstacles.push(solidCircle(x, z, (kind === 'rock' ? 0.082 : 0.118) * scale))
      }
    }

    const feature = placed.find(({ kind }) => buildingFootprints[kind] || kind === 'torii') ?? placed[0]
    const tree = placed.find(({ kind }) => trunkRadii[kind])
    const [x, z] = feature?.position ?? [0, 0]
    const yaw = feature?.rotation ?? 0
    const base = this.getSurfaceHeight(x, z)
    const front = Math.max(this.radius * 0.53, 0.38 * (feature?.scale ?? 1) + 0.13)
    const waterZ = this.radius * 0.54
    const waterX = this.stream?.center(waterZ) ?? this.radius * 0.38
    const bank = this.stream ? this.stream.width(waterZ) * 1.12 : this.radius * 0.28
    const [treeX, treeZ] = tree?.position ?? [x, z]
    this.addSpot('courtyard', '庭院近景', x + Math.sin(yaw) * front, z + Math.cos(yaw) * front, 0.165, [x, base + 0.28, z])
    this.addSpot('waterfront', '水岸视角', waterX + bank, waterZ, 0.108, [waterX, 0.15, waterZ - this.radius * 0.53])
    this.addSpot('vault', '仰望穹顶', treeX - this.radius * 0.30, treeZ + this.radius * 0.13, 0.155,
      [treeX, this.getSurfaceHeight(treeX, treeZ) + 0.74 * (tree?.scale ?? 1), treeZ])
    this.addSpot('island', '全岛回望', -this.radius * 0.64, -this.radius * 0.56, 0.26, [x, base + 0.24, z])
  }

  private addSpot(id: string, label: string, x: number, z: number, eye: number, lookAt: ExploreSpot['lookAt']) {
    const nearest = new Vector2()
    let score = Infinity
    const consider = (px: number, pz: number) => {
      if (!canWalk(this, px, pz, 0.030)) return
      const repeated = this.spots.some(({ position: [sx, , sz] }) => Math.hypot(sx - px, sz - pz) < this.radius * 0.29)
      const scoreHere = (px - x) ** 2 + (pz - z) ** 2 + Number(repeated) * this.radius ** 2
      if (scoreHere < score) { nearest.set(px, pz); score = scoreHere }
    }
    consider(x, z)
    for (let ring = 1; ring <= 8; ring++) {
      for (let i = 0; i < 32; i++) {
        const angle = (i + ring * 0.21) / 32 * TAU
        const r = this.getWalkRadius(angle) * ring / 8
        consider(Math.cos(angle) * r, Math.sin(angle) * r)
      }
    }
    this.spots.push({ id, label, position: [nearest.x, eye, nearest.y], lookAt })
  }

  getWalkRadius(angle: number) { return (this.mirror ? this.radius : shore(angle, this.radius)) - 0.037 }
  getExploreSpots() { return this.spots }
  getExploreObstacles() { return this.obstacles }

  getSurfaceHeight(x: number, z: number) {
    if (this.mirror && Math.hypot(x, z) > shore(Math.atan2(z, x), this.groundRadius)) return 0.074
    return terrainHeight(x, z, this.stream)
  }
}
