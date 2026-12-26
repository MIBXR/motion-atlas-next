import { LinkButton } from "@/ui/LinkButton";
import { href } from "@/core/router";
import { openText } from "@/core/open-text";
import { WorkflowSteps } from "./WorkflowSteps";
import { Generator } from "./Generator";
import { ReferenceTables } from "./ReferenceTables";
import "./agent.css";

export function AgentPage() {
  return <div className="page agent-page">
    <header className="page-head"><div>
      <h1>Agent 工作流</h1>
      <p className="muted">从结构化索引检索条目，在详情页下载包含条目、文档和文件清单的完整资料包。CLI 可检索、查看与导出条目，渲染脚本可将时间线作品导出为视频。</p>
      <div className="agent-links"><LinkButton variant="secondary" size="sm" href="agent/catalog.json" onClick={openText}>打开 agent/catalog.json</LinkButton><LinkButton variant="secondary" size="sm" href={href('/docs', { path: 'docs/agent.md' })}>Agent 取材说明</LinkButton><LinkButton variant="secondary" size="sm" href={href('/docs', { path: 'docs/pipeline.md' })}>render(t) 协议</LinkButton></div>
    </div></header>
    <div className="agent-sections"><WorkflowSteps /><Generator /><ReferenceTables /></div>
  </div>;
}
