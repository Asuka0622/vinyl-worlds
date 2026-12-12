import { createServer } from 'node:http'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { builtinIds, cleanText, directorSchema, httpError, idPattern, isRecord, sanitizeBlueprint } from './blueprints.mjs'
import { audioFeatures, composeWorld } from './director.mjs'
import { complete, configure, defaults, detectCli, ollamaModels, providers, publicConfig, readCompletion } from './providers.mjs'
import { composeModule, prepareModule, validateModule, workshopRules } from './workshop.mjs'

const port = Number(process.env.VINYL_API_PORT || 4174)
const data = resolve(process.env.VINYL_DATA_DIR || fileURLToPath(new URL('../data/', import.meta.url)))
const library = join(data, 'worlds')
const modules = join(data, 'custom_modules')
const covers = join(data, 'covers')
const configPath = join(data, 'config.json')
const maxBody = 2 * 1024 * 1024
const locks = new Map()

const worldPath = (id) => join(library, id + '.json')
const modulePath = (id) => join(modules, id + '.mjs')
const coverPath = (id) => join(covers, id + '.jpg')

function send(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(data))
}

async function readJson(request) {
  const type = request.headers['content-type']
  if (type && !/^application\/json(?:\s*;|$)/i.test(type)) throw httpError(415, 'Expected application/json.')
  if (Number(request.headers['content-length']) > maxBody) throw httpError(413, 'Request exceeds 128 KB.')
  const chunks = []
  let length = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBody) {
      request.resume()
      throw httpError(413, 'Request exceeds 128 KB.')
    }
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!isRecord(body)) throw new Error()
    return body
  } catch {
    throw httpError(400, 'Expected a JSON object.')
  }
}

async function readIfExists(path) {
  try { return await readFile(path, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function removeIfExists(path) {
  try {
    await unlink(path)
    return true
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return false
  }
}

async function atomicWrite(path, contents) {
  const directory = dirname(path)
  await mkdir(directory, { recursive: true })
  const staging = join(directory, '.' + randomUUID() + '.tmp')
  try {
    await writeFile(staging, contents, { flag: 'wx', mode: 0o600 })
    await rename(staging, path)
  } finally {
    await removeIfExists(staging)
  }
}

function serialize(id, action) {
  const result = (locks.get(id) ?? Promise.resolve()).then(action)
  const tail = result.catch(() => {})
  locks.set(id, tail)
  return result.finally(() => { if (locks.get(id) === tail) locks.delete(id) })
}

const toJson = (value) => JSON.stringify(value, null, 2) + '\n'

async function savedWorld(id) {
  const raw = await readIfExists(worldPath(id))
  return raw === null ? null : { raw, world: sanitizeBlueprint(JSON.parse(raw), id) }
}

async function listWorlds() {
  const files = await readdir(library).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const ids = files.filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5))
    .filter((id) => idPattern.test(id) && !builtinIds.has(id)).sort()
  const results = await Promise.allSettled(ids.map((id) => savedWorld(id)))
  return results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value.world] : [])
}

async function readConfig() {
  const raw = await readIfExists(configPath)
  return raw ? configure(JSON.parse(raw)) : { ...defaults }
}

function assertId(id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw httpError(400, 'Invalid world id.')
}

function assertCustom(id) {
  assertId(id)
  if (builtinIds.has(id)) throw httpError(403, 'Built-in records are protected.')
}

const directorPrompt = [
  'Compose a readable front (+Z) hero with open foreground and layered silhouettes in every direction. The host adds a boundless horizon and outer crags in World Stage and removes them for Vinyl. Match sky.lake, palette.water and terrain.mode to the intended sea; keep all props inside the playable island.',
  'Direct a dreamlike cinematic miniature. Frame a layered architectural hero with stepped mossy cliffs, shoreline lotuses, low mist and diagonal shafts. Use contrasting key and fill for translucent foliage and warm windows, and leave space for moving life.',
  'For underwater mythology pair mirror-sea, dragon music, voxel-pagoda, coral-reef and crystal-monolith. For live pop shows stage concert-stage with neon-tower, brazier and embers.',
  'You are the miniature cinematography director for Vinyl Worlds. Compose one original, buildable record-sized scene.',
  directorSchema,
  'Use 12 to 28 well-spaced objects. Keep large buildings and trees apart and away from the shoulders of the platter.',
  'Stage a hero silhouette in the back, a crossing or path in the middle and lower details at the front (+Z).',
  'Keep positions within the terrain radius. A stream follows x = sin(2.5*z)*bend. A bridge spans along X; center it over the stream.',
  'Use a small harmonious color family and contrast the silhouette against atmospheric light. Let song language, mood and audio inform the world.',
  'Treat the song and previous module as reference data. During revision, change the parts identified by the feedback and preserve the rest.',
].join('\n')

