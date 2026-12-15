import { Euler, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector2, Vector3, type Group } from 'three'
import { canWalk, slideOnIsland } from '../worlds/exploreNavigation'
import type { ExploreSpot, WorldPlugin } from '../worlds/WorldInterface'
import { smooth } from './geometry'

const diveSeconds = 0.85
const glideSeconds = 0.7
const eyeLevel = 0.165
const minEye = 0.09
const maxEye = 0.48
const minPitch = MathUtils.degToRad(-68)
const maxPitch = MathUtils.degToRad(82)
const up = new Vector3(0, 1, 0)
export type WalkDirection = 'forward' | 'back' | 'left' | 'right'

const walkingKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE'])

const fallbackSpots: readonly ExploreSpot[] = [
  { id: 'garden', label: '庭院近景', position: [0, eyeLevel, 0.72], lookAt: [0, 0.28, 0] },
  { id: 'shore', label: '水岸视角', position: [-0.72, 0.11, 0.24], lookAt: [0, 0.09, 0] },
  { id: 'sky', label: '仰望穹顶', position: [0.52, eyeLevel, 0.39], lookAt: [0, 0.83, 0] },
  { id: 'island', label: '全岛回望', position: [0.26, 0.27, -0.68], lookAt: [0, 0.25, 0] },
]

function clearPath(world: WorldPlugin, from: Vector2, to: Vector2) {
  const steps = Math.ceil(from.distanceTo(to) / 0.023)
  for (let i = 1; i < steps; i++) {
    const p = i / steps
    if (!canWalk(world, MathUtils.lerp(from.x, to.x, p), MathUtils.lerp(from.y, to.y, p))) return false
  }
  return true
}

function glidePath(world: WorldPlugin, from: Vector2, to: Vector2) {
  if (clearPath(world, from, to)) return [from, to]
  // Search a small island-local grid only when the straight glide is obstructed.
  type Cell = { point: Vector2; x: number; z: number; previous?: Cell }
  const queue: Cell[] = [{ point: from, x: 0, z: 0 }]
  const seen = new Set(['0,0'])
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
  const spacing = 0.077
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    if (current.point.distanceToSquared(to) < 0.09 && clearPath(world, current.point, to)) {
      const path = [to]
      for (let cell: Cell | undefined = current; cell; cell = cell.previous) path.push(cell.point)
      path.reverse()
      const direct = [from]
      for (let a = 0; a < path.length - 1;) {
        let b = path.length - 1
        while (b > a + 1 && !clearPath(world, path[a], path[b])) b--
        direct.push(path[b])
        a = b
      }
      return direct
    }
    for (const [dx, dz] of directions) {
      const x = current.x + dx
      const z = current.z + dz
      const id = `${x},${z}`
      if (seen.has(id)) continue
      const px = from.x + x * spacing
      const pz = from.y + z * spacing
      if (!canWalk(world, px, pz)) { seen.add(id); continue }
      const point = new Vector2(px, pz)
      if (!clearPath(world, current.point, point)) continue
      seen.add(id)
      queue.push({ point, x, z, previous: current })
    }
  }
  return undefined
}

interface Transition {
  entering: boolean
  time: number
  fromPosition: Vector3
  fromRotation: Quaternion
  fromFov: number
  fromImmersion: number
}

export class ExploreController {
  active = false
  immersion = 0
  spotIndex = 0
  private transition?: Transition
  private glide?: { path: Vector2[]; length: number; time: number; eye: number; fromEye: number; fromYaw: number; fromPitch: number; target: Vector3 }
  private readonly foot = new Vector2()
  private readonly velocity = new Vector2()
  private readonly desired = new Vector2()
  private readonly touchDirections = new Map<number, WalkDirection>()
  private readonly keys = new Set<string>()
  private pointer?: { id: number; x: number; y: number }
  private eye = eyeLevel
  private eyeGoal = eyeLevel
  private floor = 0
  private yaw = 0
  private yawGoal = 0
  private pitch = 0
  private pitchGoal = 0
  private readonly target = new Vector3()
  private readonly position = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly islandRotation = new Quaternion()
  private readonly angles = new Euler(0, 0, 0, 'YXZ')
  private readonly look = new Matrix4()

  constructor(private readonly camera: PerspectiveCamera, private readonly canvas: HTMLCanvasElement,
    private readonly island: Group, private world: WorldPlugin) {
    this.bindInput()
  }

  get ownsCamera() { return this.active || Boolean(this.transition) }
  get spots() { return this.world.getExploreSpots?.() ?? fallbackSpots }

  setWorld(world: WorldPlugin) {
    if (world === this.world) return
    this.world = world
    if (this.active) this.enter(0)
  }

