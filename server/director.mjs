import { createHash } from 'node:crypto'
import { clamp, cleanText, isRecord, moduleUrl } from './blueprints.mjs'

const finishes = {
  lacquer: ['#32141d', '#482132', '#d0a165', '#ac8357', '#ddb884', '#df9eab', '#ecb8c4', '#b56d86', .24, .86, .16, .63, .9, .13, .64],
  porcelain: ['#dee7e9', '#bbcfd9', '#315784', '#40688c', '#89b8af', '#c5dedc', '#ddedf1', '#cedbe6', .29, .7, .18, .46, 0, .035, .22],
  brass: ['#5a3629', '#7a5033', '#dba961', '#a9784d', '#e0b578', '#efc384', '#ffd7a1', '#c6a685', .33, .63, .23, .64, .22, .43, .81],
  obsidian: ['#141925', '#273142', '#58688b', '#7489a8', '#aec7da', '#a0aec9', '#87a7dd', '#a1a5ce', .26, .83, .17, .62, 0, .27, .68],
  magma: ['#1a1114', '#2d181a', '#e86f34', '#b84f26', '#df8d52', '#e06b3b', '#ff8b42', '#c8502c', .28, .82, .16, .58, .35, .36, .82],
}

const finishKeys = ['body', 'shoulder', 'trim', 'metal', 'arm', 'label', 'ornament', 'glazeTint',
  'roughness', 'clearcoat', 'clearcoatRoughness', 'environment', 'woodGrain', 'bodyMetalness', 'trimMetalness']
const skyKeys = ['zenith', 'middle', 'horizon', 'mountain', 'lake', 'moon', 'key', 'fill',
  'mist', 'stars', 'branches', 'moonSize', 'aurora', 'neon', 'ocean']
const paletteKeys = ['ground', 'rim', 'water', 'accent', 'foliage', 'roof', 'glow']
const fields = (keys, values) => Object.fromEntries(keys.map((key, i) => [key, values[i]]))

