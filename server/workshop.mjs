import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { httpError } from './blueprints.mjs'
import { runProcess } from './providers.mjs'

const forbidden = new Set([
  'window', 'document', 'globalThis', 'self', 'parent', 'top', 'opener', 'frames', 'location', 'navigator',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'eval', 'Function',
  'localStorage', 'sessionStorage', 'indexedDB', 'import', 'process', 'require', 'Bun', 'Deno',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'queueMicrotask', 'Promise', 'WebAssembly',
  'Reflect', 'Proxy', 'constructor', 'prototype', 'getPrototypeOf', 'setPrototypeOf', 'traverseAncestors',
  'defineProperty', 'defineProperties', 'getOwnPropertyDescriptor', 'getOwnPropertyDescriptors',
  'onBeforeRender', 'onAfterRender', 'onBeforeCompile', 'onUpload', 'replaceAll', 'arguments',
  'async', 'await', 'yield', 'with', 'debugger', 'class', 'while', 'do',
])
const keywords = new Set((
  'export function const let var return if else for of in break continue switch case default new typeof void delete ' +
  'instanceof try catch finally throw true false null this'
).split(' '))
const globals = new Set((
  'Math Number String Boolean Array Object Float32Array Uint16Array Uint32Array ' +
  'Error RangeError TypeError parseInt parseFloat NaN Infinity undefined createCustomWorld'
).split(' '))
const prefix = ['export', 'function', 'createCustomWorld', '(', 'THREE', ',', 'helpers', ')', '{']
const identifiers = /^[A-Za-z_$][\w$]*$/
const arrayContext = new Set(['return', 'throw', 'of', 'in', 'typeof', 'void', 'case', 'const', 'let', 'var'])
const matchToken = /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'|[A-Za-z_$][\w$]*|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[()[\]{}.,:;<>!=+*/%&|?~^-]/igy

export const workshopRules = [
  'Use island-local coordinates in both anchored World Stage and spinning Vinyl Stage. Never build a desk, record, horizon or outer ring: the host supplies those. Keep paths clear, ground every prop with contact shadows, and taper skyline details above the core.',
  'Build layered architecture: masonry footing, framed luminous interior, setbacks, tile courses, carved trim and finials. Never use a bare cone or box as the whole asset. Shade vertices and place helpers.contactShadow(rx,rz,opacity) at each foot.',
  'Use new helpers.VoxelBatch(), batch.add(x,y,z,width,height,depth,hexColor,lit), then group.add(batch.build()). Add helpers.lotusCluster() along water. Compose around the supplied drifting mist and light shafts, with orbiting life or small Boids flocks (separation/alignment/cohesion 1.5/1/0.8).',
  'Use helpers.tagInteractive(object,kind) for water, tree, building, creature, pillar, fire, lantern, train, boat or clam. Implement onInteract(hit) beside update: use hit.kind and hit.localPoint to trigger spring motion, a glow surge or radial scatter, then decay in update.',
  'Return JSON {"blueprint": <WorldBlueprint v2>, "module": "<ESM source>"} with one export:',
  'export function createCustomWorld(THREE, helpers) { return { build(group) {}, update(dt, elapsed, growth, audio) {}, dispose() {} }; }',
  'Use only synchronous geometry and animation. No imports, external assets, browser/server globals, shaders, reflective access, template literals or top-level code.',
  'Use braced for loops, simple dot properties, and .at(index) for dynamic array reads. Keep loops, triangle counts and lighting modest. No while/do loops.',
  'THREE provides Group, Object3D, Mesh, InstancedMesh, Line, LineLoop, LineSegments, Points, PointLight, Vector2/3/4,',
  'Euler, Quaternion, Matrix4, Color, MathUtils, Shape, Path, CatmullRomCurve3, and built-in non-shader geometries and materials.',
  'helpers: grow(object, amount), spring(from, to, growth), random(seed), disposeGroup(group), IslandTerrain, StreamWater,',
  'teaPavilion(roof?, glow?) returning { pavilion, light }, archedBridge(kind, span?, width?), gardenLantern(tall?, glow?),',
  'cherryTree(seed, flowers, options?), placedRock(color, Vector3 scale, seed), and createBlueprintWorld() for the companion scene.',
  'Build into group once and animate local refs. Island radius is at most 1.25, front is +Z. Use growth 0..1 for reveal and audio.bass/mid/treble/energy/beat for subtle reactivity.',
  'Give the scene custom geometry with a strong focal point and fine detail. A helper-built companion scene may serve as the foundation.',
].join('\n')

function tokenize(source) {
  const tokens = []
  let cursor = 0
  while (cursor < source.length) {
    matchToken.lastIndex = cursor
    const match = matchToken.exec(source)
    if (!match) throw httpError(422, 'Workshop syntax uses an unsupported token at character ' + cursor + '.')
    const index = cursor
    const value = match[0]
    cursor = matchToken.lastIndex
    if (!/^\s|^\/\/|^\/\*/.test(value)) tokens.push({ value, index })
  }
  return tokens
}

