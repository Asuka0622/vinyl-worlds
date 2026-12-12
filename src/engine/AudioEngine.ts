import type { AudioFeatures, MusicProfile, StudioAudioFeatures, TrackId, TrackItem } from '../types'
import { SILENCE } from '../types'
import { deleteAudioBinding, listAudioBindings, putAudioBinding, type StoredAudio } from './audioLibrary'
import { clamp01, random } from './geometry'
import type { synthesizeScore } from './score'

interface LocalAudio extends StoredAudio {
  buffer?: Promise<AudioBuffer>
}

export interface AnalyzedAudio {
  file: File
  buffer: AudioBuffer
  features: StudioAudioFeatures
}

export class AudioEngine {
  private context?: AudioContext
  private resuming?: Promise<void>
  private master?: GainNode
  private bus?: DynamicsCompressorNode
  private analyser?: AnalyserNode
  private capture?: MediaStreamAudioDestinationNode
  private source?: AudioBufferSourceNode
  private recordNoise?: AudioBufferSourceNode
  private gate?: GainNode
  private noise?: AudioBuffer
  private spectrum?: Uint8Array<ArrayBuffer>
  private waveform?: Float32Array<ArrayBuffer>
  private readonly synth = new Map<TrackId, { track: TrackItem; buffer: Promise<AudioBuffer> }>()
  private readonly local = new Map<TrackId, LocalAudio>()
  private readonly uploads = new Map<TrackId, symbol>()
  private track: TrackItem
  private profile?: MusicProfile
  private startedAt = 0
  private sourcePosition = 0
  private runningSince?: number
  private offset = 0
  private level = 0.72
  private operation = 0
  private requested = false
  private features = { ...SILENCE }
  private previousBass = 0
  onEnded = () => {}

  constructor(track: TrackItem) {
    this.track = track
  }

  private createContext() {
    if (this.context) return this.context
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    const bus = ctx.createDynamicsCompressor()
    bus.threshold.value = -14
    bus.knee.value = 17
    bus.ratio.value = 2.8
    bus.attack.value = 0.011
    bus.release.value = 0.23
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.72
    analyser.minDecibels = -85
    analyser.maxDecibels = -22
    const master = ctx.createGain()
    master.gain.value = this.level ** 1.65
    const destination = ctx.createMediaStreamDestination()
    bus.connect(analyser).connect(master)
    master.connect(ctx.destination)
    master.connect(destination)
    this.context = ctx
    this.bus = bus
    this.analyser = analyser
    this.master = master
    this.capture = destination
    this.spectrum = new Uint8Array(analyser.frequencyBinCount)
    this.waveform = new Float32Array(analyser.fftSize)
    this.noise = this.makeVinylNoise(ctx)
    ctx.addEventListener('statechange', () => {
      const buffer = this.source?.buffer
      if (ctx.state !== 'running' || !buffer) return
      const heard = this.sourcePosition + Math.max(0, ctx.currentTime - this.startedAt)
      if (Math.abs(this.playhead - heard) > 0.10) this.startSource(ctx, buffer)
    })
    return ctx
  }

  async playSfx(kind:import('./WorldInteraction').InteractionKind) {
    await this.activate()
    const context=this.context!, bus=this.bus!, now=context.currentTime
    const tones=kind==='tree'?[1320,1760,1980,2640]:kind==='train'?[392,494,587]:kind==='pillar'?[73,147,213,331,589,886]:kind==='water'?[790,1570]:kind==='creature'?[1175,1568,1319,1760]:kind==='fire'?[]:[294,440,883]
    const length=kind==='pillar'?3.3:kind==='creature'?.17:kind==='water'?.4:kind==='train'?1.35:1.75
    tones.forEach((pitch,index)=>{
      const start=now+index*(kind==='creature'?.085:kind==='tree'?.066:.007)
      const tone=context.createOscillator(), gain=context.createGain()
      tone.frequency.setValueAtTime(pitch*(kind==='water'?.55:kind==='train'?.93:1),start)
      tone.frequency.exponentialRampToValueAtTime(pitch,start+.073)
      gain.gain.setValueAtTime(0,start)
      gain.gain.linearRampToValueAtTime(.09/(1+index*.46),start+(kind==='train'?.2:.009))
      gain.gain.exponentialRampToValueAtTime(.0001,start+length)
      tone.connect(gain).connect(bus); tone.start(start); tone.stop(start+length)
    })
    if(kind==='water'||kind==='fire') {
      const noise=context.createBufferSource(), filter=context.createBiquadFilter(), gain=context.createGain()
      noise.buffer=context.createBuffer(1,Math.floor(context.sampleRate*.5),context.sampleRate)
      const samples=noise.buffer.getChannelData(0)
      for(let index=0;index<samples.length;index++) samples[index]=(Math.random()-.5)*(kind==='fire'&&Math.random()<.003?7:1)
      filter.frequency.value=kind==='fire'?2100:1050
      gain.gain.setValueAtTime(.17,now); gain.gain.exponentialRampToValueAtTime(.0001,now+(kind==='fire'?.48:.21))
      noise.connect(filter).connect(gain).connect(bus); noise.start()
    }
  }

