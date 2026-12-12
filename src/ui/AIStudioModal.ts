import type { AnalyzedAudio } from '../engine/AudioEngine'
import { parseAudioMetadata } from '../engine/audioMetadata'
import type { BlueprintV2, WorldDefinition } from '../types'
import {
  generateWorld, getOllamaModels, getProviders, lookupLyrics, saveProvider,
  type ProviderConfig, type ProviderId, type ProviderSettings, type StudioMode,
} from './studioApi'

export interface StudioActions {
  current(): { world?: WorldDefinition; audioName: string | null }
  analyze(file: File): Promise<AnalyzedAudio>
  activateAudio(): void
  created(world: BlueprintV2, audio: AnalyzedAudio | undefined): void
  notify(message: string): void
}

const inspirations = [
  ['冬夜雪国温泉', '积雪覆盖松枝与温泉旅舍，石桥跨过雾水，青绿极光从雪山后升起。'],
  ['秋夜红枫神社', '红枫覆着朱红鸟居，金色落叶飘过石灯与拱桥，月光落入山溪。'],
  ['赛博霓虹东京', '雨后的东京小巷，粉紫霓虹映在青蓝水面，灯笼从高低错落的楼阁间升起。'],
  ['长安月夜灯会', '长安城的上元灯会，桂月照着临水庭院，桥上金灯与空中飘灯交错。'],
]

function message(error: unknown) {
  return error instanceof Error ? error.message : '请求未完成，请重试。'
}

export class AIStudioModal {
  private readonly dialog = document.createElement('dialog')
  private readonly form: HTMLFormElement
  private readonly fields: HTMLFieldSetElement
  private readonly title: HTMLInputElement
  private readonly artist: HTMLInputElement
  private readonly lyrics: HTMLTextAreaElement
  private readonly prompt: HTMLTextAreaElement
  private readonly revise: HTMLInputElement
  private readonly feedback: HTMLTextAreaElement
  private readonly submit: HTMLButtonElement
  private readonly status: HTMLElement
  private readonly error: HTMLElement
  private mode: StudioMode = 'blueprint'
  private provider: ProviderId = 'offline'
  private providerConfig?: ProviderConfig
  private cli?: Record<ProviderConfig['cliTool'], boolean>
  private providerTouched = false
  private readonly settingsEdited = new Set<string>()
  private target?: WorldDefinition
  private draftKey?: string
  private audio?: AnalyzedAudio
  private audioName: string | null = null
  private audioEpoch = 0
  private analyzing = false
  private detectedNote = ''
  private coverDataUrl = ''
  private busy = false

