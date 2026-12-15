import { albumThumbnail } from '../engine/AlbumArtGenerator'
import type { PlayerState, RenderQuality } from '../engine/SceneApp'
import type { CameraPreset, TrackId, WorldDefinition } from '../types'
import type { ExploreSpot } from '../worlds/WorldInterface'
import { AIStudioModal, type StudioActions } from './AIStudioModal'

import type { WalkDirection } from '../engine/ExploreController'

interface Actions {
  stage(mode: PlayerState['stageMode']): void
  lockFrame(locked: boolean): void
  select(id: TrackId): void
  play(): void
  previewSeek(seconds: number): void
  cancelSeek(): void
  seek(seconds: number): void
  volume(value: number): void
  camera(preset: CameraPreset): void
  quality(mode: RenderQuality): void
  explore(enabled: boolean): void
  walk(id: number, direction?: WalkDirection): void
  waypoint(index: number): void
  reactive(value: boolean): void
  mood(value:number): void
  file(file: File): void
  record(): void
  remove(id: TrackId): Promise<void>
  studio: StudioActions
}

const icons = {
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.25"/><path d="M12 6.3a5.7 5.7 0 0 0-5.7 5.7m5.7 5.7a5.7 5.7 0 0 0 5.7-5.7"/>',
  play: '<path d="M9 5.5 19 12 9 18.5Z" fill="currentColor" stroke-linejoin="round"/>',
  pause: '<path d="M9 5.5v13m6-13v13" stroke-width="2.8"/>',
  volume: '<path d="M4 10v4h3l4 4V6l-4 4zm11-.7a4 4 0 0 1 0 5.4m2.5-8.1a7 7 0 0 1 0 10.8"/>',
  upload: '<path d="M12 15V4m-4 4 4-4 4 4M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/>',
  camera: '<rect x="4" y="7" width="16" height="12" rx="2"/><circle cx="12" cy="13" r="3"/><path d="m8 7 1.5-3h5L16 7"/>',
  wave: '<path d="M3 12h3l2.2-5.4 3.4 10.8L15 7l2 5h4"/>',
  record: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
  stop: '<circle cx="12" cy="12" r="8"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none"/>',
  studio: '<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/><path d="M18.5 4v3M17 5.5h3"/>',
  delete: '<path d="M5 7h14m-9-3h4m3 3-.8 12H7.8L7 7m3 4v5m4-5v5"/>',
} as const

function icon(name: keyof typeof icons) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'
}

function tool(name: keyof typeof icons, label: string) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'icon-button'
  button.title = label
  button.setAttribute('aria-label', label)
  button.innerHTML = icon(name)
  return button
}

function textButton(className: string, text: string, action: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = text
  button.addEventListener('click', action)
  return button
}

function clock(seconds: number) {
  const value = Math.max(0, Math.floor(seconds))
  return Math.floor(value / 60).toString().padStart(2, '0') + ':' + (value % 60).toString().padStart(2, '0')
}

const cameraNames: Record<CameraPreset, string> = {
  hero: 'Hero view', closeup: 'Close-up', top: 'Overhead', bridge: 'Diorama level',
}

export class PlayerHUD {
  private readonly chrome = document.createElement('div')
  private readonly dock = document.createElement('section')
  private readonly play = tool('play', 'Play')
  private readonly explorePlay = tool('play', '播放')
  private readonly quality: HTMLButtonElement
  private readonly stage: HTMLButtonElement
  private readonly frame: HTMLButtonElement
  private readonly thumbnail = new Image()
  private readonly enter: HTMLButtonElement
  private readonly exit: HTMLButtonElement
  private readonly exploreBar = document.createElement('section')
  private readonly waypoints = document.createElement('nav')
  private readonly scrub = document.createElement('input')
  private readonly time = document.createElement('output')
  private readonly duration = document.createElement('output')
  private readonly name = document.createElement('span')
  private readonly subtitle = document.createElement('span')
  private readonly record = tool('record', 'Record 30-second WebM')
  private readonly reactive = tool('wave', 'Audio reactivity')
  private readonly camera = tool('camera', 'Camera views')
  private readonly presets = document.createElement('div')
  private readonly shelf = document.createElement('nav')
  private readonly studioButton = tool('studio', 'AI Studio')
  private readonly studio: AIStudioModal
  private readonly options = new Map<CameraPreset, HTMLButtonElement>()
  private readonly records = new Map<TrackId, { world: WorldDefinition; card: HTMLElement; item: HTMLButtonElement }>()
  private readonly notice = document.createElement('div')
  private readonly drop = document.createElement('div')
  private readonly capture = document.createElement('div')
  private state?: PlayerState
  private idleTimer?: number
  private noticeTimer?: number
  private forced?: boolean
  private dragDepth = 0
  private scrubbing = false

