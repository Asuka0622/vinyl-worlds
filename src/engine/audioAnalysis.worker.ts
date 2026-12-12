/// <reference lib="webworker" />
import type { StudioAudioFeatures } from '../types'

const worker = self as unknown as DedicatedWorkerGlobalScope
const size = 1024
const hop = 256
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const bits = Math.log2(size)
const reverse = Uint16Array.from({ length: size }, (_, index) => {
  let output = 0
  for (let bit = 0; bit < bits; bit++) output = (output << 1) | ((index >> bit) & 1)
  return output
})
const window = Float32Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(i * 2 * Math.PI / (size - 1)))
const cosines = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos(-i * 2 * Math.PI / size))
const sines = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin(-i * 2 * Math.PI / size))

function fft(real: Float64Array, imag: Float64Array) {
  for (let width = 2; width <= size; width *= 2) {
    const half = width / 2
    for (let start = 0; start < size; start += width) {
      for (let i = 0; i < half; i++) {
        const a = start + i
        const b = a + half
        const phase = i * size / width
        const u = real[b] * cosines[phase] - imag[b] * sines[phase]
        const v = real[b] * sines[phase] + imag[b] * cosines[phase]
        real[b] = real[a] - u
        imag[b] = imag[a] - v
        real[a] += u
        imag[a] += v
      }
    }
  }
}

function estimateTempo(flux: number[], rate: number) {
  if (flux.length < rate * 4) return
  const filtered = flux.map((value, i) => {
    let context = 0
    for (let j = -8; j <= 8; j++) context += flux[Math.max(0, Math.min(flux.length - 1, i + j))]
    return Math.max(0, value - context / 17)
  })
  const average = filtered.reduce((sum, value) => sum + value, 0) / filtered.length
  const pulse = filtered.map((value) => value - average)
  if (pulse.reduce((sum, value) => sum + value ** 2, 0) < .003) return
  const shortest = Math.max(1, Math.floor(rate * 60 / 190))
  const longest = Math.ceil(rate * 60 / 48)
  const correlations = new Float32Array(longest * 2 + 2)
  for (let lag = shortest - 1; lag < correlations.length; lag++) {
    let cross = 0
    let a2 = 0
    let b2 = 0
    for (let i = lag; i < pulse.length; i++) {
      const a = pulse[i]
      const b = pulse[i - lag]
      cross += a * b
      a2 += a * a
      b2 += b * b
    }
    correlations[lag] = cross / Math.sqrt(a2 * b2 + 1e-12)
  }
  let best = 0
  let quality = .22
  for (let lag = shortest; lag <= longest; lag++) {
    const peak = correlations[lag]
    if (peak < correlations[lag - 1] || peak < correlations[lag + 1]) continue
    const bpm = rate * 60 / lag
    const score = peak + Math.max(0, correlations[lag * 2]) * .23
      - Math.abs(Math.log2(bpm / 112)) * .15
    if (score > quality) { best = lag; quality = score }
  }
  if (!best) return
  const left = correlations[best - 1]
  const right = correlations[best + 1]
  const curvature = left - 2 * correlations[best] + right
  const offset = curvature ? .5 * (left - right) / curvature : 0
  return Math.min(190, Math.max(48, Math.round(rate * 60 / (best + offset))))
}

function analyze(samples: Float32Array, rate: number, rms: number): StudioAudioFeatures {
  const real = new Float64Array(size)
  const imag = new Float64Array(size)
  const previous = new Float64Array(size / 2)
  const flux: number[] = []
  let low = 0, total = 0, center = 0
  for (let frame = 0; frame < samples.length; frame += hop) {
    for (let i = 0; i < size; i++) real[reverse[i]] = (samples[frame + i] ?? 0) * window[i]
    imag.fill(0)
    fft(real, imag)
    let onset = 0
    for (let i = 2; i < size / 2; i++) {
      const frequency = i * rate / size
      const magnitude = Math.hypot(real[i], imag[i])
      const power = magnitude ** 2
      const log = Math.log1p(magnitude * .4)
      onset += Math.max(0, log - previous[i]) * (frequency < 220 ? 2.2 : frequency < 2200 ? 1 : .58)
      previous[i] = log
      if (frequency <= 620) low += power
      total += power
      center += power * frequency
    }
    flux.push(frame ? onset : 0)
  }
  const round = (value: number) => Math.round(clamp(value) * 100) / 100
  const centroid = center / Math.max(1e-8, total)
  const bpm = rms > .002 ? estimateTempo(flux, rate / hop) : undefined
  return {
    bpm,
    energy: round((20 * Math.log10(Math.max(rms, .00001)) + 46) / 42),
    brightness: round(Math.log2(1 + centroid / 180) / 4.35),
    warmth: round(total > 1e-8 ? (low / total) ** .69 : 0),
  }
}

worker.onmessage = (event: MessageEvent<{ samples: Float32Array; rate: number; rms: number }>) => {
  const { samples, rate, rms } = event.data
  worker.postMessage(analyze(samples, rate, rms))
}
