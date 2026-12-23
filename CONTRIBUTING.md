# 贡献指南

## 仓库定位

本库是个人设计参考库，不是作品画廊。它保存三类内容：可参考的案例范本、从范本中拆出的巧思、可直接取用的素材。

案例范本保留可播放的作品、可编辑的时间线和制作资料。读者可以沿时间轴研究镜头、节奏与声画配合，也可以修改内容、重新编排和出片。复刻案例与原创案例采用同一收录标准。

## 收录边界

本库收录以时间线为载体的作品：作品掌握节奏，按时间线播放；交互在时间线上分支，时间驱动的 Demo 可以逐帧渲染成视频。

收录影像视频（片头、宣传片、旅行影像、数据短片等）、带自动驾驶时间轴的交互操作台与展示台，以及能单独借用的转场、节奏、文字动效、画面构成、信息层、质感、声音和镜头巧思。网站与网页应用及其页面动效、微交互属于 Web Atlas。

1. 最终形态是视频，或带时间轴、按时间线播放的操作台／展示台，归入本库，即使它运行在浏览器里。
2. 最终形态是网站或网页应用，归入 Web Atlas。
3. 难以判断时，设想逐帧导出视频：核心价值仍在，归入本库；价值依赖重排、滚动阅读和观看者自己的节奏，归入 Web Atlas。
4. 同一来源在两种载体上都有价值时，本库只收时间线部分，条目本身保持完整。
5. 主题相同、表现形式不同的作品可分别进入两个库，各自独立、互不引用。
6. 画幅大小与固定画幅都不是判据，判据冲突时以“谁掌握时间”为准。完全由观看者拖拽、没有时间线的网页光照演示属于 Web Atlas。

## 收录决策

1. **了解原作。** 优先看用户提供的视频、介绍、演示或源码，查找库内相近内容。只有资料不足且疑点影响收录判断时，才进一步核实。逐帧分析、试做和渲染留到制作阶段按需进行。
2. **判断价值。** 案例看镜头、节奏、声画关系或操作反馈，巧思看可独立借鉴的机制，素材看实际可取用的资源、所需工具和复用核心能力的成本。
3. **提出方案。** 简述原作、收录建议及理由，说明类别、范围、制作与展示方式、预期效果和验收重点。影响决定的已知问题与建议一并提出。也可建议补充已有条目、暂缓或不收录。
4. **确认后制作。** 与用户确认方案后再开始复刻、批量归档和写入仓库。用户明确要求直接执行时可跳过讨论。已确定的事项不重复询问。

制作中遇到新问题，优先自行解决。影响轻微且不改变约定的取舍，自行决定，交付时在对话中简述影响。若需改变收录范围、核心效果、取用方式或主要技术路线，或继续制作可能造成大量返工，先说明影响和建议，请用户决定。只暂停受影响的部分。

## 收录原则

- **案例与素材**：案例以实际作品或 Demo 为依据。制作工具、skill、提示词与教程原文按素材收录。另做案例须在方案中单独约定。
- **忠实复刻**：默认完整复刻原作，保留画幅、构图、镜头、节奏、声音和交互。日后复用可按需取材，局部复刻须由用户明确指定或确认。
  - **按视频复刻**：用户提供的视频本身就是复刻依据，无需原作工程或源码。制作时按时间码拆解镜头、画面分层、动作、转场与声音落点，用本库代码重建可编辑的时间线。
  - **素材与预览**：沿用原作的品牌、文案、图形、人物形象、图片、字体、音乐、音效和视频素材。影像转译可取用整帧画面。画面构成、动效、交互与时间线由代码实现，不能用播放原片代替复刻。可将本库实现的作品预渲染为视频以加快预览，同时保留可编辑、可逐帧渲染的源码。
  - **生成类素材**：原作由脚本生成的素材（抠图、贴纸、纸纹、渲染帧等）直接使用原作已生成的版本，生成脚本及其输入保留在条目本体的 `source/`；本库自己重新生成并验证过的版本也可以保留。
  - **原作源码**：有可用源码时保留原作结构，改动只限接入本库与去掉与成品无关的内容。缺少数据或源码与成品不符时，以成品为准补全。只有压缩打包代码时，依据成品自行实现。
  - **对照画面**：以原片或原作代码实际渲染的画面为准。适配层只负责加载、定位与播放，不为提高对照分数改动画面。计算 SSIM 时，编码处理仅用于测量。