const scenes = {
  blossom: {
    words: /桜|樱|櫻|花吹雪|sakura|cherry blossom|花びら|紫藤|wisteria|petals?|花/gi,
    subtitle: 'Blossom Reverie', style: 'moon-branch', seal: '桜', finish: 'lacquer',
    palette: ['#415951', '#333e43', '#438c97', '#e2aabc', '#e6a4c7', '#394c76', '#ffc07c'],
    sky: ['#161d42', '#513c63', '#d18592', '#444e6e', '#293a57', '#ffdfb3', '#ffcdbe', '#99bbfa', .30, .34, .72, .015, 0, 0, .06],
    terrain: ['island', .16, .14], ambience: ['petals', 'cranes'], music: ['sakura', 96],
    layout: [['pavilion', .42, -.22, .86], ['sakura-tree', -.58, -.43, .92], ['sakura-tree', .79, -.68, .61],
      ['wagasa', -.61, .49, .68], ['bridge', 0, .12, .88], ['basin', .66, .48, .76]],
    growth: ['sakura-tree', 'lantern', 'rock', 'wagasa', 'rock'],
  },
  rain: {
    words: /江南|青花|烟雨|煙雨|水乡|水鄉|雨|运河|mist|canal|rain|jiangnan|porcelain/gi,
    subtitle: 'Water Town in Mist', style: 'ink-town', seal: '雨', finish: 'porcelain',
    palette: ['#60736c', '#40545f', '#659a97', '#b9dcd2', '#80a991', '#303b48', '#f8ac68'],
    sky: ['#172a3c', '#396071', '#a7c0ae', '#507472', '#304959', '#e5eacf', '#e3e5d1', '#9abde5', .86, .05, .02, .011, 0, 0, .12],
    terrain: ['courtyard', .25, -.16], ambience: ['rain', 'boat'], music: ['jiangnan', 72],
    layout: [['hui-pavilion', .44, -.39, .83], ['willow-tree', -.65, -.49, .89], ['willow-tree', .69, .31, .68],
      ['bridge', 0, .31, .92], ['basin', .42, .71, .65], ['rock', -.53, .03, 1.22]],
    growth: ['willow-tree', 'lantern', 'rock', 'lantern', 'rock'],
  },
  sea: {
    words: /電鉄|电铁|列车|列車|海原|海岸|海上|大海|ocean|seaside|sea[\s-]*train|railway|railroad|train|海/gi,
    subtitle: 'The Last Tide Train', style: 'sea-train', seal: '海', finish: 'brass',
    palette: ['#394f60', '#293443', '#4b8297', '#ffc79f', '#77ada3', '#394965', '#ffad6b'],
    sky: ['#172448', '#65476f', '#f9a788', '#69526d', '#43637d', '#ffe0af', '#ffe0c2', '#969fe8', .39, .88, 0, .016, 0, 0, 1],
    terrain: ['mirror-sea'], ambience: ['fireflies', 'sea-train'], music: ['seatrain', 84],
    layout: [['bathhouse', .12, -.36, .76], ['bridge', .35, .23, .68], ['pine-tree', -.42, -.49, .63],
      ['basin', -.43, .22, .64], ['lantern', -.50, -.05, 1.03], ['lantern', .28, -.70, 1.12]],
    growth: ['lantern', 'rock', 'lantern', 'rock'],
  },
  snow: {
    words: /雪|冬|極光|极光|温泉|溫泉|snow|winter|aurora|frost|blizzard|onsen/gi,
    subtitle: 'Snow Country', style: 'snow-cabin', seal: '雪', finish: 'porcelain',
    palette: ['#bacbd9', '#536b86', '#5094b4', '#d4e6f8', '#779fbd', '#414d70', '#ffc584'],
    sky: ['#142845', '#354d79', '#a3aecb', '#566887', '#3b5b78', '#e1efff', '#daf1ff', '#a6c2ff', .66, .68, 0, .017, .8, 0, .23],
    terrain: ['snow-island', .18, .17], ambience: ['snow', 'none'], music: ['nocturne', 65],
    layout: [['bathhouse', .39, -.34, .86], ['pine-tree', -.68, -.66, .91], ['pine-tree', .77, -.70, .69],
      ['bridge', 0, .10, .83], ['basin', -.47, .52, 1.42], ['pine-tree', -.80, .11, .61]],
    growth: ['pine-tree', 'lantern', 'rock', 'lantern', 'rock'],
  },
  autumn: {
    words: /秋|楓|枫|紅葉|红叶|落叶|落葉|maple|autumn|fall foliage/gi,
    subtitle: 'Maples at Dusk', style: 'moon-branch', seal: '楓', finish: 'lacquer',
    palette: ['#534943', '#4e4043', '#637278', '#eaac6d', '#e69456', '#593443', '#ffd199'],
    sky: ['#241f43', '#573748', '#d37561', '#6b4c55', '#393f55', '#ffe1ad', '#ffccb0', '#a999d1', .35, .28, .34, .017, 0, 0, .07],
    terrain: ['island', .126, -.12], ambience: ['petals', 'cranes'], music: ['sakura', 81],
    layout: [['pavilion', .48, -.34, .76], ['sakura-tree', -.61, -.51, .97], ['sakura-tree', .86, -.76, .66],
      ['torii', -.43, .27, .72], ['bridge', 0, .57, .68], ['basin', .48, .45, .76]],
    growth: ['sakura-tree', 'lantern', 'rock', 'lantern', 'rock'],
  },
  neon: {
    words: /赛博|賽博|霓虹|东京|東京|新宿|灯牌|电音|都市|夜店|未来|cyber|neon|tokyo|synthwave|synth|electric|glitch|matrix|pulse|disco|club|midnight|city|street|drive|future|laser/gi,
    subtitle: 'Neon Metropolis', style: 'cyber-city', seal: '光', finish: 'obsidian',
    palette: ['#24283b', '#1a1e2e', '#2d689c', '#ff5cc8', '#6de6ff', '#1b2038', '#ff64c4'],
    sky: ['#0b0c26', '#331d59', '#c44596', '#2e274a', '#1b2b4a', '#9bf2ff', '#f5b0eb', '#78d8ff', .32, .65, 0, .013, .26, .95, .22],
    terrain: ['courtyard', .14, -.17], ambience: ['rain', 'sky-lanterns'], music: ['starlight', 120],
    layout: [['neon-tower', .34, -.34, 1.02], ['neon-tower', -.46, -.36, .84], ['crystal-monolith', .66, .16, .76],
      ['bridge', 0, .38, .72], ['neon-tower', -.54, .34, .64], ['brazier', .42, .56, .62]],
    growth: ['crystal-monolith', 'lantern', 'rock', 'neon-tower'],
  },
  inferno: {
    words: /firestarter|fire|flame|burn|blaze|ember|phoenix|volcan|inferno|ignit|pyro|ash|hell|furious|fury|scarlet|spark|heat|magma|lava|火|焰|燃|烈|焚|红莲|业火|赤|凤|炽/gi,
    subtitle: 'Ember & Obsidian', style: 'inferno', seal: '焔', finish: 'magma',
    palette: ['#23191c', '#181013', '#ff5c1c', '#ff7b33', '#ff6226', '#2a181c', '#ff8a36'],
    sky: ['#14080d', '#4f181c', '#d95324', '#38171c', '#291216', '#ffd27a', '#ffaa6b', '#d14d3d', .42, .22, 0, .022, 0, .25, .18],
    terrain: ['volcanic', .19, .18], ambience: ['embers', 'none'], music: ['starlight', 136],
    layout: [['obsidian-spire', .38, -.32, 1.05], ['obsidian-spire', -.52, -.38, .92], ['brazier', .46, .34, .96],
      ['brazier', -.48, .38, .92], ['crystal-monolith', 0, -.58, .86], ['brazier', .04, .62, .84]],
    growth: ['obsidian-spire', 'brazier', 'rock', 'rock', 'crystal-monolith'],
  },
  rockStorm: {
    words: /rock|metal|thunder|storm|lightning|rebel|wild|power|rage|war|battle|king|monster|demon|beast|boom|crash|break|scream|clash|破|雷|风暴|狂|战|炸|怒/gi,
    subtitle: 'Thunder & Crag', style: 'inferno', seal: '雷', finish: 'obsidian',
    palette: ['#25222c', '#181620', '#e35d35', '#ff994a', '#966cf2', '#262038', '#ff9f4d'],
    sky: ['#0f0d22', '#3a224d', '#c75b4c', '#33243f', '#21223a', '#ffe3a8', '#ffc299', '#8892f2', .46, .35, 0, .018, .32, .38, .15],
    terrain: ['volcanic', .15, -.16], ambience: ['embers', 'none'], music: ['starlight', 132],
    layout: [['crystal-monolith', .32, -.34, 1.06], ['obsidian-spire', -.54, -.36, .95], ['brazier', -.44, .34, .92],
      ['obsidian-spire', .64, .18, .78], ['brazier', .44, .54, .82], ['crystal-monolith', -.18, -.64, .74]],
    growth: ['obsidian-spire', 'brazier', 'rock', 'crystal-monolith'],
  },
  lighthouse: {
    words: /lighthouse|coast|shore|wave|sail|harbor|tide|summer|beach|island|bay|horizon|灯塔|海岸|海浪|港湾|夏日|沙滩|岛/gi,
    subtitle: 'Beacon on the Tide', style: 'lighthouse', seal: '灯', finish: 'brass',
    palette: ['#3d535c', '#2c3b47', '#3f7e9c', '#f2ba77', '#638f7c', '#29394a', '#ffd58c'],
    sky: ['#122240', '#3d587c', '#e6a87f', '#465d78', '#2a5170', '#ffebb8', '#ffe3c4', '#8eb6eb', .36, .72, 0, .018, 0, 0, .92],
    terrain: ['mirror-sea'], ambience: ['fireflies', 'boat'], music: ['seatrain', 86],
    layout: [['lighthouse', .24, -.30, 1.02], ['pine-tree', -.46, -.34, .82], ['rock', -.44, .28, 1.25],
      ['rock', .56, .24, 1.08], ['lantern', -.18, .38, .92], ['cabin', -.26, -.02, .72]],
    growth: ['rock', 'pine-tree', 'lantern'],
  },
  gothic: {
    words: /requiem|symphony|waltz|phantom|castle|cathedral|gothic|shadow|vampire|blood|eclipse|dark|grave|organ|夜曲|城堡|哥特|教堂|暗夜|安魂/gi,
    subtitle: 'Cathedral of Shadows', style: 'star-clock', seal: '鐘', finish: 'obsidian',
    palette: ['#2a2c38', '#1d1f29', '#455973', '#d95b6a', '#6d7894', '#1f2334', '#ffb973'],
    sky: ['#0c0e1e', '#322645', '#8c4c63', '#2e2940', '#1d2438', '#f2e4d8', '#e3c8cc', '#8998cf', .56, .74, 0, .024, 0, 0, .12],
    terrain: ['courtyard', .13, .10], ambience: ['embers', 'none'], music: ['nocturne', 76],
    layout: [['clocktower', .30, -.36, 1.04], ['pine-tree', -.56, -.44, .92], ['brazier', .46, .34, .88],
      ['brazier', -.42, .40, .86], ['obsidian-spire', -.64, .08, .72], ['clocktower', .66, -.12, .62]],
    growth: ['pine-tree', 'brazier', 'rock', 'lantern'],
  },
  cabin: {
    words: /folk|acoustic|home|country|mountain|woods|forest|camp|cabin|coffee|warm|wind|sun|morning|garden|民谣|木屋|森林|故乡|山谷|晚风|晴天|草原/gi,
    subtitle: 'Timber & Warm Dusk', style: 'snow-cabin', seal: '森', finish: 'lacquer',
    palette: ['#4d634b', '#3f362e', '#4d8794', '#f2bd78', '#5e8c61', '#3b4a59', '#ffc67a'],
    sky: ['#1a2542', '#5b4b61', '#e09a72', '#4c5766', '#334d63', '#ffe8be', '#ffdfb8', '#9ebde6', .42, .45, 0, .016, 0, 0, .08],
    terrain: ['island', .16, .14], ambience: ['fireflies', 'none'], music: ['nocturne', 82],
    layout: [['cabin', .36, -.28, 1.05], ['pine-tree', -.58, -.42, .98], ['pine-tree', .74, -.58, .82],
      ['bridge', 0, .24, .86], ['brazier', -.46, .38, .72], ['pine-tree', -.74, .18, .74]],
    growth: ['pine-tree', 'lantern', 'rock', 'pine-tree'],
  },
  cosmos: {
    words: /space|galaxy|universe|orbit|cosmos|gravity|nebula|interstellar|astro|supernova|void|planet|星际|宇宙|银河|黑洞|星球|太空/gi,
    subtitle: 'Astral Monoliths', style: 'star-clock', seal: '宙', finish: 'obsidian',
    palette: ['#28324d', '#1c2238', '#426a9c', '#88cfff', '#a28dff', '#262f54', '#9ee6ff'],
    sky: ['#090f29', '#2b2d63', '#6b5aa8', '#333b66', '#213659', '#e5f0ff', '#c9d8ff', '#8ea8ff', .32, .98, 0, .022, .72, .2, .45],
    terrain: ['mirror-sea'], ambience: ['fireflies', 'sky-lanterns'], music: ['starlight', 92],
    layout: [['crystal-monolith', .26, -.34, 1.12], ['crystal-monolith', -.48, -.32, .88], ['obsidian-spire', .58, .18, .76],
      ['crystal-monolith', -.36, .42, .72], ['obsidian-spire', -.64, .14, .68]],
    growth: ['crystal-monolith', 'rock', 'lantern'],
  },
  lantern: {
    words: /長安|长安|灯会|燈會|灯笼|燈籠|古风|古風|竹|上元|花灯|月夜|lantern|festival|bamboo|moon/gi,
    subtitle: 'The Lantern Court', style: 'lantern-night', seal: '燈', finish: 'brass',
    palette: ['#475744', '#50443d', '#59767a', '#f6b66e', '#91ac79', '#37424e', '#ffb260'],
    sky: ['#171d35', '#4a3b53', '#cd826c', '#5b5162', '#39495e', '#ffe5ab', '#ffe2b1', '#93afd2', .5, .43, 0, .020, 0, 0, .08],
    terrain: ['courtyard'], ambience: ['lanterns', 'sky-lanterns'], music: ['jiangnan', 95],
    layout: [['hui-pavilion', .41, -.34, .88], ['pine-tree', -.61, -.57, .9], ['willow-tree', .83, -.77, .66],
      ['torii', -.39, .37, .68], ['basin', .50, .45, .86], ['wagasa', -.78, .16, .58]],
    growth: ['lantern', 'lantern', 'rock', 'pine-tree', 'lantern'],
  },
  stars: {
    words: /银河|銀河|星|天体|夜|starlight|constellation|astral|clock|star|night/gi,
    subtitle: 'A Garden for the Stars', style: 'star-clock', seal: '星', finish: 'obsidian',
    palette: ['#43526a', '#32394e', '#527c9c', '#b5c9fa', '#92b4d5', '#414769', '#ffce9a'],
    sky: ['#131d3d', '#404470', '#937fb1', '#555d81', '#3e5672', '#e5e5fd', '#d7defa', '#9daefd', .39, .92, 0, .018, .18, 0, .25],
    terrain: ['island', .13, .06], ambience: ['fireflies', 'cranes'], music: ['nocturne', 73],
    layout: [['pavilion', .44, -.37, .81], ['pine-tree', -.56, -.58, .87], ['sakura-tree', .87, -.76, .64],
      ['bridge', 0, .28, .77], ['torii', -.49, .32, .68], ['basin', .54, .49, .94]],
    growth: ['pine-tree', 'lantern', 'rock', 'lantern', 'rock'],
  },
}

