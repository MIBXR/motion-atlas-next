import { createContext, useContext, useState, type ReactNode } from "react";
import type { Kind, RenderLoad } from "@/core/types";
import { navigate, useRoute } from "@/core/router";
import { Button } from "@/registry/components/button/button";
import { DetailPhase, StageCover } from "./StageCover";

type Quality = "original" | "light";
interface RenderSession {
  url: (src: string) => string;
  fail?: (message: string) => void;
}

export const RenderSession = createContext<RenderSession>({ url: src => src });

export function watchRenderErrors(frame: HTMLIFrameElement, fail: RenderSession["fail"]) {
  if (!fail) return;
  const events = new AbortController();
  const bind = () => {
    const doc = frame.contentDocument;
    if (!doc || doc.URL === "about:blank") return;
    const options = { capture: true, signal: events.signal };
    const current = () => frame.contentDocument === doc;
    doc.addEventListener("webglcontextlost", () => {
      if (current()) fail("图形上下文已丢失");
    }, options);
    doc.defaultView?.addEventListener("error", event => {
      if (current() && event.error) fail("渲染时发生错误");
    }, options);
    doc.defaultView?.addEventListener("unhandledrejection", event => {
      if (current() && event.reason?.name !== "AbortError") fail("渲染时发生错误");
    }, options);
  };
  frame.addEventListener("load", bind, { signal: events.signal });
  return () => events.abort();
}

export function RenderGate({ kind, load, children }: { kind: Kind; load: RenderLoad; children: ReactNode }) {
  const [quality, setQuality] = useState<Quality>();
  const [error, setError] = useState("");
  const phase = useContext(DetailPhase);
  const route = useRoute();
  if (quality && !error) {
    const url = (src: string) => {
      const target = new URL(src, document.baseURI);
      target.searchParams.set("atlasQuality", quality);
      return target.href;
    };
    return <RenderSession value={{ url, fail: setError }}>{children}</RenderSession>;
  }

  const run = (next: Quality) => {
    setError("");
    setQuality(next);
  };
  const back = () => {
    if (history.state?.atlasList || history.state?.atlasVisit) history.back();
    else navigate(`#/${kind}`, { replace: true });
  };
  return (
    <div className={kind === "materials" ? "material-frame" : "player-screen"} data-loading=""
      data-orient={route.params.get("orient") ?? "landscape"}>
      <StageCover />
      {phase === "active" && (
        <div className="stage-load-overlay render-choice">
          <div className="stage-load-panel">
            <strong role={error ? "alert" : undefined}>{error || "此作品渲染负载较高"}</strong>
            <p>{error ? `${quality === "light" ? "轻量预览" : "原画质"}运行失败，请重试或返回。` : "运行时可能出现卡顿。"}</p>
            <div className="stage-load-actions">
              <Button size="sm" onClick={() => run(quality ?? "original")}>{error ? "重试" : "原画质运行"}</Button>
              {load.preview && <Button variant="secondary" size="sm" onClick={() => run(quality === "light" ? "original" : "light")}>
                {quality === "light" ? "原画质运行" : "轻量预览"}
              </Button>}
              <Button variant="ghost" size="sm" onClick={back}>返回</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
