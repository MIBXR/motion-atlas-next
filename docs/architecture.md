# Motion Atlas 系统架构书

> **文档定位**：本文档面向希望理解 Motion Atlas 整体设计与运行原理的**人类读者与维护者**，采用标准软件架构文档结构阐述系统的边界、分层、确定性时间轴内核、双轨宿主通信协议（时间线播放 + 可运行素材双向热切与主题联动）、离线逐帧渲染管线与关键架构权衡。条目收录边界、字段规范与 Agent 维护规则请查阅 [贡献指南](../CONTRIBUTING.md) 与 [渲染管线细节](pipeline.md)。

| 元信息 | 说明 |
| --- | --- |
| 适用仓库 | `MIBXR/motion-atlas-next` |
| 核心形态 | 纯静态时间线动效参考工作台 + 确定性 `MotionKit v2` 运行时 + 离线逐帧出片管线 |
| 内容规模 | 70 个时间线案例 · 179 个动效巧思 · 10 个制作素材 · 70 个可逐帧渲染的 Demo |
| 关联指南 | [使用指南](guide.md) · [渲染管线](pipeline.md) · [节奏方法](rhythm.md) · [贡献指南](../CONTRIBUTING.md) |

---

## 1. 系统定位与核心目标

Motion Atlas 是一个**面向按时间线播放的影像视频、交互操作台与展示台的参考库**。与侧重流动排版和用户自由滚动的姊妹站 Web Atlas 不同，Motion Atlas 关注的是**“作品掌握时间”**的动态载体——包括镜头运动、转场衔接、文字入场、信息层（HUD）、节拍与能量曲线以及声音同步。

围绕“可拖动、可逐帧、可出片、双态自洽”的产品定位，系统在架构上确立了五项核心质量属性：

1. **时间确定性（Determinism）**：时间驱动的作品将任意时刻 `t` 的画面表达为无状态纯函数 `render(t)`，使工作台时间轴拖拽、跨节拍跳转、巧思片段拼接与离线逐帧截帧获得完全一致的画面结果。
2. **极速浏览与可改源码双模式**：重型 3D 或高开销案例默认以预渲染 MP4 低功耗毫秒起播，需要修改或出片时通过 `?realtime` / `?render` 无缝切回实时源码运行，两者共享同一套播放控制界面。
3. **单一运行时真源与双态自洽**：时间线 Demo 通过相对路径直接引用唯一真源 [`kit/motion-kit.js`](../kit/motion-kit.js)（不留仓库副本，构建期自动采集进 Agent 资料包与导出清单），可运行素材共用 [`site/runtime/embed-demo.js`](../site/runtime/embed-demo.js) 与 [`site/runtime/embed-theme.js`](../site/runtime/embed-theme.js)；所有 Demo 既可在工作台 `<iframe>` 内双向协同，也可独立打开或导出后零报错运行。
4. **纯静态与离线成片一体**：网站本身零后端依赖，而仓库内置基于 CDP（Chrome DevTools Protocol）与 `ffmpeg` 的命令行渲染管线，可直接把网页 Demo 逐帧导出为带音轨的 MP4 视频。
5. **人机双通道消费**：同一份 `entries/` + `demos/` + `docs/` 内容真源在构建期同时生成面向人类的工作台数据与面向 AI Agent 的结构化目录、Prompt 文档和离线资料包。

**明确的非目标**：不提供服务端渲染集群或云端转码；不收录由用户滚动主导的常规网站与网页微交互（该类作品归属独立的姊妹库 Web Atlas）；不为了“易配置”而强行重写复刻原作的内部源码结构。

---

## 2. 总体分层架构

Motion Atlas 采用自底向上的**四层纯静态架构**，以 `kit/motion-kit.js` 确定性运行时贯穿浏览器播放与离线出片两条链路，并通过 `site/runtime/` 共享运行时为可运行素材提供与姊妹站一致的内外双向协同能力：

![Motion Atlas 四层系统总体架构](architecture/system-architecture.svg)

