import { Color, DoubleSide, Group, InstancedMesh, MeshStandardMaterial, Object3D, Vector3, Vector4 } from 'three'
import type { AudioFeatures } from '../types'
import { disposeGroup, grow, random, smooth, spring, TAU } from '../engine/geometry'
import { petalGeometry } from '../engine/floralGeometry'
import { ATMOSPHERE_LAYER } from '../engine/PlanarMirror'
import { archedBridge, gardenLantern, teaDoorX, teaPavilion, wagasa, waterBasin } from './architecture'
import { floorHeight, solidBox, solidCircle } from './exploreNavigation'
import { cherryTree, FallingPetals, PaperCrane } from './sakuraFlora'
import { KoiSchool } from './sakuraKoi'
import { cliffLedges, IslandTerrain, placedRock, riverPebbles, shore, StreamWater, terrainGrasses, terrainPebbles } from './terrain'
import type { ExploreObstacle, ExploreSpot, WorldPlugin } from './WorldInterface'

const river = {
  center: (z: number) => -0.355 + 0.175 * Math.sin(z * 3.5 - 0.5) - 0.17 * z,
  width: (z: number) => 0.139 + 0.018 * Math.sin(z * 7.6 + 1.0) + 0.028 * Math.abs(z),
}

export class SakuraWorld implements WorldPlugin {
  private readonly root = new Group()
  private readonly island = new IslandTerrain(1.18, river, { ground: '#688d77', damp: '#32594f', rim: '#413c38' }, 314)
  private readonly water = new StreamWater(river, 1.18, '#187e89', [
    new Vector4(0.08, 0.52, 0.23, 0.86), new Vector4(-0.64, 0.72, 0.23, 0.73),
    new Vector4(0.28, 0.24, 0.29, 0.88), new Vector4(0.50, 0.59, 0.23, 0.53),
  ])
  private readonly planted: { prop: Object3D; start: number; end: number }[] = []
  private readonly teaHouse = teaPavilion()
  private readonly bridge = archedBridge('vermilion', 0.53, 0.235)
  private readonly koi = new KoiSchool(river)
  private readonly lanterns: ReturnType<typeof gardenLantern>[] = []
  private readonly obstacles: ExploreObstacle[] = []
  private readonly spots: ExploreSpot[] = []
  private readonly shojiBounce = { position: { value: new Vector3() }, strength: { value: 0 } }
  private readonly tree = cherryTree(5501, 6100, { sweep: true, bounce: this.shojiBounce })
  private readonly companion = cherryTree(2116, 2350, { bounce: this.shojiBounce })
  private readonly cranes = [new PaperCrane(false), new PaperCrane(true)]
  private readonly petals = new FallingPetals(250, 420)
  private readonly undergrowth = new Group()
  setBoundless(enabled:boolean) { this.koi.openWater=enabled }
  onInteract(hit:import('../engine/WorldInteraction').WorldHit) { this.koi.scatter(hit.localPoint.x,hit.localPoint.z) }

  private plant(prop: Object3D, x: number, z: number, start: number, end: number) {
    prop.position.set(x, this.island.height(x, z) - 0.012, z)
    this.root.add(prop)
    groundProp(prop,prop===this.tree?'tree':this.lanterns.some(item=>item===prop)?'lantern':'building',prop===this.teaHouse.pavilion?.52:prop===this.bridge?-.13:.135)
    this.planted.push({ prop, start, end })
  }