  constructor(root: HTMLElement, private readonly actions: StudioActions) {
    this.dialog.className = 'studio-dialog'
    this.dialog.lang = 'zh-Hans'
    this.dialog.setAttribute('aria-labelledby', 'studio-title')
    this.dialog.innerHTML = `
      <header class="studio-heading">
        <div><h1 id="studio-title">AI 造景工坊</h1><p>用歌曲、歌词与场景意境生成微缩世界。</p></div>
        <button type="button" class="studio-close" aria-label="关闭工坊" data-close>×</button>
      </header>
      <form class="studio-form">
        <div class="studio-scroll">
          <fieldset class="studio-grid">
            <div class="studio-song">
              <h2>歌曲与意境</h2>
              <section class="studio-audio" aria-label="本机音频" data-audio-zone>
                <input type="file" accept=".mp3,.wav,.flac,.ogg,.m4a,audio/*" data-file hidden>
                <button type="button" class="studio-audio-pick" data-pick>
                  <span class="studio-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
                  <span><strong data-audio-name>拖入或选取本机歌曲（自动识别歌名与歌词）</strong><small data-audio-caption>MP3 · WAV · FLAC · OGG · M4A</small></span>
                </button>
                <button type="button" class="studio-audio-remove" aria-label="移除所选音频" data-remove hidden>×</button>
              </section>
              <div class="studio-measurements" data-features role="status" hidden></div>
              <div class="studio-pair">
                <label>歌名 <span class="studio-required" aria-hidden="true">*</span>
                  <input type="text" name="title" placeholder="拖入歌曲自动识别，或手动输入" required maxlength="100" autofocus>
                </label>
                <label>歌手 <span class="studio-optional">选填</span>
                  <input type="text" name="artist" placeholder="自动识别或手动填写" maxlength="100">
                </label>
              </div>
              <label>场景意境
                <textarea name="prompt" rows="2" placeholder="留空将根据歌名、歌词与音频情绪自动造景；也可补充你想要的画面。" maxlength="2400"></textarea>
              </label>
              <div class="studio-inspirations" aria-label="场景灵感">
                <button type="button">❄️ 冬夜雪国温泉</button><button type="button">🍁 秋夜红枫神社</button>
                <button type="button">🌃 赛博霓虹东京</button><button type="button">🏮 长安月夜灯会</button>
              </div>
              <details class="studio-lyrics" data-lyrics>
                <summary>添加歌词 <span class="studio-optional">自动匹配 / 可粘贴</span></summary>
                <textarea name="lyrics" aria-label="歌词" rows="4" placeholder="拖入歌曲后自动读取内嵌或在线歌词，也可手动粘贴。" maxlength="12000"></textarea>
              </details>
              <section class="studio-refine" data-refine hidden>
                <label class="studio-check"><input type="checkbox" name="revise"> 精修当前世界</label>
                <div data-refine-fields>
                  <label>这一轮想改什么？
                    <textarea name="feedback" rows="2" placeholder="如 让天空更暖，换成青花瓷底座，再添几盏灯。" maxlength="3000"></textarea>
                  </label>
                </div>
              </section>
            </div>
            <div class="studio-settings">
              <section aria-labelledby="studio-mode">
                <h2 id="studio-mode">生成方式</h2>
                <div class="studio-tabs studio-mode-tabs" role="tablist" aria-labelledby="studio-mode">
                  <button type="button" role="tab" id="studio-mode-blueprint" aria-controls="studio-blueprint" data-mode="blueprint">极速蓝图</button>
                  <button type="button" role="tab" id="studio-mode-workshop" aria-controls="studio-workshop" data-mode="workshop">深度工坊</button>
                </div>
                <p class="studio-hint" role="tabpanel" id="studio-blueprint" aria-labelledby="studio-mode-blueprint">几秒内编排一座微缩世界，配上封套、唱盘和天气。</p>
                <p class="studio-hint" role="tabpanel" id="studio-workshop" aria-labelledby="studio-mode-workshop" hidden>编写专属的 Three.js 场景与动画，支持多轮精修。</p>
              </section>
              <section aria-labelledby="studio-provider" class="studio-provider">
                <h2 id="studio-provider">模型服务</h2>
                <div class="studio-tabs studio-provider-tabs" role="tablist" aria-labelledby="studio-provider">
                  <button type="button" role="tab" id="studio-provider-offline" aria-controls="studio-offline" data-provider="offline">离线智能</button>
                  <button type="button" role="tab" id="studio-provider-cloud" aria-controls="studio-cloud" data-provider="openai-compatible">云端 API</button>
                  <button type="button" role="tab" id="studio-provider-ollama" aria-controls="studio-ollama" data-provider="ollama">本地 Ollama</button>
                  <button type="button" role="tab" id="studio-provider-cli" aria-controls="studio-cli" data-provider="local-cli">Codex / Claude</button>
                </div>
                <div class="studio-provider-panel" id="studio-offline" role="tabpanel" aria-labelledby="studio-provider-offline" data-panel="offline">
                  <p class="studio-provider-note"><span class="studio-ready"></span>免 Key，即开即用</p>
                </div>
                <div class="studio-provider-panel" id="studio-cloud" role="tabpanel" aria-labelledby="studio-provider-cloud" data-panel="openai-compatible" hidden>
                  <label>OpenAI 兼容 Base URL<input name="baseUrl" inputmode="url" value="https://api.openai.com/v1" maxlength="1024"></label>
                  <label>模型<input name="model" placeholder="输入服务商的模型名称" maxlength="180"></label>
                  <label>API Key<input name="apiKey" type="password" placeholder="输入 API Key" autocomplete="off" maxlength="2048"></label>
                </div>
                <div class="studio-provider-panel" id="studio-ollama" role="tabpanel" aria-labelledby="studio-provider-ollama" data-panel="ollama" hidden>
                  <label>Base URL<input name="ollamaUrl" inputmode="url" value="http://127.0.0.1:11434/v1" maxlength="1024"></label>
                  <label>模型<input name="ollamaModel" list="studio-models" placeholder="检测或输入本地模型" maxlength="180"></label>
                  <datalist id="studio-models"></datalist>
                  <button type="button" class="studio-secondary" data-detect>检测本地模型</button>
                </div>
                <div class="studio-provider-panel" id="studio-cli" role="tabpanel" aria-labelledby="studio-provider-cli" data-panel="local-cli" hidden>
                  <label>命令行工具<select name="cliTool"><option value="codex">Codex</option><option value="claude">Claude</option></select></label>
                  <p class="studio-hint studio-cli-status" data-cli role="status"></p>
                </div>
                <div class="studio-provider-footer">
                  <button type="button" class="studio-text-button" data-save>保存服务设置</button>
                  <span data-provider-status role="status"></span>
                </div>
              </section>
            </div>
          </fieldset>
        </div>
        <footer class="studio-footer">
          <div class="studio-feedback">
            <ol class="studio-progress" aria-label="生成进度" data-progress hidden>
              <li>读取歌曲</li><li data-arrange>编排蓝图</li><li>上架唱片</li>
            </ol>
            <p class="studio-status" role="status" data-status>生成的唱片会保存到唱片架。</p>
            <p class="studio-error" role="alert" data-error hidden></p>
          </div>
          <button type="submit" class="studio-generate">生成唱片 <span aria-hidden="true">↗</span></button>
        </footer>
      </form>`
    this.form = this.element('form')
    this.fields = this.element('fieldset')
    this.title = this.field('title')
    this.artist = this.field('artist')
    this.lyrics = this.field('lyrics')
    this.prompt = this.field('prompt')
    this.revise = this.field('revise')
    this.feedback = this.field('feedback')
    this.submit = this.element('.studio-generate')
    this.status = this.element('[data-status]')
    this.error = this.element('[data-error]')
    this.bind()
    this.pickMode('blueprint')
    this.pickProvider('offline')
    root.append(this.dialog)
  }