| 层级 | 核心目录 | 职责概述 |
| --- | --- | --- |
| **Layer 1 · 内容与运行时真源层** | `entries/`（含 `labels.json`）、`demos/`、`kit/motion-kit.js`、`docs/` | 唯一的手工维护边界。同 `id` 对齐案例、巧思与素材，遵循四层目录隔离契约（运行体、固定版本 `vendor/<pkg>@<ver>/`、随运行体留存的字体与许可、零运行依赖的 `source/`）；`kit/motion-kit.js` 是时间线案例与巧思共享运行时的唯一修改入口。 |
| **Layer 2 · 构建与静态发布层** | `scripts/build.mjs`、`scripts/lib/catalog.mjs`、`check.mjs`、`build-static.mjs`、`export-site.mjs` | 生成站点合集 `data/atlas.json`，由 Vite 静态导入并内联进主包。生成 `prompts/` 与 `agent/` 资料包（自动扫描并打包 Demo 引用的 `kit/motion-kit.js` 与 `site/runtime/` 脚本）；执行 9 项零例外防回归门禁（`check.mjs` 8 项静态校验 + MP4 时长/帧率校验 + `build-static.mjs` 收尾的 `dist-publish-contract` 断言）；按本地全量或 GitHub 镜像模式输出 `dist/`。 |
| **Layer 3 · 工作台与运行时层** | `site/{app,core,ui,tools,registry,runtime}/`、`asset-cache-worker.js` | 基于 React 19 与 Arc UI 构建的浏览器 SPA，集成时间线播放器宿主 `site/app/player.tsx`、素材样例双向同步控制器 `site/app/material-demo.ts`、共享内嵌运行时（`embed-demo.js` / `embed-theme.js` / `asset-runtime.js`）、节奏实验室（`site/tools/lab/`）、Agent 工作流生成器（`site/tools/agent/`）以及两级资源缓存体系。 |
| **Layer 4 · 消费与产出入口层** | 网页工作台、`scripts/render.mjs` 渲染工具链、`scripts/atlas.mjs` CLI | 分别服务于设计师交互看片/浏览素材/练节奏、本地逐帧导出成片与预览图，以及 AI Agent 选型和导出源码。 |

---

## 3. 核心内核：MotionKit、双模式播放与双轨宿主协议

Motion Atlas 的运行时由两条互补的通信轨道组成：案例与巧思基于**“一个统一接口（`window.__motion`）”**驱动多种时间线播放形态；可运行素材基于与姊妹站 Web Atlas 对齐的**直接子 `<iframe>` 门禁 + `v: 1` 双向协议**实现样例热切与深浅主题联动：

![MotionKit 确定性内核、双模式播放与双轨宿主通信协议](architecture/motionkit-and-playback.svg)

### 3.1 MotionKit v2 确定性内核

[`kit/motion-kit.js`](../kit/motion-kit.js) 是一个零外部依赖的浏览器运行时，提供四大核心能力：

- **确定性时间轴与随机源**：约定时间作品以 `render(t)` 根据时刻 `t`（秒）直接设置 DOM / Canvas / SVG / WebGL 状态，禁止依赖 `Date.now()` 或帧间累加状态；随机量由 `MotionKit.rng(seed)` 派生，确保任意拖拽或重播结果一致。
- **固定画幅舞台（`MotionKit.stage`）**：支持横屏 `1920×1080` 与竖屏 `1080×1920` 两套固定像素构图，整体通过 `transform: translate() scale()` 等比缩放并居中留黑边。内部逻辑只处理固定舞台像素，使 Canvas、MapLibre 等依赖像素测量的库跨屏零漂移。
- **零素材合成声音引擎（`MotionKit.audio`）**：内置 WebAudio 合成音色库与乐谱调度，画面与乐谱读取同一张节拍表，同一份乐谱既可实时跟随播放，也可通过 `window.__motion.audio` 离线导出 48kHz WAV 音轨。
- **资源预加载（`MotionKit.preload`）**：统一管理字体、图像与媒体加载进度，所有必需资源就绪后才兑现 `window.__motion.ready`；当页面运行在带 `data-atlas-host` 属性的宿主 `<iframe>` 中时，自动交由宿主统一显示加载层并同时兼容 `data-atlas-session` 属性与 URL 会话参数。