const footprints = {
  pavilion: .45, 'hui-pavilion': .44, bathhouse: .4, bridge: .24, lantern: .061, wagasa: .22,
  'sakura-tree': .31, 'willow-tree': .27, 'pine-tree': .22, torii: .22, basin: .14, rock: .105,
  'obsidian-spire': .18, brazier: .12, 'neon-tower': .24, lighthouse: .20, clocktower: .20, 'crystal-monolith': .18, cabin: .26,
}

function sceneFor(song, features = {}) {
  const weight = (words, value) => [...value.matchAll(words)].reduce((sum, [word]) => sum + (word.length > 2 ? 3 : word.length > 1 ? 2 : 1), 0)
  const ranked = Object.entries(scenes).map(([key, scene]) => [
    key, weight(scene.words, song.title) * 5 + weight(scene.words, song.prompt ?? '') * 3 + weight(scene.words, song.lyrics ?? ''),
  ]).sort((a, b) => b[1] - a[1])
  if (ranked[0][1] > 0) return ranked[0][0]
  // Audio-DNA intelligent selection when no explicit keywords matched
  const energy = features.energy ?? 0.5
  const bpm = features.bpm ?? 96
  const brightness = features.brightness ?? 0.5
  const warmth = features.warmth ?? 0.5
  if (energy >= 0.64 || bpm >= 128) {
    if (warmth >= 0.54) return 'inferno'
    if (brightness >= 0.54) return 'neon'
    return 'rockStorm'
  }
  if (energy <= 0.42 && warmth >= 0.54) return 'cabin'
  if (brightness >= 0.62) return 'lighthouse'
  if (warmth <= 0.38) return 'cosmos'
  return 'stars'
}

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function tint(a, b, amount) {
  const values = (value) => value.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16))
  const target = values(b)
  return '#' + values(a).map((value, i) =>
    Math.round(value + (target[i] - value) * amount).toString(16).padStart(2, '0')).join('')
}

