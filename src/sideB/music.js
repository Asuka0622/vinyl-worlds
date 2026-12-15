// Original eight-bar miniature in D yo (D, E, G, A, B). The sound clock, not
// the render loop, drives the score. Walking indoors changes the same mix.
const pulse = 60 / 72 / 2
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
const roots = [50, 47, 43, 45, 50, 43, 45, 50]
const phrases = [
  [62, 0, 69, 71, 0, 69, 0, 67],
  [64, 0, 0, 62, 59, 0, 0, 0],
  [67, 0, 69, 0, 74, 0, 71, 69],
  [64, 0, 0, 0, 0, 62, 64, 0],
  [62, 0, 69, 71, 0, 74, 0, 76],
  [79, 0, 0, 76, 74, 0, 71, 0],
  [69, 0, 64, 0, 67, 0, 64, 0],
  [62, 0, 0, 0, 0, 0, 0, 0],
]

export function createMusic() {
  let ctx, master, strings, air, echo, reply, timer
  let muted = false,
    indoor = false,
    finale = false,
    returned = false
  let beat = 0,
    next = 0,
    lastCue = -1

  function bus(target, volume) {
    const gain = ctx.createGain()
    gain.gain.value = volume
    gain.connect(target)
    return gain
  }
  function ease(param, value, time = 0.12) {
    param.setTargetAtTime(value, ctx.currentTime, time)
  }
  function partial(target, freq, at, strength, attack, decay, bend = 0) {
    const voice = ctx.createOscillator()
    const env = bus(target, 0)
    voice.frequency.setValueAtTime(freq + bend, at)
    if (bend) voice.frequency.exponentialRampToValueAtTime(freq, at + attack + 0.06)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(strength, at + attack)
    env.gain.exponentialRampToValueAtTime(0.00001, at + attack + decay)
    voice.connect(env)
    voice.start(at)
    voice.stop(at + attack + decay + 0.02)
  }
  function pluck(note, at, volume = 0.12) {
    const f = hz(note)
    partial(strings, f, at, volume, 0.009, 2.65, f * 0.009)
    partial(strings, f * 2.003, at, volume * 0.36, 0.004, 1.1)
    partial(strings, f * 3.012, at, volume * 0.16, 0.002, 0.38)
  }
  function bell(note, at, volume, length) {
    // Slightly inharmonic upper modes give the glass and bronze different tails.
    const f = hz(note)
    for (const [mode, gain, decay] of [
      [1, 1, 1],
      [1.006, 0.34, 0.69],
      [2.71, 0.24, 0.52],
      [4.13, 0.1, 0.27],
    ]) {
      partial(echo, f * mode, at, volume * gain, 0.008, length * decay)
    }
  }
  function schedule() {
    const now = ctx.currentTime
    // Do not replay missed measures when the tab's timers resume.
    if (next < now) {
      const skipped = Math.ceil((now - next) / pulse)
      beat += skipped
      next += skipped * pulse
    }
    while (next < now + 0.32) {
      const bar = (beat >> 3) % 8,
        step = beat % 8
      const note = phrases[bar][step]
      if (step === 0) {
        const f = hz(roots[bar])
        partial(strings, f, next, 0.086, 0.68, 5.8)
        partial(strings, f * 1.501, next, 0.041, 0.88, 5.3)
        partial(strings, f * 2.005, next, 0.021, 0.66, 4.7)
      }
      if (note) pluck(note, next, step === 0 ? 0.15 : 0.103)
      if (finale && !returned && step % 2 === 1) {
        const high = phrases[bar][0] + 12
        partial(reply, hz(high), next + 0.06, 0.085, 0.11, 2.9)
      }
      beat++
      next += pulse
    }
  }
  function ambience() {
    const buffer = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    // Slow gusts and smaller surface ripples share one stereo noise source.
    for (const [center, depth, rate, gain] of [
      [380, 180, 0.073, 0.115],
      [1450, 410, 0.29, 0.035],
    ]) {
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = center
      band.Q.value = 0.94
      const lfo = ctx.createOscillator()
      lfo.frequency.value = rate
      lfo.connect(bus(band.frequency, depth))
      lfo.start()
      noise.connect(band).connect(bus(air, gain))
    }
    noise.start()
  }
  function start() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return
      ctx = new Audio()
      master = bus(ctx.destination, 0)
      echo = bus(master, 0.85)
      const delay = ctx.createDelay(1)
      delay.delayTime.value = pulse * 0.75
      echo.connect(delay)
      delay.connect(bus(master, 0.19))
      delay.connect(bus(delay, 0.27))
      strings = ctx.createBiquadFilter()
      strings.type = 'lowpass'
      strings.frequency.value = indoor ? 940 : 3800
      strings.Q.value = -0.8
      strings.connect(echo)
      air = bus(master, indoor ? 0.19 : 0.72)
      reply = bus(strings, 0)
      ambience()
      ease(master.gain, muted ? 0 : 0.69, 0.23)
      next = ctx.currentTime + 0.045
      schedule()
      timer = setInterval(schedule, 100)
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }
  function mute(value) {
    muted = !!value
    if (ctx) ease(master.gain, muted ? 0 : 0.69, 0.045)
  }
  function inside(value) {
    if (!!value === indoor) return
    indoor = !!value
    if (!ctx) return
    ease(strings.frequency, indoor ? 940 : 3800, 0.24)
    ease(air.gain, indoor ? 0.19 : 0.72, 0.28)
  }
  function interact(key) {
    if (!ctx || !key) return
    const t = ctx.currentTime + 0.01
    if (key === 'light') {
      finale = true
      if (!returned) ease(reply.gain, 0.9, 1.2)
    }
    if (key === 'return') {
      returned = true
      ease(reply.gain, 0, 0.9)
    }
    if (t - lastCue < 0.22 && key !== 'return') return
    lastCue = t
    switch (key) {
      case 'door':
        pluck(50, t, 0.09)
        pluck(57, t + 0.18, 0.08)
        break
      case 'tea':
        bell(88, t, 0.067, 2.7)
        bell(83, t + 0.13, 0.063, 2.4)
        bell(86, t + 0.43, 0.041, 3.4)
        break
      case 'shrine':
        bell(50, t, 0.17, 7.8)
        bell(69, t + 0.24, 0.071, 4.6)
        break
      case 'boat':
        ;[55, 62, 67].forEach((n, i) => pluck(n, t + i * 0.15, 0.125))
        break
      case 'off':
        pluck(59, t, 0.083)
        break
      case 'light':
        ;[62, 64, 67, 69, 71, 74].forEach((n, i) => bell(n, t + i * pulse * 0.68, 0.061, 3.6))
        break
      case 'return':
        ;[74, 69, 64, 62, 50].forEach((n, i) => pluck(n, t + i * pulse, 0.13))
        bell(86, t + pulse * 4, 0.046, 5)
        break
    }
  }
  function dispose() {
    clearInterval(timer)
    if (ctx) ctx.close().catch(() => {})
    ctx = null
  }
  return { start, mute, interact, inside, dispose }
}
