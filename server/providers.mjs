import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { cleanText, httpError, isRecord } from './blueprints.mjs'

export const providers = ['offline', 'openai-compatible', 'ollama', 'local-cli']
export const defaults = {
  baseUrl: 'https://api.openai.com/v1', model: '',
  ollamaUrl: 'http://127.0.0.1:11434/v1', ollamaModel: '',
  cliTool: 'codex', activeProvider: 'offline', apiKey: '',
}

function endpoint(value, field) {
  try {
    if (typeof value !== 'string' || value.length > 1024) throw new Error()
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error()
    return url.href.replace(/\/+$/, '')
  } catch {
    throw httpError(422, field + ' must be an HTTP(S) base URL without credentials, a query or a fragment.')
  }
}

export function configure(input, previous = defaults) {
  if (!isRecord(input)) throw httpError(422, 'Expected provider settings.')
  const config = { ...previous }
  for (const field of ['baseUrl', 'ollamaUrl']) {
    if (input[field] !== undefined) config[field] = endpoint(input[field], field)
  }
  for (const field of ['model', 'ollamaModel']) {
    if (input[field] === undefined) continue
    if (typeof input[field] !== 'string' || input[field].length > 180) throw httpError(422, 'Invalid ' + field + '.')
    config[field] = cleanText(input[field], 180)
  }
  if (input.cliTool !== undefined) {
    if (!['codex', 'claude'].includes(input.cliTool)) throw httpError(422, 'Choose the Codex or Claude CLI.')
    config.cliTool = input.cliTool
  }
  if (input.activeProvider !== undefined) {
    if (!providers.includes(input.activeProvider)) throw httpError(422, 'Unknown AI provider.')
    config.activeProvider = input.activeProvider
  }
  if (input.apiKey !== undefined) {
    if (typeof input.apiKey !== 'string' || input.apiKey.length > 2048 || /[\u0000-\u0020\u007f]/.test(input.apiKey.trim())) {
      throw httpError(422, 'Invalid API key.')
    }
    const key = input.apiKey.trim()
    if (!/(?:[*•●]{3,}|^masked$)/i.test(key)) config.apiKey = key
  }
  return config
}

export function publicConfig({ apiKey, ...config }) {
  return { ...config, hasApiKey: Boolean(apiKey) }
}

const windows = process.platform === 'win32'
const cliExtensions = windows ? ['.exe', '.com', '.cmd', '.bat'] : ['']

async function findCli(name) {
  const path = process.env.PATH ?? process.env.Path ?? ''
  const directories = path.split(delimiter).map((dir) => dir.replace(/^"|"$/g, '')).filter(Boolean)
  const candidates = directories.flatMap((dir) => cliExtensions.map((ext) => join(dir, name + ext)))
  const found = await Promise.all(candidates.map(async (file) => {
    try {
      if (!(await stat(file)).isFile()) return null
      if (!windows) await access(file, constants.X_OK)
      return file
    } catch { return null }
  }))
  return found.find(Boolean) ?? null
}

let probe
let probedAt = 0
export function detectCli() {
  if (!probe || Date.now() - probedAt > 2500) {
    probedAt = Date.now()
    probe = Promise.all([findCli('codex'), findCli('claude')]).then(([codex, claude]) => ({ codex, claude }))
  }
  return probe
}

export function runProcess(file, args, { timeout, cwd, stdio = 'ignore' }) {
  const shell = windows && /\.(cmd|bat)$/i.test(file)
  if (shell && [file, ...args].some((arg) => /["%!^\r\n]/.test(arg))) {
    throw httpError(502, 'The Windows CLI path contains characters unsupported by the command wrapper.')
  }
  const command = shell ? process.env.ComSpec || 'cmd.exe' : file
  const argv = shell ? ['/d', '/v:off', '/s', '/c', '"' + [file, ...args].map((arg) => '"' + arg + '"').join(' ') + '"'] : args
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, {
      cwd, windowsHide: true, windowsVerbatimArguments: shell, detached: !windows,
      stdio,
    })
    let failure
    const stop = (message, status = 502) => {
      if (failure) return
      failure = httpError(status, message)
      if (!child.pid) return
      if (!windows) {
        try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill() }
      } else if (shell || stdio !== 'ignore') {
        const killer = spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' })
        killer.once('error', () => child.kill())
        killer.once('close', () => { if (child.exitCode === null) child.kill() })
      } else child.kill()
    }
    const timer = setTimeout(() => stop('The local process timed out.', 504), timeout)
    child.once('error', () => {
      clearTimeout(timer)
      reject(httpError(502, 'The local process could not start.'))
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (failure) reject(failure)
      else if (code) reject(httpError(502, 'The local process exited with code ' + code + '.'))
      else if (code === null) reject(httpError(502, 'The local process was interrupted.'))
      else resolve()
    })
  })
}

