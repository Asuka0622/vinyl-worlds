import type { MusicProfile, TrackItem } from '../types'
import { random } from './seededRandom'

type Voice = 'koto' | 'reed' | 'bell' | 'strings' | 'bass'

interface Instrument {
  attack: number
  type: 'triangle' | 'sine'
  partials: [ratio: number, gain: number][]
  drift: number
}

const instruments: Record<Voice, Instrument> = {
  koto: { attack: 0.004, type: 'triangle', partials: [[1, 0.81], [2.002, 0.19], [3.008, 0.10], [5.01, 0.05]], drift: 7 },
  reed: { attack: 0.065, type: 'sine', partials: [[1, 0.72], [2, 0.20], [3, 0.12], [4, 0.05]], drift: 19 },
  bell: { attack: 0.005, type: 'sine', partials: [[1, 0.90], [2.005, 0.22], [3.997, 0.13], [6.71, 0.07]], drift: 0 },
  strings: { attack: 0.17, type: 'sine', partials: [[1, 0.63], [1.003, 0.27], [2, 0.13], [3, 0.06]], drift: 2 },
  bass: { attack: 0.021, type: 'triangle', partials: [[1, 0.77], [2.001, 0.15]], drift: 0 },
}

type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]
const sampleRate = 32_000

function tone(mix: Stereo, voice: Voice, pitch: number, at: number, duration: number, volume: number, pan: number) {
  const instrument = instruments[voice]
  const phaseStep = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) / sampleRate
  const start = Math.round(at * sampleRate)
  const [left, right] = mix
  const gainL = Math.cos((pan + 1) * Math.PI * 0.25)
  const gainR = Math.sin((pan + 1) * Math.PI * 0.25)
  const attack = Math.max(1, Math.round(instrument.attack * sampleRate))
  const sustained = voice === 'strings' || voice === 'reed'
  for (const [i, [ratio, level]] of instrument.partials.entries()) {
    const release = Math.round(duration * (1 - 0.13 * i) * sampleRate)
    const settle = Math.max(1, Math.round(release * 0.22))
    const triangle = i === 0 && instrument.type === 'triangle'
    const peak = volume * level * (triangle ? 0.91 : 1)
    const plateau = sustained ? 0.62 : 0.28
    const rise = (peak / 0.0001) ** (1 / attack)
    const decay = plateau ** (1 / settle)
    const tail = (0.0001 / (peak * plateau)) ** (1 / Math.max(1, release - settle))
    const step = phaseStep * ratio
    const driftDecay = Math.exp(-1 / (sampleRate * (voice === 'reed' ? 0.073 : 0.038)))
    const length = Math.min(release + attack, left.length - start)
    let drift = 2 ** ((voice === 'reed' ? -instrument.drift : instrument.drift) / 1200) - 1
    let envelope = 0.0001
    let phase = 0
    for (let frame = 0; frame < length; frame++) {
      phase += step * (1 + drift)
      drift *= driftDecay
      envelope *= frame < attack ? rise : frame < attack + settle ? decay : tail
      const wave = Math.sin(phase) - (triangle ? Math.sin(phase * 3) / 9 : 0)
      const signal = wave * envelope
      left[start + frame] += signal * gainL
      right[start + frame] += signal * gainR
    }
  }
}