  get open() { return this.dialog.open }

  private element<T extends HTMLElement>(selector: string) {
    return this.dialog.querySelector<T>(selector)!
  }

  private field<T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(name: string): T {
    return this.element<T>('[name="' + name + '"]')
  }

  setOpen(open: boolean) {
    if (!open) { this.dialog.close(); return }
    if (this.dialog.open) return
    if (!this.busy) {
      const { world, audioName } = this.actions.current()
      this.target = world?.blueprint ? world : undefined
      this.audioName = this.target ? audioName : null
      const key = this.target?.track.id ?? 'new'
      if (key !== this.draftKey) {
        this.draftKey = key
        this.feedback.value = ''
        this.audioEpoch++
        this.audio = undefined
        this.analyzing = false
        this.coverDataUrl = ''
        this.clearError()
        this.paintProgress()
        const blueprint = this.target?.blueprint
        const track = blueprint?.version === 2 ? blueprint.track : undefined
        this.title.value = track?.title ?? this.target?.track.title ?? ''
        this.artist.value = track?.artist ?? this.target?.track.artist ?? ''
        this.prompt.value = track?.prompt ?? ''
        this.lyrics.value = track?.lyrics ?? ''
        this.element<HTMLDetailsElement>('[data-lyrics]').open = Boolean(this.lyrics.value)
        this.revise.checked = Boolean(this.target)
        this.pickMode(track?.source === 'ai-workshop' ? 'workshop' : 'blueprint')
      }
      this.paintRevision()
      this.paintAudio()
    }
    this.dialog.showModal()
    void this.refreshProviders()
  }