export function audioFeatures(data) {
  if (!isRecord(data)) return {}
  return Object.fromEntries(Object.entries({ bpm: [48, 190], energy: [0, 1], brightness: [0, 1], warmth: [0, 1] })
    .filter(([key]) => Number.isFinite(data[key]))
    .map(([key, [min, max]]) => [key, clamp(data[key], min, max)]))
}

function placement(kind, x, z, scale, rng, i) {
  return {
    kind, position: [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000], scale,
    rotation: (rng() - .5) * (kind === 'bridge' ? .46 : .85),
    emergeAt: Math.min(.76, .40 + (i % 12) * .021 + rng() * .024),
  }
}

function fill(world, kinds, count, rng) {
  const { radius, stream, mode } = world.terrain
  const maxRadius = radius * (mode === 'mirror-sea' ? .69 : .91)
  const minCount = world.objects.length + count
  for (let tries = 0; world.objects.length < minCount && tries < 650; tries++) {
    const kind = kinds[Math.floor(rng() * kinds.length)]
    const a = rng() * Math.PI * 2
    const d = Math.sqrt(rng()) * maxRadius
    const x = Math.cos(a) * d
    const z = Math.sin(a) * d
    const scale = Math.round((.47 + rng() * .47) * 100) / 100
    const size = footprints[kind] * scale
    if (stream && Math.abs(x - Math.sin(z * 2.5) * stream.bend) < stream.width * .82 + size * .60) continue
    if (world.objects.some((other) => Math.hypot(x - other.position[0], z - other.position[1]) <
      size + (footprints[other.kind] ?? .2) * (other.scale ?? 1) + .020)) continue
    world.objects.push(placement(kind, x, z, scale, rng, world.objects.length))
  }
}

