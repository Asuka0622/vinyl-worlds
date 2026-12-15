// Engine smoke test: Three.js geometry is real; the canvas only supplies texture buffers.
// This verifies the model, not GPU rasterization. Run with: node scripts/check-walk.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Group, Vector2, Vector3, PerspectiveCamera } from 'three'

const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
const gradient = () => ({ addColorStop() {} })
const context = new Proxy({
  createImageData: pixels, getImageData: (_x, _y, w, h) => pixels(w, h),
  createRadialGradient: gradient, createLinearGradient: gradient,
}, { get: (target, key) => target[key] ?? (() => {}) })
globalThis.window = { addEventListener() {} }
globalThis.document = { addEventListener() {}, createElement: () => ({ getContext: () => context }) }
const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const silent = { bass: 0, mid: 0, treble: 0, energy: 0, beat: 0 }
const song = { bass: .7, mid: .6, treble: .5, energy: .7, beat: .5 }
try {
  const { ExploreController } = await vite.ssrLoadModule('/src/engine/ExploreController.ts')
  const nav = await vite.ssrLoadModule('/src/worlds/exploreNavigation.ts')
  for (const id of ['SakuraWorld', 'JiangnanWorld', 'SeaTrainWorld', 'DragonPalaceWorld']) {
    const World = (await vite.ssrLoadModule('/src/worlds/' + id + '.ts'))[id]
    const world = new World(), root = new Group()
    world.build(root)
    world.setBoundless?.(true)
    world.update(1/60, 1, 1, silent)
    const lights = () => {
      const values = []
      root.traverse(node => {
        if (node.isLight) values.push(node.intensity)
        if (node.material?.emissive) values.push(node.material.emissiveIntensity)
      })
      assert(values.every(Number.isFinite))
      return values
    }
    const before = lights()
    world.update(0, 1, 1, song)
    root.updateMatrixWorld(true)
    assert.notDeepEqual(lights(), before, id + ': expected audio-responsive lighting')
    const spots = world.getExploreSpots()
    assert.equal(spots.length, 4)
    const camera = new PerspectiveCamera(34, 16 / 9, 0.1, 125)
    const control = new ExploreController(camera, new EventTarget(), root, world)
    const advance = frames => {
      for (let i = 0; i < frames; i++) {
        control.advance(1 / 60)
        control.update(1 / 60, () => [new Vector3(2, 3, 4), new Vector3()], 34)
        assert(camera.position.toArray().every(Number.isFinite))
        assert(camera.quaternion.toArray().every(Number.isFinite))
      }
    }
    for (const [index, spot] of spots.entries()) {
      control.enter(index)
      advance(55)
      assert.equal(control.immersion, 1)
      assert.equal(control.spotIndex, index)
      assert.equal(camera.fov, 52)
      const [x, , z] = spot.position
      const foot = nav.slideOnIsland(world, new Vector2(x, z))
      assert(Number.isFinite(world.getSurfaceHeight(foot.x, foot.y)), id + ': no floor at ' + spot.id)
      assert(nav.canWalk(world, foot.x, foot.y, .0239), id + ': blocked spot ' + spot.id)
    }
    control.enter(0)
    advance(55)
    const start = camera.position.clone()
    control.setTouchDirection(7, 'forward')
    advance(12)
    control.setTouchDirection(7)
    assert(camera.position.distanceTo(start) > 0.001, id + ': touch did not move')
    assert(nav.canWalk(world, camera.position.x, camera.position.z, .0239), id + ': entered obstacle')
    control.exit()
    advance(55)
    assert(!control.ownsCamera)
    assert.equal(camera.fov, 34)
    let meshes = 0, triangles = 0
    root.traverse(node => {
      if (!node.isMesh) return
      meshes++
      const geometry = node.geometry
      assert(node.matrixWorld.elements.every(Number.isFinite))
      const p = geometry.attributes.position
      assert(p.array.every(Number.isFinite), id + ': invalid vertex')
      triangles += (geometry.index?.count ?? p.count) / 3 * (node.isInstancedMesh ? node.count : 1)
    })
    assert(meshes && triangles > 0)
    world.dispose()
    assert.equal(root.children.length, 0)
    console.log(id, { meshes, triangles, spots: spots.length })
  }
} finally {
  await vite.close()
}