  build(group: Group) {
    this.root.name = 'Sakura tea garden'
    tagInteractive(this.water.mesh,'water')
    this.koi.shoal.forEach(mesh=>tagInteractive(mesh,'creature',hit=>this.koi.scatter(hit.localPoint.x,hit.localPoint.z)))
    groundProp(this.companion,'tree',.14)
    this.undergrowth.add(
      cliffLedges(this.island,314,'#736c65','garden'),
      terrainPebbles(this.island, 420, 40, 92),
      riverPebbles(this.island, river, 174),
      terrainGrasses(this.island, 2200, 371, ['#778d6a', '#89a68a', '#55746a', '#9aa28a', '#507675']),
      this.fallenBlossoms(),
    )
    this.undergrowth.traverse((object) => object.layers.set(ATMOSPHERE_LAYER))
    this.root.add(this.island.ground, this.island.rim, this.water.mesh, this.undergrowth, this.petals.mesh, ...this.koi.shoal)

    this.plant(this.teaHouse.pavilion, 0.42, -0.19, 0.43, 0.88)
    this.teaHouse.pavilion.rotation.y = -0.16

    const bridge = this.bridge
    bridge.rotation.y = -0.23
    this.plant(bridge, river.center(0.50) - 0.025, 0.50, 0.48, 0.83)
    bridge.position.y = 0.094
    this.plant(wagasa(), -0.75, 0.36, 0.52, 0.93)
    this.plant(waterBasin(), 0.77, 0.49, 0.47, 0.78)

    this.plant(this.tree, -0.62, -0.38, 0.45, 0.98)
    this.tree.rotation.y = -0.26
    // The right-rear crown clears the roof ridge and leaves the front shoji open.
    const sideTree = new Group()
    this.companion.scale.setScalar(0.70)
    this.companion.rotation.set(0.02, 1.28, -0.20)
    sideTree.add(this.companion)
    this.plant(sideTree, 0.82, -0.64, 0.52, 1.0)
    const tea = this.teaHouse.pavilion
    this.obstacles.push(
      solidBox(tea, 0.1265, 0.020, -0.2295, 0.275), solidBox(tea, 0.1985, 0.027, 0.1575, 0.284),
      solidBox(tea, 0.352, 0.014, 0, -0.271),
      solidBox(tea, 0.019, 0.274, -0.352, 0), solidBox(tea, 0.019, 0.274, 0.352, 0),
      solidCircle(-0.603, -0.38, 0.102), solidCircle(0.82, -0.64, 0.061),
      solidCircle(-0.798, 0.384, 0.023), solidCircle(0.77, 0.49, 0.122),
    )
    const onTea = (x: number, y: number, z: number): [number, number, number] => {
      const local = new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), tea.rotation.y).add(tea.position)
      return [local.x, y, local.z]
    }
    this.spots.push(
      { id: 'red-bridge', label: '朱红拱桥', position: [bridge.position.x - 0.018, 0.165, 0.536], lookAt: [0.344, 0.230, -0.105] },
      { id: 'tea-room', label: '茶亭窥室', position: onTea(teaDoorX, 0.177, 0.429), lookAt: onTea(-0.065, tea.position.y + 0.258, -0.104) },
      { id: 'wagasa', label: '红伞樱下', position: [-0.867, 0.126, 0.242], lookAt: [-0.876, 0.633, 0.409] },
      { id: 'stone-basin', label: '溪畔石钵', position: [0.840, 0.099, 0.675], lookAt: [-0.358, 0.299, 0.338] },
    )

    for (const [i, [x, z]] of [[0.08, 0.52], [0.50, 0.59], [-0.64, 0.72], [0.73, -0.023]].entries()) {
      const lantern = gardenLantern()
      this.lanterns.push(lantern)
      this.plant(lantern, x, z, 0.52 + i * 0.027, 0.87 + i * 0.024)
    }
    for (const [i, [x, z, sx, sy, sz]] of [
      [-0.83, -0.55, 0.18, 0.10, 0.13], [-0.71, -0.66, 0.097, 0.064, 0.09], [-0.10, -0.65, 0.12, 0.081, 0.13],
      [0.88, 0.22, 0.10, 0.055, 0.089], [-0.93, 0.16, 0.14, 0.073, 0.105], [-0.78, 0.03, 0.085, 0.040, 0.082],
      [0.28, 0.66, 0.064, 0.021, 0.051], [0.21, 0.77, 0.071, 0.020, 0.043], [0.163, 0.88, 0.064, 0.019, 0.053],
      [0.02, 0.94, 0.072, 0.024, 0.057], [0.04, 0.71, 0.083, 0.025, 0.058],
    ].entries()) {
      const rock = placedRock(i < 6 ? '#495c58' : '#8c9b89', new Vector3(sx, sy, sz), 514 + i)
      const grounded = new Group()
      rock.rotation.y = i * 3.4
      grounded.add(rock)
      this.plant(grounded, x, z, 0.43 + i * 0.013, 0.76 + i * 0.015)
    }
    for (const crane of this.cranes) this.root.add(crane.bird)
    group.add(this.root)
  }

  getSurfaceHeight(x: number, z: number) {
    return Math.max(this.island.walkHeight(x, z), floorHeight(this.bridge, x, z), floorHeight(this.teaHouse.pavilion, x, z))
  }

  getExploreSpots() { return this.spots }
  getExploreObstacles() { return this.obstacles }
  getWalkRadius(angle: number) { return shore(angle, this.island.radius) - 0.045 }

  private fallenBlossoms() {
    const petals = new InstancedMesh(petalGeometry(), new MeshStandardMaterial({
      side: DoubleSide, color: '#e68fa9', roughness: 0.75, emissive: '#b87989', emissiveIntensity: 0.12,
    }), 260)
    const rng = random(321)
    const prop = new Object3D()
    for (let i = 0; i < petals.count; i++) {
      const a = rng() * TAU
      const radius = Math.sqrt(rng()) * 1.15
      const x = Math.cos(a) * radius
      const z = Math.sin(a) * radius
      prop.position.set(x, Math.max(0.069, this.island.height(x, z)) + 0.002, z)
      prop.rotation.set((rng() - 0.5) * 0.6, rng() * TAU, 0)
      prop.scale.setScalar(0.007 + rng() * 0.012)
      prop.updateMatrix()
      petals.setMatrixAt(i, prop.matrix)
      petals.setColorAt(i, new Color().setHSL(0.94 + rng() * 0.05, 0.22 + rng() * 0.33, 0.53 + rng() * 0.45))
    }
    return petals
  }

  update(_dt: number, elapsed: number, growth: number, audio: AudioFeatures) {
    this.island.update(growth)
    this.water.update(elapsed, growth, audio)
    this.koi.update(elapsed, growth)
    this.undergrowth.visible = growth > 0.403
    this.undergrowth.scale.y = 0.78 + 0.22 * smooth(0.40, 0.58, growth)
    for (const { prop, start, end } of this.planted) grow(prop, spring(start, end, growth))
    this.tree.rotation.z = Math.sin(elapsed * 0.72) * (0.012 + 0.016 * audio.mid)
    this.companion.rotation.x = 0.02 + Math.cos(elapsed * 1.06) * (0.019 + audio.mid * 0.018)
    const glow = smooth(0.51, 0.88, growth)
    this.teaHouse.light.intensity = (0.49 + audio.bass * 0.30 + 0.027 * Math.sin(elapsed * 3.8)) * glow
    this.teaHouse.paper.emissiveIntensity = 1.13 + audio.energy * 0.23
    this.lanterns.forEach(({ flame }, i) => { flame.emissiveIntensity = 1.73 + Math.sin(elapsed * (2.5 + i * 0.3) + i) * 0.12 })
    // Under the canopy the lamp's paper should pick up the music, not flash.
    for (const { flame } of this.lanterns) flame.emissiveIntensity += audio.mid * 0.17
    this.teaHouse.light.getWorldPosition(this.shojiBounce.position.value)
    this.shojiBounce.strength.value = (0.34 + audio.energy * 0.13) * glow
    this.petals.update(elapsed, growth, audio)
    this.cranes.forEach((crane, i) => {
      crane.update(elapsed, i, audio)
      if(this.koi.openWater) { crane.bird.position.x*=1.48; crane.bird.position.z*=1.48; crane.bird.position.y-=.79 }
      grow(crane.bird, smooth(0.73 + i * 0.07, 1, growth))
    })
  }

  dispose() {
    this.root.removeFromParent()
    disposeGroup(this.root)
  }
}
import { groundProp, tagInteractive } from '../engine/WorldInteraction'
