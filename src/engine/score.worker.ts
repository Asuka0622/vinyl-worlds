/// <reference lib="webworker" />
import { synthesizeScore } from './score'
import type { MusicProfile, TrackItem } from '../types'

const worker = self as unknown as DedicatedWorkerGlobalScope
worker.onmessage = (event: MessageEvent<{ track: TrackItem; profile?: MusicProfile }>) => {
  const { track, profile } = event.data
  const score = synthesizeScore(track, profile)
  worker.postMessage(score, score.mix.map((channel) => channel.buffer))
}
