import * as Three from 'three'
import { contactShadow } from '../engine/geometry'
import { tagInteractive, type WorldHit } from '../engine/WorldInteraction'
import { VoxelBatch } from './voxel'
import { lotusCluster } from './terrain'
import { disposeGroup, grow, random, spring } from '../engine/geometry'
import { SILENCE, type AudioFeatures, type BlueprintV2 } from '../types'
import { archedBridge, gardenLantern, teaPavilion } from './architecture'
import { BlueprintNavigation } from './BlueprintNavigation'
import { BlueprintWorld } from './BlueprintWorld'
import { cherryTree } from './sakuraFlora'
import { IslandTerrain, placedRock, StreamWater } from './terrain'
import type { WorldPlugin } from './WorldInterface'

const sceneTools = Object.freeze(Object.fromEntries(([
  'Group', 'Object3D', 'Mesh', 'InstancedMesh', 'Points', 'Line', 'LineLoop', 'LineSegments', 'PointLight',
  'Vector2', 'Vector3', 'Vector4', 'Euler', 'Quaternion', 'Matrix4', 'Color', 'MathUtils', 'Shape', 'Path',
  'CatmullRomCurve3', 'CubicBezierCurve3', 'BoxGeometry', 'SphereGeometry', 'CylinderGeometry', 'ConeGeometry',
  'RingGeometry', 'PlaneGeometry', 'CircleGeometry', 'OctahedronGeometry', 'IcosahedronGeometry', 'TorusGeometry',
  'TorusKnotGeometry', 'LatheGeometry', 'ExtrudeGeometry', 'TubeGeometry', 'BufferGeometry',
  'BufferAttribute', 'Float32BufferAttribute', 'MeshStandardMaterial', 'MeshBasicMaterial', 'MeshPhysicalMaterial',
  'PointsMaterial', 'LineBasicMaterial', 'DoubleSide', 'FrontSide', 'BackSide', 'AdditiveBlending',
] as const).map((name) => [name, Three[name]])))
const library = { VoxelBatch, contactShadow, tagInteractive, lotusCluster, grow, spring, random, disposeGroup, IslandTerrain, StreamWater, teaPavilion, archedBridge, gardenLantern, cherryTree, placedRock }
type Helpers = typeof library & { createBlueprintWorld(): BlueprintWorld; __step(): void }
type Workshop = {
  createCustomWorld(three: typeof sceneTools, helpers: Helpers): WorldPlugin
}
const prefetched = new WeakMap<BlueprintV2, Promise<Workshop>>()

function load(blueprint: BlueprintV2) {
  const cached = prefetched.get(blueprint)
  if (cached) return cached
  const url = blueprint.track.customModuleUrl
  if (url !== '/api/custom-modules/' + blueprint.id + '.mjs') return Promise.reject(new Error('Invalid Workshop URL.'))
  const pending = import(/* @vite-ignore */ url + '?t=' + Date.now()) as Promise<Workshop>
  prefetched.set(blueprint, pending)
  void pending.catch(() => { prefetched.delete(blueprint) })
  return pending
}

export function prefetchWorkshop(blueprint: BlueprintV2) {
  void load(blueprint).catch(() => {})
}

function inspect(root: Three.Group) {
  if (!root.children.length) throw new Error('Workshop scene is empty.')
  let vertices = 0
  let objects = 0
  root.traverse((node) => {
    if (++objects > 4400 || !node.position.toArray().every(Number.isFinite) || !node.scale.toArray().every(Number.isFinite)) {
      throw new Error('Workshop scene exceeded its object budget or supplied an invalid transform.')
    }
    if (node instanceof Three.Mesh || node instanceof Three.Line || node instanceof Three.Points) {
      if (!(node.geometry instanceof Three.BufferGeometry) || !node.geometry.attributes.position) {
        throw new Error('Workshop scene supplied incomplete geometry.')
      }
      vertices += node.geometry.attributes.position.count
      if (vertices > 2_000_000 || (node instanceof Three.InstancedMesh && node.count > 40_000)) {
        throw new Error('Workshop scene exceeded its geometry budget.')
      }
    }
  })
}

