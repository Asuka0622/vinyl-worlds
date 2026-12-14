import { Color, Group, MathUtils, PointLight, Vector3, type Object3D } from 'three'
import { disposeGroup, grow, random, smooth, spring } from '../engine/geometry'
import type { PlanarMirror } from '../engine/PlanarMirror'
import type { AudioFeatures, WorldBlueprint } from '../types'
import { archedBridge, gardenLantern, teaPavilion, wagasa, waterBasin } from './architecture'
import { BlueprintNavigation } from './BlueprintNavigation'
import { groundProp, tagInteractive } from '../engine/WorldInteraction'
import { coralReef, voxelPagoda } from './voxel'
import { FishSchool } from './seaLife'
import { cliffLedges, lotusCluster } from './terrain'
import {
  alpineCabin, alpinePine, clocktower, concertStage, crystalMonolith, fireBrazier, LavaStream, lighthouse,
  mirrorShallows, neonTower, obsidianSpire, paving, torii, worldOrbiters, worldWeather,
} from './blueprintScenery'
import { floorHeight, walkableFloor } from './exploreNavigation'
import { waterPavilion, willow } from './JiangnanWorld'
import { cherryTree } from './sakuraFlora'
import { bathhouse } from './SeaTrainWorld'
import { IslandTerrain, placedRock, StreamWater, terrainGrasses, terrainPebbles } from './terrain'
import type { WorldPlugin } from './WorldInterface'

export class BlueprintWorld implements WorldPlugin {
  private readonly root = new Group()
  private readonly terrain: IslandTerrain
  private readonly navigation: BlueprintNavigation
  private readonly water?: StreamWater | LavaStream
  private readonly sea?: PlanarMirror
  private readonly objects: { mount: Group; from: number; prop: Object3D }[] = []
  private readonly walkingDecks: Group[] = []
  private courtyard?: ReturnType<typeof paving>
  private readonly lighting: { light: PointLight; intensity: number }[] = []
  private readonly vegetation = new Group()
  private weather?: ReturnType<typeof worldWeather>
  private orbiters?: ReturnType<typeof worldOrbiters>
  private disposed = false
  private fish?:FishSchool
  setBoundless(enabled:boolean) { if(this.fish) this.fish.openWater=enabled }

  constructor(private readonly blueprint: WorldBlueprint) {
    const { seed, palette } = blueprint
    this.navigation = new BlueprintNavigation(blueprint)
    const { radius, groundRadius, mirror, stream } = this.navigation
    const snow = blueprint.version === 2 && blueprint.terrain.mode === 'snow-island'
    const volcanic = blueprint.version === 2 && blueprint.terrain.mode === 'volcanic'
    this.terrain = new IslandTerrain(groundRadius, stream, {
      ground: palette.ground,
      damp: snow ? new Color(palette.ground).lerp(new Color('#eef6ff'), .47).getStyle()
        : volcanic ? new Color(palette.ground).lerp(new Color('#3a150e'), .55).getStyle() : palette.ground,
      rim: palette.rim,
    }, seed)
    if (mirror) this.sea = mirrorShallows(radius, palette.water)
    if (stream) this.water = volcanic ? new LavaStream(stream, radius, palette.water) : new StreamWater(stream, radius, palette.water)
    this.root.name = blueprint.name
  }

