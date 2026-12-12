import type { Object3D, Vector2 } from 'three'
import type { ExploreObstacle, WorldPlugin } from './WorldInterface'

type FloorSample = (x: number, z: number) => number | undefined
const floors = new WeakMap<Object3D, FloorSample>()

export function walkableFloor<T extends Object3D>(object: T, floor: FloorSample): T {
  floors.set(object, floor)
  return object
}

export function floorHeight(object: Object3D, x: number, z: number, floor = floors.get(object)): number {
  if (!floor || !object.visible) return -Infinity
  const dx = x - object.position.x
  const dz = z - object.position.z
  const cos = Math.cos(object.rotation.y)
  const sin = Math.sin(object.rotation.y)
  const height = floor((dx * cos - dz * sin) / object.scale.x, (dx * sin + dz * cos) / object.scale.z)
  return height === undefined ? -Infinity : object.position.y + height * object.scale.y
}

export function solidBox(object: Object3D, halfWidth: number, halfDepth: number, x = 0, z = 0): ExploreObstacle {
  const yaw = object.rotation.y
  return {
    shape: 'box', halfWidth, halfDepth, yaw,
    x: object.position.x + x * Math.cos(yaw) + z * Math.sin(yaw),
    z: object.position.z - x * Math.sin(yaw) + z * Math.cos(yaw),
  }
}

export function solidCircle(x: number, z: number, radius: number): ExploreObstacle {
  return { shape: 'circle', x, z, radius }
}

const footRadius = 0.024
type WalkBounds = Pick<WorldPlugin, 'getWalkRadius' | 'getExploreObstacles'>

function walkRadius(world: WalkBounds, x: number, z: number) {
  return world.getWalkRadius?.(Math.atan2(z, x)) ?? 1.08
}

export function canWalk(world: WalkBounds, x: number, z: number, clearance = footRadius) {
  if (Math.hypot(x, z) > walkRadius(world, x, z)) return false
  const obstacles = world.getExploreObstacles?.() ?? []
  return !obstacles.some((obstacle) => {
    const dx = x - obstacle.x
    const dz = z - obstacle.z
    if (obstacle.shape === 'circle') return Math.hypot(dx, dz) < obstacle.radius + clearance
    const cos = Math.cos(obstacle.yaw)
    const sin = Math.sin(obstacle.yaw)
    return Math.abs(dx * cos - dz * sin) < obstacle.halfWidth + clearance
      && Math.abs(dx * sin + dz * cos) < obstacle.halfDepth + clearance
  })
}

export function slideOnIsland(world: WalkBounds, point: Vector2) {
  const obstacles = world.getExploreObstacles?.() ?? []
  for (let i = 0; i < 3; i++) {
    let moved = false
    const edge = walkRadius(world, point.x, point.y)
    if (point.lengthSq() > edge * edge) {
      point.setLength(edge)
      moved = true
    }
    for (const obstacle of obstacles) {
      const dx = point.x - obstacle.x
      const dz = point.y - obstacle.z
      if (obstacle.shape === 'circle') {
        const radius = obstacle.radius + footRadius
        const distance = Math.hypot(dx, dz)
        if (distance >= radius) continue
        const scale = radius / Math.max(1e-8, distance)
        point.set(obstacle.x + (distance < 1e-8 ? radius : dx * scale), obstacle.z + dz * scale)
      } else {
        const cos = Math.cos(obstacle.yaw)
        const sin = Math.sin(obstacle.yaw)
        let x = dx * cos - dz * sin
        let z = dx * sin + dz * cos
        const w = obstacle.halfWidth + footRadius
        const d = obstacle.halfDepth + footRadius
        const remainingX = w - Math.abs(x)
        const remainingZ = d - Math.abs(z)
        if (remainingX <= 0 || remainingZ <= 0) continue
        if (remainingX < remainingZ) x = x < 0 ? -w : w
        else z = z < 0 ? -d : d
        point.set(obstacle.x + x * cos + z * sin, obstacle.z - x * sin + z * cos)
      }
      moved = true
    }
    if (!moved) break
  }
  return point.clampLength(0, walkRadius(world, point.x, point.y))
}