### 3.2 三种时间线 Demo 挂载与播放形态

1. **实时时间轴模式（`MotionKit.mountFilm`）**：标准时间纯函数作品与复刻作品的实时运行入口，按时刻调用 `renderAt(t)` 并等待异步帧准备（如地图瓦片或帧解码）完成。
2. **双模式视频预览（`MotionKit.mountVideo` ↔ `?realtime`）**：对渲染开销高的 3D / 合成案例，默认播放由源码预先逐帧导出的 `video/preview.mp4`（低功耗、毫秒起播，`seek(t)` 自动等待目标视频帧呈现）；地址加上 `?realtime` 或 `?render` 时才按需导入 `film/manifest.js` 切换回实时源码。构建校验脚本 `scripts/check.mjs` 会直接解析 MP4 `moov/mdhd` 元数据，保证视频时长、帧率与条目声明严格对齐。
3. **巧思片段重放与机制拆分（`MotionKit.replay` / `mechanism/`）**：重放型巧思通过 `segments` 拼接来源案例的 MP4 裁剪片段，或在 `?realtime`/`?render` 下嵌入实时来源页面（子页在业务脚本前建立 `__filmBoot`，父页通过 `MotionKit.waitForFrame()` 捕获脚本或首绘失败）并叠加巧思专属说明层；拆分型巧思则在 `mechanism/` 中独立实现精简机制。

### 3.3 轨道一：时间线播放器宿主 ↔ Demo 通信协议

工作台时间线播放器（[`site/app/player.tsx`](../site/app/player.tsx) 中的 `MotionPlayer`）在直接子 `<iframe>` 上挂载 `data-atlas-session` / `data-atlas-attempt` / `data-atlas-host` 属性并携带 `?session=<n>&attempt=<m>`，通过同源 `v: 1` `motion:*` 信封（`{ v: 1, session, attempt, seq, type, payload }`）控制内嵌时间线 Demo：

- **会话校验与自动重绑**：宿主通过 `session` 严格隔离旧页面或重播前的残留消息；若检测到时间线 `iframe` 内部 URL 丢失会话参数，支持有限次数自动重绑并重建握手（`motion:hello`）。
- **五阶段加载状态机**：Demo 顺序上报 `connecting → download → decode → frame → ready`，宿主按 150ms 防闪屏、12s 慢载提示与 120s 停滞超时呈现加载层；支持总字节未知时按文件完成数展示进度。
- **时间轴与画幅双向同步**：宿主下发 `motion:play`、`motion:pause`、`motion:seek` 与 `motion:orient`，Demo 回传实时 `time`、`duration`、`playing`、`markers`、`orient` 与支持的 `orients`。画幅优先级固定为 `URL ?orient → 宿主命令 → 窗口宽高比自动（带 ±5% 迟滞）`，切换条目时按新条目画幅即时重置；若 URL 传入当前作品不支持的 `?orient=`，Demo 回报实际画幅后宿主同步回收父 URL，新标签页按钮亦保留当前所选的非默认画幅。
- **单向声音意图契约**：宿主持久化用户的开启/静音偏好，只单向发送 `motion:setMuted` 表达用户意图，不反向猜测音频上下文状态；Demo 回报实际状态 `inactive | off | on | paused | blocked`（iframe 内按 `M` 键发 `motion:sound-toggle` 交由宿主统一翻转偏好）。当浏览器自动播放策略拦截出声时，按钮显示为虚线 `blocked`（待激活）态，并在用户下一次点击或按键手势时自动重新激活。

### 3.4 轨道二：可运行素材双向同步与深浅主题协议

可运行素材（如 456 项目录的 `hyperframes-registry`、包含曲目/节奏型双视图与锚点互跳的 `starlight-bceg-motif`，以及 `scripts/templates/material-demo/`）通过与姊妹站 Web Atlas 对齐的共享协议与 `MaterialFrame` + [`site/app/material-demo.ts`](../site/app/material-demo.ts) 协同运行：

