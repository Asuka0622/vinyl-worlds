export const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/
export const builtinIds = new Set(['sakura', 'jiangnan', 'sea-train', 'dragon-palace'])
export const moduleUrl = (id) => '/api/custom-modules/' + id + '.mjs'
export const isRecord = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value))
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
export const httpError = (status, message) => Object.assign(new Error(message), { status })

export function cleanText(value, max, fallback = '') {
  return (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim().slice(0, max).replace(/[\ud800-\udbff]$/, '') : '') || fallback
}

const coverStyles = ['moon-branch', 'ink-town', 'sea-train', 'star-clock', 'lantern-night', 'snow-cabin', 'inferno', 'cyber-city', 'lighthouse']
const terrainModes = ['island', 'mirror-sea', 'snow-island', 'courtyard', 'volcanic']
const objectKinds = [
  'pavilion', 'hui-pavilion', 'bathhouse', 'bridge', 'lantern', 'wagasa',
  'sakura-tree', 'willow-tree', 'pine-tree', 'torii', 'basin', 'rock',
  'obsidian-spire', 'brazier', 'neon-tower', 'lighthouse', 'clocktower', 'crystal-monolith', 'cabin',
  'voxel-pagoda', 'concert-stage', 'lotus-cluster', 'coral-reef',
]
const legacyKinds = ['pavilion', 'bridge', 'lantern', 'tree', 'rock']
const weathers = ['petals', 'rain', 'snow', 'fireflies', 'lanterns', 'embers', 'none']
const orbiters = ['cranes', 'boat', 'sea-train', 'sky-lanterns', 'none']
const musicStyles = ['sakura', 'jiangnan', 'seatrain', 'nocturne', 'starlight', 'dragon']

const paletteColors = ['ground', 'rim', 'water', 'accent']
const coverColors = ['bgTop', 'bgBottom', 'accent', 'moon', 'text']
const turntableColors = ['body', 'shoulder', 'trim', 'metal', 'arm', 'label', 'ornament', 'glazeTint']
const turntableNumbers = ['roughness', 'clearcoat', 'clearcoatRoughness', 'environment', 'woodGrain', 'bodyMetalness', 'trimMetalness']
const skyColors = ['zenith', 'middle', 'horizon', 'mountain', 'lake', 'moon', 'key', 'fill']
const skyNumbers = ['mist', 'stars', 'branches']
const skyEffects = ['aurora', 'neon', 'ocean']
const hex = /^#[\da-f]{6}$/i

export const directorSchema = [
  'WorldBlueprint v2 is exactly this JSON structure. Colors are #rrggbb.',
  'version: 2, id: lowercase slug, name: string, seed: integer',
  "track: { id, title, subtitle, roman, artist, duration: 12..180 seconds, accent: hex, source: 'ai-blueprint' | 'ai-workshop', prompt?: string, lyrics?: string, customModuleUrl?: string }. The server owns the id, user song metadata, source and module URL.",
  'cover: { style: ' + coverStyles.join(' | ') + ', ' + coverColors.join(', ') + ': hex, sealText: a short stamp }',
  'turntable: { ' + turntableColors.join(', ') + ': hex, ' + turntableNumbers.join(', ') + ': 0..1 }',
  'sky: { ' + skyColors.join(', ') + ': hex, ' + skyNumbers.join(', ') + ': 0..1, moonSize: 0.003..0.055, aurora?: 0..1, neon?: 0..1, ocean?: 0..1 }',
  'terrain: { mode: ' + terrainModes.join(' | ') + ', radius: 0.52..1.25, stream?: { width: 0.06..0.26, bend: -0.42..0.42 } }',
  'palette: { ' + [...paletteColors, 'foliage', 'roof', 'glow'].join(', ') + ': hex }',
  'objects: up to 80 { kind: ' + objectKinds.join(' | ') + ', position: [x,z], rotation?: radians, scale?: 0.12..1.8, emergeAt?: 0.32..0.86 }',
  'atmosphere: { weather: ' + weathers.join(' | ') + ', weatherColor: hex, orbiters: ' + orbiters.join(' | ') + ' }',
  'musicProfile: { style: ' + musicStyles.join(' | ') + ', tempo?: 48..190 BPM }',
].join('\n')