  async activate() {
    const context = this.createContext()
    if (context.state === 'running') return
    return this.resuming ??= context.resume().finally(() => { this.resuming = undefined })
  }

  prepare(track = this.track, profile = track === this.track ? this.profile : undefined): Promise<AudioBuffer> {
    const clip = this.local.get(track.id)
    if (clip) {
      this.local.delete(track.id)
      this.local.set(track.id, clip)
      if (!clip.buffer) {
        clip.buffer = this.decode(clip.file).catch(() => {
          if (this.local.get(track.id) === clip) {
            this.local.delete(track.id)
            void deleteAudioBinding(track.id).catch(() => {})
          }
          return this.prepare(track, profile)
        })
        this.trimLocalBuffers()
      }
      return clip.buffer
    }
    const cached = this.synth.get(track.id)
    if (cached?.track === track) return cached.buffer
    const promise = new Promise<AudioBuffer>((resolve, reject) => {
      const worker = new Worker(new URL('./score.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<ReturnType<typeof synthesizeScore>>) => {
        worker.terminate()
        try {
          const { mix, sampleRate } = event.data
          const buffer = new AudioBuffer({ numberOfChannels: 2, length: mix[0].length, sampleRate })
          buffer.copyToChannel(mix[0], 0)
          buffer.copyToChannel(mix[1], 1)
          resolve(buffer)
        } catch (error) {
          reject(error)
        }
      }
      worker.onerror = (event) => {
        worker.terminate()
        reject(new Error(event.message || 'The procedural score could not be prepared.'))
      }
      worker.postMessage({ track, profile })
    })
    this.synth.delete(track.id)
    this.synth.set(track.id, { track, buffer: promise })
    if (this.synth.size > 6) this.synth.delete(this.synth.keys().next().value!)
    void promise.catch(() => { if (this.synth.get(track.id)?.buffer === promise) this.synth.delete(track.id) })
    return promise
  }

  private async decode(file: File) {
    const context = this.createContext()
    return context.decodeAudioData(await file.arrayBuffer())
  }

  async inspectFile(file: File): Promise<AnalyzedAudio> {
    const buffer = await this.decode(file)
    const stride = Math.max(1, Math.floor(buffer.sampleRate / 12_000))
    const rate = buffer.sampleRate / stride
    const length = Math.min(Math.floor(buffer.length / stride), Math.floor(rate * 48))
    const first = Math.min(Math.max(0, Math.floor(buffer.length / stride) - length), Math.round(rate * 3)) * stride
    const samples = new Float32Array(length)
    let square = 0
    const channels = Math.min(2, buffer.numberOfChannels)
    for (let channel = 0; channel < channels; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < length; i++) {
        let sum = 0
        const frame = first + i * stride
        for (let j = 0; j < stride; j++) {
          const sample = data[frame + j]
          sum += sample
          square += sample ** 2
        }
        samples[i] += sum / (channels * stride)
      }
    }
    const rms = Math.sqrt(square / Math.max(1, length * channels * stride))
    const features = await new Promise<StudioAudioFeatures>((resolve, reject) => {
      const worker = new Worker(new URL('./audioAnalysis.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<StudioAudioFeatures>) => {
        worker.terminate()
        resolve(event.data)
      }
      worker.onerror = () => {
        worker.terminate()
        reject(new Error('Audio analysis could not finish.'))
      }
      worker.postMessage({ samples, rate, rms }, [samples.buffer])
    })
    return { file, buffer, features }
  }

  async restoreAudio() {
    for (const clip of await listAudioBindings()) {
      if (!this.local.has(clip.id)) this.local.set(clip.id, clip)
    }
  }

  private trimLocalBuffers() {
    const cached = [...this.local.values()].filter((clip) => clip.buffer && clip.id !== this.track.id)
    for (const clip of cached.slice(0, Math.max(0, cached.length - 3))) delete clip.buffer
  }

  async bindAudio(id: TrackId, file: File, buffer: AudioBuffer, persist = true) {
    this.uploads.delete(id)
    if (this.track.id === id) {
      this.pause()
      this.offset = 0
    }
    const clip = { id, file, name: file.name, duration: buffer.duration }
    this.local.delete(id)
    this.local.set(id, { ...clip, buffer: Promise.resolve(buffer) })
    this.trimLocalBuffers()
    if (persist) await putAudioBinding(clip)
  }

  forgetTrack(id: TrackId) {
    this.uploads.delete(id)
    this.synth.delete(id)
    const bound = this.local.delete(id)
    return bound ? deleteAudioBinding(id) : Promise.resolve()
  }

  private makeVinylNoise(ctx: AudioContext) {
    const rate = ctx.sampleRate
    const noise = ctx.createBuffer(2, rate * 5, rate)
    const rng = random(3615)
    for (let channel = 0; channel < noise.numberOfChannels; channel++) {
      const data = noise.getChannelData(channel)
      let low = 0
      let pop = 0
      for (let i = 0; i < data.length; i++) {
        const white = rng() * 2 - 1
        low = low * 0.92 + white * 0.08
        if (rng() < 0.00052) pop = rng() ** 3 * 0.14
        pop *= 0.949
        data[i] = low * 0.022 + white * 0.002 + white * pop
      }
    }
    return noise
  }

  needleDrop() {
    const context = this.context
    if (!context || context.state !== 'running') return
    const time = context.currentTime + 0.006
    const dust = context.createBufferSource()
    dust.buffer = this.noise!
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1550, time)
    filter.frequency.exponentialRampToValueAtTime(290, time + 0.14)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0.95, time)
    envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.23)
    dust.connect(filter).connect(envelope).connect(this.bus!)
    dust.start(time, 0.91, 0.23)
    const thump = context.createOscillator()
    const impulse = context.createGain()
    thump.frequency.setValueAtTime(148, time)
    thump.frequency.exponentialRampToValueAtTime(42, time + 0.10)
    impulse.gain.setValueAtTime(0.0001, time)
    impulse.gain.exponentialRampToValueAtTime(0.051, time + 0.012)
    impulse.gain.exponentialRampToValueAtTime(0.0001, time + 0.17)
    thump.connect(impulse).connect(this.bus!)
    thump.start(time)
    thump.stop(time + 0.18)
  }

  private halt() {
    const start = this.context?.currentTime ?? 0
    const source = this.source
    const noise = this.recordNoise
    this.source = this.recordNoise = undefined
    this.gate?.gain.setTargetAtTime(0, start, 0.008)
    source?.stop(start + 0.032)
    noise?.stop(start + 0.032)
    this.gate = undefined
  }

  switchTrack(track: TrackItem, profile?: MusicProfile) {
    this.pause()
    this.track = track
    this.profile = profile
    this.offset = 0
    this.features = { ...SILENCE }
    this.previousBass = 0
  }

  async loadFile(file: File, persist: boolean) {
    const track = this.track.id
    const request = Symbol()
    this.uploads.set(track, request)
    const buffer = await this.decode(file)
    if (this.uploads.get(track) !== request) return { accepted: false, active: false, name: file.name }
    let storageError = false
    await this.bindAudio(track, file, buffer, persist).catch(() => { storageError = true })
    return { accepted: true, active: this.track.id === track, name: file.name, storageError }
  }

  startClock() {
    if (this.runningSince !== undefined) return
    if (this.offset >= this.duration) this.offset = 0
    this.runningSince = performance.now()
  }

  private finish() {
    this.runningSince = undefined
    this.offset = this.duration
    this.requested = false
    this.operation++
    this.halt()
    this.onEnded()
  }

  private startSource(context: AudioContext, buffer: AudioBuffer) {
    this.halt()
    const lead = 0.012
    const position = this.playhead + lead
    const loop = !this.local.has(this.track.id)
    if (!loop && position >= buffer.duration) {
      this.finish()
      return
    }
    const when = context.currentTime + lead
    const source = context.createBufferSource()
    const gate = context.createGain()
    source.buffer = buffer
    source.loop = loop
    source.connect(gate).connect(this.bus!)
    gate.gain.setValueAtTime(0, when)
    gate.gain.linearRampToValueAtTime(1, when + 0.048)
    source.onended = () => {
      if (this.source === source) this.finish()
    }
    source.start(when, loop ? position % buffer.duration : position)
    const noise = context.createBufferSource()
    noise.buffer = this.noise!
    noise.loop = true
    const crackle = context.createGain()
    crackle.gain.value = 0.18
    noise.connect(crackle).connect(gate)
    noise.start(when)
    this.startedAt = when
    this.sourcePosition = position
    this.source = source
    this.gate = gate
    this.recordNoise = noise
  }

  async play() {
    if (this.requested) return
    this.startClock()
    this.requested = true
    const operation = ++this.operation
    try {
      const [buffer] = await Promise.all([this.prepare(), this.activate()])
      if (operation !== this.operation) return
      this.startSource(this.context!, buffer)
    } catch (error) {
      if (operation !== this.operation) return
      this.requested = false
      throw error
    }
  }

  pause() {
    this.offset = this.position
    this.runningSince = undefined
    this.operation++
    this.requested = false
    this.halt()
  }

  seek(seconds: number) {
    if (!Number.isFinite(seconds)) return Promise.resolve()
    const advance = this.runningSince !== undefined
    const resumeSound = this.requested
    this.pause()
    this.offset = Math.max(0, Math.min(this.duration, seconds))
    if (advance) this.runningSince = performance.now()
    if (resumeSound) return this.play()
    return Promise.resolve()
  }

  volume(value: number) {
    this.level = clamp01(value)
    if (this.context && this.master) this.master.gain.setTargetAtTime(this.level ** 1.65, this.context.currentTime, 0.035)
  }

  sample(dt: number): AudioFeatures {
    if (this.runningSince !== undefined && this.local.has(this.track.id) && this.playhead >= this.duration) this.finish()
    const ctx = this.context
    const analyser = this.analyser
    const spectrum = this.spectrum
    const waveform = this.waveform
    if (!ctx || !analyser || !spectrum || !waveform) return SILENCE
    const step = ctx.sampleRate / analyser.fftSize
    analyser.getByteFrequencyData(spectrum)
    analyser.getFloatTimeDomainData(waveform)
    const band = (low: number, high: number) => {
      const floor = Math.max(1, Math.ceil(low / step))
      const cap = Math.min(spectrum.length, Math.ceil(high / step))
      let sum = 0
      let peak = 0
      for (let i = floor; i < cap; i++) {
        const value = spectrum[i] / 255
        sum += value
        peak = Math.max(peak, value)
      }
      return clamp01(0.68 * peak + 0.32 * sum / Math.max(1, cap - floor))
    }
    let square = 0
    for (let i = 0; i < waveform.length; i += 3) square += waveform[i] ** 2
    const amount = 1 - Math.exp(-dt * 10)
    const bass = band(33, 195)
    this.features.bass += (bass - this.features.bass) * amount
    this.features.mid += (band(196, 1800) - this.features.mid) * amount
    this.features.treble += (band(1800, 10000) - this.features.treble) * amount
    this.features.energy += (clamp01(Math.sqrt(square * 3 / waveform.length) * 5.8) - this.features.energy) * amount
    this.features.beat = Math.max(this.features.beat * Math.exp(-dt * 8), clamp01((bass - this.previousBass) * 2.6))
    this.previousBass += (bass - this.previousBass) * (1 - Math.exp(-dt * 4.6))
    return this.features
  }

  private get playhead() {
    if (this.runningSince === undefined) return this.offset
    return this.offset + (performance.now() - this.runningSince) * 0.001
  }

  get position() {
    const current = this.playhead
    return current > this.duration && !this.local.has(this.track.id) ? current % this.duration : Math.min(this.duration, current)
  }

  get duration() { return this.local.get(this.track.id)?.duration ?? this.track.duration }
  get name() { return this.local.get(this.track.id)?.name ?? null }
  get status() {
    return {
      context: this.context?.state ?? 'idle',
      source: this.name ? 'local' : 'procedural',
      playing: this.source !== undefined,
      pending: this.requested && !this.source,
      position: this.position,
      duration: this.duration,
      features: { ...this.features },
    }
  }

  get recordingStream() {
    this.createContext()
    return this.capture!.stream
  }
}
