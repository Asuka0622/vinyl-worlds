import type { BlueprintV2, StudioAudioFeatures, WorldBlueprint } from '../types'

export type ProviderId = 'offline' | 'openai-compatible' | 'ollama' | 'local-cli'
export type StudioMode = 'blueprint' | 'workshop'

export interface ProviderConfig {
  activeProvider: ProviderId
  baseUrl: string
  model: string
  hasApiKey: boolean
  ollamaUrl: string
  ollamaModel: string
  cliTool: 'codex' | 'claude'
}

export type ProviderSettings = Partial<Omit<ProviderConfig, 'hasApiKey'>> & { apiKey?: string }

interface ProviderStatus {
  config: ProviderConfig
  cli: Record<ProviderConfig['cliTool'], boolean>
}

interface SongInput {
  title: string
  artist: string
  lyrics: string
  prompt: string
  provider: ProviderId
  providerOverride: ProviderSettings
  audioFeatures?: StudioAudioFeatures
  coverImageDataUrl?: string
  existingWorldId?: string
  feedback?: string
}

async function api<T>(path: string, method = 'GET', body?: unknown, allowMissing = false): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('无法连接本机工坊服务。请使用 npm run dev:all 启动播放器。')
  }
  if (allowMissing && response.status === 404) return undefined as T
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('无法连接本机工坊服务。请使用 npm run dev:all 启动播放器。')
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? '工坊请求未完成，请重试。')
  return data as T
}

export const getProviders = () => api<ProviderStatus>('/providers')
export const saveProvider = (settings: ProviderSettings) =>
  api<{ config: ProviderConfig }>('/providers/config', 'PUT', settings)
export const getOllamaModels = (ollamaUrl: string) => api<{ models: string[] }>('/providers/ollama-models', 'POST', { ollamaUrl })
export const getSavedWorlds = () => api<{ worlds: WorldBlueprint[] }>('/worlds')
export const deleteSavedWorld = (id: string) => api<void>('/worlds/' + encodeURIComponent(id), 'DELETE', undefined, true)
export const lookupLyrics = (title: string, artist: string) =>
  api<{ found: boolean; lyrics: string; artist: string; album?: string }>('/lyrics/lookup', 'POST', { title, artist })
export const generateWorld = (mode: StudioMode, body: SongInput) =>
  api<{ world: BlueprintV2; providerUsed: ProviderId; summary: string; moduleLines?: number }>(
    mode === 'workshop' ? '/ai/workshop' : '/ai/generate', 'POST', body,
  )