- **直接子 `<iframe>` 门禁与嵌套隔离**：宿主在加载素材 `<iframe>` 前写入 `data-atlas-session`、`data-atlas-attempt`、`data-atlas-host`、`data-atlas-demo-host` 与 `data-atlas-theme`，不向素材 `iframe.src` 注入 `?session=` / `?attempt=` 污染地址。只有直接子 `<iframe>` 能通过门禁并校验 **同源 + `v: 1` + `session`**，天然隔离素材内部嵌套的子 iframe（如 `<hyperframes-player>` 的 `srcdoc` 预览框）。
- **深浅色主题同步（[`site/runtime/embed-theme.js`](../site/runtime/embed-theme.js)）**：支持深浅色切换的素材（如 `hyperframes-registry`、素材模板）在 `<head>` 同步读取 `data-atlas-theme` 上色，首帧零闪白；工作台切换主题时经 `{ v: 1, session, type: 'theme' }` 实时联动；独立打开时（`hosted === false`）零 `postMessage`，按 `页内手动(sessionStorage) → URL ?theme= → 同源工作台偏好(localStorage) → 系统 prefers-color-scheme` 依次兜底。具有固定舞台视觉的素材（如 `starlight-bceg-motif`）与固定美学案例/巧思不引入此脚本。
- **样例双向热切协议（[`site/runtime/embed-demo.js`](../site/runtime/embed-demo.js) + [`site/app/material-demo.ts`](../site/app/material-demo.ts)）**：
  - **物理加载与逻辑样例解耦**：宿主区分“物理重载请求（`loadRequest`）”与“逻辑当前样例（`displayed` / `pendingDemoId`）”，同一套控制器同时支持条目 JSON 中的静态 `demos[]`（如 `starlight-bceg-motif`）与异步拉取的动态目录（如 `hyperframes-registry` 的 456 项，加载完成前暂存协议上报并在就绪后自动对账）。
  - **文档身份锁与两段确认**：每份 HTML 文档启动时生成唯一 `documentId`（UUID），跨页跳转自动换锁重握手（`demo-ready` / `demo-request`）。外层下拉框、上下翻页或浏览器前进/后退切样例时，同文档路径先发 `demo-select`（400ms 存活超时）；同步切换立即回 `demo-ack (done)`，异步切换（如加载 HyperFrames 模块）立即回 `demo-ack (accepted)` 将超时延至 8000ms，就绪后再回 `done`；连续快速点击由 `AbortController` 自动中止旧请求（Latest-Wins，旧请求回 `rejected: 'superseded'`）；超时或 `rejected` 自动无缝降级冷加载 `iframe.src`。
  - **内 → 外同步与极简 URL / 历史栈保护**：页内切换样例、切换曲目或点击跨视图链接时，通过 `demo-state`（单调 `seq` 去重，且在宿主发起的 `inFlight` 期间吸收回声）实时同步外层下拉框、计数、摘要条与父 URL。父地址栏只记录已收录的极简 `?demo=<id>`，内嵌态页内与外层切换统一使用 `history.replaceState`（配合 `router.ts` 同时监听 `hashchange` 与 `popstate`），确保点击一次浏览器后退即可返回列表页；内部细粒度锚点或附加参数（如 `starlight-bceg-motif` 的 `#track-4` / `#R01`）保留在 `href` 中，供“重新加载”与“新标签页”原样还原。
  - **未收录子页与零侵入兜底**：Demo 导航到未收录子页时上报 `id: null`，外层清空 `?demo=` 并显示“页内视图”提示，仍保留完整 `href`；未接入 `embed-demo.js` 的普通素材由宿主通过同源 `load` / `hashchange` / `popstate` 被动探测 `contentDocument.URL` 实现同步。

---

## 4. 前端工作台与核心子系统

工作台位于 `site/`，采用与 Web Atlas 一致的 React 19 + TypeScript + Vite 8 + Arc UI 技术底座，并围绕时间线设计专门扩展了播放与节奏工具：

