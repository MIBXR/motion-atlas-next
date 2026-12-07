import { LinkButton } from "@/ui/LinkButton";
import { Button } from "@/registry/components/button/button";
import { useEffect, useRef, useState } from "react";
import Badge from "@/registry/components/badge/badge";
import { Combobox } from "@/registry/components/combobox/combobox";
import { Dialog, DialogContent } from "@/registry/components/dialog/dialog";
import { Carousel } from "@/registry/components/carousel/carousel";
import { ExternalLink, Play, ChevronLeft, ChevronRight } from "@/ui/icons";
import { publishedSourceUrls } from "@/core/markdown";
import { href } from "@/core/router";
import { openText, TEXT_FILE } from "@/core/open-text";
import type { Entry } from "@/core/types";
import { Bullets, CodeLine, DocLinks, EntryLinks, has, KV, Palette, ParamTable, PromptBlock, Prose, RelatedEntries, Section, Sources } from "@/ui/blocks";
import { DetailLayout, GalleryStage } from "@/ui/DetailPage";
import { useAtlas } from "@/ui/context";
import { MaterialFrame, MotionPlayer, seekPlayer, type Beat } from "./player";
import { useMaterialDemoController, type MaterialDemoEntry } from "./material-demo";

declare global {
  interface Window {
    MotionAtlasAssets?: { resolve: (path: string) => string };
  }
}

type L = Record<string, any>;
/** labels.json 没有收录、但页面上会直接显示的枚举值。 */
const ENUM: Record<string, string> = { gpu: "GPU（WebGL / three.js）", video: "视频" };
const lab = (labels: L, path: string[], v: string) => path.reduce<any>((o, k) => o?.[k], labels)?.[v] ?? v;

/** 能量曲线：优先 energySegments，其次等间距 energy 样本（CONTENT.md 6.2 节拍与能量）。 */
export function energyPoints(e: Entry): [number, number][] | undefined {
  const d = e.rhythm?.duration;
  if (has(e.energySegments) && d) return e.energySegments.flatMap((s: L) => [[s.t0 / d, s.from], [s.t1 / d, s.to]] as [number, number][]);
  if (has(e.energy)) return e.energy.map((v: number, i: number, a: number[]) => [i / Math.max(1, a.length - 1), v] as [number, number]);
  return undefined;
}

function FileList({ files }: { files?: string[] }) {
  if (!has(files)) return null;
  return (
    <ul className="file-list">
      {files!.map(f => {
        const p = f.replace(/\\/g, "/");
        const sourceUrl = publishedSourceUrls(p)?.repository;
        const resolved = sourceUrl ?? window.MotionAtlasAssets?.resolve(p) ?? p;
        return <li key={f}>{p.endsWith(".md") ? <a className="mono" href={href("/docs", { path: p })}>{p}</a> : <a className="mono" href={resolved} target="_blank" rel="noopener" onClick={resolved === p && TEXT_FILE.test(p) ? openText : undefined}>{p}</a>}</li>;
      })}
    </ul>
  );
}