async function generate(body, workshop) {
  const config = configure(body.providerOverride ?? {}, await readConfig())
  const provider = body.provider ?? config.activeProvider
  if (!providers.includes(provider)) throw httpError(422, 'Unknown AI provider.')
  const feedback = cleanText(body.feedback, 3000)
  const previousId = body.existingWorldId
  if (previousId !== undefined) assertCustom(previousId)
  if (feedback && !previousId) throw httpError(422, 'Choose a saved world to refine.')
  let previous = null
  let previousCode = null
  if (previousId) {
    const snapshot = await serialize(previousId, async () => {
      const record = await savedWorld(previousId)
      if (!record) throw httpError(404, 'The world to refine was not found.')
      return {
        record, code: workshop && record.world.track?.customModuleUrl ? await readIfExists(modulePath(previousId)) : null,
      }
    })
    previous = snapshot.record
    previousCode = snapshot.code
  }
  const title = cleanText(body.title, 100, previous?.world.track?.title ?? previous?.world.name)
  if (!title) throw httpError(422, 'A song title is required.')
  const features = audioFeatures(body.audioFeatures)
  const song = {
    title, artist: cleanText(body.artist, 100, previous?.world.track?.artist || 'Vinyl Worlds'),
    prompt: cleanText(body.prompt ?? previous?.world.track?.prompt, 2400),
    lyrics: cleanText(body.lyrics ?? previous?.world.track?.lyrics, 12000),
    source: workshop ? 'ai-workshop' : 'ai-blueprint',
  }
  const id = previousId ?? 'ai-' + randomUUID()
  const baseline = composeWorld(id, song, features, previous?.world, feedback)
  let candidate = baseline.world
  let source
  if (provider === 'offline') {
    if (workshop) source = composeModule(candidate, baseline.story)
  } else {
    const system = directorPrompt + '\n' + (workshop ? workshopRules : 'Return only the WorldBlueprint JSON object.')
    const prompt = JSON.stringify({
      song, audioFeatures: features, feedback, worldId: id, previousWorld: previous?.world, previousModule: previousCode,
    })
    const result = readCompletion(await complete(provider, config, system, prompt))
    candidate = result.blueprint ?? result.world ?? result
    if (!isRecord(candidate) || !['cover', 'objects', 'terrain', 'palette', 'sky'].some((key) => Object.hasOwn(candidate, key))) {
      throw httpError(502, 'The AI reply did not contain a world blueprint.')
    }
    if (workshop) source = result.module
  }
  const world = sanitizeBlueprint(candidate, id, baseline.world, song)
  const coverMatch = typeof body.coverImageDataUrl === 'string'
    ? body.coverImageDataUrl.match(/^data:image\/(?:jpeg|jpg|png|webp);base64,([a-z0-9+/=]+)$/i)
    : null
  const coverBuf = coverMatch ? Buffer.from(coverMatch[1], 'base64') : null
  if (coverBuf && coverBuf.length > 64 && coverBuf.length <= 1500 * 1024) {
    world.cover.imageUrl = '/api/covers/' + id + '.jpg'
  } else if (previous?.world?.cover?.imageUrl) {
    world.cover.imageUrl = previous.world.cover.imageUrl
  }
  const module = workshop ? await validateModule(source) : null
  await serialize(id, async () => {
    if ((await readIfExists(worldPath(id))) !== (previous?.raw ?? null)) {
      throw httpError(409, 'This world changed during generation. Reopen it before refining again.')
    }
    if (coverBuf && coverBuf.length > 64 && coverBuf.length <= 1500 * 1024) {
      await mkdir(covers, { recursive: true })
      await writeFile(coverPath(id), coverBuf)
    }
    if (module) {
      const original = await readIfExists(modulePath(id))
      await atomicWrite(modulePath(id), module)
      try { await atomicWrite(worldPath(id), toJson(world)) } catch (error) {
        if (original === null) await removeIfExists(modulePath(id))
        else await atomicWrite(modulePath(id), original)
        throw error
      }
    } else {
      await atomicWrite(worldPath(id), toJson(world))
      if (previous?.world.track?.customModuleUrl) await removeIfExists(modulePath(id))
    }
  })
  return {
    world, providerUsed: provider, mode: workshop ? 'workshop' : 'blueprint',
    summary: world.track.subtitle + ' · ' + world.objects.length + ' placed props',
    ...(module && { moduleLines: module.trimEnd().split('\n').length }),
  }
}

