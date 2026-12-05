import { StageToolbar } from "@/ui/StageToolbar";
import { LinkButton } from "@/ui/LinkButton";
import { Button } from "@/registry/components/button/button";
// Motion Demo 播放器：通过同源 iframe 的 window.__motion 与 motion:* 消息控制时间轴（CONTENT.md 6.2）。
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from "react";
import { ExternalLink, Keyboard, Maximize, Minimize, Pause, Play, RectangleHorizontal, RectangleVertical, RotateCcw, SkipBack, SkipForward, Volume2, VolumeX } from "@/ui/icons";
import { navigate, useRoute, withParams } from "@/core/router";

export interface Beat { t: number; label: string; note?: string }
type Orient = "landscape" | "portrait";
type Sound = "off" | "on" | "paused" | "blocked";

interface MotionApi {
  duration: number; time: number; playing: boolean; markers?: Beat[]; orients?: string[]; orient?: string | null;
  ready: Promise<unknown>; on: (cb: (t: number, p: boolean) => void) => () => void;
  seek: (t: number) => Promise<number>; play: () => void; pause: () => void; toggle: () => void;
  setSound?: (on: boolean) => unknown;
}

type LoadPhase = "connecting" | "download" | "decode" | "frame" | "ready" | "error" | "timeout";
interface StageLoad {
  phase: LoadPhase;
  visible: boolean;
  slow: boolean;
  unknownTotal: boolean;
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  filesDone: number;
  filesTotal: number;
}

type MotionMessage = Partial<Pick<StageLoad, "phase" | "unknownTotal" | "progress" | "loadedBytes" | "totalBytes" | "filesDone" | "filesTotal">> & {
  type: string;
  markers?: Beat[];
  orients?: string[];
  orient?: Orient;
  supported?: string[];
  sound?: boolean;
  state?: Sound;
  on?: boolean;
  user?: boolean;
  demo?: string;
};

const initialLoad: StageLoad = {
  phase: "connecting", visible: false, slow: false, unknownTotal: true,
  progress: 0, loadedBytes: 0, totalBytes: 0, filesDone: 0, filesTotal: 0,
};