function revise(world, feedback, features) {
  const rng = random(world.seed ^ hash(feedback))
  const note = feedback.toLowerCase()
  const weather = [
    ['none', /停雨|不要.*(雨|雪|花瓣)|无天气|clear (sky|weather)|stop (the )?(rain|snow)|no (rain|snow|weather)/],
    ['snow', /雪|snow/], ['rain', /雨|rain/], ['petals', /花瓣|落樱|落桜|petals/],
    ['fireflies', /萤火|螢火|firefl/], ['lanterns', /天灯|天燈|sky lantern/], ['embers', /火|焰|火星|余烬|ember|fire|lava/],
  ].find(([, pattern]) => pattern.test(note))?.[0]
  if (weather) {
    world.atmosphere.weather = weather
    world.atmosphere.weatherColor = weather === 'snow' ? '#e3f3ff' : weather === 'rain' ? '#a3d0ef' : world.palette.accent
  }
  const finish = [
    ['porcelain', /瓷|porcelain|ceramic/], ['brass', /黄铜|黃銅|金属|brass|bronze/],
    ['lacquer', /漆|lacquer/], ['obsidian', /黑曜|obsidian/],
  ].find(([, pattern]) => pattern.test(note))?.[0]
  if (finish) world.turntable = fields(finishKeys, finishes[finish])
  const warm = /暖|warm|amber/.test(note)
  const cool = /冷|凉|涼|cool|bluer/.test(note)
  if (warm || cool) {
    const color = warm ? '#da8c67' : '#668ac2'
    for (const key of ['middle', 'horizon', 'key']) world.sky[key] = tint(world.sky[key], color, .37)
    world.cover.bgBottom = tint(world.cover.bgBottom, color, .24)
  }
  if (/更亮|明亮|brighter/.test(note)) world.sky.horizon = tint(world.sky.horizon, '#ffddbe', .22)
  if (/更暗|dark(er)?/.test(note)) world.sky.horizon = tint(world.sky.horizon, '#313049', .28)
  if (/极光|極光|aurora/.test(note)) world.sky.aurora = .88
  if (/月亮.*大|月.*放大|bigger moon|large moon/.test(note)) world.sky.moonSize = Math.min(.055, world.sky.moonSize * 1.45)
  if (/更多|多[一几些]|增加|加些|加一|多种|more|add/.test(note)) {
    const extra = []
    if (/树|樹|tree|柏|松|pine|willow/.test(note)) {
      extra.push(/柳|willow/.test(note) ? 'willow-tree' : /松|pine|雪|snow/.test(note) || world.terrain.mode === 'snow-island'
        ? 'pine-tree' : 'sakura-tree')
    }
    if (/灯|燈|lantern/.test(note)) extra.push('lantern')
    if (/岩|石|rock/.test(note)) extra.push('rock')
    if (extra.length) fill(world, extra, Math.min(5, 80 - world.objects.length), rng)
  }
  if (/少.*(树|灯|樹|燈)|fewer (trees|lanterns)/.test(note)) {
    const category = /灯|燈|lantern/.test(note) ? 'lantern' : 'tree'
    const last = world.objects.findLastIndex(({ kind }) => kind.endsWith(category))
    if (last > 5) world.objects.splice(last, 1)
  }
  if (/更慢|slower|calmer/.test(note)) world.musicProfile.tempo = Math.max(48, (world.musicProfile.tempo ?? 84) - 8)
  if (/更快|faster/.test(note)) world.musicProfile.tempo = Math.min(190, (world.musicProfile.tempo ?? 84) + 8)
  if (features.bpm) world.musicProfile.tempo = Math.round(features.bpm)
  return world
}

