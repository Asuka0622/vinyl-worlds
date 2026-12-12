const FORMATS = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

export class VideoRecorder {
  private recorder?: MediaRecorder
  private video?: MediaStream
  private timer?: number
  private startedAt = 0
  private limit = 30
  onFinish: (error?: Error) => void = () => {}

  constructor(private readonly canvas: HTMLCanvasElement) {}

  start(audio: MediaStream, filename: string, seconds = 30) {
    if (this.recorder) return
    if (typeof MediaRecorder === 'undefined' || typeof this.canvas.captureStream !== 'function') {
      throw new Error('WebM recording is unavailable in this browser.')
    }
    const mime = FORMATS.find((type) => MediaRecorder.isTypeSupported(type))
    if (!mime) throw new Error('This browser does not support WebM recording.')
    const video = this.canvas.captureStream(30)
    const combined = new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks()])
    const chunks: Blob[] = []
    let failed = false
    try {
      const recorder = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data)
      }
      recorder.onerror = () => {
        failed = true
        this.cleanup()
        this.onFinish(new Error('Video capture failed.'))
      }
      recorder.onstop = () => {
        if (failed) return
        this.cleanup()
        if (chunks.length === 0) {
          this.onFinish(new Error('The recording ended before a frame was available.'))
          return
        }
        const blob = new Blob(chunks, { type: recorder.mimeType })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = filename + '.webm'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 20_000)
        this.onFinish()
      }
      recorder.start(600)
      this.recorder = recorder
      this.video = video
      this.startedAt = performance.now()
      this.limit = seconds
      this.timer = window.setTimeout(() => this.stop(), seconds * 1000)
    } catch (error) {
      video.getTracks().forEach((track) => track.stop())
      throw error
    }
  }

  stop() {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop()
  }

  get active() { return this.recorder !== undefined }
  get remaining() { return this.active ? Math.max(0, this.limit - (performance.now() - this.startedAt) / 1000) : 0 }

  private cleanup() {
    window.clearTimeout(this.timer)
    this.video?.getTracks().forEach((track) => track.stop())
    this.video = this.recorder = undefined
  }
}