const themes: Record<MusicProfile['style'], {
  beats: number
  step: number
  lead: Voice
  accent: Voice
  chords: number[][]
  melody: [offset: number, pitch: number, length: number][][]
}> = {
  dragon: {
    beats:4,step:.75,lead:'koto',accent:'bell',
    chords:[[38,45,57,62,66],[35,42,54,59,62],[33,40,52,57,61],[38,45,54,62,69]],
    melody:[[[0,74,1.2],[1.5,78,.3],[1.83,81,.8],[3,83,.7]],[[0,81,1],[.33,78,.6],[2,76,1.4]],
      [[0,69,.4],[.5,74,.6],[1.5,76,.35],[1.8,78,1.6]],[[0,76,.7],[1,74,1.9],[3.5,69,.28]]],
  },
  sakura: {
    beats: 4, step: 0.5, lead: 'koto', accent: 'bell',
    chords: [[45, 52, 57, 60, 64], [41, 48, 57, 60, 64], [43, 50, 55, 59, 64], [40, 47, 55, 59, 62]],
    melody: [
      [[0, 69, 0.72], [0.75, 72, 0.48], [1.5, 76, 0.83], [2.75, 74, 0.49], [3.25, 72, 0.68]],
      [[0.25, 69, 1.3], [1.75, 67, 0.67], [2.5, 69, 0.72], [3.5, 72, 0.50]],
      [[0, 79, 0.98], [1.25, 76, 0.60], [2.0, 74, 0.59], [2.75, 72, 0.50], [3.25, 71, 0.63]],
      [[0, 67, 0.88], [1.0, 69, 0.64], [2.0, 64, 1.8]],
      [[0, 76, 0.65], [0.75, 79, 0.73], [1.75, 81, 0.72], [2.75, 79, 0.68], [3.50, 76, 0.49]],
      [[0, 72, 0.68], [1, 74, 0.71], [1.75, 76, 1.03], [3.0, 69, 0.92]],
      [[0.25, 74, 0.63], [1, 76, 0.63], [2.0, 72, 0.60], [2.75, 71, 0.60], [3.5, 67, 0.50]],
      [[0, 69, 1.13], [1.5, 64, 0.61], [2.25, 69, 1.2]],
    ],
  },
  jiangnan: {
    beats: 4, step: 2 / 3, lead: 'reed', accent: 'koto',
    chords: [[43, 50, 55, 59, 62], [40, 47, 55, 59, 64], [36, 48, 52, 55, 62], [38, 45, 50, 57, 64]],
    melody: [
      [[0.45, 74, 1.18], [1.85, 76, 0.82], [2.85, 79, 1.16]],
      [[0.15, 83, 1.08], [1.6, 81, 0.62], [2.5, 79, 1.29]],
      [[0, 76, 1.21], [1.4, 74, 0.74], [2.5, 71, 1.43]],
      [[0.7, 69, 0.78], [1.7, 74, 1.04], [3.10, 76, 0.84]],
      [[0.15, 79, 1.21], [1.7, 81, 0.71], [2.58, 86, 1.13]],
      [[0, 83, 1.2], [1.5, 79, 0.61], [2.27, 81, 1.37]],
      [[0.2, 76, 0.72], [1, 79, 0.87], [2.2, 74, 1.63]],
      [[0.19, 69, 0.79], [1.26, 71, 1.03], [2.5, 67, 1.2]],
    ],
  },
  seatrain: {
    beats: 6, step: 0.5, lead: 'bell', accent: 'strings',
    chords: [[41, 48, 53, 57, 64], [36, 48, 52, 55, 62], [38, 45, 53, 57, 60], [34, 46, 53, 57, 62]],
    melody: [
      [[0, 69, 1.30], [1.50, 72, 0.78], [3, 76, 1.21], [4.75, 77, 1.22]],
      [[0, 76, 1.22], [1.75, 72, 1.19], [3.35, 67, 1.95]],
      [[0, 69, 0.78], [1.0, 72, 0.69], [2.0, 74, 0.85], [3.2, 77, 1.18], [4.77, 81, 1.12]],
      [[0, 79, 1.53], [2.10, 77, 1.20], [3.75, 74, 1.78]],
      [[0, 72, 1.28], [1.5, 77, 1.28], [3.05, 81, 1.22], [4.65, 84, 1.27]],
      [[0, 83, 1.17], [1.5, 79, 0.81], [2.5, 76, 0.71], [3.55, 72, 1.85]],
      [[0.1, 77, 1.27], [1.7, 76, 0.73], [2.8, 72, 0.89], [4.25, 69, 1.65]],
      [[0, 70, 1.08], [1.5, 74, 1.15], [3.1, 77, 1.32], [4.8, 76, 1.1]],
    ],
  },
  nocturne: {
    beats: 4, step: .86, lead: 'bell', accent: 'reed',
    chords: [[42, 49, 57, 61, 66], [45, 52, 56, 61, 64], [38, 45, 54, 57, 61], [40, 47, 56, 59, 66]],
    melody: [
      [[.1, 73, 1.28], [1.74, 69, 1.12], [3.05, 66, .75]],
      [[.37, 76, 1.45], [2.06, 73, .91], [3.19, 71, .65]],
      [[0, 69, 1.65], [1.92, 78, .72], [2.84, 73, 1.03]],
      [[.22, 71, .85], [1.44, 68, .56], [2.25, 66, 1.45]],
      [[0, 78, 1.13], [1.26, 81, .62], [2.08, 76, 1.18], [3.38, 73, .51]],
      [[.14, 76, 1.1], [1.66, 73, 1.09], [3, 69, .76]],
    ],
  },
  starlight: {
    beats: 4, step: .57, lead: 'reed', accent: 'bell',
    chords: [[47, 54, 62, 66, 71], [43, 50, 57, 62, 66], [50, 57, 61, 66, 69], [45, 52, 59, 61, 64]],
    melody: [
      [[0, 74, .6], [.75, 78, .49], [1.5, 81, .86], [2.75, 83, .9]],
      [[.17, 81, .92], [1.37, 78, .7], [2.32, 74, .94]],
      [[0, 76, .65], [.87, 78, .7], [1.87, 85, 1.02], [3.15, 81, .66]],
      [[.16, 76, .72], [1.17, 73, 1.06], [2.83, 71, .82]],
      [[0, 78, .71], [.83, 81, .48], [1.56, 83, 1.05], [2.89, 86, .81]],
      [[.22, 85, .91], [1.48, 81, .69], [2.48, 78, 1.26]],
    ],
  },
}