function hash(value) {
  return createHash('sha256').update(value).digest().readUInt32LE(0)
}

export function composeWorld(id, song, features, previous, feedback) {
  const story = sceneFor(song, features)
  const scene = scenes[story]
  const seed = hash([song.title, song.artist, song.lyrics, song.prompt].join('\n'))
  const rng = random(seed)
  const [style, tempo] = scene.music
  const palette = fields(paletteKeys, scene.palette)
  const sky = fields(skyKeys, scene.sky)
  const turntable = fields(finishKeys, finishes[scene.finish])
  const energy = features.energy ?? .5
  const warmth = features.warmth ?? .5
  const brightness = features.brightness ?? .5
  if (story === 'blossom' && /紫藤|藤の花|wisteria/i.test([song.title, song.prompt, song.lyrics].join(' '))) {
    palette.foliage = '#ada0e0'
    palette.accent = '#cbace5'
    sky.horizon = '#b485c0'
  }
  sky.horizon = tint(sky.horizon, warmth >= .5 ? '#f5ad82' : '#799aca', Math.abs(warmth - .5) * .37)
  sky.key = tint(sky.key, brightness >= .5 ? '#f7f4ec' : '#96acc7', Math.abs(brightness - .5) * .27)
  sky.stars = clamp(sky.stars + (brightness - .5) * .16, 0, 1)
  turntable.clearcoat = clamp(turntable.clearcoat + (energy - .5) * .18, 0, 1)
  turntable.ornament = palette.foliage
  const [mode, width, bend] = scene.terrain
  sky.lake = tint(sky.lake, mode === 'volcanic' ? '#35131b' : palette.water, .42)
  const track = {
    id, ...song, subtitle: scene.subtitle, roman: cleanText(song.title.toUpperCase(), 54),
    duration: energy > .72 ? 48 : 44, accent: palette.accent,
  }
  if (song.source === 'ai-workshop') track.customModuleUrl = moduleUrl(id)
  let world = {
    id, name: song.title, seed, version: 2, track, palette, turntable, sky,
    cover: {
      style: scene.style,
      bgTop: sky.zenith, bgBottom: tint(sky.middle, sky.lake, .45), accent: palette.accent, moon: sky.moon,
      text: '#f3e8d4', sealText: scene.seal,
    },
    terrain: { mode, radius: 1.21, ...(width && { stream: { width, bend } }) },
    objects: scene.layout.map(([kind, x, z, scale], i) => {
      const px = kind === 'bridge' && width ? Math.sin(z * 2.5) * bend : x
      return placement(kind, px, z, scale, rng, i)
    }),
    atmosphere: { weather: scene.ambience[0], weatherColor: scene.ambience[0] === 'snow' ? '#ebf6ff' : palette.accent, orbiters: scene.ambience[1] },
    musicProfile: { style, tempo: Math.round(features.bpm ?? clamp(tempo + (energy - .5) * 12, 48, 190)) },
  }
  fill(world, scene.growth, 10 + Math.round(energy * 10), rng)
  if (previous?.version === 2) {
    world = structuredClone(previous)
    world.name = song.title
    world.track = { ...world.track, ...song, id }
    if (song.source === 'ai-blueprint') delete world.track.customModuleUrl
    else world.track.customModuleUrl = moduleUrl(id)
  } else if (previous?.version === 1) {
    world.seed = previous.seed
    world.palette = { ...world.palette, ...previous.palette }
    world.terrain = { ...previous.terrain, mode: 'island' }
    world.objects = previous.objects.map((prop) => ({ ...prop, kind: prop.kind === 'tree' ? 'sakura-tree' : prop.kind }))
  }
  if (feedback) revise(world, feedback, features)
  return { world, story }
}
