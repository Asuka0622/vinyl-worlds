# Vinyl Worlds · 音境黑胶

> A real-time interactive **3D Vinyl Diorama Music Player** where every song blooms into its own miniature world on a spinning vinyl record — complete with **WebGL2 4× MSAA Ultra-HD rendering**, **first-person miniature exploration**, **real-time Web Audio FFT reactivity**, **automatic audio metadata/cover/lyrics recognition**, and a **pluggable AI Song-to-World Studio**.

![千本桜 · Senbonzakura](docs/preview/sakura_hero.png)

## ✨ Highlights / 核心特性

- **Dual-Stage Presentation / 无界世界舞台 + 经典黑胶唱机一键切换**
  - **🌌 世界舞台（默认）**：彻底摆脱桌面与圆盘边界，360° 铺开半径 95 的实时平面反射无界水镜 / 烟雨江河 / 深海龙宫 / 火山熔岩海、远景山峦与海底宫殿剪影、层叠青苔礁石、漂浮荷花与贴水云雾。
  - **💿 黑胶唱机（右上角一键切换）**：随时切回经典漆器/青花瓷/古铜黑胶唱机、可抬落唱臂与 2048px 实体立放专辑封套。
- **4 Flagship Handcrafted Worlds / 四套首发旗舰世界**
  - **🌸《千本桜 / Senbonzakura》**：暗红金线漆器唱机、樱枝唱臂、8,450 朵独立五瓣夜樱、暖光障子青瓦茶亭（含半开障子门可窥视榻榻米茶室室内）、朱红拱桥、游动锦鲤溪流、竹骨红油纸伞、双折纸鹤与 360° 无缝暮色湖光天幕。
  - **🏮《青花瓷 · 烟雨江南》**：青花瓷纹底座、玉竹莲苞唱臂、白墙黛瓦徽派水亭、青石拱桥、滑行乌篷船、垂柳与细雨涟漪。
  - **🚂《海原电铁 · 千与千寻》**：深海古铜唱机、暮色镜面浅海、多层金碧油屋与蒸汽、绕盘巡航的发光三节复古海上小火车。
  - **🐉《東海龍宮 · Dragon Palace》（HD-2D 3D 体素风）**：深海玉蓝金波纹唱机、实例化体素《水晶宫》与钟鼓楼、定海神针《如意金箍棒》、盘绕青金体素海龙、巨型珍珠粉蚌、发光蓝晶珊瑚水母、Boids 鱼群生态与斜射海底体积丁达尔光束。
- **Dreamcore Cinema FX & Every-Element Interactivity / 梦核体积光与万物交互**
  - 全盘内置 **斜射体积丁达尔光束（Volumetric God Rays）**、**贴水流动云雾**、**树冠逆光透射**与**接触 AO 阴影**，支持 HUD 一键切换 **`原曲 Auto` / `晨雾 Dawn` / `暮色 Dusk` / `月夜 Midnight`** 实时光影氛围。
  - **万物皆可点击声光交互**：点水面荡开 3D 扩散波纹惊起锦鲤/鱼群、点大树弹性震落花雨伴风铃清音、点建筑/灯笼/火盆/大蚌亮光喷涌气泡、点纸鹤/列车/定海神针触发俯冲、汽笛与全宫金色冲击波。
- **Tactile Vinyl Ritual / 拟物黑胶交互与音频联动**
  - 切歌自动触发「抬针 → 世界收拢消散 → 换专辑封套/唱机漆面/天色 → 落针 → 4 秒从无到有生长绽放」完整演出；支持 0~4 秒进度条拖拽预览生长。
  - 内置 Web Audio 程序化配乐 + 支持拖入本地 `MP3 / WAV / FLAC / OGG / M4A` 实时 FFT 音频频谱联动（低频驱动暖光与水波/熔岩脉冲，中高频驱动粒子与动态角色）+ 一键录制 30 秒 WebM 视频。
- **Ultra-HD & Free Exploration / 超清 4× MSAA 与微缩世界自由漫游**
  - 桌面默认 `超清 HD` 档位（触屏优先设备默认 `流畅`，可手动切换）（最高 `2× DPR` + WebGL2 原生 4× 硬件 MSAA + 2048px 封套与阴影 + PBR 法线/粗糙度贴图）。
  - 点击 **`🧭 进入漫游`**（快捷键 `E`，`ESC` 返回）俯冲进入微缩世界内部：`WASD` 贴地漫步（带拱桥/阶梯高度跟随与防穿模碰撞）、鼠标拖拽 360° 环顾、滚轮调眼高、`1-4` 一键景点瞬移。
- **Pluggable AI Song-to-World Studio / 可插拔 AI 造景工坊**
  - 拖入本机歌曲自动解析 **ID3v2 / ID3v1 / FLAC / M4A / OGG Vorbis** 歌名、歌手、内嵌歌词与**原专辑封面**（直接印上 3D 实体封套！），并支持在线歌词自动匹配与音频 DNA（BPM/能量/明暗/暖度）分析。
  - **双模式**：`⚡ 极速蓝图`（覆盖 16 套全球多曲风主题与 23 种高精细多层 PBR 3D 资产，含六棱黑曜石熔岩柱、锤纹铁火盆、全息演唱会舞台、多退台赛博摩天楼、旋转光束灯塔、真实走针哥特钟楼、双环悬浮水晶方尖碑、炊烟林间木屋、荧光珊瑚晶簇、体素宝塔与盛开荷花等）+ `🛠️ 深度工坊`（AI 现场编写专属 Three.js 模块，内置 `VoxelBatch` / `contactShadow` / `tagInteractive` 助手，支持安全校验与**「再改一轮」**多轮精修）。
  - **4 种可插拔模型源**：`离线智能（免 Key）` / `OpenAI 兼容云端 API` / `本地 Ollama` / `本机 Codex & Claude CLI`。

## 📸 Gallery / 实机画面

| 体素《東海龍宮 · Dragon Palace》 | 茶亭室内窥室漫游（Explore Mode） | 熔岩火山 AI 蓝图（重制固定资产库） |
| :---: | :---: | :---: |
| ![Dragon Palace](docs/preview/dragon_palace_hero.png) | ![Tea Room](docs/preview/sakura_tearoom.png) | ![Inferno](docs/preview/firestarter_inferno.png) |
| **《青花瓷 · 烟雨江南》** | **《海原电铁 · 千与千寻》** | |
| ![Jiangnan](docs/preview/jiangnan_hero.png) | ![Sea Train](docs/preview/seatrain_hero.png) | |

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
- `W A S D` / Arrow keys — Walk (`Shift` to move faster); on touch-first devices, hold the on-screen arrows and drag the scene to look around.
- Mouse drag — 360° Free Look
- Scroll wheel / `Q` `E` — Adjust eye height
- `1`–`4` — Smooth glide to curated scenic spots
- `ESC` — Return to turntable overview

## 🧱 Tech Stack

- **3D Engine:** Three.js (WebGL2, `EffectComposer`, 4× Hardware MSAA, `UnrealBloomPass`, `ACESFilmicToneMapping`, custom GLSL water/lava/sky/mirror shaders, `InstancedMesh` foliage & particles)
- **Audio:** Native Web Audio API (`AnalyserNode` FFT + Web Workers for procedural score synthesis & audio feature analysis + binary ID3/FLAC/M4A/OGG tag/cover parser)
- **Local Backend:** Zero-dependency Node.js HTTP server (`server/index.mjs`) for local world persistence, lyrics lookup, and pluggable AI providers (`offline`, `openai-compatible`, `ollama`, `codex`/`claude` CLI)