function finish(mix: Stereo, room: number) {
  const [left, right] = mix
  const delays = [0.0293, 0.0371, 0.0447, 0.0539, 0.0673, 0.0797].map((seconds, i) => ({
    ring: new Float32Array(Math.round(sampleRate * seconds * (0.81 + room * 0.20))),
    cursor: 0, filtered: 0, feedback: 0.52 + room * 0.17 - i * 0.014, balance: i % 2 ? 0.68 : 0.32,
  }))
  const amount = 0.053 + room * 0.023
  for (let i = 0; i < left.length; i++) {
    const l = left[i]
    const r = right[i]
    let reverbL = 0
    let reverbR = 0
    for (const delay of delays) {
      const echo = delay.ring[delay.cursor]
      delay.filtered += (echo - delay.filtered) * 0.36
      delay.ring[delay.cursor] = l * delay.balance + r * (1 - delay.balance) + delay.filtered * delay.feedback
      delay.cursor = delay.cursor + 1 === delay.ring.length ? 0 : delay.cursor + 1
      reverbL += echo * delay.balance
      reverbR += echo * (1 - delay.balance)
    }
    const fade = Math.min(1, i / (sampleRate * 0.16), (left.length - i - 1) / (sampleRate * 0.43))
    left[i] = Math.tanh(l * 0.90 + reverbL * amount) * fade
    right[i] = Math.tanh(r * 0.90 + reverbR * amount) * fade
  }
}

export function synthesizeScore(track: TrackItem, profile?: MusicProfile) {
  const length = Math.round(track.duration * sampleRate)
  const mix: Stereo = [new Float32Array(length), new Float32Array(length)]
  const style = profile?.style ?? (
    track.id === 'sea-train' ? 'seatrain' : track.id === 'jiangnan' ? 'jiangnan' : track.id === 'sakura' ? 'sakura' : 'nocturne'
  )
  const isSea = style === 'seatrain'
  const isRain = style === 'jiangnan'
  const isNight = style === 'nocturne' || style === 'starlight'
  const theme = themes[style]
  const step = profile?.tempo ? 60 / profile.tempo : theme.step
  const bar = theme.beats * step
  const rng = random(isSea ? 191 : isRain ? 337 : 127)
  const notes = Math.round(track.duration / bar)
  for (let i = 0; i < notes; i++) {
    const time = i * bar + 0.045
    const chord = theme.chords[i % theme.chords.length]
    const phrase = theme.melody[i % theme.melody.length]
    if(style==='dragon') tone(mix,'bell',phrase[0][1]+12,time+.41,2.8,.047,.52)
    const crescendo = 0.87 + Math.sin(i * 0.62 - 0.8) * 0.12
    for (const [j, [offset, pitch, length]] of phrase.entries()) {
      const when = time + offset * step + rng() * 0.026
      tone(mix, theme.lead, pitch, when, length * step + 0.25, (0.123 + rng() * 0.027) * crescendo, -0.12)
      if ((j === 0 && i % 2 === 1) || (isSea && j === phrase.length - 1)) {
        tone(mix, theme.accent, pitch - 12, when + 0.043, 0.81, 0.045, 0.28)
      }
    }
    const picking = isSea ? [0, 1, 2, 3, 4, 5] : [0, 0.5, 1.5, 2, 2.75, 3.5]
    for (let j = 0; j < picking.length; j++) {
      const note = chord[[1, 2, 4, 3, 2, 3][j]]
      tone(mix, isSea || isNight ? 'bell' : 'koto', note, time + picking[j] * step + 0.030,
        isSea ? 0.66 : 0.55, (j % 3 ? 0.038 : 0.053) * (0.8 + rng() * 0.29), j % 2 ? 0.35 : -0.32)
    }
    tone(mix, 'bass', chord[0], time, bar * 0.78, isSea ? 0.105 : 0.082, 0)
    if (i % 3 !== 1) tone(mix, 'bass', chord[1] - 12, time + bar * 0.60, bar * 0.42, 0.045, 0.04)
    for (const j of [2, 3, 4]) {
      const pitch = chord[j] - (isRain && j === 3 ? 12 : 0)
      tone(mix, 'strings', pitch, time + 0.128 + j * 0.021, bar * 0.94, (isSea ? 0.042 : 0.024) * crescendo, (j - 3) * 0.48)
    }
  }
  finish(mix, isSea || isNight ? 1 : isRain ? 0.71 : 0.47)
  return { mix, sampleRate }
}