function useStageLoad(frame: RefObject<HTMLIFrameElement | null>, src: string, reload: number, mode: "timeline" | "material", {
  onConnect, onReady, onMessage,
}: {
  onConnect?: (motion: MotionApi) => () => void;
  onReady?: (motion: MotionApi) => void;
  onMessage?: (message: MotionMessage) => void;
} = {}) {
  const [state, setState] = useState(initialLoad);
  const connectMotion = useEffectEvent((motion: MotionApi) => onConnect?.(motion));
  const readyMotion = useEffectEvent((motion: MotionApi) => onReady?.(motion));
  const receive = useEffectEvent((message: MotionMessage) => onMessage?.(message));

  useLayoutEffect(() => {
    const iframe = frame.current!;
    const origin = new URL(src, document.baseURI).origin;
    const timeout = mode === "timeline" ? 120_000 : 90_000;
    const childWindow = () => iframe.contentDocument?.defaultView as (Window & { __motion?: MotionApi; MotionKit?: unknown }) | null;
    let loading = initialLoad;
    let phaseBeforeTimeout = initialLoad.phase;
    let startedAt = 0;
    let lastProgressAt = 0;
    let delay = 0;
    let poll = 0;
    let query = 0;
    let gotSignal = false;
    let active = true;
    let motion: MotionApi | undefined;
    let unsubscribe: (() => void) | undefined;

    const update = (next: Partial<StageLoad>) => {
      loading = { ...loading, ...next };
      setState(loading);
    };
    const finish = (phase: "ready" | "error" | "timeout") => {
      window.clearInterval(poll);
      window.clearTimeout(delay);
      if (phase === "timeout") phaseBeforeTimeout = loading.phase;
      if (loading.phase !== phase) update({ phase, visible: phase === "ready" ? loading.visible : true });
    };
    const connect = () => {
      const candidate = childWindow()?.__motion;
      if (candidate === motion || !candidate?.ready || (mode === "timeline" && !candidate.duration)) return;
      unsubscribe?.();
      motion = candidate;
      unsubscribe = connectMotion(candidate);
      void candidate.ready.then(() => {
        if (!active || motion !== candidate) return;
        readyMotion(candidate);
        finish("ready");
      }, () => { if (active && motion === candidate) finish("error"); });
    };
    const pollLoading = () => {
      connect();
      const now = performance.now();
      if (now - lastProgressAt > timeout) finish("timeout");
      else if (!loading.slow && now - startedAt >= 12000) update({ slow: true });
    };
    const start = () => {
      startedAt = lastProgressAt = performance.now();
      update(initialLoad);
      delay = window.setTimeout(() => update({ visible: true }), 150);
      poll = window.setInterval(pollLoading, 200);
    };
    const onLoad = () => {
      if (iframe.contentDocument?.URL === "about:blank") return;
      connect();
      if (gotSignal) return;
      if (mode === "material" && !motion && !childWindow()?.MotionKit && !iframe.contentDocument?.documentElement.hasAttribute("data-motion-loading")) {
        finish("ready");
        return;
      }
      window.clearTimeout(query);
      query = window.setTimeout(() => {
        if (!gotSignal) iframe.contentWindow?.postMessage({ type: "motion:query" }, origin === "null" ? "*" : origin);
      }, 1000);
    };
    const onMsg = (ev: MessageEvent<MotionMessage>) => {
      if (ev.source !== iframe.contentWindow || !ev.data?.type) return;
      const d = ev.data;
      if (d.type === "motion:loading" || d.type === "motion:ready" || d.type === "motion:error") {
        gotSignal = true;
        window.clearTimeout(query);
        if (d.type === "motion:ready" || d.phase === "ready") {
          connect();
          finish("ready");
        } else if (d.type === "motion:error" || d.phase === "error") {
          if (loading.phase === "ready") start();
          finish("error");
        } else if (loading.phase !== "error") {
          if (loading.phase === "ready") start();
          const timedOut = loading.phase === "timeout";
          const next = {
            phase: d.phase ?? "connecting", progress: d.progress ?? 0, unknownTotal: d.unknownTotal ?? !d.totalBytes,
            loadedBytes: d.loadedBytes ?? 0, totalBytes: d.totalBytes ?? 0, filesDone: d.filesDone ?? 0, filesTotal: d.filesTotal ?? 0,
          };
          const previousPhase = timedOut ? phaseBeforeTimeout : loading.phase;
          const advanced = next.phase !== previousPhase || next.progress > loading.progress || next.loadedBytes > loading.loadedBytes || next.filesDone > loading.filesDone;
          if (advanced) {
            lastProgressAt = performance.now();
            if (timedOut) poll = window.setInterval(pollLoading, 200);
          }
          if (advanced || (!timedOut && (next.progress !== loading.progress || next.loadedBytes !== loading.loadedBytes ||
              next.totalBytes !== loading.totalBytes || next.unknownTotal !== loading.unknownTotal ||
              next.filesDone !== loading.filesDone || next.filesTotal !== loading.filesTotal))) update(next);
        }
      }
      receive(d);
    };

    iframe.addEventListener("load", onLoad);
    window.addEventListener("message", onMsg);
    start();
    iframe.src = src;
    return () => {
      active = false;
      window.clearTimeout(delay);
      window.clearTimeout(query);
      window.clearInterval(poll);
      iframe.removeEventListener("load", onLoad);
      window.removeEventListener("message", onMsg);
      unsubscribe?.();
    };
  }, [frame, src, reload, mode]);

  return state;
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
  if (!mounted) return null;
  const { phase, slow, unknownTotal, progress, loadedBytes, totalBytes, filesDone, filesTotal } = state;
  const failed = phase === "error" || phase === "timeout";
  const message = phase === "error" ? "页面未能加载" : phase === "timeout" ? "页面加载超时" : "正在准备页面";
  const indeterminate = unknownTotal || !totalBytes;
  const width = Math.min(100, Math.max(0, progress * 100));
  const mb = (bytes: number) => (bytes / 1_000_000).toFixed(totalBytes < 1_000_000 ? 2 : 1);
  return <div className="stage-load-overlay" data-leaving={ready ? "" : undefined}>
    <div className="stage-load-panel" data-hidden={!state.visible ? "" : undefined}>
      <p role="status">{message}</p>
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
const soundPref = () => localStorage.getItem(SOUND_KEY) === "on";

export function seekPlayer(t: number) { window.dispatchEvent(new CustomEvent("atlas:seek", { detail: t })); }

function normBeats(list: Beat[] | undefined, duration: number): Beat[] {
  return (list ?? []).filter(b => Number.isFinite(b.t) && b.t >= 0 && (!duration || b.t <= duration + 0.001)).sort((a, b) => a.t - b.t);
}

export function MotionPlayer({ demo, title, beats: entryBeats, fallbackBeats, energy, orients: entryOrients }: PlayerProps) {
  const route = useRoute();
  const orientParam = route.params.get("orient") as Orient | null;
  const startT = Number(route.params.get("t")) || 0;
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<MotionApi | null>(null);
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
  const [orient, setOrient] = useState<Orient>(orientParam ?? (entryOrients?.[0] as Orient) ?? "landscape");
  const [soundWanted, setSoundWanted] = useState<boolean>(() => soundPref());
  const [hasSound, setHasSound] = useState<boolean | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [full, setFull] = useState(false);
  const [help, setHelp] = useState(false);
  const soundWantedRef = useRef(soundWanted);
  const soundRequests = useRef(0);
  const soundUnavailable = hasSound === false;
  const soundOn = !soundUnavailable && soundWanted;

  // iframe 地址只在首次与重试时确定；之后的画幅切换走消息，不重新加载。
  const src = useMemo(() => {
    const url = new URL(demo, document.baseURI);
    const q = url.searchParams;
    q.set("embed", "1");
    if (orientParam) q.set("orient", orientParam);
    if (startT > 0) q.set("t", String(startT));
    return url.href;
  }, [demo, reload]);

  const post = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage(msg, location.origin === "null" ? "*" : location.origin);
  }, []);
  const applySound = useCallback((on: boolean) => {
    if (api.current?.setSound) api.current.setSound(on);
    else post({ type: "motion:sound", on });
  }, [post]);
  const updateSoundWanted = useCallback((on: boolean) => {
    soundWantedRef.current = on;
    setSoundWanted(on);
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  }, []);

  useLayoutEffect(() => {
    timeRef.current = 0;
    playingRef.current = false;
    setDuration(0); setPlaying(false); setRuntimeBeats([]);
    setHasSound(null);
    setSoundBlocked(false);
    api.current = null;
    soundRequests.current = 0;
  }, [src, reload]);

  const load = useStageLoad(frame, src, reload, "timeline", {
    onConnect(m) {
      api.current = m;
      setDuration(m.duration);
      if (m.markers?.length) setRuntimeBeats(m.markers);
      const update = (t: number, p: boolean) => {
        updateTime(t);
        if (playingRef.current !== p) {
          playingRef.current = p;
          setPlaying(p);
        }
      };
      update(m.time, m.playing);
      return m.on(update);
    },
    onReady(m) {
      setDuration(m.duration);
      if (m.orients?.length) setOrients(m.orients);
      if (m.orient) setOrient(m.orient as Orient);
      if (startT > 0) void m.seek(startT);
    },
    onMessage(d) {
      if (d.type === "motion:ready") {
        if (d.markers?.length) setRuntimeBeats(d.markers);
        if (d.orients?.length) setOrients(d.orients);
        if (d.orient) setOrient(d.orient);
        if (typeof d.sound === "boolean") setHasSound(d.sound);
        if (d.sound) applySound(soundWantedRef.current);
      } else if (d.type === "motion:sound") {
        if (d.user === true) {
          updateSoundWanted(Boolean(d.on));
          setSoundBlocked(d.state === "blocked");
        } else {
          setSoundBlocked(soundWantedRef.current && d.state === "blocked");
          if (soundWantedRef.current && d.state === "off" && soundRequests.current++ < 3) applySound(true);
        }
      } else if (d.type === "motion:orient") {
        if (d.orient) setOrient(d.orient);
        if (d.supported) setOrients(d.supported);
      }
    },
  });
  const ready = load.phase === "ready";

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

  const seek = useCallback((t: number) => { const m = api.current; if (m && duration) void m.seek(Math.max(0, Math.min(duration, t))); }, [duration]);
  const toggle = useCallback(() => api.current?.toggle(), []);
  const jumpBeat = useCallback((dir: 1 | -1) => {
    if (!beats.length) return;
    const time = timeRef.current;
    const i = dir > 0 ? beats.findIndex(b => b.t > time + 0.05) : beats.findLastIndex(b => b.t < time - 0.3);
    const target = beats[i] ?? (dir > 0 ? undefined : beats[0]);
    if (target) seek(target.t);
  }, [beats, seek]);
  const setOrientTo = useCallback((o: Orient) => {
    post({ type: "motion:orient", orient: o });
    setOrient(o);
    navigate(withParams(route, { orient: o === (entryOrients?.[0] ?? "landscape") ? null : o }), { replace: true });
  }, [post, route, entryOrients]);
  const toggleSound = useCallback(() => {
    if (soundUnavailable) return;
    if (soundWanted && soundBlocked) {
      updateSoundWanted(true);
      applySound(true);
      return;
    }
    const next = !soundWanted;
    updateSoundWanted(next);
    setSoundBlocked(false);
    applySound(next);
  }, [soundUnavailable, soundWanted, soundBlocked, updateSoundWanted, applySound]);

  // 浏览器自动播放限制下处于“待激活”：用户在工作台里任意一次点按或按键后再请求出声；在 Demo 画面里点按由 Demo 自己恢复。
  useEffect(() => {
    if (!soundWanted || !soundBlocked || soundUnavailable) return;
    const retry = (ev: Event) => {
      if ((ev.target as Element | null)?.closest?.("[data-sound-toggle]")) return;
      applySound(true);
    };
    window.addEventListener("pointerdown", retry, true);
    window.addEventListener("keydown", retry, true);
    return () => { window.removeEventListener("pointerdown", retry, true); window.removeEventListener("keydown", retry, true); };
  }, [soundWanted, soundBlocked, soundUnavailable, applySound]);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === box.current);
    const onSeek = (ev: Event) => seek((ev as CustomEvent<number>).detail);
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("atlas:seek", onSeek);
    return () => { document.removeEventListener("fullscreenchange", onFs); window.removeEventListener("atlas:seek", onSeek); };
  }, [seek]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || t.closest("input, textarea, select, [contenteditable]")) return;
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
      if (!fn || (t.closest("button, a") && (ev.key === " " || ev.key === "Enter"))) return;
      ev.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, seek, duration, jumpBeat, toggleFull, toggleSound, orients, orient, setOrientTo]);

  const multi = orients.length > 1;
  const portrait = orient === "portrait";
  const at = (ev: RPointerEvent) => {
    const r = ev.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * duration;
  };
  const path = energy?.length ? energy.map(([x, y], i) => `${i ? "L" : "M"}${(x * 1000).toFixed(1)},${(40 - y * 36).toFixed(1)}`).join(" ") : null;

  return (
    <div className="player" ref={box} data-full={full || undefined}>
      <div className="player-screen" data-orient={orient} data-loading={!ready || undefined}>
        <iframe key={src + reload} ref={frame} title={title} allow="autoplay; fullscreen" inert={!ready} />
        <StageLoadOverlay state={load} src={demo} onRetry={() => setReload(n => n + 1)} />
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
          <Button variant={soundOn ? "primary" : "secondary"} size="sm" className="arc-button" onClick={toggleSound} disabled={soundUnavailable} aria-pressed={soundOn} aria-label={soundUnavailable ? "此 Demo 无声音" : soundOn && !soundBlocked ? "关闭声音（M）" : "打开声音（M）"} data-sound-toggle="" data-pending={soundOn && soundBlocked ? "" : undefined} title={soundUnavailable ? "无声音" : soundOn && soundBlocked ? "声音已开启，等待浏览器允许播放：点按画面或任意控件后出声" : "声音"}>
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
          <Button variant="secondary" size="sm" className="arc-button" onClick={toggleFull} aria-label={full ? "退出全屏（F）" : "全屏（F）"} title="全屏">{full ? <Minimize /> : <Maximize />}</Button>
          <Button variant={help ? "primary" : "secondary"} size="sm" className="arc-button player-shortcuts-btn" aria-pressed={help} onClick={() => setHelp(!help)} aria-label="键盘快捷键" title="键盘快捷键（?）"><Keyboard /></Button>
          <LinkButton variant="secondary" size="sm" href={demo} target="_blank" rel="noopener" aria-label="新标签页打开" title="新标签页打开"><ExternalLink /></LinkButton>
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

/** 素材 Demo（Registry、乐谱播放器）有自己的播放器，不暴露标准时间轴，只提供嵌入、重载与新标签页。 */
export function MaterialFrame({ src, title, tools, onMessage }: { src: string; title: string; tools?: ReactNode; onMessage?: (message: MotionMessage) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const url = new URL(src, document.baseURI);
  url.searchParams.set("embed", "1");
  const embedSrc = url.href;
  const previousSrc = useRef(embedSrc);
  const [request, setRequest] = useState({ src: embedSrc, reload: 0 });
  const retry = useCallback(() => setRequest(r => ({ src: embedSrc, reload: r.reload + 1 })), [embedSrc]);
  useLayoutEffect(() => {
    if (previousSrc.current === embedSrc) return;
    previousSrc.current = embedSrc;
    if (frame.current?.contentDocument?.URL !== embedSrc) retry();
  }, [embedSrc, retry]);
  const load = useStageLoad(frame, request.src, request.reload, "material", { onMessage });
  const ready = load.phase === "ready";
  return (
    <div className="stage">
      <StageToolbar content={tools} items={[
        { id: "replay", label: "重新加载", icon: <RotateCcw aria-hidden="true" />, onSelect: retry },
        { id: "open", label: "新标签页", icon: <ExternalLink aria-hidden="true" />, onSelect: () => window.open(src, "_blank", "noopener") },
      ]} />
      <div className="material-frame" data-loading={!ready || undefined}>
        <iframe key={request.reload} ref={frame} title={title} allow="autoplay; fullscreen" inert={!ready} />
        <StageLoadOverlay state={load} src={src} onRetry={retry} />
      </div>
    </div>
  );
}