  private bind() {
    this.element('[data-close]').addEventListener('click', () => this.dialog.close())
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.dialog.close()
    })
    this.form.addEventListener('submit', (event) => { event.preventDefault(); void this.generate() })
    this.revise.addEventListener('change', () => { this.paintRevision(); this.paintAudio(); this.clearError() })
    this.tabList('[data-mode]', (button) => this.pickMode(button.dataset.mode as StudioMode))
    this.tabList('[data-provider]', (button) => {
      this.providerTouched = true
      this.pickProvider(button.dataset.provider as ProviderId)
    })
    this.dialog.querySelectorAll<HTMLButtonElement>('.studio-inspirations button').forEach((button, i) => {
      button.addEventListener('click', () => {
        const [title, prompt] = inspirations[i]
        if (!this.revise.checked) this.title.value = title
        this.prompt.value = prompt
      })
    })
    this.element('[data-detect]').addEventListener('click', () => { void this.detectOllama() })
    this.element('[data-save]').addEventListener('click', () => { void this.saveSettings() })
    this.element('.studio-provider').addEventListener('input', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) this.settingsEdited.add(event.target.name)
    })
    const cli = this.field('cliTool')
    cli.addEventListener('change', () => this.paintCli())
    const file = this.element<HTMLInputElement>('[data-file]')
    this.element('[data-pick]').addEventListener('click', () => file.click())
    file.addEventListener('change', () => {
      if (file.files?.[0]) void this.analyze(file.files[0])
      file.value = ''
    })
    this.element('[data-remove]').addEventListener('click', () => {
      this.audioEpoch++
      this.analyzing = false
      this.audio = undefined
      this.coverDataUrl = ''
      this.clearError()
      this.paintAudio()
    })
    const audioZone = this.element('[data-audio-zone]')
    const acceptsFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files')
    this.dialog.addEventListener('dragover', (event) => {
      if (!acceptsFiles(event)) return
      event.preventDefault()
      event.stopPropagation()
      if (!this.busy) audioZone.classList.add('is-dragging')
    })
    this.dialog.addEventListener('dragleave', (event) => {
      event.stopPropagation()
      if (!(event.relatedTarget instanceof Node && this.dialog.contains(event.relatedTarget))) audioZone.classList.remove('is-dragging')
    })
    this.dialog.addEventListener('dragenter', (event) => event.stopPropagation())
    this.dialog.addEventListener('drop', (event) => {
      event.preventDefault()
      event.stopPropagation()
      audioZone.classList.remove('is-dragging')
      if (event.dataTransfer?.files[0]) void this.analyze(event.dataTransfer.files[0])
    })
  }

  private tabList(selector: string, select: (button: HTMLButtonElement) => void) {
    const buttons = [...this.dialog.querySelectorAll<HTMLButtonElement>(selector)]
    for (const [i, button] of buttons.entries()) {
      button.addEventListener('click', () => select(button))
      button.addEventListener('keydown', (event) => {
        const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
          : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0
        if (!delta && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const target = buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
          : (i + delta + buttons.length) % buttons.length]
        select(target)
        target.focus()
      })
    }
  }

  private showTab(selector: string, value: string) {
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>(selector)) {
      const selected = (button.dataset.mode ?? button.dataset.provider) === value
      button.setAttribute('aria-selected', String(selected))
      button.tabIndex = selected ? 0 : -1
      this.element('#' + button.getAttribute('aria-controls')).hidden = !selected
    }
  }

  private pickMode(mode: StudioMode) {
    this.mode = mode
    this.showTab('[data-mode]', mode)
    this.element('[data-arrange]').textContent = mode === 'workshop' ? '雕刻场景' : '编排蓝图'
  }

  private pickProvider(provider: ProviderId) {
    this.provider = provider
    this.showTab('[data-provider]', provider)
    this.providerMessage('')
    this.paintCli()
  }

  private paintRevision() {
    this.element('[data-refine]').hidden = !this.target
    this.element('[data-refine-fields]').hidden = !this.revise.checked
    this.feedback.required = this.revise.checked
    this.submit.firstChild!.textContent = this.revise.checked ? '再改一轮 ' : '生成唱片 '
  }

  private settings(): ProviderSettings {
    const value = (key: string) => this.field(key).value.trim()
    const settings: ProviderSettings = { activeProvider: this.provider }
    if (this.provider === 'openai-compatible') {
      settings.baseUrl = value('baseUrl')
      settings.model = value('model')
      if (value('apiKey')) settings.apiKey = value('apiKey')
    } else if (this.provider === 'ollama') {
      settings.ollamaUrl = value('ollamaUrl')
      settings.ollamaModel = value('ollamaModel')
    } else if (this.provider === 'local-cli') settings.cliTool = value('cliTool') as ProviderConfig['cliTool']
    return settings
  }

  private applyConfig(config: ProviderConfig) {
    this.providerConfig = config
    for (const key of ['baseUrl', 'model', 'ollamaUrl', 'ollamaModel', 'cliTool'] as const) {
      if (!this.settingsEdited.has(key)) this.field(key).value = config[key]
    }
    this.field<HTMLInputElement>('apiKey').placeholder = config.hasApiKey ? '已保存 · 留空保留' : '输入 API Key'
  }

  private async refreshProviders() {
    try {
      const result = await getProviders()
      this.cli = result.cli
      if (!this.providerConfig) {
        this.applyConfig(result.config)
        if (!this.providerTouched && !this.busy) {
          this.pickProvider(result.config.activeProvider)
        }
      }
      this.paintCli()
    } catch (error) {
      if (this.dialog.open && !this.busy) this.providerMessage(message(error), true)
    }
  }

  private paintCli() {
    const result = this.cli
    this.element('[data-cli]').textContent = result
      ? 'Codex ' + (result.codex ? '已检测到' : '未找到') + ' · Claude ' + (result.claude ? '已检测到' : '未找到')
      : '正在检测本机命令行工具…'
  }

  private providerMessage(text: string, error = false) {
    const output = this.element('[data-provider-status]')
    output.textContent = text
    output.classList.toggle('is-error', error)
  }

  private async saveSettings() {
    const button = this.element<HTMLButtonElement>('[data-save]')
    button.disabled = true
    const selected = this.provider
    try {
      const { config } = await saveProvider(this.settings())
      this.providerConfig = config
      if (selected === 'openai-compatible') {
        this.field('apiKey').value = ''
        this.field<HTMLInputElement>('apiKey').placeholder = config.hasApiKey ? '已保存 · 留空保留' : '输入 API Key'
      }
      if (selected === this.provider) this.providerMessage('设置已保存')
    } catch (error) {
      this.providerMessage(message(error), true)
    } finally {
      button.disabled = false
    }
  }

  private async detectOllama() {
    const button = this.element<HTMLButtonElement>('[data-detect]')
    button.disabled = true
    this.providerMessage('正在查询本机模型…')
    try {
      const { models } = await getOllamaModels(this.field('ollamaUrl').value.trim())
      const list = this.element<HTMLDataListElement>('#studio-models')
      list.replaceChildren(...models.map((name) => new Option(name, name)))
      const model = this.field<HTMLInputElement>('ollamaModel')
      if (!model.value && models.length) model.value = models[0]
      if (this.provider === 'ollama') this.providerMessage(models.length ? '已找到 ' + models.length + ' 个模型' : '本机尚未安装模型')
    } catch (error) {
      if (this.provider === 'ollama') this.providerMessage(message(error), true)
    } finally {
      button.disabled = false
    }
  }

  private async analyze(file: File) {
    if (this.busy) return
    if (!/\.(mp3|wav|flac|ogg|m4a)$/i.test(file.name) && !file.type.startsWith('audio/')) {
      this.showError('请选择 MP3、WAV、FLAC、OGG 或 M4A 音频。')
      return
    }
    const stamp = ++this.audioEpoch
    this.audio = undefined
    this.coverDataUrl = ''
    this.analyzing = true
    this.detectedNote = ''
    this.clearError()
    this.paintAudio(file.name)
    try {
      const [meta, analyzed] = await Promise.all([
        parseAudioMetadata(file),
        this.actions.analyze(file),
      ])
      if (stamp !== this.audioEpoch) return
      this.audio = analyzed
      this.coverDataUrl = meta.coverDataUrl
      if (!this.revise.checked) {
        if (meta.title) this.title.value = meta.title
        if (meta.artist) this.artist.value = meta.artist
        if (meta.lyrics) {
          this.lyrics.value = meta.lyrics
          this.element<HTMLDetailsElement>('[data-lyrics]').open = true
        }
      }
      const notes: string[] = [meta.source === 'tags' ? '已自动读取曲目标签' : '已从文件名识别歌名']
      if (meta.coverDataUrl) notes.push('已提取原专辑封面')
      if (meta.lyrics) notes.push('含内嵌歌词')
      this.detectedNote = notes.join(' · ')
      if (!meta.lyrics && meta.title && !this.revise.checked) {
        void lookupLyrics(meta.title, meta.artist).then((res) => {
          if (stamp !== this.audioEpoch || !res.found) return
          if (!this.lyrics.value.trim() && res.lyrics) {
            this.lyrics.value = res.lyrics
            this.element<HTMLDetailsElement>('[data-lyrics]').open = true
          }
          if (!this.artist.value.trim() && res.artist) this.artist.value = res.artist
          this.detectedNote = '已自动识别歌名 · 已自动匹配歌词'
          this.paintAudio()
        }).catch(() => {})
      }
    } catch {
      if (stamp === this.audioEpoch) this.showError('浏览器无法分析这段音频。可以换一个文件，或继续生成唱片。')
    } finally {
      if (stamp === this.audioEpoch) {
        this.analyzing = false
        this.paintAudio()
      }
    }
  }

  private paintAudio(pendingName?: string) {
    const name = this.element('[data-audio-name]')
    const caption = this.element('[data-audio-caption]')
    name.textContent = pendingName ?? this.audio?.file.name ?? (this.revise.checked ? this.audioName : null) ?? '拖入或选取本机歌曲（自动识别歌名与歌词）'
    name.title = name.textContent
    caption.textContent = this.analyzing ? '正在识别歌名、标签与音频情绪…' : this.audio ? (this.detectedNote || '音频将随唱片保存在本机')
      : this.revise.checked && this.audioName ? '已绑定 · 选取文件可替换' : 'MP3 · WAV · FLAC · OGG · M4A'
    this.element('[data-remove]').hidden = !this.audio && !this.analyzing
    const list = this.element('[data-features]')
    list.replaceChildren()
    const features = this.audio?.features
    list.hidden = !features
    if (features) {
      const { bpm, energy, brightness, warmth } = features
      for (const badge of [
        bpm ? bpm + ' BPM' : '自由节拍',
        (energy > .62 ? '高能 ' : '柔和 ') + Math.round(energy * 100) + '%',
        '明亮度 ' + Math.round(brightness * 100) + '%',
        '温暖度 ' + Math.round(warmth * 100) + '%',
      ]) {
        const chip = document.createElement('span')
        chip.textContent = badge
        list.append(chip)
      }
    }
    this.submit.disabled = this.busy || this.analyzing
  }

  private clearError() {
    this.error.hidden = true
    this.error.textContent = ''
  }

  private showError(text: string) {
    this.error.hidden = false
    this.error.textContent = text
  }

  private paintProgress(step?: number, text = '生成的唱片会保存到唱片架。') {
    const progress = this.element('[data-progress]')
    progress.hidden = step === undefined
    for (const [index, item] of [...progress.children].entries()) {
      if (step === index) item.setAttribute('aria-current', 'step')
      else item.removeAttribute('aria-current')
      item.classList.toggle('completed', step !== undefined && index < step)
    }
    this.status.textContent = text
  }

  private async generate() {
    if (this.busy || this.analyzing) return
    this.clearError()
    const title = this.title.value.trim()
    const existingWorldId = this.revise.checked ? this.target?.track.id : undefined
    const feedback = existingWorldId ? this.feedback.value.trim() : undefined
    if (!title || (existingWorldId && !feedback)) {
      this.showError(!title ? '请输入歌名。' : '请写下本轮要调整的内容。')
      const field = !title ? this.title : this.feedback
      field.focus()
      return
    }
    if (this.provider === 'local-cli' && this.cli && !this.cli[this.field('cliTool').value as ProviderConfig['cliTool']]) {
      this.showError('在本机 PATH 中未找到所选命令。请选择已安装的工具，或切换模型服务。')
      this.field('cliTool').focus()
      return
    }
    this.busy = true
    this.fields.disabled = true
    this.submit.disabled = true
    this.form.setAttribute('aria-busy', 'true')
    this.paintProgress(0, this.audio ? '已提取音频特征，正在提交歌曲。' : '正在提交歌曲与场景意境。')
    if (this.audio) this.actions.activateAudio()
    try {
      const pending = generateWorld(this.mode, {
        title, artist: this.artist.value.trim(), lyrics: this.lyrics.value.trim(), prompt: this.prompt.value.trim(),
        provider: this.provider, providerOverride: this.settings(), audioFeatures: this.audio?.features,
        coverImageDataUrl: this.coverDataUrl || undefined,
        existingWorldId, feedback,
      })
      this.paintProgress(1, this.mode === 'workshop' ? '正在制作并校验专属 3D 场景…' : '正在编排场景、封套和唱盘…')
      const { world } = await pending
      this.paintProgress(2, '已保存，正在将唱片放上唱盘。')
      this.actions.created(world, this.audio)
      this.draftKey = undefined
      this.audio = undefined
      this.coverDataUrl = ''
      this.dialog.close()
    } catch (error) {
      const text = message(error)
      this.paintProgress(undefined, '可以调整当前选项后重试。')
      this.showError(text)
      if (!this.dialog.open) this.actions.notify(text)
    } finally {
      this.busy = false
      this.fields.disabled = false
      this.submit.disabled = false
      this.form.removeAttribute('aria-busy')
    }
  }
}