  constructor(private readonly root: HTMLElement, tracks: WorldDefinition[], private readonly actions: Actions) {
    this.chrome.className = 'chrome'
    const wordmark = document.createElement('div')
    wordmark.className = 'wordmark'
    wordmark.innerHTML = icon('disc') + '<span>Vinyl Worlds <small lang="zh">音境黑胶</small></span>'
    this.stage = textButton('mode-button stage-toggle', '🌌 世界舞台', () => actions.stage(this.state?.stageMode === 'world' ? 'vinyl' : 'world'))
    const sideB = document.createElement('a')
    sideB.className = 'mode-button side-b-link'
    sideB.href = './sakura.html'
    sideB.textContent = '🌸 千本樱 · Side B'
    const topActions = document.createElement('div')
    topActions.className = 'chrome-actions'
    this.frame = textButton('mode-button frame-toggle', '🔒 定帧', () => actions.lockFrame(!this.state?.frameLocked))
    topActions.append(sideB, this.frame, this.stage)
    this.chrome.append(wordmark, topActions)

    this.dock.className = 'player-dock'
    this.dock.setAttribute('aria-label', 'Record player controls')
    const controls = document.createElement('div')
    controls.className = 'controls'
    const transport = document.createElement('div')
    transport.className = 'transport'
    this.play.classList.add('play')
    this.play.addEventListener('click', actions.play)
    const now = document.createElement('div')
    now.className = 'now-playing'
    this.name.className = 'track-name'
    this.subtitle.className = 'track-subtitle'
    now.append(this.name, this.subtitle)
    this.thumbnail.className = 'stage-cover'
    this.thumbnail.alt = ''
    transport.append(this.play, this.thumbnail, now)

    const utilities = document.createElement('div')
    utilities.className = 'utilities'
    const volume = document.createElement('label')
    volume.className = 'volume'
    volume.innerHTML = icon('volume')
    const gain = document.createElement('input')
    gain.type = 'range'
    gain.min = '0'
    gain.max = '1'
    gain.step = '0.01'
    gain.value = '0.72'
    gain.setAttribute('aria-label', 'Volume')
    gain.style.setProperty('--range-fill', '72%')
    gain.addEventListener('input', () => {
      gain.style.setProperty('--range-fill', Number(gain.value) * 100 + '%')
      actions.volume(Number(gain.value))
    })
    volume.append(gain)
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.mp3,.wav,.flac,.ogg,.m4a,audio/*'
    input.hidden = true
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (file) actions.file(file)
      input.value = ''
    })
    const upload = tool('upload', 'Open local audio')
    upload.addEventListener('click', () => input.click())
    this.camera.setAttribute('aria-expanded', 'false')
    this.camera.setAttribute('aria-controls', 'camera-presets')
    this.presets.id = 'camera-presets'
    this.presets.className = 'camera-presets'
    this.presets.hidden = true
    this.presets.setAttribute('role', 'group')
    this.presets.setAttribute('aria-label', 'Camera presets')
    for (const [id, label] of Object.entries(cameraNames) as [CameraPreset, string][]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.addEventListener('click', () => {
        this.closePresets(true)
        actions.camera(id)
      })
      this.options.set(id, button)
      this.presets.append(button)
    }
    this.camera.addEventListener('click', () => {
      const open = this.presets.hidden
      this.presets.hidden = !open
      this.camera.setAttribute('aria-expanded', String(open))
      if (open) this.options.get(this.state?.camera ?? 'hero')?.focus()
    })
    this.reactive.addEventListener('click', () => actions.reactive(!this.state?.reactive))
    this.record.classList.add('record')
    this.record.addEventListener('click', actions.record)
    const studio = this.studioButton
    studio.classList.add('studio')
    const studioLabel = document.createElement('span')
    studioLabel.textContent = 'AI Studio'
    studio.append(studioLabel)
    studio.setAttribute('aria-haspopup', 'dialog')
    studio.addEventListener('click', () => this.openStudio(true))
    utilities.append(volume, upload, input, this.camera, this.reactive, this.record, studio)
    const modes = document.createElement('div')
    modes.className = 'mode-actions'
    modes.lang = 'zh-CN'
    this.enter = textButton('mode-button explore-entry', '🧭 进入漫游', () => actions.explore(true))
    this.enter.setAttribute('aria-keyshortcuts', 'E')
    this.enter.setAttribute('aria-label', '进入漫游')
    this.enter.title = '进入漫游 (E)'
    this.quality = textButton('mode-button quality-toggle', '超清 HD', () => actions.quality(this.state?.quality === 'ultra' ? 'balanced' : 'ultra'))
    let index=0
    const mood=textButton('mode-button',moods[0][0],()=>{
      index=(index+1)%moods.length
      mood.textContent=moods[index][0]
      actions.mood(index)
    })
    mood.title='光照 · '+moods.map(item=>item[0]).join(' / ')
    modes.append(this.enter, this.quality,mood)
    const timeline = document.createElement('div')
    timeline.className = 'timeline'
    this.scrub.type = 'range'
    this.scrub.min = '0'
    this.scrub.max = '40'
    this.scrub.step = '0.01'
    this.scrub.value = '0'
    this.scrub.setAttribute('aria-label', 'Playback position')
    this.time.setAttribute('aria-live', 'off')
    this.duration.setAttribute('aria-live', 'off')
    this.scrub.addEventListener('input', () => {
      this.scrubbing = true
      const seconds = Number(this.scrub.value)
      this.paintTime(seconds, Number(this.scrub.max))
      actions.previewSeek(seconds)
    })
    this.scrub.addEventListener('change', () => {
      this.scrubbing = false
      actions.seek(Number(this.scrub.value))
    })
    this.scrub.addEventListener('pointercancel', () => {
      this.scrubbing = false
      actions.cancelSeek()
    })
    timeline.append(this.time, this.scrub, this.duration)
    controls.append(transport, modes, utilities)
    this.dock.append(timeline, controls, this.presets)
    this.shelf.className = 'shelf'
    this.shelf.setAttribute('aria-label', 'Vinyl Shelf')
    const footer = document.createElement('div')
    footer.className = 'footer'
    this.exploreBar.className = 'explore-bar'
    this.exploreBar.lang = 'zh-CN'
    this.exploreBar.hidden = true
    this.exploreBar.setAttribute('aria-label', '漫游控制')
    this.explorePlay.addEventListener('click', actions.play)
    this.explorePlay.classList.add('explore-play')
    this.waypoints.className = 'waypoints'
    this.waypoints.setAttribute('aria-label', '景点')
    this.exit = textButton('mode-button explore-exit', '返回黑胶全景', () => actions.explore(false))
    this.exit.setAttribute('aria-keyshortcuts', 'Escape')
    const hint = document.createElement('div')
    hint.className = 'explore-hint'
    hint.innerHTML = '<span>WASD 漫步 · 拖拽环顾 · 滚轮调高 · 1–4 切景 · ESC 返回全景</span><span>按住方向键移动 · 拖拽环顾 · 点按景点</span>'
    const pad = document.createElement('div')
    pad.className = 'explore-pad'
    pad.setAttribute('role', 'group')
    pad.setAttribute('aria-label', '触屏移动')
    for (const [direction, arrow, label] of [
      ['forward', '↑', '前进'], ['left', '←', '向左'], ['back', '↓', '后退'], ['right', '→', '向右'],
    ] as const) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'mode-button'
      button.dataset.direction = direction
      button.textContent = arrow
      button.setAttribute('aria-label', label)
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        button.setPointerCapture(event.pointerId)
        actions.walk(event.pointerId, direction)
      })
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        button.addEventListener(name, (event) => actions.walk(event.pointerId))
      }
      pad.append(button)
    }
    this.exploreBar.append(this.explorePlay, this.waypoints, this.exit, pad, hint)
    footer.append(this.dock, this.shelf, this.exploreBar)
    this.chrome.append(footer)
    this.notice.className = 'notice'
    this.notice.setAttribute('role', 'status')
    this.notice.hidden = true
    this.drop.className = 'drop'
    this.drop.innerHTML = icon('upload') + '<span>Drop audio to play on this record</span>'
    this.drop.hidden = true
    this.capture.className = 'capture'
    this.capture.hidden = true
    this.root.append(this.chrome, this.notice, this.drop, this.capture)
    this.studio = new AIStudioModal(this.root, actions.studio)
    this.setWorlds(tracks)
    this.attachEvents()
    this.reveal()
  }

  setWorlds(worlds: WorldDefinition[]) {
    const ids = new Set(worlds.map(({ track }) => track.id))
    for (const [id, { card }] of this.records) {
      if (!ids.has(id)) {
        if (card.contains(document.activeElement)) this.studioButton.focus()
        card.remove()
        this.records.delete(id)
      }
    }
    for (const world of worlds) {
      const existing = this.records.get(world.track.id)
      if (existing?.world === world) continue
      const record = this.shelfCard(world)
      if (existing) existing.card.replaceWith(record.card)
      else this.shelf.append(record.card)
      this.records.set(world.track.id, record)
    }
    this.shelf.classList.toggle('has-custom', worlds.some(({ blueprint }) => Boolean(blueprint)))
    if (this.state) {
      this.paintSelection(this.state)
      this.paintTrack(this.state)
    }
  }

  private shelfCard(world: WorldDefinition) {
    const { track, cover, blueprint } = world
    const card = document.createElement('div')
    card.className = blueprint ? 'shelf-card shelf-custom' : 'shelf-card'
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'shelf-item'
    item.style.setProperty('--track-accent', track.accent)
    item.title = track.title
    const art = document.createElement('span')
    art.className = 'shelf-art'
    const sleeve = new Image(47, 47)
    sleeve.alt = ''
    sleeve.src = albumThumbnail(track, cover)
    const disc = document.createElement('span')
    disc.className = 'shelf-disc'
    art.append(disc, sleeve)
    const metadata = document.createElement('span')
    metadata.className = 'shelf-meta'
    const title = document.createElement('span')
    title.className = 'shelf-title'
    if (!blueprint) title.lang = track.id === 'jiangnan' ? 'zh' : 'ja'
    title.textContent = track.title
    const roman = document.createElement('span')
    roman.className = 'shelf-roman'
    roman.textContent = track.subtitle
    metadata.append(title, roman)
    item.append(art, metadata)
    item.addEventListener('click', () => { this.actions.select(track.id); this.reveal() })
    card.append(item)
    if (blueprint) {
      const badge = document.createElement('span')
      badge.className = 'shelf-ai'
      badge.textContent = 'AI'
      const remove = tool('delete', '删除「' + track.title + '」')
      remove.classList.add('shelf-delete')
      remove.addEventListener('click', async () => {
        remove.disabled = true
        try { await this.actions.remove(track.id) }
        catch (error) {
          this.message(error instanceof Error ? error.message : '未能移除唱片。')
          remove.disabled = false
        }
      })
      card.append(badge, remove)
    }
    return { world, card, item }
  }

  openStudio(open: boolean) {
    if (open) {
      if (this.state?.exploreMode) this.actions.explore(false)
      this.closePresets()
      this.reveal()
    }
    this.studio.setOpen(open)
  }

  focusShelfTrack(id: TrackId) {
    const card = this.records.get(id)?.card
    if (card) {
      const viewport = this.shelf.getBoundingClientRect()
      const bounds = card.getBoundingClientRect()
      const change = bounds.right > viewport.right ? bounds.right - viewport.right : Math.min(0, bounds.left - viewport.left)
      this.shelf.scrollLeft += change
    }
    this.reveal()
  }

  private attachEvents() {
    this.root.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch') this.reveal()
    }, { passive: true })
    this.root.addEventListener('pointerdown', (event) => {
      this.reveal()
      if (event.target instanceof Node && !this.presets.contains(event.target) && !this.camera.contains(event.target)) this.closePresets()
    })
    this.chrome.addEventListener('focusin', () => this.reveal())
    window.addEventListener('keydown', (event) => {
      this.reveal()
      if (this.studio.open || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Escape' && !this.presets.hidden) this.closePresets(true)
      const editing = event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')
      if (!editing && !event.repeat) {
        if (this.state?.exploreMode && event.key === 'Escape') {
          event.preventDefault()
          this.actions.explore(false)
        } else if (this.state?.exploreMode && /^[1-4]$/.test(event.key)) {
          event.preventDefault()
          this.actions.waypoint(Number(event.key) - 1)
        } else if (!this.state?.exploreMode && event.code === 'KeyE') {
          event.preventDefault()
          this.actions.explore(true)
        }
      }
      const onControl = event.target instanceof Element && event.target.closest('button, input, select, textarea, [contenteditable]')
      if (event.code === 'Space' && !onControl && !event.repeat) {
        event.preventDefault()
        this.actions.play()
      }
    })
    this.root.addEventListener('dragenter', (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      this.dragDepth++
      this.drop.hidden = false
    })
    this.root.addEventListener('dragover', (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    })
    this.root.addEventListener('dragleave', () => {
      this.dragDepth = Math.max(0, this.dragDepth - 1)
      this.drop.hidden = this.dragDepth === 0
    })
    this.root.addEventListener('drop', (event) => {
      event.preventDefault()
      this.dragDepth = 0
      this.drop.hidden = true
      const file = event.dataTransfer?.files[0]
      if (file) this.actions.file(file)
    })
  }

  private closePresets(focus = false) {
    if (this.presets.hidden) return
    this.presets.hidden = true
    this.camera.setAttribute('aria-expanded', 'false')
    if (focus) this.camera.focus()
    this.reveal()
  }

  private reveal() {
    if (this.forced !== undefined) return
    this.chrome.classList.remove('is-hidden')
    window.clearTimeout(this.idleTimer)
    if (!this.exploreBar.hidden) return
    this.idleTimer = window.setTimeout(() => {
      if (this.studio.open || !this.presets.hidden || this.chrome.querySelector(':focus-visible') || this.dock.matches(':hover') || this.shelf.matches(':hover')) {
        this.reveal()
        return
      }
      this.chrome.classList.add('is-hidden')
    }, 5000)
  }

  setVisible(visible: boolean) {
    this.forced = visible
    window.clearTimeout(this.idleTimer)
    this.chrome.classList.toggle('is-hidden', !visible)
    this.root.classList.toggle('hud-suppressed', !visible)
    this.chrome.inert = !visible
  }

  private paintTime(current: number, total: number) {
    this.time.value = clock(current)
    this.duration.value = clock(total)
    this.scrub.setAttribute('aria-valuetext', clock(current) + ' of ' + clock(total))
    this.scrub.style.setProperty('--range-fill', (total > 0 ? 100 * current / total : 0) + '%')
  }

  private paintTrack(state: PlayerState) {
    const track = this.records.get(state.track)?.world.track
    if (!track) return
    this.thumbnail.src = albumThumbnail(track, this.records.get(state.track)?.world.cover)
    this.name.textContent = state.localName ?? track.title
    this.name.title = state.localName ?? track.title
    this.subtitle.textContent = track.subtitle
    this.root.style.setProperty('--accent', track.accent)
  }

  private paintSelection(state: PlayerState) {
    for (const [id, { item }] of this.records) {
      item.setAttribute('aria-current', id === state.track ? 'true' : 'false')
      item.classList.toggle('pending', state.pendingTrack === id && state.track !== id)
    }
  }

  private paintWaypoints(spots: readonly ExploreSpot[]) {
    this.waypoints.replaceChildren(...spots.map(({ label }, index) => {
      const key = String(index + 1)
      const button = textButton('waypoint', '', () => this.actions.waypoint(index))
      const shortcut = document.createElement('kbd')
      shortcut.textContent = key
      shortcut.setAttribute('aria-hidden', 'true')
      const title = document.createElement('span')
      title.textContent = label
      button.setAttribute('aria-keyshortcuts', key)
      button.append(shortcut, title)
      return button
    }))
  }

  update(state: PlayerState) {
    if (this.state?.frameLocked !== state.frameLocked) {
      this.frame.textContent = state.frameLocked ? '🔒 定帧' : '🔓 自由'
      this.frame.title = state.frameLocked ? '解锁拖拽环绕与滚轮缩放' : '恢复定帧精雕视角'
      this.frame.setAttribute('aria-pressed', String(state.frameLocked))
    }
    if (this.state?.stageMode !== state.stageMode) {
      const world = state.stageMode === 'world'
      this.frame.hidden = !world
      this.thumbnail.hidden = !world
      this.stage.textContent = world ? '🌌 世界舞台' : '💿 黑胶唱机'
      this.stage.title = world ? '切换到黑胶唱机' : '切换到世界舞台'
      this.stage.setAttribute('aria-label', this.stage.title)
      this.exit.textContent = world ? '返回世界全景' : '返回黑胶全景'
    }
    if (!this.state || this.state.track !== state.track || this.state.localName !== state.localName) this.paintTrack(state)
    if (this.state?.playing !== state.playing) {
      const label = state.playing ? 'Pause' : 'Play'
      this.play.setAttribute('aria-label', label)
      this.play.title = label
      this.play.innerHTML = icon(state.playing ? 'pause' : 'play')
      const exploreLabel = state.playing ? '暂停' : '播放'
      this.explorePlay.setAttribute('aria-label', exploreLabel)
      this.explorePlay.title = exploreLabel
      this.explorePlay.innerHTML = this.play.innerHTML
    }
    if (this.state?.quality !== state.quality) {
      const ultra = state.quality === 'ultra'
      this.quality.textContent = ultra ? '超清 HD' : '流畅'
      this.quality.title = ultra ? '切换到流畅画质' : '切换到超清 HD'
      this.quality.setAttribute('aria-label', (ultra ? '超清 HD' : '流畅') + '，' + this.quality.title)
    }
    if (this.state?.exploreMode !== state.exploreMode) {
      const transferFocus = state.exploreMode ? this.dock.contains(document.activeElement) || this.shelf.contains(document.activeElement)
        : this.exploreBar.contains(document.activeElement)
      this.closePresets()
      this.dock.hidden = this.shelf.hidden = state.exploreMode
      this.exploreBar.hidden = !state.exploreMode
      this.chrome.classList.toggle('is-exploring', state.exploreMode)
      if (transferFocus) (state.exploreMode ? this.exit : this.enter).focus()
      this.reveal()
    }
    const newSpots = this.state?.exploreSpots !== state.exploreSpots
    if (newSpots) this.paintWaypoints(state.exploreSpots)
    if (newSpots || this.state?.exploreSpot !== state.exploreSpot) {
      Array.from(this.waypoints.children, (button, i) => button.setAttribute('aria-current', String(i === state.exploreSpot)))
    }
    if (this.state?.reactive !== state.reactive) this.reactive.setAttribute('aria-pressed', String(state.reactive))
    if (this.state?.track !== state.track || this.state?.pendingTrack !== state.pendingTrack) {
      this.paintSelection(state)
    }
    if (this.state?.camera !== state.camera) {
      for (const [id, button] of this.options) button.setAttribute('aria-pressed', String(id === state.camera))
    }
    if (this.state?.recording !== state.recording) {
      const label = state.recording ? 'Stop recording' : 'Record 30-second WebM'
      this.record.setAttribute('aria-pressed', String(state.recording))
      this.record.setAttribute('aria-label', label)
      this.record.title = label
      this.record.innerHTML = icon(state.recording ? 'stop' : 'record')
    }
    this.capture.hidden = !state.recording
    if (state.recording) this.capture.textContent = 'Recording ' + clock(Math.ceil(state.remaining))
    if (!this.scrubbing) {
      this.scrub.max = String(state.duration)
      this.scrub.value = String(state.position)
      this.paintTime(state.position, state.duration)
    }
    this.state = state
  }

  message(text: string) {
    this.notice.hidden = false
    this.notice.textContent = text
    window.clearTimeout(this.noticeTimer)
    this.noticeTimer = window.setTimeout(() => { this.notice.hidden = true }, 4100)
  }
}
import { moods } from '../engine/AtmosphereFX'
