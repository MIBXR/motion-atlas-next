# 基林曲线 · 接入与保真说明

本案例为 20 秒、1920×1080、30fps 的中文数据短片，按 `garden-skills` 固定提交 `2b9a89340b70f632d31c0f1c69fce94a7912423e` 的 `motion-showreel` 工作流制作。条目元数据见[条目 JSON](../../../entries/cases/keeling-curve.json)，制作与节奏观察见[案例研究](../../../docs/cases/keeling-curve.md)，第三方许可与署名见 [LICENSES.md](LICENSES.md)。

## 相对制作工作区的接入整理

| 文件 | 接入整理内容 | 原因 |
| --- | --- | --- |
| `index.html` | 以 `MotionKit.load.prepare` 预载样式、脚本、NOAA 数据与混音音轨，并通过 `MotionKit.mountFilm` 挂载 `window.render(t)`、六段 `SHOTS` 与三处 `EVENTS` 标记。 | 接入本库统一舞台、时间轴定位、倍速、逐帧步进与默认静音。 |
| `film/data.js` | 通过 `MotionKit.load.fetch('./assets/...')` 读取本地保存的 `assets/co2_mm_mlo.txt` 与 `assets/co2_annmean_mlo.txt`；月线范围（1958-03 至 2025-12，第 43–856 行，共 814 点）与年均比较（1959 年 315.98 ppm、2025 年 427.35 ppm）保持不变。 | 适配本库静态托管与离线预载，保留原始数据口径。 |
| `film/scene.js`、`film/timeline.js`、`film/motion.js`、`film/style.css`、`film/setup.js` | 原样保留 1920×1080 Canvas 2D 绘制、对数跨度比例尺推近／拉远（`ease.inOutCubic`）、`glide` 标注入场与确定性时间表。 | 直接运行原作品 `render(t)`，不改写画面逻辑与视觉参数。 |
| `audio/final.wav` | 保留与原成片一致的 20 秒、48 kHz、立体声、16-bit PCM 最终混音，由 `MotionKit.mountFilm` 按画面时间 `t` 同步播放。 | 同步播放、暂停与定位；默认关闭声音，渲染模式禁声。 |
| `fonts/` | 自托管 Noto Sans SC 与 IBM Plex Mono Medium，并随目录保留各自 OFL 许可原文。 | 保证离线字体一致性与许可随包分发。 |
| `source/` | 保存原始 `brief.md`、`DATA.md`、`AUDIO.md`、原工作区预览脚本 `preview.js`，以及母带前音源、分轨与 `audio/production.json`。 | 保留完整复现资料与参数记录，不参与成品运行。 |

## 适配层

仅提供横屏 1920×1080、30fps、20.000 秒，不作无缝循环。`?embed` 与 `?render` 隐藏控制条，`?render` 禁声并停在指定帧，`?t=秒` 直接定位；系统开启减少动态偏好且未指定时刻时停在 `18.5` 秒落版画面。

## 数据与音画核验记录

- **数据口径**：`assets/co2_mm_mlo.txt`（59,678 字节）与 `assets/co2_annmean_mlo.txt`（3,696 字节）均为 2026-10-27 下载的 NOAA GML 原始快照，保留完整文件头。月线首末点 315.71／427.49 ppm 与年均 315.98／427.35 ppm 分别标注口径，不含 2026 年记录；逐项数值来源行与解释边界见 [source/DATA.md](source/DATA.md)。
- **音频与同步**：`audio/final.wav` 由 *Dreams Become Real* 原曲 7.162–27.162 秒（片内 0.000–0.100 秒线性淡入、18.500–20.000 秒线性淡出）与三处 Kenney 音效混音生成。既有技术计量为 −14.5 LUFS、LRA 2.5 LU、真峰值 −1.5 dBTP；母带后三处音效主要瞬态估计时刻为 0.500000、10.346000、17.299521 秒，对应 30fps 成片首可见事件帧为 0.500000、10.366667、17.300000 秒，最大声画偏差 20.667 ms（小于一帧）；完整参数与署名见 [source/AUDIO.md](source/AUDIO.md)。
- **验收边界**：据 `source/brief.md` 记录，原工作区导出的 1920×1080、30fps、20.000 秒（600 帧）成片已通过 `motion-showreel` 的确定性与 `inspect.mjs` 技术验收；仓库未随条目保存成片 MP4 与本库页面的逐帧 SSIM 并排对照表，既有技术计量也不替代人工观感与听感终审。