export function sanitizeBlueprint(input, id, fallback, track) {
  const repair = Boolean(fallback)
  const reject = (path) => { throw httpError(422, 'Invalid blueprint field: ' + path + '.') }
  function value(valid, actual, backup, path) {
    if (valid) return actual
    if (repair) return backup
    return reject(path)
  }
  const object = (actual, path) => value(isRecord(actual), actual, {}, path)
  const number = (actual, backup, path, min, max) => {
    if (repair && Number.isFinite(actual)) return clamp(actual, min, max)
    return value(Number.isFinite(actual) && actual >= min && actual <= max, actual, backup, path)
  }
  const choice = (actual, backup, options, path) => value(options.includes(actual), actual, backup, path)
  const color = (actual, backup, path) => value(typeof actual === 'string' && hex.test(actual), actual, backup, path)
  const string = (actual, backup, path, max) => {
    const cleaned = cleanText(actual, max)
    return value(Boolean(cleaned) && (repair || actual.length <= max), cleaned, backup, path)
  }
  const colors = (actual, backup, names, path) => Object.fromEntries(names.map((key) =>
    [key, color(actual[key], backup?.[key], path + '.' + key)]))
  const numbers = (actual, backup, names, path) => Object.fromEntries(names.map((key) =>
    [key, number(actual[key], backup?.[key], path + '.' + key, 0, 1)]))

  const raw = object(input, 'world')
  const version = repair ? 2 : choice(raw.version, undefined, [1, 2], 'version')
  if (!repair && raw.id !== id) reject('id')
  const palette = object(raw.palette, 'palette')
  const terrain = object(raw.terrain, 'terrain')
  const radius = number(terrain.radius, fallback?.terrain.radius, 'terrain.radius', 0.52, 1.25)
  const streamInput = terrain.stream === undefined && (terrain.mode === undefined || terrain.mode === fallback?.terrain.mode)
    ? fallback?.terrain.stream : terrain.stream
  let stream
  if (streamInput !== undefined && (streamInput !== null || !repair)) {
    const river = object(streamInput, 'terrain.stream')
    stream = {
      width: number(river.width, fallback?.terrain.stream?.width ?? 0.16, 'terrain.stream.width', 0.06, 0.26),
      bend: number(river.bend, fallback?.terrain.stream?.bend ?? 0, 'terrain.stream.bend', -0.42, 0.42),
    }
  }
  const placements = value(Array.isArray(raw.objects) && (repair || raw.objects.length <= 80),
    raw.objects, fallback?.objects ?? [], 'objects')
  const objects = []
  for (const [i, item] of placements.slice(0, 80).entries()) {
    const path = 'objects[' + i + ']'
    const kind = repair && item?.kind === 'tree' ? 'sakura-tree' : item?.kind
    if (!(version === 1 ? legacyKinds : objectKinds).includes(kind) ||
        !Array.isArray(item?.position) || item.position.length !== 2 || !item.position.every(Number.isFinite)) {
      if (repair) continue
      reject(path)
    }
    let [x, z] = item.position
    const distance = Math.hypot(x, z)
    if (distance > radius) {
      if (!repair) reject(path + '.position')
      x *= radius * 0.94 / distance
      z *= radius * 0.94 / distance
    }
    const prop = { kind, position: [x, z] }
    for (const [key, initial, min, max] of [
      ['rotation', 0, -2 * Math.PI, 2 * Math.PI], ['scale', 1, 0.12, 1.8], ['emergeAt', 0.48, 0.32, 0.86],
    ]) {
      if (item[key] !== undefined) prop[key] = number(item[key], initial, path + '.' + key, min, max)
    }
    objects.push(prop)
  }
  const seed = value(Number.isSafeInteger(raw.seed), raw.seed, fallback?.seed, 'seed')
  const base = {
    version, id, name: string(raw.name, fallback?.name, 'name', 100), seed,
    terrain: { radius, ...(stream && { stream }) },
    palette: colors(palette, fallback?.palette, version === 1 ? paletteColors : [...paletteColors, 'foliage', 'roof', 'glow'], 'palette'),
    objects,
  }
  if (version === 1) return base
  if (repair && !objects.length && (placements.length || !Array.isArray(raw.objects))) {
    base.objects = fallback.objects.filter(({ position }) => Math.hypot(...position) <= radius)
  }
  const song = object(raw.track, 'track')
  if (!repair && song.id !== id) reject('track.id')
  const source = track?.source ?? choice(song.source, undefined, ['ai-blueprint', 'ai-workshop'], 'track.source')
  if (!repair && song.customModuleUrl !== undefined &&
      (source !== 'ai-workshop' || song.customModuleUrl !== moduleUrl(id))) reject('track.customModuleUrl')
  const metadata = {
    id,
    title: track?.title ?? string(song.title, fallback?.track.title, 'track.title', 100),
    subtitle: string(song.subtitle, fallback?.track.subtitle, 'track.subtitle', 100),
    roman: string(song.roman, fallback?.track.roman, 'track.roman', 100),
    artist: track?.artist ?? string(song.artist, fallback?.track.artist, 'track.artist', 100),
    duration: number(song.duration, fallback?.track.duration, 'track.duration', 12, 180),
    accent: color(song.accent, fallback?.track.accent, 'track.accent'),
    source,
  }
  for (const [key, max] of [['prompt', 2400], ['lyrics', 12000]]) {
    const notes = track ? track[key] : song[key]
    if (!repair && notes !== undefined && (typeof notes !== 'string' || notes.length > max)) reject('track.' + key)
    if (cleanText(notes, max)) metadata[key] = cleanText(notes, max)
  }
  if (source === 'ai-workshop' && (repair || song.customModuleUrl)) metadata.customModuleUrl = moduleUrl(id)

  const cover = object(raw.cover, 'cover')
  const finish = object(raw.turntable, 'turntable')
  const sky = object(raw.sky, 'sky')
  const atmosphere = object(raw.atmosphere, 'atmosphere')
  const music = object(raw.musicProfile, 'musicProfile')
  const mode = choice(terrain.mode, fallback?.terrain.mode, terrainModes, 'terrain.mode')
  return {
    ...base,
    track: metadata,
    cover: {
      style: choice(cover.style, fallback?.cover.style, coverStyles, 'cover.style'),
      ...colors(cover, fallback?.cover, coverColors, 'cover'),
      sealText: string(cover.sealText, fallback?.cover.sealText, 'cover.sealText', 8),
      ...(typeof (cover.imageUrl ?? fallback?.cover?.imageUrl) === 'string' &&
          /^\/api\/covers\/[a-z0-9-]+\.jpg$/i.test(cover.imageUrl ?? fallback?.cover?.imageUrl)
        ? { imageUrl: cover.imageUrl ?? fallback?.cover?.imageUrl } : {}),
    },
    turntable: {
      ...colors(finish, fallback?.turntable, turntableColors, 'turntable'),
      ...numbers(finish, fallback?.turntable, turntableNumbers, 'turntable'),
    },
    sky: {
      ...colors(sky, fallback?.sky, skyColors, 'sky'),
      ...numbers(sky, fallback?.sky, skyNumbers, 'sky'),
      moonSize: number(sky.moonSize, fallback?.sky.moonSize, 'sky.moonSize', 0.003, 0.055),
      ...numbers(sky, fallback?.sky, skyEffects.filter((key) => sky[key] !== undefined || fallback?.sky[key] !== undefined), 'sky'),
    },
    terrain: { ...base.terrain, mode },
    atmosphere: {
      weather: choice(atmosphere.weather, fallback?.atmosphere.weather, weathers, 'atmosphere.weather'),
      weatherColor: color(atmosphere.weatherColor, fallback?.atmosphere.weatherColor, 'atmosphere.weatherColor'),
      orbiters: choice(atmosphere.orbiters, fallback?.atmosphere.orbiters, orbiters, 'atmosphere.orbiters'),
    },
    musicProfile: {
      style: choice(music.style, fallback?.musicProfile.style, musicStyles, 'musicProfile.style'),
      ...((music.tempo !== undefined || fallback?.musicProfile.tempo !== undefined) && {
        tempo: number(music.tempo, fallback?.musicProfile.tempo, 'musicProfile.tempo', 48, 190),
      }),
    },
  }
}