| 子系统 | 关键模块 | 设计要点 |
| --- | --- | --- |
| **路由、检索与持久化** | `site/core/router.ts`、`search.ts`、`store.ts`、`markdown.ts` | 纯 Hash 路由（`#/<kind>/<id>`），同时订阅 `hashchange` 与 `popstate` 保证前进/后退同步；筛选条件、对比列表、画幅与样例均编码在 URL 中；主题（含 `useEffectiveTheme()`）与收藏（`ma-favorites`）存于 `localStorage` 并在同源标签间同步；文档中心实时渲染 `docs/` Markdown 并自动生成章节目录。 |
| **时间线与素材舞台** | `site/app/player.tsx`、`material-demo.ts`、`details.tsx` | 案例与巧思使用 `MotionPlayer`（播放/暂停、节拍跳转、能量曲线进度条、横竖屏双向校正、声音开关、全屏与完整键盘快捷键）；可运行素材统一使用 `MaterialStage` + `MaterialFrame`（上一项/搜索下拉/下一项、零重载双向热切、深浅主题联动、重新加载与新标签页还原当前视图）。 |
| **节奏实验室** | `site/tools/lab/`（`engine/` + 交互面板） | 独立的 WebAudio 节奏实验工具：支持拍号/BPM/多音色节拍器、打拍测速与事件录入、A 原始 / B 量化吸附对比、自定义三次贝塞尔曲线与错峰预览，并可直接导出 CSS 变量、MotionKit 乐谱、Prompt 与 WAV 音频。 |
| **Agent 工作流页** | `site/tools/agent/` | 面向多条目组合任务的可视化挑选器，支持按载体、风格与巧思角色筛选候选并组装结构化任务说明与资料包入口。 |

---

### 4.1 重负载 Demo 的启动与恢复

