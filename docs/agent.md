# Motion Atlas Agent 取材说明

这份说明面向从本库取得参考资料的 Agent；修改仓库时阅读 [AGENTS.md](../AGENTS.md)。

## 检索与读取

从 `agent/catalog.json` 读取三类条目的摘要、协议与各类索引地址，或运行：

```bash
node scripts/atlas.mjs search "<关键词>" --json
```

使用 `--kind cases|patterns|materials`、`--carrier video|console`、`--type <巧思类型>` 缩小范围。各类索引是 `agent/cases/index.json`、`agent/patterns/index.json`、`agent/materials/index.json`。

| 资料包 | 内容 |
| --- | --- |
| `agent/cases/<id>.json` | 完整 `entry`、Prompt、单条研究与复刻／许可文档、入口和文件清单 |
| `agent/patterns/<id>.json` | 完整 `pattern`、`sourceCases`、Prompt、文档、入口和文件清单 |
| `agent/materials/<id>.json` | 完整 `material`、使用说明、快照主文档与附属 Markdown、入口和文件清单 |

`files[]` 提供仓库相对路径、字节数与 `role`：`source` 为运行代码，`process` 为 `source/` 制作资料，`license` 为 `LICENSES.md` 与许可原文，其余为 `vendor`、`font`、`preview`、`entry`、`doc`、`asset`。读取 `entrypoint` 打开 Demo 或快照主文档；`documents` 提供可直接阅读的原文，`research`、`fidelity`、`licenses` 在对应文件存在时提供。

在线部署包（`dist/`）仅包含运行所需文件，不复制 `demos/*/*/source/`、纯快照素材归档目录以及已内联的 `data/atlas.json`、`entries/` 与 `scripts/templates/`。线上 `agent/catalog.json` 注入了与 `data/asset-sources.js` 严格一致的 `source.commit` 与 `source.baseUrl`（固定提交的 GitHub Raw 基址），无需克隆的 Agent 与在线文档阅读器将 `source/` 和纯快照相对路径拼接在该基址后读取原始文件；文档页“原文”按钮同样直接链接至对应固定提交的 GitHub 文件。线上部署包为避免重复打包，已从 `agent/patterns/<id>.json` 的文件清单中裁剪来源案例的重复运行文件；按需获取完整运行依赖时，请通过包内 `sourceCases` 指针回读对应 `agent/cases/<caseId>.json`。

Demo 统一读取条目 `fonts/` 中的字体和样式。使用字集的条目在 `source/fonts/` 中保留同名完整字体，可按 `files[].path` 从仓库或 `source.baseUrl` 取得。CLI 全量导出包含这两组文件。

## 组合与导出

依据巧思的职责、搭配与冲突选择组合，数值和机制以条目为准，组织整体时间结构的方法见[Prompt 写法](prompting.md#五组合巧思)。

```bash
node scripts/atlas.mjs show <id> --source
node scripts/atlas.mjs export <id> --out <目录>
```

导出时保留仓库相对目录结构与全部文件，巧思同时包含来源案例。导出根目录的 `README.md` 提供入口，`entry.json` 保存条目；有 Prompt 时另附 `PROMPT.md`。按文件清单取得素材使用说明和原文快照。

逐帧视频与声音导出见[渲染管线](pipeline.md#九逐帧渲染成视频)，素材阅读入口见[素材总览](materials/README.md)。
