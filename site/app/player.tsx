import { RenderSession, watchRenderErrors } from "@/ui/RenderGate";
import { DetailPhase, StageCover } from "@/ui/StageCover";
import { StageToolbar } from "@/ui/StageToolbar";
import { LinkButton } from "@/ui/LinkButton";
import { Button } from "@/registry/components/button/button";
// Motion Demo 播放器：通过同源 iframe 的 window.__motion、motion:* 消息与素材双向同步协议控制舞台。
import { useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from "react";
import { ExternalLink, Keyboard, Maximize, Minimize, Pause, Play, RectangleHorizontal, RectangleVertical, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from "@/ui/icons";
import { isCurrentPage, navigate, useRoute, withParams } from "@/core/router";
import { bindDemoScrollbars, syncDemoScrollbars } from "@/core/demo-scrollbars";
import { effectiveTheme, safeStorageGet, safeStorageSet, useEffectiveTheme, useTheme, type ResolvedTheme, type ThemePref } from "@/core/store";
import type { DemoIncomingPacket, DemoSelectPayload, DemoSyncBridge, MaterialFrameWatcher } from "./material-demo";

export interface Beat { t: number; label: string; note?: string }
type Orient = "landscape" | "portrait";
type Sound = "inactive" | "off" | "on" | "paused" | "blocked";

interface MotionApi {
  duration: number; time: number; playing: boolean; markers?: Beat[]; orients?: string[]; orient?: string | null;
  ready: Promise<unknown>; on: (cb: (t: number, p: boolean) => void) => () => void;
  seek: (t: number) => Promise<number>; play: () => void; pause: () => void; toggle: () => void;
  command?: (message: MotionEnvelope) => unknown;
  getState?: () => PlaybackState;
  setMuted?: (muted: boolean) => unknown;
  setSound?: (on: boolean) => unknown;
  dispose?: () => void;
}

const loadSteps = ["connecting", "download", "decode", "frame"] as const;
type LoadPhase = typeof loadSteps[number] | "ready" | "error" | "stalled";
interface StageLoad {
  phase: LoadPhase;
  visible: boolean;
  slow: boolean;
  interrupted: boolean;
  unknownTotal: boolean;
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  filesDone: number;
  filesTotal: number;
  bufferedSeconds: number;
}

interface PlaybackState {
  duration?: number;
  time?: number;
  playing?: boolean;
  hasAudio?: boolean;
  audioRuntimeState?: Sound;
  playbackBlocked?: boolean;
  buffering?: boolean;
}

type MotionMessage = PlaybackState & Partial<Pick<StageLoad, "phase" | "unknownTotal" | "progress" | "loadedBytes" | "totalBytes" | "filesDone" | "filesTotal" | "bufferedSeconds">> & {
  type: string;
  markers?: Beat[];
  orients?: string[];
  orient?: Orient;
  supported?: string[];
  sound?: boolean;
  state?: Sound;
  fatal?: boolean;
  runtime?: boolean;
  demo?: string;
};

interface MotionEnvelope {
  v: 1;
  session: number;
  attempt: number;
  seq: number;
  replyTo?: number;
  type: string;
  payload: Record<string, unknown>;
}

type SendMotion = (type: string, payload?: Record<string, unknown>, versionedOnly?: boolean) => boolean;
let nextSession = 0;

function isTrustedSameOrigin(candidate: MessageEvent | string, expectedUrl: string) {
  const value = typeof candidate === "string" ? candidate : candidate.origin;
  if (value === "null") return false;
  try {
    if ("Origin" in globalThis) {
      const { Origin } = globalThis as typeof globalThis & { Origin: {
        from(value: MessageEvent | string): { opaque?: boolean; isSameOrigin(other: unknown): boolean };
      } };
      const source = Origin.from(candidate);
      const expected = Origin.from(expectedUrl);
      return !source.opaque && !expected.opaque && source.isSameOrigin(expected);
    }
    const source = new URL(value).origin;
    return source !== "null" && source === new URL(expectedUrl).origin;
  } catch {
    return false;
  }
}

function muteMotion(motion: MotionApi, muted: boolean) {
  if (motion.setMuted) motion.setMuted(muted);
  else motion.setSound?.(!muted);
}

const initialLoad: StageLoad = {
  phase: "connecting", visible: false, slow: false, interrupted: false, unknownTotal: true,
  progress: 0, loadedBytes: 0, totalBytes: 0, filesDone: 0, filesTotal: 0, bufferedSeconds: 0,
};

function useStageLoad(frame: RefObject<HTMLIFrameElement | null>, src: string, reload: number, mode: "timeline" | "material", {
  onConnect, onReady, onMessage, demoSync, mountKey,
}: {
  onConnect?: (motion: MotionApi) => () => void;
  onReady?: (motion: MotionApi) => void;
  onMessage?: (message: MotionMessage) => void;
  demoSync?: DemoSyncBridge;
  mountKey?: string;
} = {}) {
  const { fail } = useContext(RenderSession);
  const [state, setState] = useState(initialLoad);
  const theme = useEffectiveTheme();
  const themePreference = useTheme();
  const themeRef = useRef<{ theme: ResolvedTheme; preference: ThemePref }>({ theme, preference: themePreference });
  themeRef.current = { theme, preference: themePreference };
  const pushThemeRef = useRef<((nextTheme: ResolvedTheme, nextPreference: ThemePref) => void) | null>(null);
  const sender = useRef<SendMotion | null>(null);
  const send = useCallback<SendMotion>((type, payload, versionedOnly) =>
    sender.current?.(type, payload, versionedOnly) ?? false, []);
  const demoSyncEnabled = mode === "material" && Boolean(demoSync);
  const connectMotion = useEffectEvent((motion: MotionApi) => onConnect?.(motion));
  const readyMotion = useEffectEvent((motion: MotionApi) => onReady?.(motion));
  const receive = useEffectEvent((message: MotionMessage) => onMessage?.(message));
  const handleWatcher = useEffectEvent((watcher: MaterialFrameWatcher | null) => demoSync?.onWatcher(watcher));
  const handleDemoStatus = useEffectEvent((phase: LoadPhase) => demoSync?.onStatus(phase));
  const handleDemoMessage = useEffectEvent((packet: DemoIncomingPacket, info: { documentId: string }) => demoSync?.onMessage(packet, info));
  const handleDocumentChange = useEffectEvent(() => demoSync?.onDocumentChange());
  const handleDocumentNavigate = useEffectEvent((info: { url: string; title: string }) => demoSync?.onDocumentNavigate(info));

  useLayoutEffect(() => {
    const iframe = frame.current!;
    const stopWatching = watchRenderErrors(iframe, fail);
    const url = new URL(src, document.baseURI);
    const { origin } = url;
    const session = ++nextSession;
    const attempt = reload + 1;
    const previousDocument = iframe.contentDocument;
    if (mode === "timeline") {
      url.searchParams.set("session", String(session));
      url.searchParams.set("attempt", String(attempt));
    }
    const timeout = mode === "timeline" ? 120_000 : 90_000;
    const childWindow = () => {
      const child = iframe.contentDocument;
      if (!child || child === previousDocument || child.URL === "about:blank") return null;
      if (mode === "timeline") {
        if (new URL(child.URL).searchParams.get("session") !== String(session)) return null;
      } else if (!isTrustedSameOrigin(child.URL, url.href)) {
        return null;
      }
      return child.defaultView as (Window & { __motion?: MotionApi; MotionKit?: unknown; AtlasEmbedDemo?: { documentId?: string } }) | null;
    };
    let loading = initialLoad;
    let startedAt = 0;
    let lastProgressAt = 0;
    let delay = 0;
    let poll = 0;
    let query = 0;
    let gotSignal = false;
    let active = true;
    let versioned = false;
    let helloAt = -Infinity;
    let seq = 0;
    let received = 0;
    let lastCommand = 0;
    let pendingMute: boolean | undefined;
    let furthestPhase = 0;
    let mostBytes = 0;
    let mostFiles = 0;
    let mostProgress = 0;
    let mostBuffered = 0;
    let motion: MotionApi | undefined;
    let unsubscribe: (() => void) | undefined;
    let currentDoc: Document | null = null;
    let documentEvents: AbortController | null = null;
    let initialSettled = false;
    let lastReportedDoc: Document | null = null;
    let rebound = 0;
    let currentTheme: ResolvedTheme = effectiveTheme();
    let currentPreference: ThemePref = themeRef.current.preference;

    const pushTheme = (notify = true) => {
      iframe.setAttribute("data-atlas-theme", currentTheme);
      iframe.setAttribute("data-atlas-theme-preference", currentPreference);
      if (!notify || !active || origin === "null") return;
      try {
        iframe.contentWindow?.postMessage({
          v: 1,
          session,
          type: "theme",
          theme: currentTheme,
          preference: currentPreference,
        }, origin);
      } catch { /* Ignore frames that have not navigated to a compatible window yet. */ }
    };
    pushThemeRef.current = (nextTheme, nextPreference) => {
      const changed = nextTheme !== currentTheme || nextPreference !== currentPreference;
      currentTheme = nextTheme;
      currentPreference = nextPreference;
      if (changed) pushTheme(true);
    };

    const postDemo = (type: string, payload: Record<string, unknown>) => {
      if (!demoSyncEnabled || !active || origin === "null") return false;
      try {
        iframe.contentWindow?.postMessage({ v: 1, session, type, payload }, origin);
        return true;
      } catch {
        return false;
      }
    };
    const requestDemo = () => postDemo("demo-request", {});
    const selectDemo = (payload: DemoSelectPayload) => postDemo("demo-select", payload as unknown as Record<string, unknown>);
    const getLiveUrl = () => {
      try {
        const child = iframe.contentDocument;
        if (!child || child === previousDocument || child.URL === "about:blank") return null;
        if (!isTrustedSameOrigin(child.URL, url.href)) return null;
        return child.URL;
      } catch {
        return null;
      }
    };
    const getLiveTitle = () => {
      try {
        const child = iframe.contentDocument;
        if (!child || child === previousDocument || child.URL === "about:blank") return "";
        if (!isTrustedSameOrigin(child.URL, url.href)) return "";
        return child.title || "";
      } catch {
        return "";
      }
    };

    const rebind = () => {
      versioned = false;
      received = 0;
      gotSignal = false;
      helloAt = -Infinity;
      motion = undefined;
      unsubscribe?.();
      unsubscribe = undefined;
    };
    const update = (next: Partial<StageLoad>) => {
      const prevPhase = loading.phase;
      loading = { ...loading, ...next };
      setState(loading);
      if (demoSyncEnabled && loading.phase !== prevPhase) handleDemoStatus(loading.phase);
    };
    const clearLoadingTimers = () => {
      window.clearInterval(poll);
      window.clearTimeout(delay);
    };
    const finish = (phase: "ready" | "error" | "stalled") => {
      if (loading.phase === "error" || loading.phase === phase) return;
      if (phase === "ready") {
        initialSettled = true;
        if (demoSyncEnabled && currentDoc && lastReportedDoc === null) lastReportedDoc = currentDoc;
      }
      clearLoadingTimers();
      if (phase === "error") fail?.(loading.phase === "ready" ? "播放已中断" : "作品加载失败");
      update({ phase, visible: phase === "ready" ? loading.visible : true,
        interrupted: phase === "error" && loading.phase === "ready" });
    };
    const envelope = (type: string, payload: Record<string, unknown>): MotionEnvelope =>
      ({ v: 1, session, attempt, seq: ++seq, type, payload });
    const post = (message: object) => {
      if (origin !== "null") iframe.contentWindow?.postMessage(message, origin);
    };
    const hello = () => {
      if (versioned || loading.phase === "error" || performance.now() - helloAt < 1000) return;
      if (!iframe.contentDocument || iframe.contentDocument === previousDocument || iframe.contentDocument.URL === "about:blank") return;
      helloAt = performance.now();
      post(envelope("motion:hello", {}));
    };

    sender.current = (type, payload = {}, versionedOnly = false) => {
      if (loading.phase === "error" || origin === "null") return false;
      const m = childWindow()?.__motion;
      if (m?.command || versioned) {
        const command = envelope(type, payload);
        lastCommand = command.seq;
        if (m?.command) void m.command(command);
        else post(command);
        return true;
      }
      if (versionedOnly) return false;
      if (m && type === "motion:play") {
        if (typeof payload.muted === "boolean") muteMotion(m, payload.muted);
        m.play();
      } else if (m && type === "motion:pause") m.pause();
      else if (m && type === "motion:seek") void m.seek(Number(payload.t)).catch(() => {});
      else if (m && type === "motion:setMuted") {
        if (m.setSound || m.setMuted) muteMotion(m, Boolean(payload.muted));
        else post({ type: "motion:sound", on: !payload.muted });
      }
      else if (type === "motion:setMuted") pendingMute = Boolean(payload.muted);
      else post({ ...payload, type });
      return true;
    };
    const flushMute = () => {
      if (pendingMute === undefined) return;
      const muted = pendingMute;
      pendingMute = undefined;
      sender.current?.("motion:setMuted", { muted });
    };
    const connect = () => {
      if (loading.phase === "error") return;
      const candidate = childWindow()?.__motion;
      if (candidate === motion || !candidate?.ready || (mode === "timeline" && !candidate.duration)) return;
      unsubscribe?.();
      motion = candidate;
      unsubscribe = connectMotion(candidate);
      flushMute();
      void candidate.ready.then(() => {
        if (!active || motion !== candidate || loading.phase === "error") return;
        readyMotion(candidate);
        finish("ready");
      }, () => { if (active && motion === candidate) finish("error"); });
    };
    const pollLoading = () => {
      if (!versioned) {
        hello();
        connect();
      } else if (!motion && loading.phase !== "ready") connect();
      const now = performance.now();
      if (now - lastProgressAt >= timeout) finish("stalled");
      else if (!loading.slow && now - startedAt >= 12000) update({ slow: true });
    };
    const start = () => {
      clearLoadingTimers();
      startedAt = lastProgressAt = performance.now();
      update(initialLoad);
      delay = window.setTimeout(() => update({ visible: true }), 150);
      poll = window.setInterval(pollLoading, 200);
    };
    const bindDocument = (child: Document) => {
      if (currentDoc === child) return;
      if (currentDoc) {
        documentEvents?.abort();
        rebind();
        if (demoSyncEnabled) handleDocumentChange();
        start();
      }
      currentDoc = child;
      documentEvents = new AbortController();
      const unbindScrollbars = bindDemoScrollbars(child);
      documentEvents.signal.addEventListener("abort", unbindScrollbars, { once: true });
      if (demoSyncEnabled && child.defaultView) {
        const win = child.defaultView;
        const emitCurrent = () => {
          if (!initialSettled || !active || iframe.contentDocument !== child) return;
          if (!isTrustedSameOrigin(child.URL, url.href)) return;
          lastReportedDoc = child;
          handleDocumentNavigate({ url: child.URL, title: child.title || "" });
        };
        win.addEventListener("hashchange", emitCurrent, { signal: documentEvents.signal });
        win.addEventListener("popstate", emitCurrent, { signal: documentEvents.signal });
        win.addEventListener("pageshow", event => {
          if (!event.persisted) return;
          requestDemo();
          emitCurrent();
        }, { signal: documentEvents.signal });
      }
    };
    const onLoad = () => {
      const child = iframe.contentDocument;
      if (!child || child === previousDocument || child.URL === "about:blank") return;
      if (mode === "timeline") {
        if (loading.phase === "error") return;
        if (new URL(child.URL).searchParams.get("session") !== String(session)) {
          if (rebound < 2) {
            rebound++;
            rebind();
            currentDoc = null;
            start();
            iframe.src = url.href;
          } else finish("error");
          return;
        }
        if (currentDoc && child !== currentDoc) {
          rebind();
          start();
        }
        currentDoc = child;
      } else {
        if (!isTrustedSameOrigin(child.URL, url.href)) {
          finish("error");
          return;
        }
        bindDocument(child);
      }
      pushTheme(true);
      connect();
      hello();
      if (demoSyncEnabled) requestDemo();
      if (!gotSignal && !versioned) {
        if (mode === "material" && !motion && !childWindow()?.MotionKit && !child.documentElement.hasAttribute("data-motion-loading")) {
          const navigation = child.defaultView?.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
          finish(navigation && navigation.responseStatus >= 400 ? "error" : "ready");
        } else {
          window.clearTimeout(query);
          query = window.setTimeout(() => {
            if (!versioned) post({ type: "motion:query" });
          }, 1000);
        }
      }
      if (demoSyncEnabled && initialSettled && loading.phase !== "error" && currentDoc && lastReportedDoc !== currentDoc) {
        const wasReported = lastReportedDoc !== null;
        lastReportedDoc = currentDoc;
        if (wasReported) handleDocumentNavigate({ url: currentDoc.URL, title: currentDoc.title || "" });
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || loading.phase === "error") return;
      const child = iframe.contentDocument;
      if (mode === "timeline") {
        if (!child || child.URL === "about:blank" || new URL(child.URL).searchParams.get("session") !== String(session)) {
          rebind();
          currentDoc = null;
          start();
          iframe.src = url.href;
          return;
        }
        if (child !== currentDoc) {
          rebind();
          currentDoc = child;
          start();
        }
      } else {
        if (!child || child.URL === "about:blank" || !isTrustedSameOrigin(child.URL, url.href)) return;
        bindDocument(child);
      }
      pushTheme(true);
      helloAt = -Infinity;
      connect();
      if (demoSyncEnabled) requestDemo();
      if (versioned) sender.current?.("motion:query");
      else hello();
    };
    const onMsg = (ev: MessageEvent<MotionMessage | MotionEnvelope | DemoIncomingPacket | { v?: number; session?: number; type?: string }>) => {
      if (ev.source !== iframe.contentWindow || !isTrustedSameOrigin(ev, url.href)) return;
      const raw = ev.data;
      if (!raw || typeof raw !== "object" || typeof raw.type !== "string") return;
      if ("v" in raw && raw.v === 1 && raw.type === "theme-request" && (!raw.session || raw.session === session)) {
        pushTheme(true);
        return;
      }
      if (demoSyncEnabled && "v" in raw && raw.v === 1 && raw.type.startsWith("demo-")) {
        if (raw.session !== session) return;
        const child = iframe.contentDocument;
        if (!child || child === previousDocument || child.URL === "about:blank" || !isTrustedSameOrigin(child.URL, url.href)) return;
        bindDocument(child);
        const currentDocId = (child.defaultView as (Window & { AtlasEmbedDemo?: { documentId?: string } }) | null)?.AtlasEmbedDemo?.documentId ?? null;
        const packet = raw as DemoIncomingPacket;
        if (!currentDocId || packet.payload?.documentId !== currentDocId) return;
        handleDemoMessage(packet, { documentId: currentDocId });
        return;
      }
      if (loading.phase === "error" || !raw.type.startsWith("motion:")) return;
      let d: MotionMessage;
      if ("v" in raw) {
        const msg = raw as MotionEnvelope;
        if (msg.v !== 1 || msg.session !== session || msg.attempt !== attempt ||
            !Number.isSafeInteger(msg.seq) || msg.seq <= received) return;
        received = msg.seq;
        if (msg.replyTo !== undefined && msg.replyTo < lastCommand) return;
        if (!versioned) {
          versioned = true;
          window.clearTimeout(query);
          connect();
          flushMute();
        }
        d = { ...msg.payload, type: msg.type };
      } else {
        if (versioned || !childWindow()) return;
        hello();
        d = raw as MotionMessage;
      }
      if (d.type === "motion:loading" || d.type === "motion:ready" || d.type === "motion:error") {
        gotSignal = true;
        window.clearTimeout(query);
        if (d.type === "motion:ready" || d.phase === "ready") {
          connect();
          finish("ready");
        } else if (d.type === "motion:error" || d.phase === "error") {
          if (loading.phase !== "ready" || d.fatal || d.runtime || d.type === "motion:error") finish("error");
        } else if (loading.phase !== "ready") {
          const stalled = loading.phase === "stalled";
          const next = {
            phase: d.phase ?? "connecting", progress: d.progress ?? 0, unknownTotal: d.unknownTotal ?? !d.totalBytes,
            loadedBytes: d.loadedBytes ?? 0, totalBytes: d.totalBytes ?? 0, filesDone: d.filesDone ?? 0, filesTotal: d.filesTotal ?? 0,
            bufferedSeconds: d.bufferedSeconds ?? 0,
          };
          const phaseIndex = loadSteps.findIndex(phase => phase === next.phase);
          const advanced = phaseIndex > furthestPhase || next.progress > mostProgress ||
            next.loadedBytes > mostBytes || next.filesDone > mostFiles || next.bufferedSeconds > mostBuffered;
          if (advanced) {
            furthestPhase = Math.max(furthestPhase, phaseIndex);
            mostBytes = Math.max(mostBytes, next.loadedBytes);
            mostFiles = Math.max(mostFiles, next.filesDone);
            mostProgress = Math.max(mostProgress, next.progress);
            mostBuffered = Math.max(mostBuffered, next.bufferedSeconds);
            lastProgressAt = performance.now();
            if (stalled) {
              clearLoadingTimers();
              poll = window.setInterval(pollLoading, 200);
            }
          }
          if (advanced || (!stalled && (next.phase !== loading.phase || next.progress !== loading.progress || next.loadedBytes !== loading.loadedBytes ||
              next.totalBytes !== loading.totalBytes || next.unknownTotal !== loading.unknownTotal ||
              next.filesDone !== loading.filesDone || next.filesTotal !== loading.filesTotal))) update(next);
        }
      }
      receive(d);
    };

    iframe.setAttribute("data-atlas-session", String(session));
    iframe.setAttribute("data-atlas-attempt", String(attempt));
    iframe.setAttribute("data-atlas-host", "true");
    if (demoSyncEnabled) iframe.setAttribute("data-atlas-demo-host", "true");
    else iframe.removeAttribute("data-atlas-demo-host");
    pushTheme(false);

    if (demoSyncEnabled) {
      handleWatcher({ requestDemo, selectDemo, getLiveUrl, getLiveTitle });
    }
    iframe.addEventListener("load", onLoad);
    window.addEventListener("message", onMsg);
    window.addEventListener("pageshow", onPageShow);
    start();
    iframe.src = url.href;
    return () => {
      stopWatching?.();
      active = false;
      sender.current = null;
      pushThemeRef.current = null;
      if (demoSyncEnabled) handleWatcher(null);
      clearLoadingTimers();
      window.clearTimeout(query);
      documentEvents?.abort();
      iframe.removeEventListener("load", onLoad);
      window.removeEventListener("message", onMsg);
      window.removeEventListener("pageshow", onPageShow);
      unsubscribe?.();
      (motion ?? childWindow()?.__motion)?.dispose?.();
    };
  }, [frame, src, reload, mode, demoSyncEnabled, mountKey, fail]);

  useEffect(() => {
    pushThemeRef.current?.(theme, themePreference);
    const sync = () => {
      try {
        const doc = frame.current?.contentDocument;
        if (doc && doc.URL !== "about:blank") syncDemoScrollbars(doc);
      } catch { /* 忽略跨域或已卸载文档。 */ }
    };
    const raf = window.requestAnimationFrame(sync);
    const timer = window.setTimeout(sync, 260);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [frame, theme, themePreference]);

  return { state, send };
}

function StageLoadOverlay({ state, src, onRetry }: { state: StageLoad; src: string; onRetry: () => void }) {
  const ready = state.phase === "ready";
  const [mounted, setMounted] = useState(!ready);
  useEffect(() => {
    if (!ready) { setMounted(true); return; }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setMounted(false); return; }
    const timer = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [ready]);
  if (!mounted && ready) return null;
  const { phase, slow, interrupted, unknownTotal, progress, loadedBytes, totalBytes, filesDone, filesTotal } = state;
  const failed = phase === "error" || phase === "stalled";
  const message = interrupted ? "画面加载中断" : phase === "error" ? "页面未能加载" : phase === "stalled" ? "页面加载超时" : "正在准备页面";
  const indeterminate = unknownTotal || !totalBytes;
  const width = Math.min(100, Math.max(0, progress * 100));
  const mb = (bytes: number) => (bytes / 1_000_000).toFixed(totalBytes < 1_000_000 ? 2 : 1);
  return <div className="stage-load-overlay" data-leaving={ready ? "" : undefined} data-interrupted={interrupted || undefined}>
    <div className="stage-load-panel" data-hidden={!state.visible ? "" : undefined} aria-hidden={!state.visible || ready || undefined}>
      <p role={phase === "error" ? "alert" : phase === "stalled" ? "status" : undefined}>{message}</p>
      {interrupted ? <p className="stage-load-note">请点击重试重新载入。</p> :
        phase === "stalled" ? <p className="stage-load-note">暂未收到新进展，可继续等待或重试。</p> : null}
      {!failed ? <>
        <div className="stage-load-track" role="progressbar" aria-label={message} aria-valuenow={indeterminate ? undefined : Math.round(width)}>
          <span data-indeterminate={indeterminate || undefined} style={indeterminate ? undefined : { width: `${width}%` }} />
        </div>
        {!indeterminate ? <p className="stage-load-note mono">{mb(loadedBytes)} / {mb(totalBytes)} MB{filesTotal ? ` · ${filesDone} / ${filesTotal}` : ""}</p> :
          filesTotal > 0 ? <p className="stage-load-note mono">{filesDone} / {filesTotal} 项资源</p> :
          slow ? <p className="stage-load-note">资源较大，正在继续载入…</p> : null}
      </> : null}
      {failed ? <div className="stage-load-actions">
        <Button size="sm" className="arc-button" onClick={onRetry}>重试</Button>
        <LinkButton href={src} target="_blank" rel="noopener">新标签页</LinkButton>
      </div> : null}
    </div>
  </div>;
}

export interface PlayerProps {
  demo: string;
  title: string;
  /** 条目记录的节拍（案例 rhythm.beats）；缺省时使用 Demo 回报的 markers。 */
  beats?: Beat[];
  fallbackBeats?: Beat[];
  /** 能量曲线点，x 为 0…1 归一化时刻，y 为 0…1 能量。 */
  energy?: [number, number][];
  orients?: string[];
}

const fmt = (t: number) => {
  const sec = Math.max(0, Math.floor(t));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};
const fmtTimeline = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/** 声音开关是用户偏好：跨条目、跨页面、刷新后保持。 */
const SOUND_KEY = "atlas-workbench-sound";
const soundPref = () => safeStorageGet(SOUND_KEY) === "on";

export function seekPlayer(t: number) { window.dispatchEvent(new CustomEvent("atlas:seek", { detail: t })); }

function normBeats(list: Beat[] | undefined, duration: number): Beat[] {
  return (list ?? []).filter(b => Number.isFinite(b.t) && b.t >= 0 && (!duration || b.t <= duration + 0.001)).sort((a, b) => a.t - b.t);
}

export function MotionPlayer({ demo: entrypoint, title, beats: entryBeats, fallbackBeats, energy, orients: entryOrients }: PlayerProps) {
  const demo = useContext(RenderSession).url(entrypoint);
  const route = useRoute();
  const routeRef = useRef(route);
  routeRef.current = route;
  const orientParam = route.params.get("orient") as Orient | null;
  const rawT = route.params.get("t");
  const startT = Number(rawT) || 0;
  const appliedRoute = useRef<{ orient: Orient | null; t: string | null }>({ orient: orientParam, t: rawT });
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const played = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const timeText = useRef<HTMLSpanElement>(null);
  const beatText = useRef<HTMLSpanElement>(null);
  const beatTicks = useRef<(HTMLButtonElement | null)[]>([]);
  const dragging = useRef(false);
  const timeRef = useRef(0);
  const currentBeatRef = useRef(-1);
  const lastSecondRef = useRef(-1);
  const lastTenthRef = useRef(-1);
  const playingRef = useRef(false);
  const [reload, setReload] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [runtimeBeats, setRuntimeBeats] = useState<Beat[]>([]);
  const [orients, setOrients] = useState<string[]>(entryOrients ?? []);
  const orientsRef = useRef<string[]>(orients);
  orientsRef.current = orients;
  const [orient, setOrient] = useState<Orient>(orientParam ?? (entryOrients?.[0] as Orient) ?? "landscape");
  const [soundWanted, setSoundWanted] = useState<boolean>(() => soundPref());
  const [hasSound, setHasSound] = useState<boolean | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [full, setFull] = useState(false);
  const [help, setHelp] = useState(false);
  const soundWantedRef = useRef(soundWanted);
  const soundUnavailable = hasSound === false;
  const soundOn = !soundUnavailable && soundWanted;

  // iframe 地址只在首次与重试时确定；之后的画幅切换走消息，不重新加载。
  const src = useMemo(() => {
    const url = new URL(demo, document.baseURI);
    const q = url.searchParams;
    q.set("embed", "1");
    q.set("sound", soundWantedRef.current ? "1" : "0");
    if (orientParam) q.set("orient", orientParam);
    if (startT > 0) q.set("t", String(startT));
    return url.href;
  }, [demo, reload]);

  const updateSoundWanted = useCallback((on: boolean) => {
    soundWantedRef.current = on;
    setSoundWanted(on);
    safeStorageSet(SOUND_KEY, on ? "on" : "off");
  }, []);

  useLayoutEffect(() => {
    const nextOrients = entryOrients ?? [];
    orientsRef.current = nextOrients;
    setOrients(nextOrients);
    setOrient(orientParam ?? (nextOrients[0] as Orient) ?? "landscape");
    // 切换条目时按新条目画幅重置，避免沿用上一条目的竖屏状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  useLayoutEffect(() => {
    appliedRoute.current = { orient: orientParam, t: rawT };
    timeRef.current = 0;
    playingRef.current = false;
    setDuration(0); setPlaying(false); setRuntimeBeats([]);
    setHasSound(null);
    setSoundBlocked(false);
    setPlaybackBlocked(false);
    setBuffering(false);
  }, [src, reload]);

  const syncOrientFromDemo = useEffectEvent((nextOrient: Orient, supported?: string[]) => {
    if (supported?.length) {
      orientsRef.current = supported;
      setOrients(supported);
    }
    setOrient(nextOrient);
    const effectiveOrients = supported?.length ? supported : orientsRef.current;
    const defaultOrient = (effectiveOrients[0] as Orient) ?? (entryOrients?.[0] as Orient) ?? "landscape";
    const nextParam = nextOrient === defaultOrient ? null : nextOrient;
    appliedRoute.current.orient = nextParam;
    if (isCurrentPage(routeRef.current) && routeRef.current.params.get("orient") !== nextParam) {
      navigate(withParams(routeRef.current, { orient: nextParam }), { replace: true });
    }
  });
  const updatePlaying = useEffectEvent((value: boolean) => {
    if (playingRef.current === value) return;
    playingRef.current = value;
    setPlaying(value);
  });
  const updatePlayback = useEffectEvent((state: PlaybackState) => {
    if (typeof state.time === "number") updateTime(state.time);
    if (typeof state.playing === "boolean") updatePlaying(state.playing);
    if (typeof state.duration === "number") setDuration(state.duration);
    if (typeof state.hasAudio === "boolean") setHasSound(state.hasAudio);
    if (state.audioRuntimeState) setSoundBlocked(soundWantedRef.current && state.audioRuntimeState === "blocked");
    if (typeof state.playbackBlocked === "boolean") setPlaybackBlocked(state.playbackBlocked);
    if (typeof state.buffering === "boolean") setBuffering(state.buffering);
  });
  const { state: load, send } = useStageLoad(frame, src, reload, "timeline", {
    onConnect(m) {
      setDuration(m.duration);
      if (m.markers?.length) setRuntimeBeats(m.markers);
      const update = (t: number, p: boolean) => {
        updateTime(t);
        updatePlaying(p);
      };
      update(m.time, m.playing);
      return m.on(update);
    },
    onReady(m) {
      setDuration(m.duration);
      if (m.orient) syncOrientFromDemo(m.orient as Orient, m.orients);
      else if (m.orients?.length) { orientsRef.current = m.orients; setOrients(m.orients); }
      const state = m.getState?.();
      if (state) updatePlayback(state);
    },
    onMessage(d) {
      if (d.type === "motion:ready") {
        if (d.markers?.length) setRuntimeBeats(d.markers);
        if (d.orient) syncOrientFromDemo(d.orient, d.orients);
        else if (d.orients?.length) { orientsRef.current = d.orients; setOrients(d.orients); }
        if (typeof d.sound === "boolean") setHasSound(d.sound);
        updatePlayback(d);
      } else if (d.type === "motion:sound") {
        updatePlayback({ ...d, audioRuntimeState: d.audioRuntimeState ?? d.state });
      } else if (d.type === "motion:state" || d.type === "motion:time") {
        updatePlayback(d);
      } else if (d.type === "motion:sound-toggle" && ready) {
        toggleSound();
      } else if (d.type === "motion:orient") {
        if (d.orient) syncOrientFromDemo(d.orient, d.supported);
        else if (d.supported?.length) { orientsRef.current = d.supported; setOrients(d.supported); }
      }
    },
  });
  const ready = load.phase === "ready";

  const phase = useContext(DetailPhase);
  const resumeOnReturn = useRef(false);
  useLayoutEffect(() => {
    if (phase === "closing") {
      if (playing && !resumeOnReturn.current) {
        resumeOnReturn.current = true;
        send("motion:pause");
      }
    } else if (resumeOnReturn.current) {
      resumeOnReturn.current = false;
      send("motion:play");
    }
  }, [phase, playing, send]);

  const beats = useMemo(() => {
    const own = normBeats(entryBeats, duration);
    if (own.length) return own;
    const rt = normBeats(runtimeBeats, duration);
    return rt.length ? rt : normBeats(fallbackBeats, duration);
  }, [entryBeats, runtimeBeats, fallbackBeats, duration]);
  const updateTime = useEffectEvent((time: number, refresh = false) => {
    if (!refresh && time === timeRef.current) return;
    timeRef.current = time;
    const t = Math.min(time, duration);
    const percent = `${duration ? t / duration * 100 : 0}%`;
    if (played.current) played.current.style.width = percent;
    if (head.current) head.current.style.left = percent;

    const current = beats.findLastIndex(b => b.t <= t + 0.02);
    const beat = beats[current];
    if (refresh || current !== currentBeatRef.current) {
      beatTicks.current[currentBeatRef.current]?.removeAttribute("data-current");
      beatTicks.current[current]?.setAttribute("data-current", "");
      currentBeatRef.current = current;
      if (beatText.current) {
        beatText.current.textContent = beat?.label ?? "\u00A0";
        beatText.current.toggleAttribute("data-empty", !beat);
      }
    }

    const tenth = Math.round(t * 10) / 10;
    if (track.current && (refresh || tenth !== lastTenthRef.current)) {
      lastTenthRef.current = tenth;
      track.current.setAttribute("aria-valuenow", String(tenth));
      track.current.setAttribute("aria-valuetext", `${fmtTimeline(tenth)}${beat ? `，${beat.label}` : ""}`);
    }
    const second = Math.floor(t);
    if (timeText.current && (refresh || second !== lastSecondRef.current)) {
      lastSecondRef.current = second;
      const text = `${fmt(t)} / ${fmt(duration)}`;
      if (timeText.current.textContent !== text) timeText.current.textContent = text;
    }
  });
  useLayoutEffect(() => { updateTime(timeRef.current, true); }, [src, reload, duration, beats]);

  const seek = useCallback((t: number) => {
    if (ready && duration) send("motion:seek", { t: Math.max(0, Math.min(duration, t)) });
  }, [duration, ready, send]);
  const toggle = useCallback(() => {
    if (ready) send(playingRef.current ? "motion:pause" : "motion:play");
  }, [ready, send]);
  const jumpBeat = useCallback((dir: 1 | -1) => {
    if (!beats.length) return;
    const time = timeRef.current;
    const i = dir > 0 ? beats.findIndex(b => b.t > time + 0.05) : beats.findLastIndex(b => b.t < time - 0.3);
    const target = beats[i] ?? (dir > 0 ? undefined : beats[0]);
    if (target) seek(target.t);
  }, [beats, seek]);
  const setOrientTo = useCallback((o: Orient) => {
    send("motion:orient", { orient: o });
    setOrient(o);
    appliedRoute.current.orient = o === (entryOrients?.[0] ?? "landscape") ? null : o;
    navigate(withParams(route, { orient: appliedRoute.current.orient }), { replace: true });
  }, [send, route, entryOrients]);
  const toggleSound = useCallback(() => {
    if (soundUnavailable) return;
    const next = !soundWantedRef.current;
    updateSoundWanted(next);
    setSoundBlocked(false);
    send("motion:setMuted", { muted: !next });
  }, [soundUnavailable, updateSoundWanted, send]);
  const playFromBlocked = (muted?: boolean) => {
    if (muted !== undefined) updateSoundWanted(!muted);
    if (muted) setSoundBlocked(false);
    send("motion:play", muted === undefined ? {} : { muted });
  };
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (orientParam !== appliedRoute.current.orient) {
      appliedRoute.current.orient = orientParam;
      const next = orientParam ?? (entryOrients?.[0] as Orient) ?? "landscape";
      send("motion:orient", { orient: next });
      setOrient(next);
    }
    if (rawT !== appliedRoute.current.t && duration) {
      appliedRoute.current.t = rawT;
      const nextT = rawT === null ? 0 : Number(rawT);
      if (Number.isFinite(nextT)) seek(nextT);
    }
  }, [ready, duration, orientParam, rawT, entryOrients, send, seek]);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === box.current);
    const onSeek = (ev: Event) => seek((ev as CustomEvent<number>).detail);
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("atlas:seek", onSeek);
    return () => { document.removeEventListener("fullscreenchange", onFs); window.removeEventListener("atlas:seek", onSeek); };
  }, [seek]);

  useEffect(() => {
    const player = box.current;
    if (!player) return;
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || t.closest("button, a, input, textarea, select, [contenteditable]")) return;
      if (document.querySelector('[role="dialog"][data-state="open"], [aria-modal="true"]')) return;
      const time = timeRef.current;
      const step = ev.shiftKey ? 5 : 1;
      const map: Record<string, () => void> = {
        " ": toggle, k: toggle, K: toggle,
        ArrowLeft: () => seek(time - step), ArrowRight: () => seek(time + step),
        j: () => seek(time - 5), l: () => seek(time + 5),
        ",": () => jumpBeat(-1), ".": () => jumpBeat(1), "[": () => jumpBeat(-1), "]": () => jumpBeat(1),
        Home: () => seek(0), End: () => seek(duration),
        f: toggleFull, F: toggleFull, m: toggleSound, M: toggleSound,
        o: () => orients.length > 1 && setOrientTo(orient === "landscape" ? "portrait" : "landscape"),
        "?": () => setHelp(h => !h),
      };
      const fn = map[ev.key];
      if (!fn) return;
      ev.preventDefault();
      fn();
    };
    player.addEventListener("keydown", onKey);
    return () => player.removeEventListener("keydown", onKey);
  }, [toggle, seek, duration, jumpBeat, toggleFull, toggleSound, orients, orient, setOrientTo]);

  const multi = orients.length > 1;
  const portrait = orient === "portrait";
  const defaultOrient = (orients[0] as Orient) ?? (entryOrients?.[0] as Orient) ?? "landscape";
  const openUrl = new URL(demo, document.baseURI);
  if (multi && orient !== defaultOrient) openUrl.searchParams.set("orient", orient);
  const openHref = openUrl.href;
  const at = (ev: RPointerEvent) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * duration;
  };
  const path = energy?.length ? energy.map(([x, y], i) => `${i ? "L" : "M"}${(x * 1000).toFixed(1)},${(40 - y * 36).toFixed(1)}`).join(" ") : null;

  return (
    <div className="player" ref={box} tabIndex={0} data-full={full || undefined}>
      <div className="player-screen" data-orient={orient} data-loading={!ready && !load.interrupted || undefined}>
        <StageCover />
        <div className="stage-camera">
          <iframe key={src + reload} ref={frame} title={title} allow="autoplay; fullscreen" inert={!ready} />
        </div>
        <StageLoadOverlay state={load} src={openHref} onRetry={() => setReload(n => n + 1)} />
        {ready && buffering ? <span className="stage-buffering" role="status">缓冲中…</span> : null}
        {ready && (soundBlocked || playbackBlocked) ? (
          <div className="stage-load-overlay stage-play-blocked">
            <div className="stage-load-panel">
              <p>{soundBlocked ? "浏览器阻止了自动播放有声画面" : "浏览器阻止了自动播放"}</p>
              <div className="stage-load-actions">
                <Button size="sm" className="arc-button" onClick={() => playFromBlocked(soundBlocked ? false : undefined)}>
                  {soundBlocked ? "开启声音播放" : "开始播放"}
                </Button>
                {soundBlocked ? <Button variant="secondary" size="sm" className="arc-button" onClick={() => playFromBlocked(true)}>静音播放</Button> : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>
      <div
        ref={track}
        className="timeline"
        role="slider"
        tabIndex={0}
        aria-label="时间轴"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={0}
        aria-valuetext={fmtTimeline(0)}
        onPointerDown={ev => { if (!duration) return; dragging.current = true; ev.currentTarget.setPointerCapture(ev.pointerId); seek(at(ev)); }}
        onPointerMove={ev => { if (dragging.current) seek(at(ev)); }}
        onPointerUp={() => { dragging.current = false; }}
      >
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
          {path ? <>
            <path d={`${path} L1000,40 L0,40 Z`} className="energy-fill" />
            <path d={path} className="energy-line" vectorEffect="non-scaling-stroke" />
          </> : null}
        </svg>
        <div ref={played} className="timeline-played" />
        {duration ? beats.map((b, i) => (
          <button
            key={i}
            ref={node => { beatTicks.current[i] = node; }}
            className="beat-tick"
            style={{ left: `${(b.t / duration) * 100}%` }}
            title={`${fmtTimeline(b.t)} ${b.label}${b.note ? `：${b.note}` : ""}`}
            aria-label={`跳到节拍 ${b.label}`}
            tabIndex={-1}
            onPointerDown={ev => { ev.stopPropagation(); seek(b.t); }}
          />
        )) : null}
        <div ref={head} className="timeline-head" />
      </div>
      <div className="player-bar">
        <div className="player-bar-left">
          <Button variant="secondary" size="sm" className="arc-button player-play" onClick={toggle} disabled={!ready} aria-label={playing ? "暂停（空格）" : "播放（空格）"} title={playing ? "暂停" : "播放"}>{playing ? <Pause /> : <Play />}</Button>
          <Button variant="secondary" size="sm" className="arc-button" onClick={() => jumpBeat(-1)} disabled={!beats.length || !ready} aria-label="上一个节拍（[）" title="上一个节拍"><SkipBack /></Button>
          <Button variant="secondary" size="sm" className="arc-button" onClick={() => jumpBeat(1)} disabled={!beats.length || !ready} aria-label="下一个节拍（]）" title="下一个节拍"><SkipForward /></Button>
        </div>
        <div className="player-meta" data-has-beats={beats.length > 0 || undefined}>
          <span ref={timeText} className="player-time mono" />
          {beats.length > 0 ? <span ref={beatText} className="player-beat" /> : null}
        </div>
        <div className="player-bar-right">
          {multi ? (
            <div className="view-toggle" role="group" aria-label="画幅">
              <Button variant={!portrait ? "primary" : "secondary"} size="sm" className="arc-button" aria-pressed={!portrait} aria-label="横屏" title="横屏（O）" onClick={() => setOrientTo("landscape")}><RectangleHorizontal /></Button>
              <Button variant={portrait ? "primary" : "secondary"} size="sm" className="arc-button" aria-pressed={portrait} aria-label="竖屏" title="竖屏（O）" onClick={() => setOrientTo("portrait")}><RectangleVertical /></Button>
            </div>
          ) : null}
          <Button variant={soundOn ? "primary" : "secondary"} size="sm" className="arc-button" onClick={toggleSound} disabled={soundUnavailable} aria-pressed={soundOn} aria-label={soundUnavailable ? "此 Demo 无声音" : soundWanted ? "关闭声音（M）" : "打开声音（M）"} data-pending={soundOn && soundBlocked ? "" : undefined} title={soundUnavailable ? "无声音" : soundWanted && soundBlocked ? "声音已开启，等待允许播放；点击切换为静音" : soundWanted ? "关闭声音" : "打开声音"}>
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
          <Button variant="secondary" size="sm" className="arc-button" onClick={toggleFull} aria-label={full ? "退出全屏（F）" : "全屏（F）"} title="全屏">{full ? <Minimize /> : <Maximize />}</Button>
          <Button variant={help ? "primary" : "secondary"} size="sm" className="arc-button player-shortcuts-btn" aria-pressed={help} onClick={() => setHelp(!help)} aria-label="键盘快捷键" title="键盘快捷键（?）"><Keyboard /></Button>
          <LinkButton variant="secondary" size="sm" href={openHref} target="_blank" rel="noopener" aria-label="新标签页打开" title="新标签页打开"><ExternalLink /></LinkButton>
        </div>
      </div>
      {help ? (
        <dl className="shortcuts">
          <div><dt>空格 / K</dt><dd>播放、暂停</dd></div>
          <div><dt>← →</dt><dd>后退、前进 1 秒（Shift 5 秒）</dd></div>
          <div><dt>[ ] 或 , .</dt><dd>上一个、下一个节拍</dd></div>
          <div><dt>Home / End</dt><dd>开头、结尾</dd></div>
          <div><dt>O</dt><dd>切换横竖屏</dd></div>
          <div><dt>M</dt><dd>声音开关</dd></div>
          <div><dt>F</dt><dd>全屏</dd></div>
        </dl>
      ) : null}
    </div>
  );
}

function standaloneMaterialUrl(src: string) {
  const url = new URL(src, document.baseURI);
  url.searchParams.delete("embed");
  url.searchParams.delete("session");
  url.searchParams.delete("attempt");
  return url.href;
}

/** 素材 Demo 使用自己的播放器，宿主提供嵌入、双向样例热切、主题联动、重载与新标签页。 */
export function MaterialFrame({ src, mountNonce = 0, reloadKey = 0, title, tools, banner, demoSync, onReplay, onOpenInNewTab }: {
  src: string;
  mountNonce?: number;
  reloadKey?: number;
  title: string;
  tools?: ReactNode;
  banner?: ReactNode;
  demoSync?: DemoSyncBridge;
  onReplay?: () => void;
  onOpenInNewTab?: (url: (src: string) => string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const phase = useContext(DetailPhase);
  const mutedOnExit = useRef(false);
  useLayoutEffect(() => {
    const closing = phase === "closing";
    if (closing === mutedOnExit.current) return;
    mutedOnExit.current = closing;
    frame.current?.contentWindow?.postMessage({ type: "motion:sound", on: !closing }, location.origin);
  }, [phase]);
  const render = useContext(RenderSession);
  const cleanSrc = standaloneMaterialUrl(render.url(src));
  const mountKey = `${cleanSrc}\0${mountNonce}\0${reloadKey}\0${attempt}`;
  const { state: load } = useStageLoad(frame, cleanSrc, reloadKey + attempt, "material", { demoSync, mountKey });
  const retry = useCallback(() => {
    if (onReplay) onReplay();
    else setAttempt(n => n + 1);
  }, [onReplay]);
  const open = useCallback(() => {
    if (onOpenInNewTab) onOpenInNewTab(render.url);
    else window.open(cleanSrc, "_blank", "noopener");
  }, [cleanSrc, onOpenInNewTab, render]);
  const ready = load.phase === "ready";
  return (
    <div className="stage">
      <StageToolbar content={tools} items={[
        { id: "replay", label: "重新加载", icon: <RotateCcw aria-hidden="true" />, onSelect: retry },
        { id: "open", label: "新标签页", icon: <ExternalLink aria-hidden="true" />, onSelect: open },
      ]} />
      {banner}
      <div className="material-frame" data-loading={!ready && !load.interrupted || undefined}>
        <StageCover />
        <div className="stage-camera">
          <iframe key={mountKey} ref={frame} title={title} allow="autoplay; fullscreen" inert={!ready} />
        </div>
        <StageLoadOverlay state={load} src={cleanSrc} onRetry={retry} />
      </div>
    </div>
  );
}