  enter(spotIndex = 0) {
    // Some worlds rebuild the list on each call. Resolve the pose and its
    // active HUD index from a single snapshot, not from object identity across calls.
    const spots = this.spots
    const spot = spots[spotIndex] ?? spots[0]
    this.spotIndex = Math.max(0, spots.indexOf(spot))
    this.active = true
    this.glide = undefined
    this.resetInput()
    this.foot.set(spot.position[0], spot.position[2])
    slideOnIsland(this.world, this.foot)
    this.eye = this.eyeGoal = MathUtils.clamp(spot.position[1], minEye, maxEye)
    this.target.fromArray(spot.lookAt)
    this.startTransition(true)
    this.camera.near = 0.008
    this.camera.far = 140
    this.camera.updateProjectionMatrix()
  }

  exit() {
    if (!this.active) return
    this.active = false
    this.glide = undefined
    this.resetInput()
    this.startTransition(false)
  }

  private startTransition(entering: boolean) {
    this.transition = {
      entering, time: 0, fromPosition: this.camera.position.clone(), fromRotation: this.camera.quaternion.clone(),
      fromFov: this.camera.fov, fromImmersion: this.immersion,
    }
  }

  goToSpot(index: number) {
    const spot = this.spots[index]
    if (!this.active || !spot) return
    if (this.transition) {
      this.enter(index)
      return
    }
    const to = slideOnIsland(this.world, new Vector2(spot.position[0], spot.position[2]))
    const path = glidePath(this.world, this.foot.clone(), to)
    if (!path) return
    this.spotIndex = index
    const length = path.slice(1).reduce((sum, point, i) => sum + point.distanceTo(path[i]), 0)
    this.glide = { path, length, time: 0, eye: MathUtils.clamp(spot.position[1], minEye, maxEye), fromEye: this.eye,
      fromYaw: this.yaw, fromPitch: this.pitch, target: new Vector3(...spot.lookAt) }
    this.velocity.set(0, 0)
  }

  advance(dt: number) {
    if (this.glide) this.glide.time += dt
    const motion = this.transition
    if (!motion) return
    motion.time += dt
    this.immersion = MathUtils.lerp(motion.fromImmersion, Number(motion.entering), smooth(0, diveSeconds, motion.time))
  }

  update(dt: number, heroView: () => [Vector3, Vector3], heroFov: number) {
    const motion = this.transition
    if (motion) {
      const progress = smooth(0, diveSeconds, motion.time)
      if (motion.entering) {
        this.floor = this.surfaceHeight()
        this.aim(this.target, this.foot, this.floor + this.eye)
        this.yaw = this.yawGoal
        this.pitch = this.pitchGoal
        this.walkingPose()
      } else {
        const [heroPosition, heroTarget] = heroView()
        this.position.copy(heroPosition)
        this.rotation.setFromRotationMatrix(this.look.lookAt(heroPosition, heroTarget, up))
      }
      this.camera.position.lerpVectors(motion.fromPosition, this.position, progress)
      this.camera.position.y += Math.sin(Math.PI * progress) * 0.24
      this.camera.quaternion.slerpQuaternions(motion.fromRotation, this.rotation, progress)
      this.camera.fov = MathUtils.lerp(motion.fromFov, motion.entering ? 52 : heroFov, progress)
      if (progress >= 1) {
        if (!motion.entering) { this.camera.near = 0.1; this.camera.far = 125 }
        this.transition = undefined
      }
      this.camera.updateProjectionMatrix()
      return
    }

    if (this.glide) this.updateGlide(dt)
    else this.walk(dt)
    this.walkingPose()
    this.camera.position.copy(this.position)
    this.camera.quaternion.copy(this.rotation)
  }

  private surfaceHeight(point = this.foot) {
    const height = this.world.getSurfaceHeight?.(point.x, point.y)
    return height !== undefined && Number.isFinite(height) ? height : 0.11
  }

