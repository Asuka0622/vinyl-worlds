export type BuiltinTrackId = 'sakura' | 'jiangnan' | 'sea-train' | 'dragon-palace'
export type TrackId = string
export type StageMode = 'world' | 'vinyl'
export type CameraPreset = 'hero' | 'closeup' | 'top' | 'bridge'

export interface AudioFeatures {
  bass: number
  mid: number
  treble: number
  energy: number
  beat: number
}

export const SILENCE: AudioFeatures = { bass: 0, mid: 0, treble: 0, energy: 0, beat: 0 }

export interface TurntableTheme {
  body: string
  shoulder: string
  trim: string
  metal: string
  arm: string
  label: string
  ornament: string
  glazeTint: string
  roughness: number
  clearcoat: number
  clearcoatRoughness: number
  environment: number
  woodGrain: number
  bodyMetalness: number
  trimMetalness: number
}

export interface SkyTheme {
  zenith: string
  middle: string
  horizon: string
  mountain: string
  lake: string
  moon: string
  key: string
  fill: string
  mist: number
  stars: number
  branches: number
  moonSize: number
  aurora?: number
  neon?: number
  ocean?: number
}

export interface TrackItem {
  id: TrackId
  title: string
  subtitle: string
  roman: string
  artist: string
  duration: number
  accent: string
}

export interface WorldDefinition {
  track: TrackItem
  turntable: TurntableTheme
  sky: SkyTheme
  cover?: CoverArt
  musicProfile?: MusicProfile
  blueprint?: WorldBlueprint
}

export type BlueprintObjectKind =
  | 'concert-stage' | 'coral-reef' | 'voxel-pagoda' | 'lotus-cluster'
  | 'pavilion' | 'hui-pavilion' | 'bathhouse' | 'bridge' | 'lantern' | 'wagasa'
  | 'sakura-tree' | 'willow-tree' | 'pine-tree' | 'torii' | 'basin' | 'rock'
  | 'obsidian-spire' | 'brazier' | 'neon-tower' | 'lighthouse' | 'clocktower' | 'crystal-monolith' | 'cabin'

export interface CoverArt {
  style: 'moon-branch' | 'ink-town' | 'sea-train' | 'star-clock' | 'lantern-night' | 'snow-cabin' | 'inferno' | 'cyber-city' | 'lighthouse'
  bgTop: string
  bgBottom: string
  accent: string
  moon: string
  text: string
  sealText: string
  imageUrl?: string
}

export interface MusicProfile {
  style: 'sakura' | 'jiangnan' | 'seatrain' | 'nocturne' | 'starlight' | 'dragon'
  tempo?: number
}

export interface StudioAudioFeatures {
  bpm?: number
  energy: number
  brightness: number
  warmth: number
}

export type GeneratedTrack = TrackItem & {
  source: 'ai-blueprint' | 'ai-workshop'
  prompt?: string
  lyrics?: string
  customModuleUrl?: string
}

type ObjectPlacement<Kind> = {
  kind: Kind
  position: [x: number, z: number]
  rotation?: number
  scale?: number
  emergeAt?: number
}

interface BlueprintBase {
  id: string
  name: string
  seed: number
}

type BasePalette = Record<'ground' | 'rim' | 'water' | 'accent', string>
type BaseTerrain = { radius: number; stream?: { width: number; bend: number } }

export interface BlueprintV1 extends BlueprintBase {
  version: 1
  palette: BasePalette
  terrain: BaseTerrain
  objects: ObjectPlacement<'pavilion' | 'bridge' | 'lantern' | 'tree' | 'rock'>[]
}

export interface BlueprintV2 extends BlueprintBase {
  version: 2
  track: GeneratedTrack
  cover: CoverArt
  turntable: TurntableTheme
  sky: SkyTheme
  terrain: BaseTerrain & { mode: 'island' | 'mirror-sea' | 'snow-island' | 'courtyard' | 'volcanic' }
  palette: BasePalette & Record<'foliage' | 'roof' | 'glow', string>
  objects: ObjectPlacement<BlueprintObjectKind>[]
  atmosphere: {
    weather: 'petals' | 'rain' | 'snow' | 'fireflies' | 'lanterns' | 'embers' | 'none'
    weatherColor: string
    orbiters: 'cranes' | 'boat' | 'sea-train' | 'sky-lanterns' | 'none'
  }
  musicProfile: MusicProfile
}

export type WorldBlueprint = BlueprintV1 | BlueprintV2