- **可修改**：修改范本时直接读改源码，不要求把内容抽成配置。案例、巧思与素材的迁移指南（`migration`）均为可选；有可提炼的常改内容（路线、图片、文案、节拍、配色、素材）时，写明在哪个文件、哪一段。
- **运行与制作依赖**：运行文件和素材随仓库保存，线上分发方式不改变保存范围。确需实时外部数据时，在方案中说明并确认。保留本次制作所用的工程、素材生成脚本、输入数据、配乐合成库与采样、模拟与渲染场景等，写明用法。条目专属的制作资料放在本体的 `source/`，多条目共用的作为素材收录。已有等价工具可直接引用并说明对应关系。
- **制作方法**：有研究价值时，在 `docs/cases/<id>.md` 介绍作品的设计思路、制作方法和修改入口。
- **语言**：站点说明使用中文，装饰性的英文眉题除外；被复刻作品自身的原文、作为素材收录的 skill 与 prompt 原文保留原语言。
- **声音**：原创作品采用非 AI 合成的连续公开音乐打底，在 3–4 个关键节点加入低于音乐音量的短音效，例如 Kevin MacLeod 的 CC BY 4.0 音乐、Kenney 的 CC0 音效；复刻作品沿用原作声音。
- **第三方资源**：画面、字体、音乐、贴图与库保留原字节、许可原文与署名，许可入口列在条目本体的 `LICENSES.md`。不得以版权、授权或假设的分发场景为由擅自替换素材、删减内容或降低复刻标准。确有具体限制时，按[收录决策](#收录决策)处理。文字素材快照仅含上游原文文件与许可原文，保留原语言与原字节。第三方库按固定版本保存于 `vendor/<库>@<版本>/`。
- **作者效果图**：逐图在条目 JSON 中记录原 URL、许可与静态／动态属性。
- **界面**：站点正文、导航、标签、辅助信息和控件的最终字号至少 12px；案例、巧思、嵌入 Demo 及画面内文字按设计需要确定。网站功能图标来自 lucide-react；Demo 内的图标按 Demo 自身。站点控件支持键盘与指针操作，声音由用户启用。

## 三类组织规范

内容分为案例 `cases`、巧思 `patterns`、素材 `materials`，同一 id 在各目录中对齐。只建立实际用到的目录。

案例、巧思、素材各自按收录顺序维护 `order`，从 1 连续编号到该库条目总数。新增条目使用该库当前条目数加一。删除条目时，保持其余条目的相对顺序，将后续编号依次前移补齐空位。修改内容或补充来源时保留编号。卡片和详情页以三位数显示编号（如 001），支持按编号排序和搜索。链接、收藏与条目关联使用稳定的 `id`。

| 一级目录 | 角色 | 组织 |
| --- | --- | --- |
| `entries/` | 内容源：条目与字典 | `{cases,patterns,materials}/<id>.json`；`labels.json` 是标签字典的唯一手工维护处 |
| `demos/` | 内容源：条目本体 | `{cases,patterns,materials}/<id>/` |
| `docs/` | 内容源：给人读的文档 | 根目录放通用文档；`{cases,patterns,materials}/<id>.md` 放单条文档；`readme/` 放 README 配图 |
| `prompts/` | 生成 | `{cases,patterns,materials}/<id>.md`，条目有 prompt 才生成 |
| `agent/` | 生成 | 根目录仅 `catalog.json`；各类目录含 `index.json` 与 `<id>.json` 资料包 |
| `previews/` | 生成或截图 | `{cases,patterns,materials}/<id>.<ext>`；变体后缀 `-dark`、`-portrait`、`-mobile`、`-reference`；作者效果图放 `materials/<id>/` |
| `data/` | 生成：站点运行时数据 | `atlas.json` 保存条目、文档目录与标签；`asset-sources.js` 保存素材地址映射 |
| `site/` | 站点代码 | 网站源码为 `index.html`、`public/`、`app/`、`core/`、`ui/`、`tools/`（`lab/`、`agent/`）、`lib/`、`registry/`、`vite/`；内容运行时为 `runtime/`（素材解析、缓存、内嵌主题同步、内嵌样例双向同步与滚动条）、`icons/`；`public/` 下的 `cases.html`、`patterns.html`、`materials.html`、`docs.html`、`lab.html`、`agent.html` 处理对应地址跳转 |
| `kit/` | Demo 运行时 | `motion-kit.js` |
| `scripts/` | 工具与制作模板 | 构建、播放、截图、渲染、取帧、发布导出（`export-site.mjs`）与 CLI；`templates/` 放条目模板；`build-static.mjs` 生成完整构建与发布包 |
| 根目录 | 说明与项目配置 | `README.md`、`CONTRIBUTING.md`、`AGENTS.md`、`package.json`、`package-lock.json`、`vite.config.ts`、`tsconfig.json`、`asset-cache-worker.js` |

### 条目本体

案例、巧思与可运行素材采用**四层目录隔离契约**：运行入口与资产层（`index.html`、`film/`、`mechanism/`、`demo/`、`assets/`、`audio/`）、固定版本运行库层（`vendor/<库>@<版本>/`）、随运行体留存的字体与许可层（`fonts/`、`licenses/`、`LICENSES.md`），以及**零运行依赖的制作溯源层（`source/`）**。任何运行态 HTML、CSS、JS、数据 JSON 及条目入口均不得引用 `source/` 或纯快照归档目录；第三方许可原文必须存放在运行体内的 `fonts/`、`audio/`、`vendor/<库>@<版本>/`、`film/` 或 `licenses/`，禁止仅存放在 `source/` 内；非快照运行目录内不放 `.map`、子目录 `.gitignore`／`.gitattributes`、`node_modules/` 或 `out/`。

案例在 `demos/cases/<id>/` 中组织：

| 路径 | 内容 |
| --- | --- |
| `index.html` | 可运行入口 |
| `film/` | 作品代码、运行数据（如 `film/data/`）、样式及作品许可原文 |
| `assets/`、`fonts/`、`audio/` | 运行素材、播放字体及音轨与各自许可 |
| `vendor/<库>@<版本>/` | 固定版本第三方库及许可原文 |
| `licenses/` | 其余第三方许可与署名原文（如有） |
| `source/` | 制作脚本、输入数据、上游源码与使用说明（零运行依赖，不随线上 `dist/` 分发） |
| `fidelity.md` | 复刻对照，内容见文档分工 |
| `LICENSES.md` | 许可索引（指向运行体内的许可原文） |

巧思在 `demos/patterns/<id>/` 中组织：

| 路径 | 内容 |
| --- | --- |
| `index.html` | 入口（直接相对引用 `../../../kit/motion-kit.js`）；重放型仅内联 `MotionKit.replay` 配置，拆分型加载 `mechanism/` |
| `mechanism/` | 拆分型的机制代码、配置、样式与子页面 |
| `assets/` | 本巧思独有的素材；来源案例素材直接引用 |
| `source/` | 机制的可编辑源码与制作资料（零运行依赖，不随线上 `dist/` 分发） |
| `LICENSES.md` | 许可索引 |

重放型仅包含入口（直接相对引用 `kit/motion-kit.js`）；带有本地实现的为拆分型。技术接入与时间协议见[渲染管线](docs/pipeline.md#mountfilm-与-replay)。

素材按形态分为两类：**可运行素材**（有 `demo`、无 `snapshotPath`）与**纯快照素材**（仅有 `snapshotPath`、无 `demo`，用于 Agent Skill 与提示词／参考资料；作者画廊图片统一保存在 `previews/materials/<id>/`，整个快照目录不进入线上 `dist/`，在线阅读自动路由至固定提交的 GitHub）。

可运行素材在 `demos/materials/<id>/` 中组织：

| 路径 | 内容 |
| --- | --- |
| `index.html` | 样例入口，可用 `?demo=` 切换样例 |
| `demo/` | 样例代码、样式、运行资产与各样例子目录 |
| `vendor/<库>@<版本>/` | 固定版本运行库与各自许可原文 |
| `fonts/` | 字体与许可原文 |
| `licenses/` | 其余许可原文（如有） |
| `source/` | 重建入口、依赖锁、source map、上游源码与 provenance 等制作资料（零运行依赖，不随线上 `dist/` 分发） |
| `fidelity.md` | 复刻型素材的对照结果（如有） |
| `LICENSES.md` | 许可索引（指向运行体内的许可原文） |

可运行素材的用法写入 `docs/materials/<id>.md`，本体内不放 README。文字与技能类纯快照素材按固定提交保存上游原文与许可，入口字段见“素材”。

#### 交互素材的初始布局

交互素材在详情页和独立入口同步建立布局与初始画幅，再加载模块、数据和媒体；布局样式在入口 HTML 中直接加载，空间由现有容器宽度与可用高度确定，手机按内容排布。HyperFrames Registry 的初始画幅由 `demos/materials/hyperframes-registry/source/build.mjs` 从本地可播条目的宽高生成，独立入口按 `?demo=` 选择初始条目；切换条目时先更新画幅和说明，再请求画面。

素材类型及站点名称统一为：

| `type` | 名称 |
| --- | --- |
| `component-library` | 组件库 |
| `image` | 图像 |
| `sound` | 声音 |
| `font` | 字体 |
| `poster` | 海报 |
| `agent-skill` | Agent Skill |
| `prompt-kit` | 提示词套件 |

类型决定展示方式，目录角色决定收集哪些文件。快照按 `snapshotPath` 收集完整原文；可运行内容按 `demo` 所在目录收集。巧思连同 `sources` 指定的来源案例收集，资料包与导出保留仓库相对路径。

### docs 分工与唯一位置

`docs/` 根目录放使用指南、方法、渲染管线、Prompt 写法、Agent 取材说明与跨案例研究。单个案例的研究放 `docs/cases/<id>.md`，案例索引 `docs/cases/README.md` 由构建生成。素材中文使用说明放 `docs/materials/<id>.md`，总览 `docs/materials/README.md` 由构建生成；说明采用叙述性用法，结构化事实留在条目中。只有存在单条巧思文档时才建立 `docs/patterns/`。

| 信息 | 唯一位置 |
| --- | --- |
| 来源、版本、许可、用途、适用／避用等结构化事实 | 条目 JSON |
| 研究分析、机制观察 | `docs/<类>/<id>.md` |
| 成品的复刻范围、对照结果及影响观看、操作或复用的实际差异 | 条目本体的 `fidelity.md` |
| 第三方许可原文与索引 | 条目本体内的许可原文与 `LICENSES.md` |
| Prompt 文档、Agent 资料包、站点数据、案例索引与素材索引 | `npm run build` 自动生成 |

文档中心的目录和搜索共用 `docs/` 中的使用指南、设计研究、索引和素材用法。`docs/review.md` 从本指南的[验收与交付](#验收与交付)进入。Prompt、复刻对照、许可和素材原文通过对应条目打开，相对路径随资料包保留。

文档目录使用 Arc tree-view，目录按 `entries/labels.json` 的 `DOC_GROUPS.path` 分组，采用精确路径优先、其次最长目录前缀的规则。标题取正文一级标题、frontmatter 的 `title/name` 或文件名。阅读目录中的文档时自动展开所在分组并定位。分组标题吸顶，手机端通过“文档目录”进入目录。站内 Markdown 链接使用阅读器，三份根目录文档的链接指向 GitHub。

`README.md` 介绍项目并提供入口；本文件集中说明收录规则、目录规范、新增流程与字段；`AGENTS.md` 规定仓库修改操作。

## 素材展示与验收

先确定使用者要试什么。Skill、提示词与静态作品集直接用站内工作流、原文和画廊。只有试排、调参、分层浏览、播放等操作能帮助判断资源是否适用时，才制作交互 Demo。

**默认以站点默认界面（Arc UI / `material-shell`）为首选壳体基准**，并遵循**外围壳体与核心舞台分离**原则：时间线模块目录、声音／动机试听、调参与工具类素材，默认只把个性化呈现留在核心播放、谱例或预览舞台内部；外围工具栏、搜索、筛选、下拉、分段切换、滑块、抽屉弹窗和分页一律复用站点 Arc UI 壳体，绝不手写粗糙仿制控件或混入裸原生表单控件。

仅当满足以下三项硬准入之一且完整达标时，才允许脱离默认壳体、自建独立页面风格：

1. **完整组件库自驱。** 素材本身是完整 UI 或交互组件库，全部外围控件由该库真实组件构建，选中态、拖动、键盘焦点和播放反馈均符合该库规范。
2. **高质量官方演示忠实复刻。** 上游存在完成度高、辨识度强的官方演示站或作品页，按复刻标准还原并记录 `fidelity.md`。拟省略与试用无关的营销和站点导航时，在方案中明确并确认。简陋的示例页或文档页不构成脱离默认壳体的依据。
3. **成熟品牌设计体系彻底落地。** 素材隶属明确的品牌设计体系或本库已收录对应案例，且按该体系真实视觉与组件规范完整实现全部层级与控件；严禁只借配色或装饰线却混入浏览器裸原生 `<select>`、`<input type="range">`、`<input type="checkbox">`、裸 `<dialog>` 或简陋手写框。

**质量底线**：自制演示的壳体在完成度、深浅色与响应式表现上均不得低于站点默认壳体，达不到标准时使用默认壳体。已约定复刻官方演示的，按原作验收。

首屏直接展示结果，主要操作紧邻作用对象。控件名称、状态和变化应足以说明用途。去掉重复导航、装饰标签、层层嵌套的卡片及口号，详细用法放在详情或素材文档。按能力选择有实质差异的样例，覆盖核心用法和关键状态。区分可在本地操作的样例与外部目录，链接数量不计入本地样例覆盖。

在桌面和手机上从列表进入详情，操作主要控件，再独立打开当前样例。核对实际画面、资源加载与重试、切换和返回。同步主题的作品在宿主与独立入口都要验证深浅色。可在同一文档切换的样例要验证内外双向热切、地址恢复和后退历史。没有自定义滚动条时使用站点滚动条。案例和巧思同样按适用范围核对这些行为，保留原作固定主题、自定义滚动条及特有交互。

时间线素材先确定可播范围与首帧。切换样例时停止上一个实例，核对播放、暂停、定位与重播。声音样例由用户启动，曲目、片段、谱例和时间轴共享当前位置。模板与模块分清本地可播项和上游索引，切换画幅时避免遮住主要内容。

验收时以可见、可操作为准。在开发服务和静态构建中分别检查首次打开及切换样例后的内容，确认组件已挂载、画布已有首帧、可见图片已解码。即使 iframe 加载完成，也要排查空白舞台、隐藏的错误提示及模块加载失败。技术参数、接入代码和后备状态的模拟入口放在次级区域，真实故障在原位提示并提供恢复操作。

### Arc UI 演示控件

自制演示的翻页、关闭、播放控制、下载与外链操作使用 SVG。纯图标按钮提供可访问名称，装饰图标设为 `aria-hidden="true"`。重试用原生按钮或 Arc Button，保证键盘和触屏都能操作。复制失败时在原位提供可选取的内容。保留原作文字、搜索词、谱例与参数符号。

默认可运行素材从 `site/app/material-controls.ts`、`site/registry/foundation.css`（橙色主题）和 `site/app/material-layout.css` 复用站点 Arc UI 控件与基础排版。修改共用控件后运行 `node scripts/build-material-shell.mjs` 生成 `site/runtime/material-shell.js`、`material-shell.css` 与 `material-shell-LICENSE.txt`，再运行 `npm run build` 更新资料包。演示入口设置 `data-accent="orange"`，按需引入 `material-shell.css`、`material-shell.js`、`embed-theme.js`、`embed-demo.js`、`demo-scrollbars.css` 及 `kit/motion-kit.js`，构建据此收集运行文件与许可。原作画面、谱例与音频保留自身风格。

### 封面选择

按列表卡片的实际比例检查首屏、深浅色切换和进入详情时的画面。封面优先呈现作品本身。实际画面随主题变化才拍深浅两版，固定主题、实体展品特写与上游官方单图沿用单图。

- **案例与巧思封面**：案例和动效作品本身的关键帧构图即具辨识度，结合 `previewAt`／`previewAtPortrait` 截取能代表节奏与构成的关键帧；同源巧思分别呈现各自的触发点或结果。
- **素材封面**：素材往往需要编排才能一眼认出其特质。**采用站点默认壳体（`material-shell`）或工具／播放器面板型交互的素材，不得把外围工具栏、分段切换器、播放进度与控制条、搜索框、滑块和目录侧栏整页截进封面**，避免列表出现雷同的工具界面。按题材选用以下四类形态：
  1. **本体编排样张或效果拼图**（首选用于技能包、音乐动机、动效模块集、字体／图形素材等）：抽离外围壳体，只对素材本体做灵动编排（如多模块效果拼图、技能工作流视觉卡、专辑与乐谱动机样张或表情总览图）。
  2. **纯舞台主体特写**（适用于带核心动画或预览舞台的素材）：跳过顶栏与外围控件，紧贴截取核心动效舞台、作品帧或谱例主体。
  3. **官方品牌主视觉、宣传图或作品海报**（适用于具备鲜明官方视觉的引擎、工具集或画报类素材）：直接保留清晰的官方品牌图、宣传画报或代表作品原件与出处（避免孤立的纯白底单徽标）。
  4. **强风格独立 Demo 实拍**（仅限组件库自建完整风格舞台或忠实复刻官方演示站，且首屏本身抓眼）：避开大块空白、加载遮罩与重复对照画面；控件本身是观察对象时截取看清细节的局部。

画廊可用 `preview` 指定其中一件作品，动图还要核对首帧和播放过程。

### 详情说明与关联

巧思和素材舞台的高亮区最多包含标题与一段完整解释。工具栏已有相同标题时可省略，必要的英文名并入标题。宽屏可并排，窄屏自然换行，不截断解释或缩小字号。多来源选择器只切换当前来源，跳转到站内案例使用「关联条目」。

三类详情都把站内直接关联集中到「关联条目」，放在「来源」之前。卡片只展示缩略图、类别和标题，按类别与 id 去重，不标编号、计数或介绍。没有关联时隐藏该节。「来源」保留原始链接、观察记录与定位操作，同一出处的不同证据须可分别查阅。只有站内案例指针时不另列来源。

巧思通过 `sources[].caseId` 指向案例，案例通过 `patternIds` 指回巧思。案例与素材通过 `relatedEntries` 记录直接关系，详情双向展示并去重。巧思与素材之间不建关联，共用同一案例也不推导关系。保留巧思间的搭配与冲突、素材间有依据的直接关联。

## 新增流程

完成[收录决策](#收录决策)后，按对应类别制作、构建并[验收交付](#验收与交付)。

首次运行 `npm install`；复制模板后运行 `npm run build`，各 Demo HTML 按相对路径直接引用唯一的 `kit/motion-kit.js`（导出时自动携带），`npm run dev` 后在 `http://localhost:5311` 查看。新取值（新载体、新巧思类型等）需在 `entries/labels.json` 中补中文名。

### 案例

1. 在 `entries/cases/<id>.json` 记录作品来源及已有的版本与许可信息。有上游工程时固定版本，以视频为依据时注明参考片的时长和画幅。
2. 在 `demos/cases/<id>/` 制作作品，按本体约定放置运行文件、素材与制作资料。模板位于 `scripts/templates/case-film/`、`scripts/templates/case-native/`。
3. 在条目中填写节拍、构成、分层、参数、实现 Prompt 与关联巧思；按文档分工记录研究与本次对照结果，按第三方资源规则保存文件。
4. 运行构建（见[“构建与检查”](#构建与检查)）。

### 巧思

1. 在 `entries/patterns/<id>.json` 说明机制、触发、结果、参数与组合职责，`sources` 仅保存 `{ caseId }`，并把该 id 加入来源案例的 `patternIds`。
2. 在 `demos/patterns/<id>/` 创建入口。观察机制在原作中的作用时，用 `scripts/templates/pattern-replay/` 重放来源片段；需要单独演示机制时，用 `scripts/templates/pattern-split/` 拆分实现。两者均复用来源案例的素材与代码。
3. 有单条研究时写入 `docs/patterns/<id>.md`。
4. 运行构建（见[“构建与检查”](#构建与检查)）。

### 素材

1. 按[素材展示与验收](#素材展示与验收)选择展示方式。在 `entries/materials/<id>.json` 填写类型、来源、版本、许可、用途、适用／避用、工作流、安装方式与盘点证据。有真实案例时通过 `relatedEntries` 关联，没有直接关联时填空数组。
2. 把可运行样例或完整原文快照放入 `demos/materials/<id>/`，可运行样例使用 `scripts/templates/material-demo/`。支持深浅色的可运行素材在 `<head>` 引入 `site/runtime/embed-theme.js`（固定美学主题的素材不引入）；提供页内多样例或视图切换的素材在 `<head>` 引入 `site/runtime/embed-demo.js` 并接入 `AtlasEmbedDemo.connect(...)`，使外层下拉框、上下翻页、父地址栏 `?demo=`、重新加载与新标签页保持双向热同步（构建期自动把引用的 `site/runtime/` 脚本打入 Agent 资料包）。按第三方资源规则保存文件。
3. 叙述性中文用法写入 `docs/materials/<id>.md`。`npm run build` 自动将入口写入 `docs/materials/README.md`。作者效果图放入 `previews/materials/<id>/`，逐图事实写入 `gallery`。
4. 运行构建（见[“构建与检查”](#构建与检查)）。

## 构建与检查

在仓库根目录运行：

```bash
npm run build      # 生成 Prompt、Agent 资料包、网站数据与计数
npm run check      # 执行基础校验与 8 项零例外静态防回归门禁
npm run typecheck  # 检查 TypeScript 类型
npm run dev        # 生成数据并启动 http://localhost:5311 开发服务
```

更新预览截图时，在一个终端保持仓库根静态服务运行，再在另一个终端执行截图命令：

```bash
npm start                              # 仓库根静态服务，端口 4321
node scripts/capture.mjs --only <id>    # 生成指定条目的预览截图
```

预览截图使用独立临时浏览器配置目录，禁用扩展并隐藏滚动条。按实际主题在导航前设置 `prefers-color-scheme`。需要两版的实拍图保持同一视口、裁切、滚动位置、样例、参数和动画时刻。浅色使用默认路径，深色使用可选的 `previews/<kind>/<id>-dark.<ext>`。原构图无法复现时成对重拍。时间线等待 `__motion.ready`，定位后等待字体、可见图片解码与画面绘制完成；其他 Demo 等待其资源和入场过程完成。截图前查看实际画面，不以固定延时作为加载完成的依据。作者效果图保留原件。

`node scripts/check.mjs` 执行基础校验（LF 换行、已跟踪的忽略类型、预渲染 MP4 元数据与单文件 50 MiB 上限）及 8 项零例外静态防回归门禁：

1. `no-runtime-source-ref`：非 `source/` 与非纯快照运行文件及条目入口字段不得引用 `demos/*/*/source/` 或纯快照归档目录；
2. `no-license-only-in-source`：所有 `LICENSES.md` 链接的许可原文不得仅落在 `source/` 目录内；
3. `demo-tree-hygiene`：非快照运行目录禁止 `.map`、子目录 `.gitignore`／`.gitattributes`、`node_modules/`、`out/` 与 `motion-kit.js` 副本，且 `vendor/*` 严格遵循 `<pkg>@<ver>`（或 `@scope/<pkg>@<ver>`）命名；
4. `entry-and-orphan-parity`：三库 `order` 整数唯一性、案例／巧思双向引用、素材 `relatedEntries` 可达性以及 `entries/` 与 `demos/`、`previews/`、`docs/` 零孤立文件／目录对齐；
5. `html-css-and-markdown-links`：所有非快照 HTML／CSS 局部静态引用与 `docs/`、`prompts/`、`fidelity.md`、`LICENSES.md` 相对链接存在且符合线上发布路由契约；
6. `no-stale-generated-artifacts`：内存中比对 `data/atlas.json`、`prompts/`、`agent/`、`docs/cases/README.md`、`docs/materials/README.md` 与 `README.md` 计数块，确保与真源同步；
7. `no-monkey-patch-or-whitelist`：防止构建或运行脚本回潮硬编码白名单与源码热补丁；
8. `repro-script-inputs`：校验 `fidelity.md` 与 `source/audio.py` 等复现脚本声明的本地相对输入真实存在。

另有一项发布态门禁 `dist-publish-contract` 内置于 `npm run build:site` 收尾阶段自动执行。单个文件超过 50 MiB 时报错；原文件确实超过且不能改动的，经仓库所有者同意后把路径和原因写进 `scripts/check.mjs` 的 `oversizeAllowed`，此后只列提示。

可运行 Demo 按上述顺序更新预览；文字快照直接打开主文档并核对资料包与导出。运行文件随条目入库，检查被忽略的文件：

```bash
git ls-files --others --ignored --exclude-standard
```

`npm run build:local` 输出本地可用的完整 `dist/`；`npm run build:site -- --commit <提交号>` 输出遵循最小发布面契约的线上 `dist/`（不包含已内联的 `data/atlas.json`、`entries/`、`scripts/templates/`、所有 `demos/*/*/source/` 与纯快照目录，`dist/data/` 仅保留 `asset-sources.js`），媒体按[渲染管线](docs/pipeline.md#十三发布素材地址)的规则（各目录统一采用 32 KiB 下限，工作区未提交或改动媒体自动保留本地防 404）从 `MIBXR/motion-atlas-next` 该提交的 GitHub 地址加载，并同步把同一完整提交注入 `dist/agent/catalog.json` 且执行 `dist-publish-contract` 硬断言（校验条目顶层 `source/` 与纯快照均已剔除、全部卸载资产均真实存在于目标 Git 提交树，核对目录中的 `source.repository`，以及目录与素材映射中的 `commit` 和 `baseUrl`）。`asset-sources.js` 保存 `{ commit, baseUrl, assets: { [path]: bytes } }`，路径相对仓库根目录，大小以字节计。v3 媒体缓存只在完整响应体字节数与 `assets[path]` 一致时写入。提交号为已推送的 40 位十六进制 Git 提交号。`dist/` 是纯静态文件，可放在任意静态主机的任意子路径（`base: ./`、hash 路由）。

本地和线上播放使用同一份 `fonts/` 文件，发布时按通用媒体规则分发。使用字集的条目把同名完整字体保存在 `source/fonts/`，随资料包和 CLI 全量导出交付。修改正片、字幕或关联巧思时，按[播放字体的维护](docs/pipeline.md#播放字体的维护)更新字集。

向发布 checkout 同步 `dist/` 时执行：

```bash
npm run build:site -- --commit <已推送提交的完整 SHA>
node scripts/export-site.mjs --checkout <绝对路径>
```

导出脚本会校验 `.openai/hosting.json`、部署索引与部署素材映射的提交一致性后再原子替换目标 `dist/`。

参考视频取帧使用 `node scripts/frames.mjs <video>`，生成带时间码的接触表。

## 条目字段

### Demo 渲染负载

以默认入口实际运行的绘制代码为准。检查内部缓冲尺寸、每帧完整绘制次数、逐像素循环和后处理次数。1080p 输出前在 4K 缓冲连续处理、反复绘制完整场景做时间采样，或持续在每个像素追踪多条光线，都可能需要提示。单凭 WebGL、文件体积、设备型号或离线导出开销无法判断。编译、链接、精度错误须单独修复。

在案例、巧思或可运行素材的条目 JSON 顶层按需填写。普通条目省略该字段。

| 声明 | 启动选项 |
| --- | --- |
| `"renderLoad": { "heavy": true }` | 原画质运行、返回 |
| `"renderLoad": { "heavy": true, "preview": true }` | 原画质运行、轻量预览、返回 |

仅当 Demo 能处理 `atlasQuality=light` 时填写 `preview`。缺省和 `original` 保持原画质。优先复用现有采样参数，保留构图、核心效果和交互。重放案例的巧思按实际加载的片段声明，检查每层 iframe 的画质参数。纯视频回放按解码路径评估。可参考 `lemo-brick-toy` 的空间采样与 `mg-liquid` 的时间采样。

验收时从列表和直达链接分别进入，检查过渡中断、前进后退和普通条目。选择前确认舞台没有 Demo iframe 和对应资源请求。逐档检查实际缓冲或采样次数，在桌面和真机上对照同一预设、视口或时刻，验证核心操作。模拟初始化失败和运行中断，确认重试沿用画质、有预览时可以换档、返回可用。

### 通用与路径

| 字段 | 说明 |
| --- | --- |
| `id`、`title`、`summary` | 与文件名一致的 id、中文标题与摘要 |
| `order`、`tags`、`subtitle` | 排序、检索标签与副标题 |
| `demo` | `demos/<类>/<id>/index.html` 可运行入口 |
| `research`、`fidelity` | 单条文档与复刻对照文件路径 |
| `sourceFiles`、`locator` | 源文件路径与机制定位，引用来源案例时指向该案例 |
| `preview`、`previewPortrait` | 构建按同 id 的预览文件生成；条目可指定素材预览 |
| `previewAt`、`previewAtPortrait` | 横屏／竖屏预览时刻；竖屏缺省同横屏 |
| `prompt` | 实现 Prompt，填写后生成同类 Prompt 文档 |
| `videoPrompt`、`negativePrompt` | 可选的视频生成 Prompt 与负向约束 |
| `upstream`、`license`、`sources` | 素材的上游仓库、固定提交、版本、许可与来源证据；`upstream.version` 仅填写上游提供的版本号；案例可记录来源事实，巧思的 `sources` 为案例指针 |
| `attribution` | 按 `scope` 归类的来源、资源、版本与许可说明，`notes` 保留对应事实；案例详情的“署名、上游与许可”展示作品、参考或制作来源及其链接 |

### 案例

案例必填 `id`、`title`、`carriers`、`style`、`purpose`、`tech`、`summary`、`prompt`、`demo`、`composition`。

`carriers`、`style`、`purpose`、`tech` 的取值与中文名在 `entries/labels.json` 中定义，由 `scripts/lib/catalog.mjs` 的 `TAXONOMY` 读取。

| 字段 | 说明 |
| --- | --- |
| `carriers` | `video` 影像视频、`console` 交互操作台，可多选 |
| `style` | 画面风格，单值：`hand-drawn` 手绘与绘画、`print-craft` 版画、剪纸与传统工艺、`graphic-type` 图形与排版、`interface` 界面与发布、`evidence` 实证与数据、`documentary` 剪辑与纪实、`dimensional` 3D、卡通与游戏 |
| `purpose` | 按影片内容判定的用途题材，单值：`brand` 品牌与产品、`explainer` 知识讲解、`data` 数据与实证、`news` 新闻纪实、`story` 叙事短片、`title-art` 片头与视觉 |
| `tech` | 按 `film/` 运行代码与实际加载的库判定，非空数组：`canvas2d` Canvas 2D、`webgl` 原生 WebGL 着色、`threejs` three.js 3D、`footage` 实拍素材、`prerendered` 离线渲染帧、`remotion` React + Remotion、`maplibre` MapLibre 地图、`dom` DOM / SVG |
| `timeline` | 是否暴露 `window.__motion` |
| `rhythm` | `{ duration, bpm?, beats: [{ t, label, note }] }`，时刻单位为秒 |
| `energy` | 覆盖作品时长的 0–1 等距能量采样 |
| `energySegments`、`energyNote` | `{ t0, t1, from, to, label }` 分段线性插值与数值来源；同时有等距采样时优先显示分段 |
| `focus`、`observations` | 设计重点与画面观察；观察可为纯文本或 `{ at?, what }`，`at` 为时间或画面位置标记 |
| `composition`、`layers` | 视觉、声音构成与画面分层 |
| `tokens` | `{ palette: [], type: '', motion: [{ name, value }] }` |
| `composition.interaction` | 可选，作品自身的操作与反馈 |
| `migration` | 可选，`[{ field, how }]`：常改内容的位置与修改方法 |
| `useCases`、`avoid`、`constraints` | 适用范围、避用与制作约束 |
| `patternIds` | 关联巧思 id |
| `renderer` | `gpu` 表示截图需要 GPU |

### 巧思

巧思填写 `types`、`carriers`、`mechanism`、`trigger`、`effect`、`timing`、`sources`、`demo` 与 `prompt`。`types` 使用 `composition`、`type-motion`、`transition`、`camera`、`feedback`、`rhythm`、`hud`、`texture`、`sound`，可多选。`parameters` 可附参数数值及源码定位，详情参数区按 `timing`、`parameters` 的顺序展示。机制自身需要说明的操作或静态替代写入 `mechanism`。

`composition.role` 为 `foundation`（骨架）、`support`（支撑）或 `accent`（点睛）；`pairsWellWith`、`conflicts` 保存搭配和冲突的巧思 id，`notes` 说明组合条件。

### 素材

素材记录 `type`、`upstream`、`license` 与来源证据 `sources`，按实际内容填写工作流、用途、避用、安装方式和关联条目。`upstream.url` 保存原始出处，存在仓库、固定提交或正式版本时再填写对应信息。`license.name` 记录许可状态，`url` 仅在有真实许可或许可声明依据时填写，`notes` 记录独立补充信息，无内容时省略。来源备注说明资料支持的事实。

`relatedEntries` 为 `{ kind, id, note }[]`，`kind` 使用 `case` 或 `material`，`id` 指向本库条目；`note` 用一句话描述内容或关联关系。

`snapshotPath` 指向本体目录，`snapshotEntry` 是该目录内的主文档相对路径，Agent Skill 的主文档为 `SKILL.md`；可运行素材填写 `demo`，多视图或多样例素材可填写 `demos`（`{ id, title, summary?, entrypoint, group?, component? }[]`）。`gallery` 保存 `{ path, caption, kind, sourceUrl, license }`。`gallery.kind` 区分 `work`、`style`、`theme`；`caption` 写明图像或动画的展示形式，`sourceUrl` 和 `license` 保存逐图来源与许可。

## 验收与交付

新增或修改内容完成后，按[审查清单](docs/review.md)执行增量审查；全库复查使用同一清单的全库范围。

- 复刻作品以 1:1 为准。在相同画幅、相同时刻并排对照关键画面，连续播放核对动作、镜头交接、节奏和声画同步。交互操作台还要核对自动演示、用户接管和恢复播放时的状态衔接。
- 在干净副本中复验本地服务、详情、独立 Demo、资料包和导出，运行文件全部入库，运行依赖可由固定版本取得。
- 运行“构建与检查”中的 npm 命令（含 `npm run check`）；构建检查本体和快照路径，在实际页面检查播放、定位、画幅、键盘与声音。被忽略的文件中应无运行必需文件。
- 提交条目、本体、文档、许可、构建生成物、预览图及用于播放的预渲染视频。过程记录留在工作区或 PR，参考取帧和临时渲染输出分别存放在 `frames/`、`renders/`。

## 站点设计与交互约束

网站源码在 `site/`，采用 React + TypeScript strict + Vite。本节约束网站自有界面与条目说明；原作内容和第三方原文按[收录原则](#收录原则)处理。

- **内容路径**：内容挂在站点根目录，条目路径即 URL；开发服务由 `site/vite/atlas-plugin.ts` 挂载，构建时由 `scripts/build-static.mjs` 复制。
- **URL 状态**：hash 路由保存搜索、筛选、排序、收藏筛选、布局与详情参数。列表使用 `#/cases?q=地图&style=documentary&carriers=video&purpose=story&tech=canvas2d&sort=title&dir=desc&fav=1&view=list`、`#/patterns?types=hud&carriers=console&source=archive-os`、`#/materials?type=agent-skill`；详情使用 `#/cases/map-pilgrimage?orient=portrait&t=12`、`#/materials/hyperframes-registry?demo=product-turntable`、`#/materials/starlight-bceg-motif?demo=rhythms`（素材 `?demo=` 仅记录已收录样例 id，内嵌切换默认替换当前历史记录，跳至未收录子页时清空 `demo` 参数）；文档使用 `#/docs?path=docs/guide.md&h=站点入口&dq=使用`；收藏为 `#/favorites`，比较使用 `#/compare?ids=archive-os,map-pilgrimage`。搜索输入使用 replace，前进后退恢复筛选与页面滚动位置。
- 顶栏全站搜索和局部筛选使用相同的条目字段索引。全站面板通过 Arc Dialog 和 Drawer 展示，按功能分组。`q` 保存条目或工作流关键词，`dq` 保存文档目录筛选，`find` 标记详情或正文里的匹配位置。目录正文按需加载，按标题、路径、分组、各级章节和正文检索。选择器只清除临时输入，保留选中对象。
- **导航与工具**：左侧顺序为总览，参考库（案例、巧思、素材、文档），我的（收藏、比较），工具（节奏实验室、Agent 工作流）。两个工具入口为 `#/tools/rhythm-lab`、`#/tools/workflow`。节奏实验室：节拍器、A/B 吸附对比、打拍录入、曲线、时长与错峰；Agent 工作流：选条目、生成任务说明、获取结构化资料。
- **详情布局**　工作区容器宽于 980px 时，左侧 Demo 舞台吸顶，右侧拆解。`@container workspace (max-width: 980px)` 生效时上下排列。只有画廊的素材在左栏展示画廊并随页面滚动。视口宽度达到 1024px 时，吸顶栏左侧放面包屑，中间放搜索控件，右侧放收藏、案例比较、Agent 资料包和前后条目按钮。窄屏搜索靠右，面包屑和条目操作位于顶栏下方。正文标题使用名称，编号显示在位置导航中。
- **内容呈现**：可选字段为空时省略整节及小标题，参数表仅在有参数时显示；明确无声、静态等事实可作为机制信息，Agent 取材字段可以独立于页面保留。展示区在加载前预留空间，交互素材按[初始布局](#交互素材的初始布局)接入；画廊按比例预留空间，点击图片在弹窗中浏览，用左右按钮或方向键切换，原图、原帖与许可随图呈现。
- **列表与筛选**：每个取值按其余筛选条件计数；固定顺序采用标签字典或数据顺序，其余按中文名称排列，不随计数重排。来源案例按案例编号排列。列表提供卡片与紧凑列表两种布局。桌面工具栏在同一行显示搜索、排序、只看收藏和布局切换，搜索框占用剩余宽度。手机列表顶栏单行显示库名、结果数和「筛选」按钮，搜索、筛选、排序、只看收藏和布局切换都在右侧抽屉内。清除筛选保留排序方式与方向。Registry 样例与比较案例通过 Combobox 按名称、标签和说明等信息查找。
- **页面过渡**　总览、列表和收藏的卡片与详情共享一条可打断的过渡路径。`site/ui/PageStack.tsx` 保留本次来源页的路由和位置，`site/ui/card-transition.ts` 同步详情边界、封面和顶栏。舞台保持实际布局尺寸，按原加载状态交接画面。页内参数变化不触发页面过渡。
- **滚动与章节**：整页由文档滚动，侧栏、工具栏、详情 Demo 舞台与章节条用 sticky 吸附；侧栏、筛选、文档目录与章节目录采用 Arc ScrollArea。`site/core/scroll-guard.ts` 放行用户输入和网站跳转引起的滚动，撤回 iframe 内定位、聚焦引起的父页面滚动。详情章节条随阅读位置高亮，并在条内横向滚到可见位置。
- **播放与加载**：案例与巧思使用时间轴播放器，提供播放暂停、拖动定位、节拍跳转、横竖屏、声音、全屏和键盘快捷键。声音偏好保存在本地；浏览器尚未允许播放时显示虚线的“已开启、待激活”状态，工作台内点按或按键后再次请求出声。加载进度在总字节未知时按已完成文件数计算，加载失败提供重试。素材 Demo 使用自身播放器，宿主提供样例选择与上下翻页（支持 `site/runtime/embed-demo.js` 零重载双向热切）、深浅主题联动（支持 `site/runtime/embed-theme.js` 的素材）、重载与新标签页打开（保留页内锚点与状态）。
- **侧栏**：侧栏可收起为图标，悬停显示 Tooltip，收起状态保存在本地；手机导航使用抽屉。
- **设计语言**：使用 Arc UI foundation token 定义颜色、圆角、间距和阴影，提供浅色、深色、跟随系统三种主题；浅深切换采用 split 变体，由页面正中的细缝向两侧展开，减少动态时直接切换。使用 Button、Theme switch、Tooltip、Scroll area、Combobox、Segmented control、Search field、Drawer、Badge、Empty state、Skeleton、Progress、Slider、Switch、Number field、Code block、Toast stack、Textarea、Accordion、Checkbox、Input、Breadcrumb、Filter toolbar、Dialog、Carousel；站点链接和复制操作使用 `site/ui/LinkButton.tsx`、`site/ui/CopyButton.tsx`。复制成功由按钮显示“已复制”，复制失败和其他操作反馈通过 `site/ui/notifications.tsx` 显示在页面根部的 Toast stack。页面无原生下拉，网站图标来自 lucide-react。网站正文、导航、标签、辅助信息与控件的最终字号至少 12px，Demo 画面文字按作品需要确定。
- **组件源码**：Arc UI 按 registry 复制在 `site/registry/`、`site/lib/`，包含界面中文文字和轮播布局修正，MIT 许可证随附于 `site/registry/ARC-UI-LICENSE`；更新组件时同样整文件复制。
- **说明与资料**：自有说明写机制、用法与实际条件，收录判断用于选库。研究和复刻文档保留设计分析与当前对照结论；临时调试和阶段过程留在工作区或提交说明。版权、许可与实际能力说明按事实保留。

## 姊妹站

Web Atlas 与 Motion Atlas 是姊妹站，内容互不交叉。基础导航、页脚、侧栏、筛选、收藏、素材缓存和控件保持共同的视觉层级与操作习惯。内容区域按载体组织：Web 保留网页浏览、来源定位与对照，Motion 保留时间线、画幅和播放控制。调整公共界面时对照另一站的同一位置，保留这些功能差异。

两站共用 `site/registry/foundation.css` 的圆角与浅深色表面样式，各自保留品牌标志与主题色（Motion 橙、Web 绿）。卡片按内容提供能量曲线、来源标签或比较入口。
