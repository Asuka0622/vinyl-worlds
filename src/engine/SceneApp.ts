import {
  ACESFilmicToneMapping, Color, DirectionalLight, HalfFloatType, HemisphereLight, MathUtils,
  PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Spherical, SRGBColorSpace, Vector2, Vector3,
  Mesh, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { CinemaGradePass } from './CinemaGradePass'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { PMREMGenerator } from 'three'
import { SILENCE, type StageMode, type CameraPreset, type TrackId, type WorldDefinition } from '../types'
import { WorldOcean } from './WorldOcean'
import { createWorld, getWorld, prewarmWorld, WORLDS } from '../worlds/registry'
import type { ExploreSpot, WorldPlugin } from '../worlds/WorldInterface'
import { AlbumStand } from './AlbumStand'
import { AudioEngine } from './AudioEngine'
import { AtmosphereFX, moods } from './AtmosphereFX'
import { WorldInteraction } from './WorldInteraction'
import { BackdropRig } from './BackdropRig'
import { createLensSplats, heroView } from './heroFrames'
import { GaussianSplatLayer } from './GaussianSplatLayer'
import { createWorldSplats } from '../worlds/gaussianPresets'
import { ExploreController } from './ExploreController'
import { clamp01, setTextureAnisotropy, smooth, TAU } from './geometry'
import { ATMOSPHERE_LAYER } from './PlanarMirror'
import { TurntableRig } from './TurntableRig'
import { VideoRecorder } from './VideoRecorder'

interface TrackOptions { instant?: boolean; progress?: number }

export type RenderQuality = 'ultra' | 'balanced'
class SolidGTAO extends GTAOPass {
  private readonly hidden: Mesh[] = []

  override render(...args: Parameters<GTAOPass['render']>) {
    this.scene.traverseVisible(object => {
      if (object instanceof Mesh && !Array.isArray(object.material) && !object.material.depthWrite) {
        this.hidden.push(object)
        object.visible = false
      }
    })
    try {
      super.render(...args)
    } finally {
      for (const object of this.hidden) object.visible = true
      this.hidden.length = 0
    }
  }

  override dispose() {
    super.dispose()
    this.gtaoMaterial.dispose()
    this.blendMaterial.dispose()
  }
}

const qualityProfiles = {
  ultra: { pixelRatioCap: 2, samples: 4, shadowMapSize: 2048 },
  balanced: { pixelRatioCap: 1.5, samples: 2, shadowMapSize: 1024 },
} as const

interface Switch {
  from: WorldDefinition
  to: WorldDefinition
  since: number
  growthFrom: number
  growthTo: number
  followPlayback: boolean
  cueFrom: number
  swapped: boolean
}

export interface PlayerState {
  track: TrackId
  pendingTrack: TrackId | null
  playing: boolean
  position: number
  duration: number
  localName: string | null
  reactive: boolean
  recording: boolean
  remaining: number
  camera: CameraPreset
  quality: RenderQuality
  stageMode: StageMode
  frameLocked: boolean
  exploreMode: boolean
  exploreSpots: readonly ExploreSpot[]
  exploreSpot: number
}

const views: Record<CameraPreset, [Vector3, Vector3]> = {
  hero: [new Vector3(0.59, 3.39, 6.67), new Vector3(0.07, 0.68, 0)],
  closeup: [new Vector3(2.46, 2.58, 4.20), new Vector3(0.48, 0.96, 0.02)],
  top: [new Vector3(0.71, 6.61, 1.72), new Vector3(0.53, 0.46, 0.09)],
  bridge: [new Vector3(-1.04, 1.99, 3.28), new Vector3(0.43, 0.89, 0.16)],
}
const emergenceSeconds = 4
const portraitScale = (aspect: number) => Math.max(1, 1.55 / aspect)

export class SceneApp {
  readonly canvas = document.createElement('canvas')
  readonly audio = new AudioEngine(WORLDS.sakura.track)
  readonly recorder = new VideoRecorder(this.canvas)
  onState: (state: PlayerState) => void = () => {}
  onNotice: (text: string) => void = () => {}

  private readonly renderer: WebGLRenderer
  private readonly composer: EffectComposer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(34, 1, 0.1, 125)
  private readonly ao = new SolidGTAO(this.scene, this.camera, 1, 1)
  private readonly grade = new CinemaGradePass()
  private animationFrame = 0
  private readonly controls: OrbitControls
  private readonly explore: ExploreController
  private readonly maxSamples: number
  private readonly resizeObserver: ResizeObserver
  private readonly turntable: TurntableRig
  private readonly album: AlbumStand
  private readonly backdrop: BackdropRig
  private readonly key = new DirectionalLight('#f9d1be', 1.84)
  private readonly fill = new DirectionalLight('#8caff4', 0.88)
  private readonly hemi = new HemisphereLight('#a9bdec', '#695269', 0.57)
  private world: WorldPlugin
  private worldSplats?: GaussianSplatLayer
  private lens?: GaussianSplatLayer
  private lensWeight = 1
  private frameLocked = true
  private current = WORLDS.sakura
  private transition?: Switch
  private next?: { track: TrackId; options: TrackOptions }
  private growth = 1
  private manualGrowth?: number
  private seekPreview?: { position: number; previousGrowth: number }
  private showcase = true
  private timelineGrowth = false
  private requestedPlay = false
  private audioEngaged = false
  private reactive = true
  private cue = 1
  private rotation = 0
  private rotationOverride = false
  private lastFrame = 0
  private elapsed = 0
  private worldTime = 0
  private uiTick = 0
  private frames = 0
  private seconds = 0
  private fps = 0
  private calls = 0
  private triangles = 0
  private preset: CameraPreset = 'hero'
  private cameraMove?: { time: number; from: Spherical; target: Vector3 }
  private quality: RenderQuality = window.matchMedia('(pointer: coarse)').matches ? 'balanced' : 'ultra'
  private heroFov = 34
  private stageMode: StageMode = 'world'
  private readonly ocean = new WorldOcean()
  private shadowFrame = 0
  private shadowsDirty = true
  private readonly errors: string[] = []
  private readonly tint = new Color()
  private readonly atmosphere = new AtmosphereFX()
  private readonly interaction: WorldInteraction
  private readonly skyTint = new Color()
  private moodWeight = 0
  private density = .26
  private exposure = 1
  mood = 0

  constructor(private readonly mount: HTMLElement) {
    const context = this.canvas.getContext('webgl2', {
      alpha: false, depth: true, stencil: false, antialias: false, powerPreference: 'high-performance',
    })
    if (!context) throw new Error('This player requires WebGL2.')
    this.canvas.className = 'stage'
    this.renderer = new WebGLRenderer({ canvas: this.canvas, context })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.02
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.info.autoReset = false
    const anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    setTextureAnisotropy(anisotropy)
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      const details = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n')
      this.noteError(details || 'A WebGL shader could not compile.')
      console.error(details)
    }
    this.mount.append(this.canvas)
    const hdr = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float')
    const hdrSamples = hdr ? context.getInternalformatParameter(context.RENDERBUFFER, context.RGBA16F, context.SAMPLES) as Int32Array : []
    this.maxSamples = Math.min(this.renderer.capabilities.maxSamples, Math.max(0, ...hdrSamples))
    this.composer = new EffectComposer(this.renderer, this.composerTarget())
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.ao.updateGtaoMaterial({ radius: .36, distanceExponent: 1.75, thickness: .85, scale: 1.05, samples: 12 })
    this.ao.enabled = this.quality === 'ultra'
    this.ao.blendIntensity = .72
    this.composer.addPass(this.ao)
    this.composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.13, 0.34, 1.08))
    this.composer.addPass(new OutputPass())
    this.composer.addPass(this.grade)

    const room = new RoomEnvironment()
    const pmrem = new PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(room, 0.05).texture
    this.scene.environmentIntensity = 0.28
    pmrem.dispose()
    room.dispose()

    this.key.position.set(-3.6, 6.5, 3.4)
    this.key.target.position.set(0.25, 0.1, 0.05)
    this.key.castShadow = true
    this.key.shadow.mapSize.setScalar(qualityProfiles[this.quality].shadowMapSize)
    this.key.shadow.normalBias = 0.014
    this.key.shadow.bias = -0.00026
    this.key.shadow.radius = 2.2
    Object.assign(this.key.shadow.camera, { left: -4.1, right: 4.1, top: 3.7, bottom: -3.5, near: 0.3, far: 15 })
    this.key.shadow.camera.updateProjectionMatrix()
    this.fill.position.set(3.8, 3.4, -4.7)
    this.fill.target.position.set(0.50, 0.80, 0)
    this.scene.add(this.key, this.key.target, this.fill, this.fill.target, this.hemi)

    this.turntable = new TurntableRig(this.scene.environment)
    this.album = new AlbumStand(WORLDS.sakura.track)
    this.backdrop = new BackdropRig(WORLDS.sakura.sky, anisotropy)
    this.world = createWorld(this.current, this.workshopFallback)
    this.world.build(this.turntable.island)
    this.replaceWorldSplats(this.current.track.id)
    this.backdrop.setSplatQuality(this.quality)
    this.atmosphere.root.traverse(child=>child.layers.set(ATMOSPHERE_LAYER))
    this.turntable.island.add(this.atmosphere.root)
    this.turntable.island.add(this.ocean.worldExtension)
    this.ocean.configure(this.current)
    this.interaction = new WorldInteraction(this.canvas,this.camera,this.turntable.island,hit=>{
      void this.audio.playSfx(hit.kind)
      this.world.onInteract?.(hit)
      if (this.stageMode === 'world') this.ocean.disturb(hit.localPoint)
      this.shadowsDirty=true
    })
    this.world.update(0, 0, 1, SILENCE)
    this.turntable.fadeDetails(this.track, this.track, 1)
    this.scene.add(this.turntable.root, this.album.root, this.backdrop.root)

    this.controls = new OrbitControls(this.camera, this.canvas)
    this.camera.layers.enable(ATMOSPHERE_LAYER)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.077
    this.controls.enablePan = false
    this.controls.minDistance = 2.0
    this.controls.maxDistance = 16
    this.controls.minPolarAngle = 0.16
    this.controls.maxPolarAngle = MathUtils.degToRad(80)
    this.controls.rotateSpeed = 0.63
    this.controls.zoomSpeed = 0.82
    this.controls.addEventListener('start', () => { this.cameraMove = undefined })
    this.explore = new ExploreController(this.camera, this.canvas, this.turntable.island, this.world)
    this.resizeObserver = new ResizeObserver(this.resize)
    this.resizeObserver.observe(this.mount)
    window.addEventListener('resize', this.resize)
    this.applyStage()
    this.syncControls()
    this.resize()
    this.bindTonearm()
    this.audio.onEnded = () => this.setPlaying(false)
    this.recorder.onFinish = (error) => {
      if (error) this.noteError(error)
      else this.onNotice('WebM recording saved.')
      this.onState(this.state)
    }
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      this.noteError('The WebGL context was lost.')
    })
    window.addEventListener('error', (event) => { if (event.message) this.collectError(event.message) })
    window.addEventListener('unhandledrejection', (event) => this.collectError(String(event.reason)))
    this.animationFrame = requestAnimationFrame(this.frame)
    window.addEventListener('pagehide', event => {
      if (event.persisted) return
      cancelAnimationFrame(this.animationFrame)
      this.worldSplats?.dispose()
      this.lens?.dispose()
      this.backdrop.disposeSplats()
      for (const pass of this.composer.passes) pass.dispose()
      this.composer.dispose()
    })
  }

  private resize = () => {
    const width = Math.max(1, this.mount.clientWidth)
    const height = Math.max(1, this.mount.clientHeight)
    const ratio = Math.min(window.devicePixelRatio || 1, qualityProfiles[this.quality].pixelRatioCap)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    this.composer.setPixelRatio(ratio)
    this.composer.setSize(width, height)
    const previousAspect = this.camera.aspect
    this.camera.aspect = width / height
    const portrait = portraitScale(this.camera.aspect)
    this.heroFov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(this.stageMode === 'world' ? 14.5 : 17)) * portrait ** 0.45))
    if (!this.explore.ownsCamera) {
      this.camera.fov = this.heroFov
      if (this.frameLocked && !this.cameraMove) this.placeCamera('hero')
      else {
        const distance = (portrait / portraitScale(previousAspect)) ** 0.55
        this.camera.position.sub(this.controls.target).multiplyScalar(distance).add(this.controls.target)
      }
    }
    this.camera.updateProjectionMatrix()
  }

  private composerTarget() {
    return new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: Math.min(qualityProfiles[this.quality].samples, this.maxSamples) })
  }

  setQuality(mode: RenderQuality) {
    if (!Object.hasOwn(qualityProfiles, mode) || mode === this.quality) return
    this.quality = mode
    this.worldSplats?.setQuality(mode)
    this.lens?.setQuality(mode)
    this.backdrop.setSplatQuality(mode)
    this.ao.enabled = mode === 'ultra'
    const shadow = this.key.shadow
    shadow.map?.dispose()
    shadow.map = null
    shadow.mapSize.setScalar(qualityProfiles[mode].shadowMapSize)
    this.shadowsDirty = true
    this.composer.reset(this.composerTarget())
    this.resize()
    this.onState(this.state)
  }

  setTouchDirection(...input: Parameters<ExploreController['setTouchDirection']>) {
    this.explore.setTouchDirection(...input)
  }

  setExploreMode(enabled: boolean, spotIndex?: number) {
    if (enabled) {
      if (this.explore.active) {
        if (spotIndex !== undefined) this.goToExploreSpot(spotIndex)
        return
      }
      if (this.transition) {
        const selection = this.next ?? {
          track: this.transition.to.track.id,
          options: { progress: this.transition.followPlayback ? undefined : this.transition.growthTo },
        }
        this.selectTrack(selection.track, { ...selection.options, instant: true })
      }
      this.cameraMove = undefined
      this.frameLocked = false
      this.explore.enter(spotIndex)
    } else {
      if (!this.explore.active) return
      this.preset = 'hero'
      this.frameLocked = this.stageMode === 'world'
      this.explore.exit()
    }
    this.syncControls()
    this.shadowsDirty = true
    this.onState(this.state)
  }

  private syncControls() {
    const orbit = !this.frameLocked && !this.explore.ownsCamera
    if (this.controls.enabled && !orbit) {
      // Drain any inertial deltas once, without moving the current camera.
      const position = this.camera.position.clone()
      this.controls.enableDamping = false
      this.controls.update()
      this.controls.enableDamping = true
      this.camera.position.copy(position)
      this.camera.lookAt(this.controls.target)
    }
    this.controls.enabled = orbit
    this.canvas.classList.toggle('is-locked', this.frameLocked)
    this.canvas.setAttribute('aria-label', this.explore.active ? '微缩世界。WASD 漫步，拖拽环顾，滚轮调高。'
      : this.frameLocked ? '世界舞台。定帧视角，点击右上角定帧按钮可解锁。' : '拖拽环绕，滚轮缩放。')
  }

  setFrameLocked(locked: boolean) {
    if (this.stageMode !== 'world' || this.explore.active || this.frameLocked === locked) return
    if (locked) this.setCameraPreset('hero')
    else {
      this.frameLocked = false
      this.cameraMove = undefined
      this.syncControls()
      this.onState(this.state)
    }
  }

  goToExploreSpot(index: number) {
    this.explore.goToSpot(index)
    this.onState(this.state)
  }

  private applyStage() {
    const world = this.stageMode === 'world'
    const { island, record, root } = this.turntable
    if (world) {
      this.scene.add(island)
      island.position.x = root.position.x
      island.position.z = root.position.z
      this.rotation = 0
      this.turntable.updateSpin(0)
    } else {
      record.add(island)
      island.position.x = island.position.z = 0
    }
    root.visible = this.album.root.visible = !world
    this.backdrop.setDeskVisible(!world)
    this.ocean.worldExtension.visible = world
    this.world.setBoundless?.(world)
    this.controls.minDistance = world ? 1.6 : 2
    this.controls.maxDistance = world ? 14 : 16
    this.shadowsDirty = true
  }

  setStageMode(mode: StageMode) {
    if ((mode !== 'world' && mode !== 'vinyl') || mode === this.stageMode) return
    this.stageMode = mode
    this.frameLocked = false
    this.preset = 'hero'
    this.interaction.reset()
    this.applyStage()
    this.resize()
    if (!this.explore.active) this.setCameraPreset('hero')
    else this.onState(this.state)
  }

  getRenderInfo() {
    return {
      pixelRatio: this.renderer.getPixelRatio(), samples: this.composer.readBuffer.samples,
      shadowMapSize: this.key.shadow.mapSize.x, width: this.canvas.width, height: this.canvas.height,
      fps: this.fps, exploreMode: this.explore.active, quality: this.quality, stageMode: this.stageMode,
      cameraPosition: this.camera.position.toArray(), cameraRotation: this.camera.quaternion.toArray(),
      frameLocked: this.frameLocked,
      lensSplatInstances: this.lens?.mesh.visible ? this.lens.mesh.geometry.instanceCount : 0,
      splatInstances: this.worldSplats?.mesh.visible ? this.worldSplats.mesh.geometry.instanceCount : 0,
      backdropSplatInstances: this.backdrop.getSplatInstances(),
      gpuResources: { ...this.renderer.info.memory },
    }
  }

  private cameraTarget(preset: CameraPreset): [Vector3, Vector3] {
    const [position, focus] = views[preset]
    const distance = portraitScale(this.camera.aspect) ** 0.55
    if (this.stageMode === 'world' && preset === 'hero') {
      return heroView(this.track, distance, this.mount.clientHeight)
    }
    return [focus.clone().add(position.clone().sub(focus).multiplyScalar(distance)), focus]
  }

  private returnCamera = () => this.cameraTarget(this.preset)

  private placeCamera(preset: CameraPreset) {
    const [position, target] = this.cameraTarget(preset)
    this.camera.position.copy(position)
    this.controls.target.copy(target)
    this.camera.lookAt(target)
  }

  setCameraPreset(preset: CameraPreset) {
    if (!Object.hasOwn(views, preset)) return
    if (this.explore.active) this.setExploreMode(false)
    this.preset = preset
    this.frameLocked = this.stageMode === 'world' && preset === 'hero'
    this.syncControls()
    if (this.explore.ownsCamera) {
      // ExploreController's exit glide samples the current preset dynamically.
      this.onState(this.state)
      return
    }
    this.cameraMove = {
      time: this.elapsed,
      from: new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)),
      target: this.controls.target.clone(),
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.placeCamera(preset)
      this.cameraMove = undefined
    }
    this.onState(this.state)
  }

  private bindTonearm() {
    const ray = new Raycaster()
    const viewport = new Vector2()
    const origin = new Vector2()
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.isPrimary && event.button === 0) origin.set(event.clientX, event.clientY)
    })
    this.canvas.addEventListener('pointerup', (event) => {
      if (this.explore.ownsCamera) return
      if (!event.isPrimary || event.button !== 0 || origin.distanceTo(viewport.set(event.clientX, event.clientY)) > 7) return
      if (this.stageMode === 'world') return
      if (this.showcase) { this.setPlaying(true); return }
      const { left, top, width, height } = this.canvas.getBoundingClientRect()
      viewport.set((event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2)
      ray.setFromCamera(viewport, this.camera)
      if (ray.intersectObjects(this.turntable.hitObjects, true).length) this.setPlaying(!this.requestedPlay)
    })
  }

  selectTrack(id: string, options: TrackOptions = {}) {
    const normalized = id.trim().toLowerCase()
    const alias = normalized === 'seatrain' || normalized === 'sea_train' ? 'sea-train' : normalized
    const world = getWorld(id) ?? getWorld(normalized) ?? getWorld(alias)
    if (!world) return false
    prewarmWorld(world)
    const manual = options.progress !== undefined && Number.isFinite(options.progress)
    const progress = manual ? clamp01(options.progress!) : 1
    this.manualGrowth = undefined
    this.seekPreview = undefined
    if (options.instant) {
      this.transition = this.next = undefined
      this.silence()
      this.swap(world)
      this.growth = progress
      this.manualGrowth = manual ? progress : undefined
      this.album.pose(0, 1)
      this.applyTheme(world, world, 1)
      this.cue = Number(this.showcase || this.requestedPlay)
      this.turntable.setCue(this.cue)
      this.world.update(0, 0, this.visibleGrowth, SILENCE)
      this.onState(this.state)
      return true
    }
    if (this.transition) {
      if (this.transition.to === world) {
        this.next = undefined
        this.transition.growthTo = progress
        this.transition.followPlayback = !manual
      } else {
        this.next = { track: world.track.id, options }
      }
      this.onState(this.state)
      return true
    }
    if (world === this.current) {
      if (manual) this.setGrowth(progress)
      return true
    }
    if (this.explore.active) this.setExploreMode(false)
    this.silence()
    this.timelineGrowth = false
    this.transition = {
      from: this.current, to: world, since: this.elapsed, growthFrom: this.growth, growthTo: progress,
      followPlayback: !manual, cueFrom: this.turntable.cuePosition, swapped: false,
    }
    if (this.requestedPlay || world.blueprint) this.prewarm(world)
    this.onState(this.state)
    return true
  }

  private get track() { return this.current.track.id }

  private workshopFallback = () => this.onNotice('工坊模块未能运行，已载入电影蓝图。')

  removeTrack(id: TrackId) {
    if (this.next?.track === id) this.next = undefined
    const incoming = this.transition?.to.track.id
    if (this.track === id || incoming === id) {
      const saved = incoming !== id && incoming ? incoming : this.track !== id ? this.track : 'sakura'
      if (!this.selectTrack(saved, { instant: true })) this.selectTrack('sakura', { instant: true })
    }
    void this.audio.forgetTrack(id).catch(() => this.onNotice('本机音频缓存未能移除。'))
  }

  private replaceWorldSplats(theme: string) {
    this.worldSplats?.dispose()
    this.lens?.dispose()
    const corners = createLensSplats(theme)
    this.lens = corners.length ? new GaussianSplatLayer(corners, { lens: true, renderOrder: 99 }) : undefined
    if (this.lens) {
      this.lens.mesh.name = 'Lens / ' + theme
      this.lens.setQuality(this.quality)
      this.scene.add(this.lens.mesh)
    }
    const island = this.turntable.island
    const points = createWorldSplats(theme, island)
    this.worldSplats = points.length ? new GaussianSplatLayer(points, {
      growthWidth: .16, drift: .009, nearFade: .14, renderOrder: 7,
    }) : undefined
    if (!this.worldSplats) return
    this.worldSplats.setQuality(this.quality)
    island.add(this.worldSplats.mesh)
  }

  private swap(world: WorldDefinition, glide = false) {
    if (world !== this.current) {
      this.interaction.reset()
      this.world.dispose()
      this.world = createWorld(world, this.workshopFallback)
      this.world.build(this.turntable.island)
      this.replaceWorldSplats(world.track.id)
      this.world.setBoundless?.(this.stageMode === 'world')
      this.ocean.configure(world)
      this.album.setTrack(world.track, world.cover)
      this.turntable.select(world)
      this.audio.switchTrack(world.track, world.musicProfile)
    }
    this.current = world
    if (this.frameLocked && !this.explore.ownsCamera) {
      if (glide) this.setCameraPreset('hero')
      else {
        this.cameraMove = undefined
        this.placeCamera(this.preset)
      }
    }
    this.timelineGrowth = false
    this.seekPreview = undefined
    this.worldTime = 0
    if (!this.explore.ownsCamera) this.rotation = 0
    this.rotationOverride = false
    this.turntable.updateSpin(this.rotation)
    this.explore.setWorld(this.world)
    this.shadowsDirty = true
  }

  private applyTheme(a: WorldDefinition, b: WorldDefinition, progress: number) {
    this.turntable.applyTheme(a.turntable, b.turntable, progress)
    this.turntable.fadeDetails(a.track.id, b.track.id, progress)
    this.backdrop.applyTheme(a.sky, b.sky, progress)
    this.backdrop.applySplatTheme(a.track.id, b.track.id, progress)
    this.key.color.set(a.sky.key).lerp(this.tint.set(b.sky.key), progress)
    this.fill.color.set(a.sky.fill).lerp(this.tint.set(b.sky.fill), progress)
  }

  private updateSwitch(transition: Switch) {
    const time = this.elapsed - transition.since
    const ready = time >= 2.59
    const mix = smooth(1.02, 2.09, time)
    if (time < 1.50) {
      this.cue = transition.cueFrom * (1 - smooth(0, 0.53, time))
      this.growth = transition.growthFrom * (1 - smooth(0.53, 1.37, time))
      const out = smooth(1.00, 1.50, time)
      this.album.pose(-out, 1 - out)
    } else {
      if (!transition.swapped) {
        this.swap(transition.to, true)
        transition.swapped = true
      }
      this.growth = clamp01((time - 2.59) / emergenceSeconds) * transition.growthTo
      const incoming = smooth(1.50, 2.11, time)
      this.album.pose(1 - incoming, incoming)
      const drop = smooth(2.02, 2.59, time)
      this.cue = this.showcase || this.requestedPlay ? drop : drop * (1 - smooth(2.89, 3.48, time))
      if (ready && this.requestedPlay && transition.followPlayback) this.timelineGrowth = true
    }
    this.applyTheme(transition.from, transition.to, mix)
    if (time >= 2.59 + emergenceSeconds || (ready && this.next)) {
      const queued = this.next
      this.next = undefined
      this.transition = undefined
      this.applyTheme(this.current, this.current, 1)
      if (queued) {
        this.selectTrack(queued.track, queued.options)
        return false
      }
    }
    return ready
  }

  private prewarm(world: WorldDefinition) {
    void this.audio.prepare(world.track, world.musicProfile).catch((error: unknown) => {
      if (this.requestedPlay && world === this.transition?.to) this.noteError(error)
    })
  }

  setPlaying(value: boolean) {
    if (value === this.requestedPlay && !this.showcase) return
    this.showcase = false
    this.requestedPlay = value
    if (value) {
      // Request resume within the gesture. The clock and cue can run while audio prepares.
      void this.audio.activate().catch(() => {})
      if (this.transition) {
        this.prewarm(this.transition.to)
      } else {
        this.audio.startClock()
        this.timelineGrowth = true
        this.updateTimelineGrowth()
      }
    } else {
      this.silence()
    }
    this.onState(this.state)
  }

  private silence() {
    this.audioEngaged = false
    this.audio.pause()
  }

  setGrowth(value: number) {
    if (!Number.isFinite(value)) return
    this.seekPreview = undefined
    this.manualGrowth = clamp01(value)
    this.refreshGrowth()
  }

  private updateTimelineGrowth() {
    if (this.seekPreview) this.growth = clamp01(this.seekPreview.position / emergenceSeconds)
    else if (this.manualGrowth !== undefined) this.growth = this.manualGrowth
    else if (this.timelineGrowth) this.growth = clamp01(this.audio.position / emergenceSeconds)
  }

  private refreshGrowth() {
    this.updateTimelineGrowth()
    this.shadowsDirty = true
    this.world.update(0, this.worldTime, this.visibleGrowth, this.reactive ? this.audio.sample(0) : SILENCE)
    this.onState(this.state)
  }

  setRotationDeg(value: number) {
    if (this.stageMode === 'world') return
    if (!Number.isFinite(value)) return
    this.rotation = MathUtils.degToRad(value) % TAU
    this.rotationOverride = true
    this.turntable.updateSpin(this.rotation)
    this.shadowsDirty = true
  }

  previewSeek(seconds: number) {
    if (!Number.isFinite(seconds)) return
    const position = MathUtils.clamp(seconds, 0, this.audio.duration)
    this.seekPreview ??= { position, previousGrowth: this.growth }
    this.seekPreview.position = position
    this.refreshGrowth()
  }

  cancelSeek() {
    if (!this.seekPreview) return
    this.growth = this.seekPreview.previousGrowth
    this.seekPreview = undefined
    this.refreshGrowth()
  }

  seek(seconds: number) {
    if (!Number.isFinite(seconds)) return
    this.seekPreview = undefined
    this.manualGrowth = undefined
    this.timelineGrowth = true
    void this.audio.seek(seconds).catch((error: unknown) => this.noteError(error))
    this.refreshGrowth()
  }
  setVolume(volume: number) { this.audio.volume(volume) }
  setReactive(reactive: boolean) { this.reactive = reactive; this.onState(this.state) }

  async loadAudio(file: File) {
    this.onNotice('Decoding ' + file.name + '…')
    try {
      const activation = this.audio.activate()
      void activation.catch(() => {})
      const result = await this.audio.loadFile(file, Boolean(this.current.blueprint))
      if (!result.accepted) return
      this.onNotice(result.name + (result.storageError ? ' loaded for this session.' : ' loaded.'))
      if (result.active) {
        this.audioEngaged = false
        if (!this.requestedPlay) this.setPlaying(true)
        this.onState(this.state)
      }
    } catch (error) {
      this.collectError(error instanceof Error ? error.message : String(error))
      this.onNotice('This audio file could not be decoded by the browser.')
    }
  }

  toggleRecording() {
    if (this.recorder.active) { this.recorder.stop(); return }
    try {
      this.recorder.start(this.audio.recordingStream, 'vinyl-worlds-' + this.track)
      if (!this.requestedPlay) this.setPlaying(true)
      this.onState(this.state)
    } catch (error) {
      this.noteError(error)
    }
  }

  get state(): PlayerState {
    return {
      track: this.track, pendingTrack: this.next?.track ?? this.transition?.to.track.id ?? null,
      playing: this.requestedPlay, position: this.seekPreview?.position ?? this.audio.position, duration: this.audio.duration,
      localName: this.audio.name, reactive: this.reactive, recording: this.recorder.active,
      remaining: this.recorder.remaining, camera: this.preset, quality: this.quality, stageMode: this.stageMode,
      frameLocked: this.frameLocked, exploreMode: this.explore.active, exploreSpots: this.explore.spots, exploreSpot: this.explore.spotIndex,
    }
  }

  getState() {
    return {
      ...this.state, currentTrack: this.track, fps: this.fps,
      drawCalls: this.calls, triangles: this.triangles, growth: this.visibleGrowth, renderScale: this.renderer.getPixelRatio(),
      rotationDeg: MathUtils.radToDeg(this.rotation),
      tonearm: this.cue,
      audio: this.audio.status, errors: [...this.errors],
    }
  }

  private collectError(message: string) {
    if (!this.errors.includes(message)) this.errors.push(message)
  }

  private noteError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    this.collectError(message)
    this.onNotice(message)
  }

  private animateCamera() {
    const motion = this.cameraMove
    if (!motion) return
    const progress = smooth(0, 0.81, this.elapsed - motion.time)
    const [position, target] = this.cameraTarget(this.preset)
    // Return by the shorter arc even when the user orbited behind the island.
    // A straight chord would fly through the buildings on the way to lock.
    const to = new Spherical().setFromVector3(position.sub(target))
    const from = motion.from
    const turn = MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, TAU) - Math.PI
    this.controls.target.lerpVectors(motion.target, target, progress)
    this.camera.position.setFromSphericalCoords(
      MathUtils.lerp(from.radius, to.radius, progress),
      MathUtils.lerp(from.phi, to.phi, progress),
      from.theta + turn * progress,
    ).add(this.controls.target)
    this.camera.lookAt(this.controls.target)
    if (progress >= 1) this.cameraMove = undefined
  }

  private get visibleGrowth() {
    return MathUtils.lerp(this.growth, 1, smooth(0, 0.87, this.explore.immersion))
  }

  private frame = (stamp: number) => {
    this.animationFrame = requestAnimationFrame(this.frame)
    const realDt = this.lastFrame ? (stamp - this.lastFrame) * 0.001 : 1 / 60
    const dt = Math.min(realDt, 0.10)
    this.lastFrame = stamp
    this.elapsed += Math.min(realDt, 0.30)
    this.worldTime += dt
    this.explore.advance(realDt)
    let ready = true
    if (this.transition) {
      ready = this.updateSwitch(this.transition)
    } else {
      const movement = (this.showcase || this.requestedPlay ? 1 : -1) * dt / 0.52
      this.cue = clamp01(this.cue + movement)
    }
    this.turntable.setCue(this.cue)
    if (this.requestedPlay && ready) this.audio.startClock()
    if (this.requestedPlay && ready && this.cue > 0.988 && !this.audioEngaged) {
      this.audioEngaged = true
      this.audio.needleDrop()
      void this.audio.play().catch((error: unknown) => this.noteError(error))
    }
    this.updateTimelineGrowth()
    const measured = this.audio.sample(dt)
    const audio = this.reactive ? measured : SILENCE
    if (this.stageMode === 'vinyl' && !this.rotationOverride && (this.showcase || this.requestedPlay || this.transition)) {
      this.rotation = (this.rotation + dt * (0.232 + audio.mid * 0.021) * (0.30 + 0.70 * this.cue) * (1 - this.explore.immersion)) % TAU
    }
    this.turntable.updateSpin(this.rotation)
    this.interaction.restore()
    this.world.update(dt, this.worldTime, this.visibleGrowth, audio)
    const settled = this.frameLocked && !this.cameraMove && !this.explore.ownsCamera
    this.worldSplats?.setSettled(settled)
    this.worldSplats?.update(this.elapsed, this.visibleGrowth, audio)
    this.lensWeight = MathUtils.damp(this.lensWeight, settled ? 1 : 0, 9, dt)
    this.lens?.update(this.elapsed, this.visibleGrowth, audio, this.lensWeight)
    this.interaction.update(dt)
    const sky=this.current.sky, mood=moods[this.mood]
    const blend=1-Math.exp(-dt*3.4)
    if(!this.transition || this.mood) {
      this.key.color.lerp(this.tint.set(mood[1]||sky.key),blend)
      this.fill.color.lerp(this.tint.set(mood[2]||sky.fill),blend)
    }
    this.hemi.color.lerp(this.tint.set(mood[2]||'#a9bdec'),blend)
    this.skyTint.lerp(this.tint.set(mood[3]||sky.horizon),blend)
    this.moodWeight=MathUtils.lerp(this.moodWeight,this.mood?.57:0,blend)
    this.density=MathUtils.lerp(this.density,mood[4]||sky.mist,blend)
    this.exposure=MathUtils.lerp(this.exposure,mood[5],blend)
    this.key.intensity = (1.84 + 0.19 * audio.bass + 0.09 * audio.beat)*this.exposure
    this.hemi.intensity=.57*this.exposure
    this.fill.intensity=.88*this.exposure
    if (!this.transition) {
      this.backdrop.applyTheme(sky, sky, 1)
      this.backdrop.applySplatTheme(this.track, this.track, 1)
    }
    this.backdrop.mood(this.skyTint,this.moodWeight,this.density)
    this.atmosphere.root.rotation.y=-this.turntable.record.rotation.y
    this.atmosphere.update(this.elapsed,this.visibleGrowth,audio,this.current.musicProfile?.style==='dragon',this.key.color,this.density,this.stageMode==='world')
    // The incoming shore can be drawn before the camera changes heading.
    // Freeze its final depth order only after the crossfade is complete.
    this.backdrop.update(this.elapsed, audio, this.explore.immersion, dt, settled && !this.transition)
    if (this.stageMode === 'world') this.ocean.update(this.elapsed, this.visibleGrowth, this.skyTint, this.moodWeight)
    if (this.explore.ownsCamera) {
      this.explore.update(dt, this.returnCamera, this.heroFov)
      if (!this.explore.ownsCamera) {
        this.placeCamera(this.preset)
        this.syncControls()
      }
    } else {
      this.animateCamera()
      if (this.controls.enabled) this.controls.update(dt)
    }
    this.renderer.info.reset()
    // Reuse the same GPU budget at walking scale. Snap once per dive, not every
    // frame: a breathing shadow frustum makes fine railings visibly shimmer.
    const sun = this.key.shadow
    const close = this.explore.immersion > 0.8
    const zoom = close ? 1.45 : 1
    if (sun.camera.zoom !== zoom) {
      sun.camera.zoom = zoom
      sun.camera.updateProjectionMatrix()
      sun.normalBias = close ? 0.009 : 0.014
      this.shadowsDirty = true
    }
    const shadowInterval = this.explore.ownsCamera || this.requestedPlay || this.transition ? 5 : this.showcase ? 7 : 18
    this.renderer.shadowMap.needsUpdate = this.shadowsDirty || this.shadowFrame++ % shadowInterval === 0
    this.shadowsDirty = false
    this.grade.uniforms.overview.value = 1 - smooth(0, .94, this.explore.immersion)
    this.composer.render(dt)
    this.calls = this.renderer.info.render.calls
    this.triangles = this.renderer.info.render.triangles
    this.frames++
    this.seconds += realDt
    if (this.seconds > 1.01) {
      this.fps = Math.round(this.frames / this.seconds)
      this.frames = this.seconds = 0
    }
    if (this.elapsed - this.uiTick > 0.09) {
      this.onState(this.state)
      this.uiTick = this.elapsed
    }
  }
}