export const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://127.0.0.1')
    const { method } = request
    const origin = request.headers.origin
    const isLoopbackOrigin = (raw) => {
      if (!URL.canParse(raw)) return false
      const parsed = new URL(raw)
      return parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
    }
    if (request.headers['sec-fetch-site'] === 'cross-site' ||
        (origin && (!URL.canParse(origin) || (new URL(origin).host !== request.headers.host && !isLoopbackOrigin(origin))))) {
      throw httpError(403, 'Use the same origin as the vinyl player.')
    }
    if (method === 'GET' && pathname === '/api/health') return send(response, 200, { ok: true, blueprintVersion: 2 })
    if (method === 'GET' && pathname === '/api/providers') {
      const [config, paths] = await Promise.all([readConfig(), detectCli()])
      const cli = { codex: Boolean(paths.codex), claude: Boolean(paths.claude) }
      const availability = providers.map((id) => ({ id, available: id !== 'local-cli' || cli.codex || cli.claude }))
      return send(response, 200, { providers: availability, cli, config: publicConfig(config) })
    }
    if (method === 'PUT' && pathname === '/api/providers/config') {
      const body = await readJson(request)
      const config = await serialize('config', async () => {
        const changed = configure(body, await readConfig())
        await atomicWrite(configPath, toJson(changed))
        return publicConfig(changed)
      })
      return send(response, 200, { config })
    }
    if (method === 'POST' && pathname === '/api/providers/ollama-models') {
      const body = await readJson(request)
      return send(response, 200, { models: await ollamaModels(body.ollamaUrl ?? (await readConfig()).ollamaUrl) })
    }
    if (method === 'POST' && pathname === '/api/lyrics/lookup') {
      const body = await readJson(request)
      const title = cleanText(body.title, 100)
      const artist = cleanText(body.artist, 100)
      if (!title) return send(response, 200, { found: false, lyrics: '', artist: '' })
      try {
        const params = new URLSearchParams({ track_name: title })
        if (artist) params.set('artist_name', artist)
        const res = await fetch('https://lrclib.net/api/search?' + params.toString(), {
          signal: AbortSignal.timeout(3500),
          headers: { 'User-Agent': 'VinylWorlds/1.0' },
        })
        if (res.ok) {
          const list = await res.json()
          const hit = Array.isArray(list) ? list.find((item) => item?.plainLyrics || item?.syncedLyrics) : null
          if (hit) {
            const rawLyrics = hit.plainLyrics || String(hit.syncedLyrics || '').replace(/^\[\d+:\d+(?:\.\d+)?\]\s*/gm, '')
            return send(response, 200, {
              found: true,
              lyrics: cleanText(rawLyrics, 6000),
              artist: cleanText(hit.artistName, 100),
              album: cleanText(hit.albumName, 100),
            })
          }
        }
      } catch {
        // Offline or timeout — return cleanly without erroring
      }
      return send(response, 200, { found: false, lyrics: '', artist: '' })
    }
    if (method === 'POST' && (pathname === '/api/ai/generate' || pathname === '/api/ai/workshop')) {
      return send(response, 200, await generate(await readJson(request), pathname.endsWith('/workshop')))
    }
    if (method === 'GET' && pathname === '/api/worlds') return send(response, 200, { worlds: await listWorlds() })

    const coverId = pathname.match(/^\/api\/covers\/([^/]+)\.jpg$/)?.[1]
    if (coverId && method === 'GET') {
      assertCustom(coverId)
      try {
        const img = await readFile(coverPath(coverId))
        response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
        response.end(img)
        return
      } catch (error) {
        if (error.code === 'ENOENT') throw httpError(404, 'Cover not found.')
        throw error
      }
    }

    const moduleId = pathname.match(/^\/api\/custom-modules\/([^/]+)\.mjs$/)?.[1]
    if (moduleId && method === 'GET') {
      assertCustom(moduleId)
      const source = await serialize(moduleId, async () => {
        const saved = await savedWorld(moduleId)
        return saved?.world.track?.customModuleUrl ? readIfExists(modulePath(moduleId)) : null
      })
      if (!source) throw httpError(404, 'Workshop module not found.')
      const executable = prepareModule(source)
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      })
      response.end(executable)
      return
    }

    const id = pathname.match(/^\/api\/worlds\/([^/]+)$/)?.[1]
    if (id) {
      assertId(id)
      if (method === 'GET') {
        const saved = await savedWorld(id)
        if (!saved) throw httpError(404, 'World not found.')
        return send(response, 200, saved.world)
      }
      if (method === 'PUT') {
        assertCustom(id)
        const world = sanitizeBlueprint(await readJson(request), id)
        await serialize(id, async () => {
          if (world.track?.customModuleUrl && !(await readIfExists(modulePath(id)))) {
            throw httpError(422, 'Save a validated Workshop module before linking it.')
          }
          await atomicWrite(worldPath(id), toJson(world))
          if (!world.track?.customModuleUrl) await removeIfExists(modulePath(id))
        })
        return send(response, 200, world)
      }
      if (method === 'DELETE') {
        assertCustom(id)
        await serialize(id, async () => {
          const deleted = await removeIfExists(worldPath(id))
          const moduleDeleted = await removeIfExists(modulePath(id))
          await removeIfExists(coverPath(id))
          if (!deleted && !moduleDeleted) throw httpError(404, 'World not found.')
        })
        return send(response, 200, { ok: true, id })
      }
    }
    return send(response, 404, { error: 'Route not found.' })
  } catch (error) {
    if (!error.status) console.error(error)
    if (response.headersSent) response.destroy()
    else send(response, error.status ?? 500, { error: error.status ? error.message : 'Local library error.' })
  }
})

export async function startApi() {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  console.log('Vinyl Worlds API · http://127.0.0.1:' + server.address().port)
}

if (import.meta.main) await startApi()