function BeatTable({ beats }: { beats: Beat[] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>时刻</th><th>节拍</th><th>内容</th></tr></thead>
        <tbody>
          {beats.map((b, i) => (
            <tr key={i}>
              <td><Button variant="ghost" size="sm" className="arc-button mono" onClick={() => seekPlayer(b.t)} aria-label={`跳到 ${b.t} 秒`}><Play aria-hidden="true" /> {b.t.toFixed(2)}s</Button></td>
              <td>{b.label}</td>
              <td>{b.note ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Tokens({ t }: { t?: L }) {
  if (!has(t)) return null;
  return (
    <>
      <Palette colors={t!.palette} />
      <KV data={{ type: t!.type }} labels={{ type: "字体与排版" }} />
      {has(t!.css) ? <ParamTable rows={Object.entries(t!.css).map(([name, value]) => ({ name, value }))} cols={[["name", "CSS 变量"], ["value", "值"]]} /> : null}
      <ParamTable rows={t!.motion} cols={[["name", "动效 Token"], ["value", "值"]]} />
    </>
  );
}

/* ---------- 案例 ---------- */

export function CaseDetail({ e }: { e: Entry }) {
  const { data } = useAtlas();
  const L = data.labels;
  const beats: Beat[] = e.rhythm?.beats ?? [];
  const duration = e.rhythm?.duration;
  const formattedDuration = duration == null ? duration : Number(duration.toFixed(2));
  return (
    <DetailLayout
      kind="cases"
      e={e}
      subtitle={[e.subtitle, e.en].filter(Boolean).join(" · ")}
      meta={<>
        <Badge>{lab(L, ["cases", "style"], e.style)}</Badge>
        <Badge>{lab(L, ["cases", "purpose"], e.purpose)}</Badge>
        {e.carriers.map((c: string) => <Badge key={c}>{lab(L, ["cases", "carriers"], c)}</Badge>)}
        {e.tech.map((c: string) => <Badge key={c} tone="info">{lab(L, ["cases", "tech"], c)}</Badge>)}
        <Badge>{formattedDuration}s{e.rhythm?.bpm ? ` · ${e.rhythm.bpm} BPM` : ""}</Badge>
      </>}
      stage={<MotionPlayer demo={e.demo} title={`${e.title} Demo`} beats={beats} energy={energyPoints(e)} orients={e.orients} />}
    >
      <Section id="overview" title="概览">
        <Prose text={e.summary} />
        <KV data={{ focus: e.focus, accent: e.accent, background: e.background, renderer: ENUM[e.renderer] ?? e.renderer }} labels={{ focus: "信息重点", accent: "强调色", background: "背景色", renderer: "渲染方式" }} />
        {has(e.tags) ? <div className="badge-row">{e.tags.map((t: string) => <a key={t} className="badge-link" href={href("/cases", { q: t })}><Badge size="md">{t}</Badge></a>)}</div> : null}
      </Section>
      <Section id="rhythm" title="节奏结构">
        <KV data={{ duration: duration ? `${formattedDuration} 秒` : null, bpm: e.rhythm?.bpm, energyNote: e.energyNote }} labels={{ duration: "总时长", bpm: "名义 BPM", energyNote: "能量口径" }} />
        {beats.length ? <BeatTable beats={beats} /> : null}
        {has(e.energySegments) ? <ParamTable rows={e.energySegments.map((s: L) => ({ ...s, range: `${s.t0}–${s.t1}s`, energy: `${s.from} → ${s.to}` }))} cols={[["label", "能量段"], ["range", "时段"], ["energy", "能量"]]} /> : null}
      </Section>
      <Section id="layers" title="画面分层"><ParamTable rows={e.layers} cols={[["name", "层"], ["role", "职责"]]} /></Section>
      <Section id="composition" title="构成"><KV data={e.composition} labels={L.cases.composition} order={Object.keys(L.cases.composition)} /></Section>
      <Section id="tokens" title="色板与 Token"><Tokens t={e.tokens} /></Section>
      <Section id="observations" title="画面观察"><Bullets items={e.observations} /></Section>
      <Section id="fit" title="适用场景与限制">
        <Bullets title="适用" items={e.useCases} />
        <Bullets title="避用" items={e.avoid} />
        <Bullets title="约束" items={e.constraints} />
      </Section>
      <Section id="patterns" title={`关联巧思（${e.patternIds?.length ?? 0}）`}>{has(e.patternIds) ? <EntryLinks kind="patterns" ids={e.patternIds} /> : null}</Section>
      <Section id="related" title="关联素材与条目"><RelatedEntries items={e.relatedEntries} /></Section>
      <Section id="migration" title="迁移指南"><ParamTable rows={e.migration} cols={[["field", "位置"], ["how", "修改方法"]]} /></Section>
      <Section id="prompt" title="Prompt">
        <PromptBlock title="实现 Prompt" text={e.prompt} />
        <PromptBlock title="视频生成 Prompt" text={e.videoPrompt} />
        <PromptBlock title="负向约束" text={e.negativePrompt} />
      </Section>
      <Section id="credits" title="署名、上游与许可">
        <ParamTable rows={e.attribution} cols={[["scope", "范围"], ["notes", "说明"]]} />
        <KV data={{ ...e.upstream, type: ENUM[e.upstream?.type] ?? e.upstream?.type }} labels={{ url: "上游地址", title: "作品", author: "作者", type: "载体", repository: "仓库", commit: "固定提交", path: "子目录", version: "版本" }} />
        <KV data={e.license} labels={{ name: "许可", notes: "说明", url: "许可原文" }} />
      </Section>
      <Section id="sources" title="来源证据"><Sources items={e.sources} /></Section>
      <Section id="docs" title="研究文档与资料">
        <DocLinks docs={[{ label: L.documentLinks.field.research, path: e.$.research }, { label: L.documentLinks.field.fidelity, path: e.$.fidelity }, { label: L.documentLinks.field.licenses, path: e.$.licenses }, { label: "Prompt 原文", path: e.$.prompt }]} />
        <FileList files={e.sourceFiles} />
      </Section>
    </DetailLayout>
  );
}

/* ---------- 巧思 ---------- */

export function PatternDetail({ e }: { e: Entry }) {
  const { data } = useAtlas();
  const L = data.labels;
  return (
    <DetailLayout
      kind="patterns"
      e={e}
      subtitle={e.summary}
      meta={<>
        {e.types.map((t: string) => <Badge key={t}>{lab(L, ["patterns", "types"], t)}</Badge>)}
        {e.carriers.map((c: string) => <Badge key={c}>{lab(L, ["patterns", "carriers"], c)}</Badge>)}
        <Badge tone="info">{lab(L, ["ROLE_NAME", "role"], e.composition.role)}</Badge>
      </>}
      stage={<MotionPlayer demo={e.demo} title={`${e.title} Demo`} fallbackBeats={e.markers} orients={e.orients} />}
    >
      <Section id="mechanism" title="机制">
        <KV data={{ mechanism: e.mechanism, trigger: e.trigger, effect: e.effect }} labels={{ mechanism: "机制", trigger: "触发", effect: "效果" }} />
      </Section>
      <Section id="timing" title="时间与参数">
        <ParamTable rows={e.timing} cols={[["name", "时间参数"], ["value", "值"]]} />
        <ParamTable rows={e.parameters} cols={[["name", "参数"], ["value", "参考值"], ["source", "来源定位"]]} />
        {has(e.markers) ? <BeatTable beats={e.markers} /> : null}
      </Section>
      <Section id="sound" title="声音">
        {has(e.sound) ? <KV data={{ description: e.sound.description, voices: e.sound.voices, score: e.sound.score }} labels={{ description: "声音与画面", voices: "音色", score: "乐谱" }} /> : null}
      </Section>
      <Section id="tokens" title="色板与 Token"><Tokens t={e.tokens} /></Section>
      <Section id="fit" title="适用与限制">
        <Bullets title="适用" items={e.useCases} />
        <Bullets title="避用" items={e.avoid} />
      </Section>
      <Section id="composition" title="组合关系">
        <KV data={{ role: lab(L, ["patterns", "composition.role"], e.composition.role), notes: e.composition.notes }} labels={{ role: "组合职责", notes: "组合说明" }} />
        {has(e.composition.pairsWellWith) ? <><h3 className="sub">适合搭配</h3><EntryLinks kind="patterns" ids={e.composition.pairsWellWith} /></> : null}
        {has(e.composition.conflicts) ? <><h3 className="sub">冲突</h3><EntryLinks kind="patterns" ids={e.composition.conflicts} /></> : null}
      </Section>
      <Section id="sources" title="来源案例"><EntryLinks kind="cases" ids={e.sources.map((s: L) => s.caseId)} /></Section>
      <Section id="migration" title="迁移指南"><ParamTable rows={e.migration} cols={[["field", "位置"], ["how", "修改方法"]]} /></Section>
      <Section id="prompt" title="Prompt">
        <PromptBlock title="实现 Prompt" text={e.prompt} />
        <PromptBlock title="视频生成 Prompt" text={e.videoPrompt} />
        <PromptBlock title="负向约束" text={e.negativePrompt} />
      </Section>
      <Section id="files" title="取材文件与文档">
        <KV data={{ locator: e.locator }} labels={{ locator: "源码定位" }} />
        <DocLinks docs={[{ label: "Prompt 原文", path: e.$.prompt }, { label: "研究文档", path: e.$.research }, { label: "许可说明", path: e.$.licenses }]} />
        <FileList files={e.sourceFiles} />
      </Section>
    </DetailLayout>
  );
}

/* ---------- 素材 ---------- */

function MaterialStage({ e, demos, demosReady = true, defaultDemoId }: {
  e: Entry;
  demos?: MaterialDemoEntry[];
  demosReady?: boolean;
  defaultDemoId?: string;
}) {
  const ctrl = useMaterialDemoController(e, { demos, demosReady, defaultDemoId });
  const { demos: list, activeDemo: cur, activeIndex: i, unregistered } = ctrl;
  const countText = unregistered || i < 0 ? `—/${list.length}` : `${i + 1}/${list.length}`;
  const tools = list.length > 1 ? (
    <div className="demo-picker">
      <Button variant="secondary" size="md" aria-label="上一个样例" disabled={i <= 0} onClick={() => ctrl.selectDemo(list[i - 1])}><ChevronLeft /></Button>
      <div className="picker picker-demo">
        <Combobox
          label={`样例（${countText}）`}
          placeholder={unregistered ? `页内视图 · ${unregistered.title}` : "搜索样例"}
          value={cur?.id ?? ""}
          onValueChange={v => ctrl.selectDemo(list.find(d => d.id === v))}
          options={list.map(d => ({
            value: d.id,
            label: d.title,
            keywords: [d.group ?? "", d.component ?? "", d.id, ...(d.keywords ?? [])].filter(Boolean),
          }))}
          clearable={false}
        />
      </div>
      <span className="picker-count muted">{countText}</span>
      <Button variant="secondary" size="md" aria-label="下一个样例" disabled={i < 0 || i >= list.length - 1} onClick={() => ctrl.selectDemo(list[i + 1])}><ChevronRight /></Button>
    </div>
  ) : null;
  const banner = unregistered ? (
    <div className="locate-note"><div><strong>{unregistered.title}</strong><span className="mono">页内子页</span><span>当前位于素材内部子页面，可通过上方菜单返回已收录样例。</span></div></div>
  ) : cur?.summary ? (
    <div className="locate-note"><div><strong>{cur.title}</strong>{cur.component ? <span className="mono">{cur.component}</span> : null}<span>{cur.summary}</span></div></div>
  ) : null;
  return (
    <MaterialFrame
      src={ctrl.frameSrc}
      mountNonce={ctrl.mountNonce}
      reloadKey={ctrl.reloadKey}
      title={`${e.title} 样例`}
      tools={tools}
      banner={banner}
      demoSync={ctrl.demoSync}
      onReplay={ctrl.replay}
      onOpenInNewTab={ctrl.openInNewTab}
    />
  );
}

/** hyperframes-registry 的 456 个目录项从本地清单加载，共用同一套双向同步协议。 */
function HyperFramesRegistryStage({ e }: { e: Entry }) {
  const [state, setState] = useState<{ demos: MaterialDemoEntry[]; ready: boolean }>({ demos: [], ready: false });
  const base = e.demo.replace(/index\.html$/, "");
  useEffect(() => {
    let active = true;
    setState({ demos: [], ready: false });
    Promise.all([
      fetch(base + "demo/catalog-index.json").then(r => r.json()),
      fetch(base + "demo/labels.json").then(r => r.json()),
    ])
      .then(([items, labels]: [{ name: string; category: string }[], { items?: Record<string, string>; categories?: Record<string, string> }]) => {
        if (!active) return;
        const demos: MaterialDemoEntry[] = items.map(({ name, category }) => ({
          id: name,
          title: labels.items?.[name] ? `${labels.items[name]} · ${name}` : name,
          group: labels.categories?.[category] ?? category,
          component: name,
          entrypoint: `${e.demo}?demo=${encodeURIComponent(name)}`,
        }));
        setState({ demos, ready: true });
      })
      .catch(() => {
        if (active) setState({ demos: [], ready: true });
      });
    return () => { active = false; };
  }, [base, e.demo]);
  return <MaterialStage e={e} demos={state.demos} demosReady={state.ready} defaultDemoId="product-turntable" />;
}

type ImageStatus = "pending" | "loading" | "slow" | "failed" | "ready";

function DetailImage({ src, alt, active = true, onOpen }: { src: string; alt: string; active?: boolean; onOpen?: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const thumbnail = !!onOpen;
  const [visible, setVisible] = useState(!thumbnail);
  const [status, setStatus] = useState<ImageStatus>("pending");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!thumbnail || !frame.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [thumbnail]);

  useEffect(() => {
    if (!active || !visible || (status !== "pending" && status !== "loading")) return;
    const timer = window.setTimeout(() => setStatus(value => value === status ?
      status === "pending" ? "loading" : "slow" : value), status === "pending" ? 200 : 11800);
    return () => window.clearTimeout(timer);
  }, [active, status, visible]);

  let imageSrc = src;
  if (attempt) {
    const url = new URL(src, document.baseURI);
    url.searchParams.set("_retry", String(attempt));
    imageSrc = url.href;
  }
  const image = <img key={attempt} src={imageSrc} alt={alt} loading={thumbnail || !active ? "lazy" : "eager"}
    onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />;
  const message = status === "loading" ? "正在载入图片" : status === "slow" ? "图片仍在载入" : status === "failed" ? "图片未能载入" : null;
  return <div className="detail-image" ref={frame} data-ready={status === "ready"}>
    {onOpen ? <button type="button" className="gallery-image" aria-label={`查看图片：${alt}`} onClick={onOpen}>{image}</button> : image}
    {active && message ? <div className="detail-image-notice">
      <span role="status">{message}</span>
      {status === "failed" ? <Button size="sm" onClick={() => { setStatus("pending"); setAttempt(n => n + 1); }}>重试</Button> : null}
    </div> : null}
  </div>;
}

function Gallery({ e }: { e: Entry }) {
  const { data } = useAtlas();
  const [index, setIndex] = useState<number | null>(null);
  const carousel = useRef<HTMLDivElement>(null);
  const kinds = [...new Set((e.gallery as L[]).map(g => g.kind))];
  return (
    <>
      {kinds.map(k => (
        <div key={k}>
          {kinds.length > 1 ? <h3 className="sub">{lab(data.labels, ["materials", "gallery[].kind"], k)}</h3> : null}
          <ul className="gallery" style={{ ["--ratio" as string]: "16/9", ["--fit" as string]: "cover" }}>
            {(e.gallery as L[]).filter(g => g.kind === k).map(g => (
              <li key={g.path}>
                <DetailImage src={g.path} alt={g.caption} onOpen={() => setIndex(e.gallery.indexOf(g))} />
                <p>{g.caption}</p>
                {g.sourceUrl ? <div className="gallery-actions"><LinkButton variant="ghost" size="sm" href={g.sourceUrl} target="_blank" rel="noopener">出处 <ExternalLink aria-hidden="true" /></LinkButton></div> : null}
                {g.license ? <p className="muted small">{g.license}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Dialog open={index !== null} onOpenChange={open => { if (!open) setIndex(null); }}>
        <DialogContent title="素材画廊" description={e.title} className="gallery-dialog" onOpenAutoFocus={event => { event.preventDefault(); carousel.current?.querySelector<HTMLElement>('[role="group"]')?.focus({ preventScroll: true }); }}>
          <div ref={carousel} className="gallery-content">{index !== null ? <Carousel label="素材图片" className="gallery-carousel" index={index} onIndexChange={setIndex} slideSize="100cqw" slideLabel={(i, count) => `第 ${i + 1} 张，共 ${count} 张`}>
            {(e.gallery as L[]).map((g, i) => <figure key={g.path}>
              <DetailImage src={g.path} alt={g.caption} active={i === index} />
              <figcaption><p>{g.caption}</p><div className="gallery-modal-links"><LinkButton variant="ghost" size="sm" href={window.MotionAtlasAssets?.resolve(g.path) ?? g.path} target="_blank" rel="noopener">原图 <ExternalLink aria-hidden="true" /></LinkButton>{g.sourceUrl ? <LinkButton variant="ghost" size="sm" href={g.sourceUrl} target="_blank" rel="noopener">原帖 <ExternalLink aria-hidden="true" /></LinkButton> : null}</div>{g.license ? <p className="muted small">{g.license}</p> : null}</figcaption>
            </figure>)}
          </Carousel> : null}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function MaterialDetail({ e }: { e: Entry }) {
  const { data } = useAtlas();
  const L = data.labels;
  return (
    <DetailLayout
      kind="materials"
      e={e}
      subtitle={e.summary}
      meta={<>
        <Badge>{lab(L, ["materials", "type"], e.type)}</Badge>
        {e.category ? <Badge>{e.category}</Badge> : null}
        {e.upstream?.version ? <Badge>v{e.upstream.version}</Badge> : null}
        {e.license?.name ? <Badge tone="info">{e.license.name}</Badge> : null}
      </>}
      stage={e.demo ? (e.id === "hyperframes-registry" ? <HyperFramesRegistryStage key={e.id} e={e} /> : <MaterialStage key={e.id} e={e} />) : has(e.gallery) ? <GalleryStage e={e}><Gallery e={e} /></GalleryStage> : null}
    >
      {e.demo ? <Section id="gallery" title={`画廊（${e.gallery?.length ?? 0}）`}>{has(e.gallery) ? <Gallery e={e} /> : null}</Section> : null}
      <Section id="install" title="安装与取材"><CodeLine text={e.install} label="复制命令" /><Prose text={e.carrierNote} /></Section>
      <Section id="workflow" title="工作流">{has(e.workflow) ? <ol className="steps">{e.workflow.map((s: string, i: number) => <li key={i}>{s}</li>)}</ol> : null}</Section>
      <Section id="skills" title="Skill 指南">
        {has(e.skillGuide) ? e.skillGuide.map((g: L) => (
          <div key={g.title} className="skill-group">
            <h3 className="sub">{g.title}</h3>
            <ul className="skill-list">
              {g.skills.map((s: L) => (
                <li key={s.id}><a href={href("/docs", { path: `${e.snapshotPath}skills/${s.id}/SKILL.md` })}><strong>{s.title}</strong><span className="mono muted">{s.id}</span></a><p>{s.description}</p></li>
              ))}
            </ul>
          </div>
        )) : null}
      </Section>
      <Section id="fit" title="适用与限制">
        <Bullets title="适用" items={e.useCases} />
        <Bullets title="避用" items={e.avoid} />
        <Bullets title="约束" items={e.constraints} />
      </Section>
      <Section id="upstream" title="上游、版本与许可">
        <KV data={e.upstream} labels={{ url: "上游地址", repository: "仓库", commit: "固定提交", verifiedAt: "核验日期", author: "作者", version: "版本", notes: "说明" }} />
        <KV data={e.license} labels={{ name: "许可", url: "许可原文", notes: "说明" }} />
        <ParamTable rows={e.attribution} cols={[["name", "名称"], ["author", "作者"], ["version", "版本"], ["license", "许可"], ["notes", "说明"]]} />
      </Section>
      <Section id="sources" title="来源"><Sources items={e.sources} /></Section>
      <Section id="related" title="关联条目"><RelatedEntries items={e.relatedEntries} /></Section>
      <Section id="docs" title="文档与原文">
        <DocLinks docs={[{ label: L.documentLinks.field.research, path: e.$.research }, { label: "原文主文档", path: e.$.snapshot }, ...(e.$.references ?? []), { label: L.documentLinks.field.fidelity, path: e.$.fidelity }, { label: L.documentLinks.field.licenses, path: e.$.licenses }]} />
        <FileList files={e.sourceFiles} />
      </Section>
    </DetailLayout>
  );
}