  build(group: Group) {
    const { blueprint, terrain, root, vegetation } = this
    const { seed, palette } = blueprint
    const rng = random(seed)
    if (blueprint.version === 1 || blueprint.terrain.mode === 'island') {
      if(blueprint.version===1) vegetation.add(cliffLedges(terrain,seed,palette.rim,'garden'))
      vegetation.add(terrainGrasses(terrain, 760, seed, [palette.ground, palette.accent]))
    }
    if (blueprint.version === 2) {
      const biome = blueprint.terrain.mode === 'snow-island' ? 'snow'
        : blueprint.terrain.mode === 'volcanic' ? 'lava'
        : blueprint.musicProfile.style === 'dragon' ? 'abyss' : 'garden'
      vegetation.add(cliffLedges(terrain,seed,palette.rim,biome))
      if(blueprint.musicProfile.style==='dragon') {
        this.fish=new FishSchool(); vegetation.add(this.fish.mesh)
      }
      if (blueprint.terrain.mode === 'courtyard') {
        this.courtyard = paving(terrain, seed, palette.rim)
        vegetation.add(this.courtyard)
      }
      vegetation.add(terrainPebbles(terrain, blueprint.terrain.mode === 'mirror-sea' ? 210 : 510, seed ^ 943))
      this.weather = worldWeather(root, blueprint)
      this.orbiters = worldOrbiters(root, blueprint, terrain)
    }
    root.add(terrain.ground, terrain.rim, vegetation)
    if (this.water) root.add(tagInteractive(this.water.mesh,this.water instanceof LavaStream?'fire':'water'))
    if (this.sea) root.add(tagInteractive(this.sea,'water'))
    const detailedTrees = Math.min(940, Math.max(160, Math.round(5600 / Math.max(1,
      blueprint.objects.filter(({ kind }) => kind === 'sakura-tree' || kind === 'tree').length))))
    for (const object of blueprint.objects.slice(0, 80)) {
      const [x, z] = object.position
      if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) > blueprint.terrain.radius) continue
      const prop = this.makeProp(object.kind, Math.floor(rng() * 100_000), detailedTrees)
      const kind=object.kind
      const reaction=kind.includes('tree')||kind==='coral-reef'?'tree':kind==='brazier'||kind==='obsidian-spire'?'fire':kind==='lantern'||kind==='lotus-cluster'?'lantern':kind==='rock'?'stone':'building'
      if(kind==='lotus-cluster') tagInteractive(prop,reaction)
      else groundProp(prop,reaction,kind==='bridge'?-.126:kind==='rock'?1.45:kind==='lantern'?.1:reaction==='tree'?.16:kind.includes('pavilion')||kind==='concert-stage'||kind==='bathhouse'?.54:.244,kind==='rock'?.11:.008)
      prop.rotation.y += object.rotation ?? 0
      prop.scale.multiplyScalar(MathUtils.clamp(object.scale ?? 1, 0.12, 1.8))
      const mount = new Group()
      const height = Math.hypot(x, z) > terrain.radius && this.sea ? this.sea.position.y
        : object.kind === 'bridge' && terrain.stream ? .103 : terrain.height(x, z)
      mount.position.set(x,kind==='lotus-cluster' && terrain.stream?.width(z) ? .069 : kind==='lotus-cluster' && this.sea ? .078 : height-.005,z)
      mount.add(prop)
      root.add(mount)
      if (object.kind === 'bridge' || object.kind === 'pavilion' || object.kind === 'hui-pavilion' || object.kind === 'bathhouse') {
        this.walkingDecks.push(walkableFloor(mount, (x, z) => floorHeight(prop, x, z)))
      }
      const extra: PointLight[] = []
      prop.traverse((part) => {
        if (!(part instanceof PointLight) || blueprint.version === 1) return
        if (this.lighting.length < 3) this.lighting.push({ light: part, intensity: part.intensity })
        else extra.push(part)
      })
      extra.forEach((light) => light.removeFromParent())
      this.objects.push({ mount, prop, from: MathUtils.clamp(object.emergeAt ?? 0.46 + rng() * 0.16, 0.32, 0.86) })
    }
    group.add(root)
  }

  getSurfaceHeight(x: number, z: number) {
    let height = this.navigation.getSurfaceHeight(x, z)
    for (const deck of this.walkingDecks) height = Math.max(height, floorHeight(deck, x, z))
    if (this.courtyard && this.vegetation.visible) height = Math.max(height, floorHeight(this.courtyard, x, z))
    return height
  }

  getExploreSpots() { return this.navigation.getExploreSpots() }
  getExploreObstacles() { return this.navigation.getExploreObstacles() }
  getWalkRadius(angle: number) { return this.navigation.getWalkRadius(angle) }

  private makeProp(kind: WorldBlueprint['objects'][number]['kind'], seed: number, flowers: number): Object3D {
    const { blueprint } = this
    const modern = blueprint.version === 2 ? blueprint : undefined
    const { roof, glow, foliage } = modern?.palette ?? {}
    const { accent, rim, water } = blueprint.palette
    const snow = modern?.terrain.mode === 'snow-island'
    switch (kind) {
      case 'concert-stage': return concertStage(accent,glow??'#ff61ce')
      case 'voxel-pagoda': return voxelPagoda()
      case 'lotus-cluster': return lotusCluster()
      case 'coral-reef': return coralReef(seed)
      case 'pavilion': return teaPavilion(roof, glow).pavilion
      case 'hui-pavilion': return waterPavilion(roof, glow).mesh
      case 'bathhouse': return bathhouse(roof, glow).building
      case 'bridge': return archedBridge(modern?.terrain.mode === 'courtyard' || snow ? 'stone' : 'vermilion')
      case 'lantern': return gardenLantern(1, glow)
      case 'wagasa': return wagasa(accent)
      case 'tree': return cherryTree(seed, 700)
      case 'sakura-tree': return cherryTree(seed, flowers, { foliage })
      case 'willow-tree': return willow(seed, foliage)
      case 'pine-tree': return alpinePine(seed, foliage ?? '#5c8774', snow)
      case 'torii': return torii(accent, roof ?? '#384350')
      case 'basin': return waterBasin(rim, water)
      case 'rock': return placedRock(rim, new Vector3(0.096, 0.061, 0.081), seed, snow ? '#e5eff7' : modern?.terrain.mode === 'volcanic' ? '#ff6a26' : foliage)
      case 'obsidian-spire': return obsidianSpire(accent, glow ?? '#ff6e26', seed)
      case 'brazier': return fireBrazier(glow ?? '#ff7b29')
      case 'neon-tower': return neonTower(accent, roof ?? '#1b2038', glow ?? '#ff5bc8', seed)
      case 'lighthouse': return lighthouse(accent, glow ?? '#ffd98a')
      case 'clocktower': return clocktower(roof ?? '#23283a', glow ?? '#ffd285')
      case 'crystal-monolith': return crystalMonolith(accent, glow ?? '#79d4ff', seed)
      case 'cabin': return alpineCabin(roof ?? '#364454', glow ?? '#ffc278')
    }
  }

  onInteract(hit:import('../engine/WorldInteraction').WorldHit) { this.fish?.scatter(hit.localPoint) }

  update(_dt: number, elapsed: number, growth: number, audio: AudioFeatures) {
    this.fish?.update(Math.min(.04,_dt),elapsed)
    this.terrain.update(growth)
    this.water?.update(elapsed, growth, audio)
    if (this.sea) {
      this.sea.visible = growth > .16
      const uniforms = this.sea.material.uniforms
      uniforms.time.value = elapsed
      uniforms.growth.value = growth
      uniforms.energy.value = audio.bass
    }
    this.vegetation.visible = growth > 0.43
    for (const { mount, prop, from } of this.objects) {
      prop.userData.animate?.(elapsed,audio)
      grow(mount, spring(from, Math.min(1, from + 0.37), growth))
      const flame = prop.userData.flameGroup as Group | undefined
      if (flame) {
        const flicker = 1 + Math.sin(elapsed * 14 + mount.position.x * 19) * .14 + audio.bass * .42 + audio.beat * .35
        flame.scale.set(.92 + audio.bass * .18, flicker, .92 + audio.bass * .18)
        flame.rotation.y = elapsed * 1.4
      }
      const beam = prop.userData.beamGroup as Group | undefined
      if (beam) beam.rotation.y = elapsed * .85
      const ring = prop.userData.ringGroup as Group | undefined
      if (ring) {
        ring.rotation.y = elapsed * (1.1 + audio.energy * .8)
        ring.rotation.z = Math.sin(elapsed * 1.6) * .28
        ring.scale.setScalar(1 + audio.beat * .12)
      }
    }
    for (const { light, intensity } of this.lighting) {
      light.intensity = intensity * smooth(.45, .95, growth) * (.91 + audio.energy * .22 + Math.sin(elapsed * 2.8) * .04)
    }
    this.weather?.(elapsed, growth, audio)
    this.orbiters?.(elapsed, growth, audio)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    if (this.sea) {
      this.sea.removeFromParent()
      this.sea.geometry.dispose()
      this.sea.dispose()
    }
    disposeGroup(this.root)
  }
}