// Keep free identifiers local to the module and meter loops at the player boundary.
export function prepareModule(source) {
  const tokens = tokenize(source)
  if (!prefix.every((value, index) => tokens[index]?.value === value)) {
    throw httpError(422, 'Workshop code must export createCustomWorld(THREE, helpers).')
  }
  const bindings = new Set()
  const brackets = new Map()
  const stack = []
  for (const [i, token] of tokens.entries()) {
    const { value } = token
    if (identifiers.test(value)) {
      if (forbidden.has(value) || value.startsWith('__') || (value === 'export' && i !== 0)) {
        throw httpError(422, 'Workshop code uses a restricted identifier: ' + value + '.')
      }
      if (!keywords.has(value) && !globals.has(value) && tokens[i - 1]?.value !== '.') bindings.add(value)
    } else if (/^['"]/.test(value) && (value.includes('\\') || forbidden.has(value.slice(1, -1)))) {
      throw httpError(422, 'Workshop code uses a restricted string.')
    }
    if (['{', '(', '['].includes(value)) stack.push(i)
    if (['}', ')', ']'].includes(value)) {
      const begin = stack.pop()
      if (tokens[begin]?.value !== { '}': '{', ')': '(', ']': '[' }[value]) {
        throw httpError(422, 'Workshop code has unbalanced delimiters.')
      }
      brackets.set(begin, i)
    }
  }
  if (stack.length || brackets.get(prefix.length - 1) !== tokens.length - 1) {
    throw httpError(422, 'Workshop code must contain a single exported factory.')
  }
  const insertions = [[tokens[prefix.length - 1].index + 1, ' const __vinylStep = helpers.__step; ']]
  for (const [i, { value }] of tokens.entries()) {
    const previous = tokens[i - 1]?.value ?? ''
    if (value === 'for') {
      const closing = brackets.get(i + 1)
      if (tokens[i + 1]?.value !== '(' || tokens[closing + 1]?.value !== '{') {
        throw httpError(422, 'Workshop loops must have a braced for body.')
      }
      insertions.push([tokens[closing + 1].index + 1, ' __vinylStep(); '])
    }
    const member = (/[\w$'"\])]+$/.test(previous) && !arrayContext.has(previous)) ||
      (previous === '.' && tokens[i - 2]?.value === '?')
    if (value === '[' && ((member && (brackets.get(i) !== i + 2 || !/^\d+$/.test(tokens[i + 1].value))) ||
        tokens[brackets.get(i) + 1]?.value === ':')) {
      throw httpError(422, 'Use dot properties or .at(index) for Workshop arrays.')
    }
  }
  for (const [at, code] of insertions.reverse()) source = source.slice(0, at) + code + source.slice(at)
  return (bindings.size ? 'let ' + [...bindings].join(', ') + ';\n' : '') + source
}

export async function validateModule(input) {
  if (typeof input !== 'string' || input.length > 64 * 1024) throw httpError(422, 'Expected a Workshop ESM module under 64 KB.')
  const source = input.trim().replace(/^\x60{3}(?:m?js|javascript)?[^\S\r\n]*\r?\n/i, '')
    .replace(/\r?\n\x60{3}\s*$/, '').trim() + '\n'
  const executable = prepareModule(source)
  const directory = await mkdtemp(join(tmpdir(), 'vinyl-check-'))
  const file = join(directory, 'world.mjs')
  try {
    await writeFile(file, executable)
    try {
      await runProcess(process.execPath, ['--check', file], { timeout: 5000 })
    } catch {
      throw httpError(422, 'Workshop module did not pass the JavaScript syntax check.')
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
  return source
}

const installations = {
  blossom: { figure: 'bloom', count: 10, radius: .19, y: .39, z: .63, x: -.39, speed: .41 },
  rain: { figure: 'ripples', count: 8, radius: .19, y: .23, z: .44, x: -.43, speed: .28 },
  sea: { figure: 'orrery', count: 12, radius: .23, y: .41, z: .49, x: .09, speed: .36 },
  snow: { figure: 'crystals', count: 12, radius: .19, y: .35, z: .52, x: -.46, speed: .28 },
  autumn: { figure: 'bloom', count: 8, radius: .17, y: .44, z: .51, x: -.39, speed: .42 },
  neon: { figure: 'portal', count: 13, radius: .27, y: .53, z: .32, x: -.47, speed: .74 },
  lantern: { figure: 'lights', count: 11, radius: .27, y: .55, z: .46, x: .05, speed: .38 },
  stars: { figure: 'orrery', count: 14, radius: .20, y: .49, z: .50, x: -.06, speed: .33 },
}

export function composeModule(world, story) {
  const figure = installations[story] ?? (story === 'concert' ? installations.neon : installations.sea)
  const colors = { ...world.palette, metal: world.turntable.trim }
  const notes = {
    ...figure, seed: world.seed, colors, snow: world.atmosphere.weather === 'snow',
    speed: figure.speed * (world.musicProfile.tempo ?? 84) / 84,
  }
  return [
    'export function createCustomWorld(THREE, helpers) {',
    '  const design = ' + JSON.stringify(notes) + ';',
    '  const garden = helpers.createBlueprintWorld();',
    '  const sculpture = new THREE.Group();',
    '  const satellites = [];',
    '  const rng = helpers.random(design.seed);',
    '  const metal = new THREE.MeshStandardMaterial({ color: design.colors.metal, metalness: 0.68, roughness: 0.31 });',
    '  const light = new THREE.MeshStandardMaterial({ color: design.colors.accent, emissive: design.colors.glow, emissiveIntensity: 1.48, roughness: 0.45 });',
    '  const glass = new THREE.MeshPhysicalMaterial({ color: design.snow ? "#dcf3ff" : design.colors.accent, roughness: 0.26, metalness: 0.14, clearcoat: 0.92, transparent: true, opacity: 0.68 });',
    '  const span = Math.PI * 2;',
    '  const radius = design.radius;',
    '  function ring(size, tube, y, rx, ry) {',
    '    const band = new THREE.Mesh(new THREE.TorusGeometry(size, tube, 10, 58), metal);',
    '    band.position.y = y;',
    '    band.rotation.set(rx, ry, 0);',
    '    sculpture.add(band);',
    '    return band;',
    '  }',
    '  let mobile;',
    '  return {',
    '    build(group) {',
    '      garden.build(group);',
    '      sculpture.position.set(design.x, design.y, design.z);',
    '      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius, 0.032, 32), metal);',
    '      pedestal.position.y = 0.125 - design.y;',
    '      pedestal.castShadow = true;',
    '      sculpture.add(pedestal);',
    '      if (design.figure === "orrery" || design.figure === "portal") {',
    '        ring(radius * 1.11, 0.010, 0, 0.11, -0.30);',
    '        mobile = ring(radius * 0.81, 0.006, 0, 0.7, 0.58);',
    '        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.28, 1), light);',
    '        core.rotation.z = 0.39;',
    '        sculpture.add(core);',
    '      } else if (design.figure === "ripples" || design.figure === "crystals") {',
    '        for (let i = 0; i < 3; i++) {',
    '          ring(radius * (0.49 + i * 0.25), 0.005, -0.055 + i * 0.016, Math.PI / 2.25, 0);',
    '        }',
    '      } else if (design.figure === "bloom") {',
    '        ring(radius * 0.81, 0.005, -0.055, 0.88, -0.20);',
    '        sculpture.add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), light));',
    '      } else {',
    '        ring(radius * 1.01, 0.009, 0.14, 1.65, -0.25);',
    '      }',
    '      const jewelShape = new THREE.OctahedronGeometry(1, 0);',
    '      const paperShape = new THREE.CylinderGeometry(0.77, 0.88, 1.35, 12);',
    '      for (let i = 0; i < design.count; i++) {',
    '        const a = span * i / design.count;',
    '        const hanging = design.figure === "lights";',
    '        const jewel = new THREE.Mesh(hanging ? paperShape : jewelShape, i % 3 === 0 || hanging ? light : glass);',
    '        const size = 0.017 + rng() * 0.024;',
    '        const r = radius * (0.70 + rng() * 0.25);',
    '        const y = hanging ? -0.046 + Math.sin(a * 2) * 0.065 : (rng() - 0.5) * 0.12;',
    '        jewel.scale.set(size, size * (design.figure === "bloom" ? 0.48 : design.snow ? 2.7 : 1.45), size);',
    '        satellites.push({ mesh: jewel, a, r, y });',
    '        sculpture.add(jewel);',
    '      }',
    '      group.add(sculpture);',
    '    },',
    '    update(dt, time, growth, audio) {',
    '      garden.update(dt, time, growth, audio);',
    '      helpers.grow(sculpture, helpers.spring(0.53, 0.98, growth));',
    '      light.emissiveIntensity = 1.27 + audio.energy * 0.48 + Math.sin(time * 1.41) * 0.15;',
    '      if (mobile) mobile.rotation.y = time * design.speed;',
    '      for (const satellite of satellites) {',
    '        const orbit = satellite.a + (design.figure === "lights" ? 0 : time * design.speed);',
    '        const hill = design.figure === "orrery" ? Math.sin(orbit) * satellite.r * 0.77 : 0;',
    '        satellite.mesh.position.set(Math.cos(orbit) * satellite.r, satellite.y + hill + Math.sin(time * 1.7 + satellite.a) * 0.031, Math.sin(orbit) * satellite.r);',
    '        satellite.mesh.rotation.set(0.53 + satellite.a, time * design.speed, orbit * 0.38);',
    '      }',
    '    },',
    '    dispose() { garden.dispose(); },',
    '  };',
    '}',
  ].join('\n')
}
