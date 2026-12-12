import type { BuiltinTrackId, TrackId, WorldBlueprint, WorldDefinition } from '../types'
import { BlueprintWorld } from './BlueprintWorld'
import { CustomModuleWorld, prefetchWorkshop } from './CustomModuleWorld'
import { JiangnanWorld } from './JiangnanWorld'
import { SakuraWorld } from './SakuraWorld'
import { SeaTrainWorld } from './SeaTrainWorld'
import { DragonPalaceWorld } from './DragonPalaceWorld'
import type { WorldPlugin } from './WorldInterface'

export const WORLDS: Record<BuiltinTrackId, WorldDefinition> = {
  sakura: {
    track: {
      id: 'sakura', title: '千本桜', subtitle: 'Senbonzakura',
      roman: 'SENBONZAKURA', artist: 'Lizz Robinett', duration: 40, accent: '#e9b9c4',
    },
    turntable: {
      body: '#2a0c12', shoulder: '#341017', trim: '#c7975b', metal: '#af844d',
      arm: '#d5a568', label: '#e4acb9', ornament: '#f5b9cb', glazeTint: '#d3a1a7',
      roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.16, environment: 0.65, woodGrain: 1,
      bodyMetalness: 0.13, trimMetalness: 0.64,
    },
    sky: {
      zenith: '#162043', middle: '#3b3557', horizon: '#c78283', mountain: '#374564',
      lake: '#283348', moon: '#ffe0be', key: '#f9d1be', fill: '#8caff4',
      mist: 0.26, stars: 0.16, branches: 1, moonSize: 0.011,
    },
  },
  jiangnan: {
    track: {
      id: 'jiangnan', title: '青花瓷', subtitle: 'Misty Jiangnan',
      roman: 'MISTY JIANGNAN', artist: '烟雨江南', duration: 48, accent: '#a8c8e7',
    },
    turntable: {
      body: '#e8eef3', shoulder: '#d4e0e8', trim: '#285290', metal: '#426993',
      arm: '#7fb0a0', label: '#d5e9ea', ornament: '#d5dce0', glazeTint: '#deebf4',
      roughness: 0.37, clearcoat: 0.55, clearcoatRoughness: 0.25, environment: 0.30, woodGrain: 0,
      bodyMetalness: 0.015, trimMetalness: 0.06,
    },
    sky: {
      zenith: '#111c32', middle: '#2b4b57', horizon: '#91b0aa', mountain: '#3a5d62',
      lake: '#263d4a', moon: '#d1e7da', key: '#d6e4db', fill: '#8ba5d9',
      mist: 0.88, stars: 0.01, branches: 0.12, moonSize: 0.009,
    },
  },
  'sea-train': {
    track: {
      id: 'sea-train', title: '海原電鉄', subtitle: 'Sea Train',
      roman: 'SEA TRAIN', artist: '千と千尋', duration: 48, accent: '#efc48d',
    },
    turntable: {
      body: '#17464e', shoulder: '#245765', trim: '#ca985d', metal: '#a97949',
      arm: '#c6a16f', label: '#e6b46a', ornament: '#78b2a7', glazeTint: '#9eb6b2',
      roughness: 0.32, clearcoat: 0.75, clearcoatRoughness: 0.22, environment: 0.40, woodGrain: 0.22,
      bodyMetalness: 0.19, trimMetalness: 0.71,
    },
    sky: {
      zenith: '#151e45', middle: '#62405b', horizon: '#fcb77f', mountain: '#634962',
      lake: '#374b65', moon: '#ffe3bb', key: '#ffe0b0', fill: '#8baae5',
      mist: 0.41, stars: 1, branches: 0, moonSize: 0.008,
    },
  },
  'dragon-palace': {
    track:{id:'dragon-palace',title:'東海龍宮',subtitle:'Dragon Palace',roman:'DRAGON PALACE',artist:'Journey to the West',duration:48,accent:'#4fe0f0'},
    turntable:{body:'#071731',shoulder:'#075060',trim:'#f6bd55',metal:'#bb873a',arm:'#d3a34e',label:'#57e9ec',ornament:'#ff776d',glazeTint:'#44cbd7',roughness:.22,clearcoat:.91,clearcoatRoughness:.14,environment:.56,woodGrain:0,bodyMetalness:.35,trimMetalness:.77},
    sky:{zenith:'#061631',middle:'#005578',horizon:'#16829a',mountain:'#103650',lake:'#082740',moon:'#74eceb',key:'#9ffaff',fill:'#5688ef',mist:.68,stars:.43,branches:0,moonSize:.009,ocean:1},
    musicProfile:{style:'dragon'},
  },
}

const factories: Record<BuiltinTrackId, () => WorldPlugin> = {
  'dragon-palace':()=>new DragonPalaceWorld(),
  sakura: () => new SakuraWorld(),
  jiangnan: () => new JiangnanWorld(),
  'sea-train': () => new SeaTrainWorld(),
}

const catalog = new Map<TrackId, WorldDefinition>(Object.values(WORLDS).map((entry) => [entry.track.id, entry]))

export function getWorld(id: TrackId) {
  return catalog.get(id)
}

export function listWorlds() {
  return [...catalog.values()]
}

export function registerWorld(blueprint: WorldBlueprint) {
  if (Object.hasOwn(WORLDS, blueprint.id)) return
  const { id, name, palette } = blueprint
  const definition: WorldDefinition = blueprint.version === 2 ? {
    track: blueprint.track, turntable: blueprint.turntable, sky: blueprint.sky,
    cover: blueprint.cover, musicProfile: blueprint.musicProfile, blueprint,
  } : {
    track: { id, title: name, subtitle: 'Blueprint', roman: name.toUpperCase(), artist: 'Vinyl Worlds', duration: 44, accent: palette.accent },
    turntable: { ...WORLDS.sakura.turntable, trim: palette.rim, label: palette.accent, ornament: palette.accent },
    sky: { ...WORLDS.sakura.sky, lake: palette.water, branches: 0 },
    cover: { style: 'moon-branch', bgTop: '#122438', bgBottom: palette.ground, accent: palette.accent, moon: '#ffe0be', text: '#f3e8d4', sealText: '景' },
    musicProfile: { style: 'nocturne' },
    blueprint,
  }
  catalog.set(id, definition)
  return definition
}

export function forgetWorld(id: TrackId) {
  if (catalog.get(id)?.blueprint) catalog.delete(id)
}

export function prewarmWorld({ blueprint }: WorldDefinition) {
  if (blueprint?.version === 2 && blueprint.track.customModuleUrl) prefetchWorkshop(blueprint)
}

export function createWorld(world: WorldDefinition, onFallback: () => void): WorldPlugin {
  const { blueprint } = world
  if (!blueprint) return factories[world.track.id as BuiltinTrackId]()
  if (blueprint.version === 2 && blueprint.track.customModuleUrl) return new CustomModuleWorld(blueprint, onFallback)
  return new BlueprintWorld(blueprint)
}
