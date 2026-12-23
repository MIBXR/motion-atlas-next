# Motion Atlas 维护

收到收录请求，先按[收录决策](CONTRIBUTING.md#收录决策)评估价值，与用户确认方案后再制作。用户明确要求直接执行时可跳过讨论。单独一份视频即可作为复刻依据。不得擅自替换原作素材、删减内容或降低复刻标准。

- 修改内容前阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。新增目录、条目或内容类型前，先确认符合其中的三类组织规范；收录、字段、新增流程与验收规则以该文件为准。
- 执行内容或界面审查时，从[验收与交付](CONTRIBUTING.md#验收与交付)进入审查清单，确定基准版本和范围。
- 修改网站前阅读[站点设计与交互约束](CONTRIBUTING.md#站点设计与交互约束)。网站源码在 `site/`（`app/`、`core/`、`ui/`、`tools/`、`registry/`），其中 `site/runtime/`（`asset-runtime.js`、`asset-cache.js`、`embed-theme.js`、`embed-demo.js`、`material-shell.js`、`material-shell.css`、`demo-scrollbars.css`）与 `site/icons/` 是跨站与可运行素材共用的内容运行时，由构建按引用自动纳入资料包与发布包。
- 内容源为 `entries/`（含标签字典 `entries/labels.json`）、`demos/`、`docs/`。时间线案例与巧思的共享运行时唯一真源在 `kit/motion-kit.js`，各 Demo HTML 按相对路径直接引用该唯一真源，严禁在 `demos/` 下存放 `motion-kit.js` 副本。
- `prompts/`、`agent/`、`data/`、`docs/cases/README.md`、`docs/materials/README.md` 和 README 计数块由构建生成，不手改。`previews/` 中的截图用 `scripts/capture.mjs` 生成。
- 内容更新后运行 `npm run build`，再运行 `npm run check`；修改网站代码后运行 `npm run typecheck`。
- 向仓库新增测试代码、测试数据、测试框架、自动检查脚本或额外完整性校验，须先获仓库所有者明确授权。
- 预览与检查命令见 [CONTRIBUTING 的构建与检查](CONTRIBUTING.md#构建与检查)，交付文件见[验收与交付](CONTRIBUTING.md#验收与交付)。