条目通过 `renderLoad.heavy` 声明持续高开销，`renderLoad.preview` 表示 Demo 提供可选的轻量实现。判断与验收见[收录规范](../CONTRIBUTING.md#demo-渲染负载)。`DetailLayout` 仅为声明重负载的舞台挂载 `site/ui/RenderGate.tsx`。卡片过渡使用原有 `StageCover` 和 `DetailPhase`，进入活动态才显示选项。未选择时不挂载 Demo iframe。

画质只属于本次详情会话。壳体将 `atlasQuality=original` 或 `atlasQuality=light` 写入 Demo 地址，保留已有查询和锚点。独立入口缺省使用原画质。时间线和素材沿用 `useStageLoad`。实时巧思由 `MotionKit.replay` 向来源透传选择，成片回放仍用视频。嵌套影片用 `MotionKit.waitForFrame(frame, 'film')` 等待子页 `filmBoot`，启动或渲染失败经 `MotionKit.load.fail`、`motion:error` 报告。

加载失败、未捕获的运行错误或图形上下文丢失时，舞台卸载失败的实例，显示失败提示并提供同档重试、可用的另一档和返回。返回优先恢复来源列表，直达详情则回到所属库。普通条目沿用各自的加载和重试流程。

## 5. 离线逐帧出片与两级媒体缓存管线

Motion Atlas 的后端零依赖并不意味着放弃视频产出与大媒体性能——仓库通过**离线 CDP 渲染管线**与**浏览器两级缓存**分别解决出片质量与在线访问速度问题：

![Motion Atlas 离线逐帧渲染出片管线与两级媒体缓存](architecture/render-and-cache-pipeline.svg)

### 5.1 离线逐帧渲染与采图工具链

- **逐帧成片（[`scripts/render.mjs`](../scripts/render.mjs)）**：通过 CDP 启动无头 Chrome / Edge，将视口固定为 `1920×1080`（横屏）或 `1080×1920`（竖屏，DPR 1），以 `?render=1&embed=1&orient=...` 打开目标 Demo。等待 `__motion.ready` 后，循环按帧率 `fps` 计算时刻 `t` 并执行 `await __motion.seek(t)` 逐帧截图——渲染速度与成片帧率彻底解耦，复杂 WebGL 场景也能输出零丢帧视频。
- **离线音轨与封装**：带 `--audio` 参数时直接调用 `__motion.audio` 离线合成 48kHz WAV；本机检测到 `ffmpeg` 后自动将帧序列与 WAV 合成为最终 MP4（既可作为交付成片，也可作为重型案例的 `video/preview.mp4`）。
- **辅助工具**：`scripts/capture.mjs` 批量生成 `previews/` 封面图，`scripts/shot.mjs` 与 `scripts/frames.mjs` 用于指定时刻单帧/关键帧条审查。

### 5.2 静态剥离与浏览器两级媒体缓存

- **构建期剥离与发布契约（[`scripts/build-static.mjs`](../scripts/build-static.mjs)）**：本地打包（`--assets=local`）保留全部内容（约 2.7 GB）；线上发布（`--assets=github --commit <40位SHA>`）遵循最小发布面契约：彻底剔除 `demos/*/*/source/`、纯快照素材目录以及已内联的 `data/atlas.json`、`entries/` 与 `scripts/templates/`（`dist/data/` 仅保留 `asset-sources.js`），将各目录中至少 32 KiB 的媒体（工作区未提交/改动媒体自动保留本地防 404）剥离并改写 HTML/CSS 至固定 Commit 的 `raw.githubusercontent.com` 地址，向 `dist/agent/catalog.json` 注入一致的 `source.commit` / `source.baseUrl`，在 HTML 头部注入同步拦截 `fetch` / `Image` / `HTMLMediaElement` / `FontFace` / `Element.setAttribute` / `innerHTML` / `a[href]` 与行内 `style`（基于同源根窗口共享双向 `WeakMap` 透明 `Proxy` 与接收元素 `ownerDocument.baseURI` 解析）并自动补齐 `crossOrigin="anonymous"` 的 `site/runtime/asset-runtime.js`，在文档阅读器中将 `source/`、纯快照与 `site/`/`scripts/` 仓库源码链接路由至固定提交 GitHub，收尾执行 `dist-publish-contract` 硬断言（核验全部卸载资产均真实存在于目标 Git 提交树且边界零残留）。
- **L1 · 跨 iframe 共享内存 LRU 缓存**：`MotionKit.load._store` 挂载在父窗口上，预算 **128 MiB**。案例与巧思重放子 iframe 直接共享父窗口缓存的原始字节，并在各自文档内按需创建有效的 Blob URL（避免某子 iframe 卸载后释放旧 Blob URL 引发跨页“死亡 Blob”死锁）。
- **L2 · Service Worker 持久化缓存（[`asset-cache-worker.js`](../asset-cache-worker.js)）**：按 40 位 Commit 哈希建立独立缓存桶（`motion-atlas-media-v3-<SHA>`），发版激活时自动清理旧版本桶；总上限 **256 MiB**、单文件上限 **16 MiB**，校验完整响应体字节数与 `assets[path]` 一致后，仅缓存固定提交的非视频静态媒体（图片、字体、音频等），而 MP4 视频主动排除在外，交由浏览器原生 HTTP Range 流式缓冲与拖动。

---

## 6. 关键架构决策（ADR 摘要）

| 决策主题 | 采用方案 | 放弃的替代方案 | 核心理由与权衡 |
| --- | --- | --- | --- |
| **时间模型** | 确定性纯函数 `render(t)` + 固定像素舞台缩放 | `requestAnimationFrame` 帧增量累加 + 响应式百分比布局 | 唯有纯函数才能同时支撑自由拖时间轴、跳拍、巧思跨片段重放与无头浏览器零丢帧逐帧渲染；固定像素缩放保证横竖两套构图在任意尺寸下几何精确一致。 |
| **重型案例播放** | 默认预渲染 MP4（`mountVideo`）+ `?realtime`/`?render` 切实时源码（`mountFilm`） | 一律实时渲染，或只放视频不留源码 | 解决重型 3D / 粒子 / 多轨作品在普通设备上的发热与首帧卡顿，同时完整保留可改、可复现、可重新出片的原始源码；由 `check.mjs` 自动守护视频与条目时长帧率一致。 |
| **运行时分发** | Git 唯一真源 `kit/motion-kit.js` 相对路径直引 + `catalog.mjs` 自动采集 `kit/` 与 `site/runtime/` 进资料包与导出树 | 在每个 Demo 目录维护 250 份副本，或手工维护每个条目的运行时清单 | 彻底消除 ~41 MiB 冗余副本与构建期源码补丁，同时保证本地、线上与 `atlas.mjs export` 保留仓库相对树即可直接运行。 |
| **声音状态管理** | 宿主单向意图（`setMuted`）+ Demo 回报运行态（含 `blocked`） | 宿主假设播放即有声，或强行尝试静音解锁 | 正面应对现代浏览器自动播放限制，让界面如实反馈“已开启、待手势激活”，避免按钮状态与实际声音脱节。 |
| **素材双向同步** | 物理加载与逻辑样例解耦 + 与姊妹站一致的 `v: 1` `demo-*` / `theme` 协议 + 极简 `?demo=` + `replaceState` | 为每个素材手写 `motion:material-*` 特例、在 `frameElement` 派发自定义事件，或每次切换冷重载 `iframe.src` | 消除 `hyperframes-registry` 与 `starlight-bceg-motif` 切换时的重载闪烁与状态漂移，天然隔离嵌套子 iframe、保护浏览器后退栈，同时通过超时降级与同源被动探测兜底未接入素材。 |
| **两级资源缓存** | 128 MiB 跨 iframe 内存 LRU（存字节按需建 Blob）+ 256 MiB SW 缓存（排除视频） | 仅靠浏览器默认 HTTP 缓存，或把 MP4 整包塞进 SW | 跨 iframe 内存共享让巧思片段重放与重播毫秒命中且规避死亡 Blob；SW 排除大视频避免挤爆配额并保留原生 Range 拖动体验。 |

---

## 7. 代码目录地图与延伸阅读

```text
motion-atlas-next/
├── entries/                 # [真源] cases / patterns / materials 结构化条目 JSON 与 labels.json 字典
├── demos/                   # [真源] 作品源码 film/、预渲染 video/preview.mp4、可运行素材与许可
├── kit/motion-kit.js        # [真源] 唯一确定性时间轴、舞台、合成音频与预加载运行时
├── docs/                    # [真源] 人类阅读文档（指南、本架构书、渲染管线、节奏方法与研究）
├── previews/                # [真源/采图] 封面与竖屏预览图
├── site/
│   ├── app/                 # Motion Atlas 专属入口、时间线播放器宿主（player.tsx）与素材双向同步控制器（material-demo.ts）
│   ├── core/                # Hash 路由（hashchange + popstate）、Markdown 渲染、搜索、主题/收藏存储
│   ├── ui/                  # 工作台壳层、列表/详情/比较/收藏/文档页
│   ├── tools/               # 交互实验工具：节奏实验室（lab/）与 Agent 工作流生成器（agent/）
│   ├── registry/            # Arc UI 组件库原件与基础样式 Token
│   └── runtime/             # 共享运行时（embed-demo.js / embed-theme.js / asset-runtime.js / asset-cache.js）
├── scripts/                 # build / check / build-static / export-site / render / capture / shot / atlas CLI / 模板
├── asset-cache-worker.js    # 固定 Commit 静态媒体 Service Worker 缓存（256 MiB，排除视频）
└── data/ · prompts/ · agent/ # [构建生成] data/atlas.json、复用 Prompt 与 Agent 资料包
```

- **上手操作、快捷键与实验室用法**：见 [使用指南](guide.md)
- **MotionKit 接口、宿主通信协议与逐帧出片参数**：见 [渲染管线](pipeline.md)
- **节拍、能量与量化理论**：见 [节奏方法](rhythm.md)
- **收录边界、条目字段规范与验收清单**：见 [贡献指南](../CONTRIBUTING.md)