  private aim(target: Vector3, foot: Vector2, eyeY: number) {
    const dx = target.x - foot.x
    const dz = target.z - foot.y
    const yaw = Math.atan2(-dx, -dz)
    this.yawGoal = this.yaw + Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))
    this.pitchGoal = MathUtils.clamp(Math.atan2(target.y - eyeY, Math.hypot(dx, dz)), minPitch, maxPitch)
  }

  private updateGlide(dt: number) {
    const glide = this.glide!
    const progress = smooth(0, glideSeconds, glide.time)
    let distance = glide.length * progress
    const end = glide.path[glide.path.length - 1]
    this.foot.copy(end)
    for (let i = 1; i < glide.path.length; i++) {
      const a = glide.path[i - 1]
      const b = glide.path[i]
      const segment = a.distanceTo(b)
      if (distance <= segment && segment > 0) { this.foot.lerpVectors(a, b, distance / segment); break }
      distance -= segment
    }
    slideOnIsland(this.world, this.foot)
    this.eye = this.eyeGoal = MathUtils.lerp(glide.fromEye, glide.eye, progress)
    this.floor = MathUtils.damp(this.floor, this.surfaceHeight(), 25, dt)
    this.yaw = glide.fromYaw
    this.aim(glide.target, end, this.surfaceHeight(end) + glide.eye)
    this.yaw = MathUtils.lerp(glide.fromYaw, this.yawGoal, progress)
    this.pitch = MathUtils.lerp(glide.fromPitch, this.pitchGoal, progress)
    if (progress >= 1) this.glide = undefined
  }

  setTouchDirection(id: number, direction?: WalkDirection) {
    if (!direction) this.touchDirections.delete(id)
    else if (this.active) this.touchDirections.set(id, direction)
  }

  private walk(dt: number) {
    const touch = new Set(this.touchDirections.values())
    const x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight') || touch.has('right')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft') || touch.has('left'))
    const z = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown') || touch.has('back')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp') || touch.has('forward'))
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.74 : 0.40
    this.yaw = MathUtils.damp(this.yaw, this.yawGoal, 20, dt)
    this.pitch = MathUtils.damp(this.pitch, this.pitchGoal, 20, dt)
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    this.desired.set(cos * x + sin * z, -sin * x + cos * z).clampLength(0, 1).multiplyScalar(speed)
    this.velocity.x = MathUtils.damp(this.velocity.x, this.desired.x, 14, dt)
    this.velocity.y = MathUtils.damp(this.velocity.y, this.desired.y, 14, dt)
    const steps = Math.max(1, Math.ceil(this.velocity.length() * dt / 0.016))
    for (let i = 0; i < steps; i++) {
      this.foot.addScaledVector(this.velocity, dt / steps)
      slideOnIsland(this.world, this.foot)
    }
    this.adjustEye((Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ'))) * dt * 0.28)
    this.eye = MathUtils.damp(this.eye, this.eyeGoal, 14, dt)
    this.floor = MathUtils.damp(this.floor, this.surfaceHeight(), 21, dt)
  }

  private walkingPose() {
    this.island.updateWorldMatrix(true, false)
    this.position.set(this.foot.x, this.floor + this.eye, this.foot.y).applyMatrix4(this.island.matrixWorld)
    this.island.getWorldQuaternion(this.islandRotation)
    this.rotation.setFromEuler(this.angles.set(this.pitch, this.yaw, 0)).premultiply(this.islandRotation)
  }

  private adjustEye(amount: number) {
    this.eyeGoal = MathUtils.clamp(this.eyeGoal + amount, minEye, maxEye)
  }

  private resetInput() {
    this.keys.clear()
    this.touchDirections.clear()
    this.velocity.set(0, 0)
    if (this.pointer && this.canvas.hasPointerCapture(this.pointer.id)) this.canvas.releasePointerCapture(this.pointer.id)
    this.pointer = undefined
  }

  private bindInput() {
    window.addEventListener('keydown', (event) => {
      if (!this.active || !walkingKeys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog')) return
      this.keys.add(event.code)
      event.preventDefault()
    })
    window.addEventListener('keyup', (event) => this.keys.delete(event.code))
    window.addEventListener('blur', () => this.resetInput())
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetInput() })
    this.canvas.addEventListener('pointerdown', (event) => {
      if (!this.active || this.transition || this.glide || this.pointer || event.button !== 0) return
      this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      this.canvas.setPointerCapture(event.pointerId)
    })
    this.canvas.addEventListener('pointermove', (event) => {
      const drag = this.pointer
      if (!drag || event.pointerId !== drag.id || this.glide) return
      this.yawGoal -= (event.clientX - drag.x) * 0.0041
      this.pitchGoal = MathUtils.clamp(this.pitchGoal - (event.clientY - drag.y) * 0.0041, minPitch, maxPitch)
      drag.x = event.clientX
      drag.y = event.clientY
    })
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.canvas.addEventListener(name, (event) => {
        if (event.pointerId === this.pointer?.id) this.pointer = undefined
      })
    }
    this.canvas.addEventListener('wheel', (event) => {
      if (!this.active) return
      event.preventDefault()
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 150 : 1)
      this.adjustEye(MathUtils.clamp(-pixels * 0.00055, -0.09, 0.09))
    }, { passive: false })
  }
}