async function fetchJson(url, options, timeout, label) {
  let response
  try {
    response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(timeout) })
    if (!response.ok) {
      await response.body?.cancel()
      throw httpError(502, label + ' returned HTTP ' + response.status + '.')
    }
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > 1024 * 1024) throw httpError(502, label + ' returned too much data.')
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    if (error.status) throw error
    if (error.name === 'TimeoutError' || error.name === 'AbortError') throw httpError(504, label + ' timed out.')
    throw httpError(502, label + ' could not be reached or did not return valid JSON.')
  }
}

export async function ollamaModels(url) {
  const data = await fetchJson(endpoint(url, 'ollamaUrl') + '/models', {}, 3000, 'Ollama')
  const rows = Array.isArray(data?.data) ? data.data : data?.models
  if (!Array.isArray(rows)) throw httpError(502, 'Ollama did not return a model list.')
  return [...new Set(rows.map((row) => cleanText(row?.id ?? row?.name ?? row?.model, 180)).filter(Boolean))].sort()
}

export async function complete(provider, config, system, prompt) {
  if (provider === 'local-cli') {
    const file = (await detectCli())[config.cliTool]
    if (!file) throw httpError(422, 'The ' + config.cliTool + ' CLI was not found on PATH.')
    const directory = await mkdtemp(join(tmpdir(), 'vinyl-cli-'))
    const output = join(directory, 'reply.txt')
    const input = join(directory, 'prompt.txt')
    const log = join(directory, 'stdout.txt')
    try {
      await writeFile(input, system + '\n\n' + prompt, { mode: 0o600 })
      const args = config.cliTool === 'codex'
        ? ['exec', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="medium"', '--skip-git-repo-check', '-s', 'read-only', '-o', output, '-']
        : ['-p', '--tools', '']
      const stdin = await open(input, 'r')
      try {
        const stdout = await open(log, 'w', 0o600)
        try {
          await runProcess(file, args, { stdio: [stdin.fd, stdout.fd, 'ignore'], cwd: directory, timeout: 90_000 })
        } finally { await stdout.close() }
      } finally { await stdin.close() }
      const hasReply = config.cliTool === 'codex' && await stat(output).then((info) => info.size > 0, () => false)
      const reply = hasReply ? output : log
      if ((await stat(reply)).size > 512 * 1024) throw httpError(502, 'The CLI reply exceeded its output limit.')
      return await readFile(reply, 'utf8')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
  const local = provider === 'ollama'
  const model = local ? config.ollamaModel : config.model
  if (!model) throw httpError(422, 'Choose a model before generating.')
  const base = local ? config.ollamaUrl : config.baseUrl
  const headers = { 'Content-Type': 'application/json' }
  if (!local && config.apiKey) headers.Authorization = 'Bearer ' + config.apiKey
  const data = await fetchJson(base + '/chat/completions', {
    method: 'POST', headers,
    body: JSON.stringify({
      model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
    }),
  }, 120_000, local ? 'Ollama' : 'The AI provider')
  const content = data?.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((part) => typeof part?.text === 'string' ? part.text : '').join('')
  throw httpError(502, 'The AI provider returned an empty completion.')
}

export function readCompletion(raw) {
  const source = raw.trim()
  for (const candidate of [source, ...Array.from(source.matchAll(/\x60{3}(?:json)?\s*([\s\S]*?)\x60{3}/gi), (match) => match[1])]) {
    try {
      const data = JSON.parse(candidate)
      if (isRecord(data)) return data
    } catch { /* Look for a complete JSON object in the reply. */ }
  }
  let start = -1
  let level = 0
  let quoted = false
  let escaped = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (start < 0) {
      if (char === '{') { start = i; level = 1 }
      continue
    }
    if (quoted) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') quoted = false
      continue
    }
    if (char === '"') quoted = true
    else if (char === '{') level++
    else if (char === '}' && --level === 0) {
      try { return JSON.parse(source.slice(start, i + 1)) } catch { start = -1 }
    }
  }
  throw httpError(502, 'The AI reply did not contain a valid JSON object.')
}
