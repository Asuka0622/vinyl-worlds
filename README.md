# Vinyl Worlds · 音境黑胶

> A real-time interactive **3D Vinyl Diorama Music Player** where every song blooms into its own miniature world on a spinning vinyl record — complete with **WebGL2 4× MSAA Ultra-HD rendering**, **first-person miniature exploration**, **real-time Web Audio FFT reactivity**, **automatic audio metadata/cover/lyrics recognition**, and a **pluggable AI Song-to-World Studio**.

![千本桜 · Senbonzakura](docs/preview/sakura_hero.png)

## ✨ Highlights / 核心特性

- **3 Flagship Handcrafted Worlds / 三套首发旗舰微缩世界**
  - **🌸《千本桜 / Senbonzakura》**：暗红金线漆器唱机、樱枝唱臂、8,450 朵独立五瓣夜樱、暖光障子青瓦茶亭（含半开障子门可窥视榻榻米茶室室内）、朱红拱桥、游动锦鲤溪流、竹骨红油纸伞、双折纸鹤与 360° 无缝暮色湖光天幕。
  - **🏮《青花瓷 · 烟雨江南》**：青花瓷纹底座、玉竹莲苞唱臂、白墙黛瓦徽派水亭、青石拱桥、滑行乌篷船、垂柳与细雨涟漪。
  - **🚂《海原电铁 · 千与千寻》**：深海古铜唱机、暮色镜面浅海、多层金碧油屋与蒸汽、绕盘巡航的发光三节复古海上小火车。
- **Tactile Vinyl Ritual / 拟物黑胶交互与音频联动**
  - 切歌自动触发「抬针 → 世界收拢消散 → 换专辑封套/唱机漆面/天色 → 落针 → 4 秒从无到有生长绽放」完整演出；支持 0~4 秒进度条拖拽预览生长。
  - 内置 Web Audio 程序化配乐 + 支持拖入本地 `MP3 / WAV / FLAC / OGG / M4A` 实时 FFT 音频频谱联动（低频驱动暖光与水波/熔岩脉冲，中高频驱动粒子与动态角色）+ 一键录制 30 秒 WebM 视频。
- **Ultra-HD & Free Exploration / 超清 4× MSAA 与微缩世界自由漫游**
  - 默认 `超清 HD` 档位（最高 `2× DPR` + WebGL2 原生 4× 硬件 MSAA + 2048px 封套与阴影 + PBR 法线/粗糙度贴图）。
  - 点击 **`🧭 进入漫游`**（快捷键 `E`，`ESC` 返回）俯冲进入微缩世界内部：`WASD` 贴地漫步（带拱桥/阶梯高度跟随与防穿模碰撞）、鼠标拖拽 360° 环顾、滚轮调眼高、`1-4` 一键景点瞬移。
- **Pluggable AI Song-to-World Studio / 可插拔 AI 造景工坊**
  - 拖入本机歌曲自动解析 **ID3v2 / ID3v1 / FLAC / M4A / OGG Vorbis** 歌名、歌手、内嵌歌词与**原专辑封面**（直接印上 3D 实体封套！），并支持在线歌词自动匹配与音频 DNA（BPM/能量/明暗/暖度）分析。
  - **双模式**：`⚡ 极速蓝图`（覆盖 14 套全球多曲风地貌与 19 种 3D 资产，含熔岩火山/黑曜石尖塔/火盆/赛博摩天楼/灯塔/哥特钟楼/水晶方尖碑/林间木屋等）+ `🛠️ 深度工坊`（AI 现场编写专属 Three.js 模块，带静态安全校验、语法校验与**「再改一轮」**多轮精修）。
  - **4 种可插拔模型源**：`离线智能（免 Key）` / `OpenAI 兼容云端 API` / `本地 Ollama` / `本机 Codex & Claude CLI`。

## 📸 Gallery / 实机画面

| 茶亭室内窥室漫游（Explore Mode） | 《青花瓷 · 烟雨江南》 | 《海原电铁 · 千与千寻》 |
| :---: | :---: | :---: |
| ![Tea Room](docs/preview/sakura_tearoom.png) | ![Jiangnan](docs/preview/jiangnan_hero.png) | ![Sea Train](docs/preview/seatrain_hero.png) |

## 🚀 Quick Start / 快速启动

**Requirements:** Node.js `>= 22` (recommended Node 24+) and a WebGL2-capable browser.

```bash
npm install
npm run dev:all
```

Then open **http://127.0.0.1:5173/** in your browser (`server/index.mjs` local API runs on `http://127.0.0.1:4174`).

### Scripts

- `npm run dev:all` — Start both Vite frontend (`5173`) and local AI Studio backend (`4174`) together
- `npm run dev` — Start Vite frontend only
- `npm run server` — Start local backend API only
- `npm run build` — Production build (`dist/`)

### Explore Mode Controls / 漫游快捷键

- `E` — Enter Explore Mode / 进入微缩世界漫游
- `W A S D` / Arrow keys — Walk (`Shift` to move faster)
- Mouse drag — 360° Free Look
- Scroll wheel / `Q` `E` — Adjust eye height
- `1`–`4` — Smooth glide to curated scenic spots
- `ESC` — Return to turntable overview

## 🧱 Tech Stack

- **3D Engine:** Three.js (WebGL2, `EffectComposer`, 4× Hardware MSAA, `UnrealBloomPass`, `ACESFilmicToneMapping`, custom GLSL water/lava/sky/mirror shaders, `InstancedMesh` foliage & particles)
- **Audio:** Native Web Audio API (`AnalyserNode` FFT + Web Workers for procedural score synthesis & audio feature analysis + binary ID3/FLAC/M4A/OGG tag/cover parser)
- **Local Backend:** Zero-dependency Node.js HTTP server (`server/index.mjs`) for local world persistence, lyrics lookup, and pluggable AI providers (`offline`, `openai-compatible`, `ollama`, `codex`/`claude` CLI)
