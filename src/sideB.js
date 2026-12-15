// Side B is a separate entry: no player, server, media files or external assets.
import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { palette } from './sideB/craft.js'
import { addArchitecture } from './sideB/architecture.js'
import { addPaths } from './sideB/paths.js'
import { addGrove } from './sideB/grove.js'
import { addLake } from './sideB/lake.js'
import { addAtmosphere } from './sideB/atmosphere.js'
import { addPetals } from './sideB/petals.js'
import { addBoat, addLanterns, addBanks } from './sideB/shore.js'
import { createJourney, targets } from './sideB/journey.js'
import { createMusic } from './sideB/music.js'

const scene = new T.Scene()
const camera = new T.PerspectiveCamera(66, 1, 0.04, 220)
const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' })
renderer.outputColorSpace = T.SRGBColorSpace
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.94
renderer.shadowMap.enabled = true
// r187 removes PCFSoftShadowMap. Its replacement is radius-controlled PCF.
renderer.shadowMap.type = Number.parseInt(T.REVISION, 10) >= 187 ? T.PCFShadowMap : T.PCFSoftShadowMap
renderer.shadowMap.autoUpdate = false
document.body.append(renderer.domElement)
scene.fog = new T.FogExp2(0xe5adae, 0.027)
scene.background = scene.fog.color
scene.add(new T.HemisphereLight(0xffe1f4, 0xe2a2bc, 1.36))
const sun = new T.DirectionalLight(0xffcd9b, 2.15)
sun.position.set(-13, 20, -23)
sun.castShadow = true
Object.assign(sun.shadow.camera, { left: -22, right: 22, bottom: -21, top: 21, near: 0.6, far: 66 })
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 1024 : 2048)
sun.shadow.normalBias = 0.028
sun.shadow.bias = -0.00025
sun.shadow.radius = 2.4
scene.add(sun)

// The composer works in scene-linear colour. Only the output pass applies the
// film curve and transfer function; bloom samples a reduced-size bright pass.
const composer = new EffectComposer(renderer)
const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.165, 0.39, 1.13)
composer.addPass(new RenderPass(scene, camera))
composer.addPass(bloom)
composer.addPass(new OutputPass())
function resize() {
  const ratio = Math.min(devicePixelRatio, 1.6, Math.sqrt(2073600 / (innerWidth * innerHeight)))
  renderer.setPixelRatio(ratio)
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  composer.setSize(Math.ceil(innerWidth * ratio), Math.ceil(innerHeight * ratio))
  bloom.setSize(Math.ceil(innerWidth * ratio * 0.6), Math.ceil(innerHeight * ratio * 0.6))
}
addEventListener('resize', resize)
resize()

const materials = palette(),
  lamps = []
const atmosphere = addAtmosphere(scene)
const lake = addLake(scene)
const grove = addGrove(scene, addBanks(scene, materials))
addPaths(scene, materials, lamps)
const architecture = addArchitecture(scene, materials, lamps)
const boat = addBoat(scene, materials)
const lanterns = addLanterns(scene, materials, lamps)
const petals = addPetals(scene)
const music = createMusic(),
  journey = createJourney()
const { state } = journey

// Bound the light count irrespective of lantern count. Hide each transition
// outside its falloff, and use emissive cores for the remaining distant lamps.
lamps.push([15, 1.2, 3.35])
const practicals = Array.from({ length: 4 }, () => {
  const light = new T.PointLight(0xffa353, 0, 4.9, 2)
  scene.add(light)
  return light
})
const sources = lamps.map(([x, y, z], index) => ({ p: new T.Vector3(x, y, z), index, d: 0 }))
function updateLights(t, finale, boatOn) {
  for (const s of sources) s.d = s.p.distanceToSquared(camera.position)
  sources.sort((a, b) => a.d - b.d)
  practicals.forEach((light, i) => {
    const s = sources[i]
    light.position.copy(s.p)
    const power =
      s.index === lamps.length - 1
        ? boatOn * 1.45
        : s.index === lamps.length - 2
          ? 0.65 + finale * 2.15
          : 1.34
    light.intensity =
      power * (1 + 0.04 * Math.sin(4 * t + s.index)) * (1 - T.MathUtils.smoothstep(s.d, 9, 25))
  })
}

const canvas = renderer.domElement,
  btn = document.querySelector('#act')
const progress = document.querySelector('#progress'),
  hint = document.querySelector('footer')
const sound = document.querySelector('#sound'),
  stick = document.querySelector('#walk')
const held = new Set()
let started = false,
  muted = false,
  look = null,
  finger = null,
  stickX = 0,
  stickZ = 0
let boatTurn = 0,
  yaw = 0,
  pitch = -0.05,
  chime = 0,
  bell = 0,
  boatOn = 0,
  finale = 0,
  boarding = 0,
  returned = false

function status() {
  const action = journey.action()
  btn.hidden = !action
  const label = targets[action] || ''
  if (btn.textContent !== label) btn.textContent = label
  const message = journey.hint()
  if (hint.textContent !== message) hint.textContent = message
  const count = state.visited.size + '/4'
  if (progress.textContent !== count) progress.textContent = count
}