export class CustomModuleWorld implements WorldPlugin {
  private readonly root = new Three.Group()
  private readonly stage = new Three.Group()
  private readonly navigation: BlueprintNavigation
  private fallback?: BlueprintWorld
  private companion?: BlueprintWorld
  private custom?: WorldPlugin
  private boundless=false
  setBoundless(enabled:boolean) {
    this.boundless=enabled
    this.companion?.setBoundless(enabled)
    this.fallback?.setBoundless(enabled)
  }
  private waiting?: number
  private disposed = false
  private steps = 0
  private deadline = 0
  private frame: Parameters<WorldPlugin['update']> = [0, 0, 0, SILENCE]
  private readonly helpers: Helpers = Object.freeze({
    ...library,
    tagInteractive: <T extends Three.Object3D>(object:T,kind:WorldHit['kind'],handler?:(hit:WorldHit)=>void)=>tagInteractive(object,kind,hit=>{
      try { this.budget(()=>handler?.(hit),32) } catch { this.recover() }
    }),
    createBlueprintWorld: () => this.companion ??= new BlueprintWorld(this.blueprint),
    __step: () => {
      if (++this.steps > 30_000 || (this.steps % 128 === 0 && performance.now() > this.deadline)) {
        throw new Error('Workshop script exceeded its animation budget.')
      }
    },
  })

  constructor(private readonly blueprint: BlueprintV2, private readonly notify: () => void) {
    this.navigation = new BlueprintNavigation(blueprint)
  }

  private budget<T>(run: () => T, milliseconds: number) {
    this.steps = 0
    this.deadline = performance.now() + milliseconds
    return run()
  }

  build(group: Three.Group) {
    group.add(this.root)
    this.waiting = window.setTimeout(() => this.showBlueprint(), 180)
    void load(this.blueprint).then((module) => {
      if (this.disposed) return
      window.clearTimeout(this.waiting)
      try {
        const world = this.budget(() => module.createCustomWorld(sceneTools, this.helpers), 120)
        if (!world || typeof world.build !== 'function' || typeof world.update !== 'function' || typeof world.dispose !== 'function') {
          throw new Error('Incomplete Workshop interface.')
        }
        this.custom = world
        this.budget(() => world.build(this.stage), 400)
        this.companion?.setBoundless(this.boundless)
        this.budget(() => world.update(...this.frame), 45)
        inspect(this.stage)
        this.fallback?.dispose()
        this.fallback = undefined
        this.root.add(this.stage)
      } catch {
        this.recover()
      }
    }, () => { if (!this.disposed) this.recover() })
  }

  private showBlueprint() {
    if (this.fallback) return
    this.fallback = new BlueprintWorld(this.blueprint)
    this.fallback.build(this.root)
    this.fallback.setBoundless(this.boundless)
    this.fallback.update(...this.frame)
  }

  onInteract(hit:WorldHit) {
    ;(this.fallback??this.companion)?.onInteract(hit)
    try { this.budget(()=>this.custom?.onInteract?.(hit),32) } catch { this.recover() }
  }

  private clearCustom() {
    const custom = this.custom
    this.custom = undefined
    try { if (custom) this.budget(() => custom.dispose(), 80) } catch { /* Dispose the mounted resources below. */ }
    this.stage.removeFromParent()
    try { this.companion?.dispose(); disposeGroup(this.stage) } catch { this.stage.clear() }
    this.companion = undefined
  }

  private recover() {
    window.clearTimeout(this.waiting)
    this.clearCustom()
    this.showBlueprint()
    this.notify()
  }

  getSurfaceHeight(x: number, z: number) {
    return (this.fallback ?? this.companion ?? this.navigation).getSurfaceHeight(x, z)
  }

  getExploreSpots() { return this.navigation.getExploreSpots() }
  getExploreObstacles() { return this.navigation.getExploreObstacles() }
  getWalkRadius(angle: number) { return this.navigation.getWalkRadius(angle) }

  update(dt: number, elapsed: number, growth: number, audio: AudioFeatures) {
    this.frame = [dt, elapsed, growth, audio]
    if (!this.custom) {
      this.fallback?.update(...this.frame)
      return
    }
    try {
      const world = this.custom
      this.budget(() => world.update(...this.frame), 32)
    } catch {
      this.recover()
    }
  }

  dispose() {
    this.disposed = true
    window.clearTimeout(this.waiting)
    this.clearCustom()
    this.fallback?.dispose()
    this.root.removeFromParent()
  }
}
