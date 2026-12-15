import { EntryPreview } from "./EntryPreview";
import { LinkButton } from "@/ui/LinkButton";
import { useLayoutEffect, useMemo, useState } from "react";
import { Badge } from "@/registry/components/badge/badge";
import { Button } from "@/registry/components/button/button";
import { SearchField } from "@/registry/components/search-field/search-field";
import { BookOpen, ChevronRight, RefreshCw } from "./icons";
import { href, navigate, type Route, withParams } from "../core/router";
import { matches, terms } from "../core/search";
import { useFavorites } from "../core/store";
import { KINDS, KIND_NAME, type Entry, type Kind } from "../core/types";
import { EntryCard } from "./blocks";
import { useAtlas } from "./context";

function shuffle<T>(arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function pickRandomCovers(pool: readonly Entry[], count: number, excludeIds: readonly string[] = []): Entry[] {
  if (pool.length <= count) return pool.slice();
  const exclude = new Set(excludeIds);
  const fresh = pool.filter(e => !exclude.has(e.id));
  if (fresh.length >= count) return shuffle(fresh).slice(0, count);
  const rest = pool.filter(e => exclude.has(e.id));
  return [...shuffle(fresh), ...shuffle(rest).slice(0, count - fresh.length)];
}

export function HomePage({ route }: { route: Route }) {
  const { data, name, tagline, facets, tools } = useAtlas();
  const fav = useFavorites();
  const q = route.params.get("q") ?? "";
  const results = useMemo(() => {
    const ts = terms(q);
    return ts.length ? KINDS.map(k => ({ kind: k, items: data[k].filter(e => matches(e, ts)) })) : null;
  }, [q, data]);
  const coverPools = useMemo(
    () => Object.fromEntries(KINDS.map(k => [k, data[k].filter(e => e.$.preview)])) as Record<Kind, Entry[]>,
    [data],
  );
  const [featured, setFeatured] = useState<Record<Kind, Entry[]>>(() =>
    Object.fromEntries(KINDS.map(k => {
      const ids: string[] = history.state?.atlasFeatured?.[k] ?? [];
      const saved = ids.map(id => coverPools[k].find(e => e.id === id)).filter(Boolean);
      return [k, saved.length ? saved : pickRandomCovers(coverPools[k], 3)];
    })) as Record<Kind, Entry[]>,
  );
  useLayoutEffect(() => {
    const atlasFeatured = Object.fromEntries(KINDS.map(k => [k, featured[k].map(e => e.id)]));
    history.replaceState({ ...history.state, atlasFeatured }, "");
  }, [featured]);
  const shuffleKind = (k: Kind) => {
    setFeatured(prev => ({
      ...prev,
      [k]: pickRandomCovers(coverPools[k], 3, prev[k].map(e => e.id)),
    }));
  };
  const guides = data.docs.filter(d => d.path.startsWith("docs/") && !d.path.slice(5).includes("/")).slice(0, 6);
  const favEntries = KINDS.flatMap(k => fav[k].slice(-4).map(id => ({ kind: k, e: data[k].find(x => x.id === id) }))).filter(x => x.e).slice(0, 8);

  return (
    <div className="page home-page">
      <header className="home-hero">
        <p className="eyebrow">{tagline}</p>
        <h1>{name}</h1>
        <p className="home-lede">
          {KINDS.map(k => `${data[k].length} 个${KIND_NAME[k]}`).join(" · ")}
        </p>
        <div className="search-wrap home-search"><SearchField label="搜索全部条目" placeholder="搜索标题、标签与拆解（空格分词）" value={q} onValueChange={v => navigate(withParams(route, { q: v }), { replace: true })} /></div>
      </header>

      {results ? (
        <div className="home-results">
          {results.map(r => (
            <section key={r.kind} className="home-block">
              <header className="block-head">
                <h2>{KIND_NAME[r.kind]} <span className="muted">{r.items.length}</span></h2>
                {r.items.length ? <LinkButton variant="ghost" size="sm" href={href(`/${r.kind}`, { q })}>在{KIND_NAME[r.kind]}中查看全部 <ChevronRight aria-hidden="true" /></LinkButton> : null}
              </header>
              {r.items.length ? <div className="card-grid">{r.items.slice(0, 4).map(e => <EntryCard key={e.id} kind={r.kind} e={e} layout="grid" query={q} />)}</div> : <p className="muted">没有匹配项。</p>}
            </section>
          ))}
        </div>
      ) : (
        <>
          <section className="home-kinds">
            {KINDS.map(k => {
              const f = facets[k][0]!;
              const values = [...new Set(data[k].flatMap(f.values))];
              const covers = featured[k];
              return (
                <article key={k} className="kind-tile">
                  <div className="kind-covers">
                    {covers.map(e => (
                      <a key={e.id} className="kind-cover-link" href={href(`/${k}/${e.id}`)} title={e.title} aria-label={`${e.title} — 查看详情`}>
                        <EntryPreview entry={e} alt={e.title} />
                      </a>
                    ))}
                  </div>
                  <div className="kind-tile-head">
                    <a className="kind-tile-title" href={`#/${k}`}>
                      <h2>{KIND_NAME[k]} <span className="muted">{data[k].length}</span></h2>
                    </a>
                    {coverPools[k].length > 3 ? (
                      <Button type="button" variant="ghost" size="sm" className="kind-refresh" onClick={() => shuffleKind(k)}>
                        <RefreshCw aria-hidden="true" />
                        <span>换一批</span>
                      </Button>
                    ) : null}
                  </div>
                  <p className="muted">按{f.label}</p>
                  <div className="tile-chips">
                    {values.slice(0, 8).map(v => <a key={v} className="badge-link" href={href(`/${k}`, { [f.key]: v })}><Badge size="md">{f.display(v)}</Badge></a>)}
                  </div>
                </article>
              );
            })}
          </section>

          {favEntries.length ? (
            <section className="home-block">
              <header className="block-head"><h2>最近收藏</h2><LinkButton variant="ghost" size="sm" href="#/favorites">全部收藏 <ChevronRight aria-hidden="true" /></LinkButton></header>
              <div className="card-grid">{favEntries.map(({ kind, e }) => <EntryCard key={kind + e!.id} kind={kind} e={e!} layout="grid" />)}</div>
            </section>
          ) : null}

          <div className="home-split">
            <section className="home-block">
              <header className="block-head"><h2>指南</h2><LinkButton variant="ghost" size="sm" href="#/docs">全部文档 <ChevronRight aria-hidden="true" /></LinkButton></header>
              <ul className="link-list">
                {guides.map(d => <li key={d.path}><a href={href("/docs", { path: d.path })}><BookOpen aria-hidden="true" /> <span>{d.title}</span></a></li>)}
              </ul>
            </section>
            <section className="home-block">
              <header className="block-head"><h2>工具</h2></header>
              <ul className="tool-list">
                {tools.map(t => (
                  <li key={t.id}>
                    <a href={`#/tools/${t.id}`}><span className="nav-icon" aria-hidden="true">{t.icon}</span><span><strong>{t.title}</strong><span className="muted">{t.description}</span></span></a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