btn.onclick = () => {
  if (!started) {
    started = true
    stick.hidden = false
    music.start()
  } else {
    const key = journey.interact()
    music.interact(key)
    if (key === 'boat') {
      // Ease toward the open lake on the shortest arc. The user can still
      // pan while aboard, and disembarking restores the walking direction.
      boatTurn = Math.atan2(Math.sin(2.48 - yaw), Math.cos(2.48 - yaw))
    }
    if (key === 'tea' || key === 'shrine') {
      if (key === 'tea') chime = 1
      else bell = 1
      petals.gust(state.x, state.h, state.z)
    }
  }
  status()
}
sound.onclick = () => {
  muted = !muted
  sound.setAttribute('aria-pressed', String(!muted))
  sound.textContent = muted ? '声音 · 关' : '声音 · 开'
  music.mute(muted)
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (e.code === 'KeyE' && !e.repeat && !btn.hidden) btn.click()
  held.add(e.code)
})
addEventListener('keyup', (e) => held.delete(e.code))
function releaseStick() {
  finger = null
  stickX = stickZ = 0
  stick.firstElementChild.style.transform = ''
}
function resetInput() {
  held.clear()
  look = null
  releaseStick()
}
addEventListener('blur', resetInput)
document.addEventListener('visibilitychange', resetInput)
stick.onpointerdown = (e) => {
  if (finger !== null) return
  finger = e.pointerId
  stick.setPointerCapture(finger)
  stick.onpointermove(e)
}
stick.onpointermove = (e) => {
  if (e.pointerId !== finger) return
  const box = stick.getBoundingClientRect()
  const dx = e.clientX - box.x - box.width / 2,
    dz = e.clientY - box.y - box.height / 2
  const d = Math.max(28, Math.hypot(dx, dz))
  stickX = dx / d
  stickZ = dz / d
  stick.firstElementChild.style.transform = 'translate(' + 28 * stickX + 'px,' + 28 * stickZ + 'px)'
}
stick.onlostpointercapture = (e) => {
  if (e.pointerId === finger) releaseStick()
}
canvas.onpointerdown = (e) => {
  if (look !== null) return
  canvas.setPointerCapture(e.pointerId)
  look = [e.pointerId, e.clientX, e.clientY]
}
canvas.onpointermove = (e) => {
  if (look?.[0] !== e.pointerId) return
  yaw -= (e.clientX - look[1]) * 0.006
  pitch = T.MathUtils.clamp(pitch - (e.clientY - look[2]) * 0.006, -1.22, 1.1)
  look = [e.pointerId, e.clientX, e.clientY]
}
canvas.onlostpointercapture = (e) => {
  if (look?.[0] === e.pointerId) look = null
}

const key = (code) => Number(held.has(code))
function walk(dt) {
  journey.tick(dt)
  yaw += (key('ArrowLeft') - key('ArrowRight')) * dt * 1.65
  const a = stickX + key('KeyD') - key('KeyA'),
    b = stickZ + key('KeyS') - key('KeyW')
  const d = (dt * 3.35) / Math.max(1, Math.hypot(a, b))
  journey.move(d * (a * Math.cos(yaw) + b * Math.sin(yaw)), d * (b * Math.cos(yaw) - a * Math.sin(yaw)))
  music.inside(state.x < -6 && Math.abs(state.z + 7) < 1.33)
  if (state.returned && !returned) {
    returned = true
    music.interact('return')
    petals.gust(state.x, state.h, state.z)
  }
  status()
}

let time = 0,
  last,
  shadowAt = -1
function frame(now) {
  const dt = last === undefined ? 0 : Math.min(0.075, (now - last) * 0.001)
  time += dt
  last = now
  if (started) walk(dt)
  chime *= Math.exp(-1.28 * dt)
  bell *= Math.exp(-0.92 * dt)
  if (state.visited.has('boat')) boatOn = Math.min(1, boatOn + dt * 1.65)
  if (state.visited.has('light')) finale = Math.min(1, finale + dt * 0.23)
  boarding = T.MathUtils.damp(boarding, state.aboard ? 1 : 0, 5, dt)
  const lerp = T.MathUtils.lerp
  camera.position.set(
    lerp(state.x, 15, boarding),
    lerp(state.h + 1.51, 1.44 + 0.035 * Math.sin(time * 1.59), boarding),
    lerp(state.z, 2.4, boarding)
  )
  camera.rotation.set(lerp(pitch, pitch * 0.4 - 0.57, boarding), yaw + boarding * boatTurn, 0, 'YXZ')
  updateLights(time, finale, boatOn)
  const gust = petals.update(time, dt)
  atmosphere(time, gust)
  grove(time, gust)
  architecture(time, state.open, chime, bell)
  lake(time, finale, boatOn)
  boat(time, boatOn)
  lanterns(time, finale)
  if (time - shadowAt > 0.115 || (state.open > 0 && state.open < 1)) {
    renderer.shadowMap.needsUpdate = true
    shadowAt = time
  }
  composer.render(dt)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
