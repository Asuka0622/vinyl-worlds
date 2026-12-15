import { SceneApp, type RenderQuality } from './engine/SceneApp'
import type { CameraPreset, StageMode } from './types'
import { PlayerHUD } from './ui/PlayerHUD'
import { deleteSavedWorld, getSavedWorlds } from './ui/studioApi'
import { forgetWorld, getWorld, listWorlds, registerWorld } from './worlds/registry'
import './ui/styles.css'

declare global {
  interface Window {
    __VINYL_DEBUG__?: {
      selectTrack(id: string, options?: { instant?: boolean; progress?: number }): boolean
      setGrowth(progress: number): void
      setRotationDeg(degrees: number): void
      setPlaying(playing: boolean): void
      setHudVisible(visible: boolean): void
      setCameraPreset(preset: CameraPreset): void
      setStageMode(mode: StageMode): void
      setFrameLocked(locked: boolean): void
      setExploreMode(enabled: boolean, spotIndex?: number): void
      setQuality(mode: RenderQuality): void
      getRenderInfo(): ReturnType<SceneApp['getRenderInfo']>
      openStudio(open: boolean): void
      listTracks(): { id: string; title: string; artist: string; source: 'builtin' | 'ai-blueprint' | 'ai-workshop' }[]
      getState(): ReturnType<SceneApp['getState']>
    }
  }
}

const root = document.querySelector<HTMLElement>('#app')!
try {
  const app = new SceneApp(root)
  const hud: PlayerHUD = new PlayerHUD(root, listWorlds(), {
    select: (id) => { app.selectTrack(id) },
    play: () => app.setPlaying(!app.state.playing),
    previewSeek: (seconds) => app.previewSeek(seconds),
    cancelSeek: () => app.cancelSeek(),
    seek: (seconds) => app.seek(seconds),
    volume: (value) => app.setVolume(value),
    camera: (preset) => app.setCameraPreset(preset),
    stage: mode => app.setStageMode(mode),
    lockFrame: locked => app.setFrameLocked(locked),
    quality: (mode) => app.setQuality(mode),
    explore: (enabled) => app.setExploreMode(enabled),
    walk: (id, direction) => app.setTouchDirection(id, direction),
    waypoint: (index) => app.goToExploreSpot(index),
    reactive: (enabled) => app.setReactive(enabled),
    mood: value => { app.mood=value },
    file: (file) => { void app.loadAudio(file) },
    record: () => app.toggleRecording(),
    remove: async (id) => {
      if (!getWorld(id)?.blueprint) return
      await deleteSavedWorld(id)
      forgetWorld(id)
      app.removeTrack(id)
      hud.setWorlds(listWorlds())
    },
    studio: {
      current: () => ({ world: getWorld(app.state.track), audioName: app.state.localName }),
      analyze: (file) => app.audio.inspectFile(file),
      activateAudio: () => { void app.audio.activate().catch(() => {}) },
      created: (world, audio) => {
        registerWorld(world)
        if (audio) {
          void app.audio.bindAudio(world.id, audio.file, audio.buffer).catch(() => {
            hud.message('本机存储空间不可用，音频可在本次会话播放。')
          })
        }
        hud.setWorlds(listWorlds())
        app.selectTrack(world.id)
        if (audio && !app.state.playing) app.setPlaying(true)
        hud.focusShelfTrack(world.id)
      },
      notify: (message) => hud.message(message),
    },
  })
  app.onState = (state) => hud.update(state)
  app.onNotice = (text) => hud.message(text)
  hud.update(app.state)
  void Promise.allSettled([getSavedWorlds(), app.audio.restoreAudio()]).then(([saved]) => {
    if (saved.status === 'fulfilled') {
      for (const blueprint of saved.value.worlds) {
        if (!getWorld(blueprint.id)) registerWorld(blueprint)
      }
      hud.setWorlds(listWorlds())
    }
  })

  window.__VINYL_DEBUG__ = {
    selectTrack: (id, options) => app.selectTrack(id, options),
    setGrowth: (progress) => app.setGrowth(progress),
    setRotationDeg: (degrees) => app.setRotationDeg(degrees),
    setPlaying: (playing) => app.setPlaying(playing),
    setHudVisible: (visible) => hud.setVisible(visible),
    setCameraPreset: (preset) => app.setCameraPreset(preset),
    setStageMode: mode => app.setStageMode(mode),
    setFrameLocked: locked => app.setFrameLocked(locked),
    setExploreMode: (enabled, spotIndex) => app.setExploreMode(enabled, spotIndex),
    setQuality: (mode) => app.setQuality(mode),
    getRenderInfo: () => app.getRenderInfo(),
    openStudio: (open) => hud.openStudio(open),
    listTracks: () => listWorlds().map(({ track: { id, title, artist }, blueprint }) => ({
      id, title, artist, source: blueprint?.version === 2 ? blueprint.track.source : blueprint ? 'ai-blueprint' : 'builtin',
    })),
    getState: () => app.getState(),
  }
} catch (error) {
  const message = document.createElement('p')
  message.className = 'startup-error'
  message.setAttribute('role', 'alert')
  message.textContent = error instanceof Error ? error.message : 'The vinyl player could not start.'
  root.replaceChildren(message)
  console.error(error)
}
