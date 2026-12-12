import { useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { ArrowRight, ChevronRight, CornerDownLeft, FileSearch, Search, X } from "lucide-react";
import { Button } from "../button/button";
import { Drawer, DrawerContent } from "../drawer/drawer";
import { Dialog, DialogContent } from "../dialog/dialog";
import { ScrollArea } from "../scroll-area/scroll-area";
import { useScrollFade } from "@/ui/use-scroll-fade";
import styles from "./search-palette.module.css";

export interface SearchPaletteItem {
  id: string;
  group: string;
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
}

export interface SearchPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  groups: { id: string; label: string }[];
  group: string;
  onGroupChange: (group: string) => void;
  items: SearchPaletteItem[];
  placeholder: string;
  loading?: boolean;
  pageAvailable?: boolean;
  pageFind?: { count: number; onFind: () => void; description?: ReactNode };
  apply?: { label: string; onApply: () => void; disabled?: boolean };
}

const batch = 30;
const title = "全站搜索";

export function useSearchScope(context: string, defaultGroup: string): [string, (group: string) => void] {
  const [choice, setChoice] = useState<string>();
  useLayoutEffect(() => setChoice(undefined), [context, defaultGroup]);
  return [choice ?? defaultGroup, setChoice];
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useLayoutEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export function SearchPalette(props: SearchPaletteProps) {
  const { open, onOpenChange } = props;
  const narrow = useMediaQuery("(max-width: 700px)");
  const origin = useRef<HTMLElement | null>(null);
  const selecting = useRef(false);
  function restore(event: Event) {
    event.preventDefault();
    if (!selecting.current) origin.current?.focus({ preventScroll: true });
  }
  function run(action: () => void) {
    selecting.current = true;
    onOpenChange(false);
    action();
  }

  const body = <CommandPalette {...props} run={run} onMount={() => {
    selecting.current = false;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && !focused.closest('[role="dialog"]')) origin.current = focused;
  }} />;

  if (narrow) return <Drawer open={open} onOpenChange={onOpenChange}>
    <DrawerContent side="bottom" title={title} aria-describedby={undefined} onCloseAutoFocus={restore}>
      {body}
    </DrawerContent>
  </Drawer>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent title={title} className={styles.dialog} aria-describedby={undefined} onCloseAutoFocus={restore}>
      {body}
    </DialogContent>
  </Dialog>;
}

function CommandPalette({
  query, onQueryChange, group, groups, onGroupChange, items, placeholder, loading, pageAvailable, pageFind, apply, onOpenChange, run, onMount,
}: SearchPaletteProps & { run: (action: () => void) => void; onMount: () => void }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const scopesRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastPointer = useRef({ x: -1, y: -1 });
  const [activeIndex, setActiveIndex] = useState(0);
  const [limit, setLimit] = useState(batch);

  useScrollFade(scopesRef);
  useLayoutEffect(() => {
    const row = scopesRef.current!;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY || row.scrollWidth <= row.clientWidth) return;
      event.preventDefault();
      row.scrollLeft += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    }
    row.addEventListener("wheel", wheel, { passive: false });
    return () => row.removeEventListener("wheel", wheel);
  }, []);

  useLayoutEffect(() => {
    const row = scopesRef.current!;
    const selected = row.querySelector('[aria-pressed="true"]');
    const reveal = () => selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // Counts can resize preceding buttons after the results arrive.
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    for (const button of row.children) observer.observe(button);
    reveal();
    return () => observer.disconnect();
  }, [group, pageAvailable]);

  useLayoutEffect(() => {
    onMount();
    const input = inputRef.current!;
    input.focus({ preventScroll: true });
    const sheet = input.closest<HTMLElement>('[role="dialog"][data-side="bottom"]');
    const viewport = window.visualViewport;
    if (!sheet || !viewport) return;
    // The on-screen keyboard can shrink the visual viewport without resizing the layout viewport.
    const fit = () => {
      sheet.style.setProperty("--visible-height", viewport.height + "px");
      sheet.style.bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + "px";
      sheet.toggleAttribute("data-compact", viewport.height < 460);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);

  useLayoutEffect(() => {
    setActiveIndex(0);
    setLimit(batch);
    listRef.current?.scrollTo(0, 0);
  }, [query, group]);

  function pickGroup(id: string) {
    onGroupChange(id);
    inputRef.current?.focus({ preventScroll: true });
  }
  function change(text: string) {
    onQueryChange(text);
    inputRef.current?.focus({ preventScroll: true });
  }

  const grouped = new Map<string, SearchPaletteItem[]>();
  for (const item of items) {
    const matches = grouped.get(item.group);
    if (matches) matches.push(item);
    else grouped.set(item.group, [item]);
  }
  const scopes = [{ id: "all", label: "全部" }, ...groups];
  if (pageAvailable) scopes.unshift({ id: "page", label: "本页" });
  const inPage = group === "page";
  const searching = !!query.trim();
  const scopeLabel = scopes.find(scope => scope.id === group)?.label;
  const count = (id: string) => id === "all" ? items.length : grouped.get(id)?.length ?? 0;
  const flat: (() => void)[] = [];
  const sections = [];
  const local = inPage && searching ? pageFind : undefined;
  if (local && local.count > 0) {
    const item = {
      id: "page-find", group: "page-find", label: "在本页查找", icon: <FileSearch />,
      description: local.description, onSelect: local.onFind,
    };
    flat.push(() => run(item.onSelect));
    sections.push({ id: item.group, name: item.label, entries: [{ item, index: 0 }], size: 1 });
  }
  for (const [id, matches] of grouped) {
    if (group !== "all" && group !== id) continue;
    const name = groups.find(g => g.id === id)?.label ?? id;
    const shown = matches.slice(0, group === "all" ? 5 : limit);
    const entries = shown.map(item => ({ item, index: flat.push(() => run(item.onSelect)) - 1 }));
    if (shown.length < matches.length) {
      const more: SearchPaletteItem = {
        id: "more-" + id, group: id, icon: <ChevronRight />,
        label: group === "all" ? "查看全部 " + matches.length + " 条" + name : "继续显示 · 还有 " + (matches.length - shown.length) + " 条",
        onSelect: () => {
          if (group === "all") pickGroup(id);
          else {
            setLimit(value => value + batch);
            inputRef.current?.focus({ preventScroll: true });
          }
        },
      };
      entries.push({ item: more, index: flat.push(more.onSelect) - 1 });
    }
    sections.push({ id, name, entries, size: shown.length });
  }

  const active = Math.min(activeIndex, flat.length - 1);
  const optionId = (index: number) => inputId + "-item-" + index;
  const scrollActive = useRef(false);
  useLayoutEffect(() => {
    if (!scrollActive.current || active < 0) return;
    scrollActive.current = false;
    document.getElementById(inputId + "-item-" + active)?.scrollIntoView({ block: "nearest" });
  }, [active, inputId, limit]);

  function switchScope(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const index = scopes.findIndex(scope => scope.id === group);
    const step = event.key === "ArrowRight" ? 1 : -1;
    pickGroup(scopes[(index + step + scopes.length) % scopes.length].id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") event.preventDefault();
    if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      flat[active]?.();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    scrollActive.current = true;
    setActiveIndex(Math.max(0, Math.min(active + (event.key === "ArrowDown" ? 1 : -1), flat.length - 1)));
  }

  const results = <div id={inputId + "-results"} role="listbox" aria-label={inPage ? "本页结果" : "全站结果"} className={styles.results}>
    {sections.map(section => <div className={styles.group} role="group" aria-label={section.name} key={section.id}>
      {section.id !== "page-find" && <span className={styles.groupHeading} aria-hidden="true">{section.name}</span>}
      {section.entries.map(({ item, index }, position) =>
        <button key={item.id} id={optionId(index)} className={styles.result} type="button" role="option"
          data-page-find={section.id === "page-find" || undefined}
          data-more={position === section.size || undefined} tabIndex={-1} aria-selected={index === active}
          onClick={() => flat[index]?.()} onPointerMove={event => {
            if (event.pointerType === "touch") return;
            if (event.clientX === lastPointer.current.x && event.clientY === lastPointer.current.y) return;
            lastPointer.current = { x: event.clientX, y: event.clientY };
            setActiveIndex(index);
          }}>
          <span className={styles.itemIcon} aria-hidden="true">{item.icon ?? <Search />}</span>
          <span className={styles.resultCopy}>
            <span className={styles.resultLabel}>{item.label}
              {section.id === "page-find" && <span className={styles.pageCount}>{local?.count} 处</span>}
            </span>
            {item.description && <span className={styles.resultDescription}>{item.description}</span>}
          </span>
          {section.id === "page-find" && <CornerDownLeft size={15} aria-hidden="true" />}
        </button>)}
    </div>)}
    {inPage && !flat.length && <div className={styles.empty}>
      <FileSearch size={20} aria-hidden="true" />
      <strong>{searching ? "本页未找到匹配内容" : "在本页查找"}</strong>
      <span>{searching ? "可切换到全部，继续搜索站内其他内容。" : "输入关键词，定位到当前页面的原文。"}</span>
    </div>}
    {!inPage && !flat.length && <div className={styles.empty}>
      <Search size={20} aria-hidden="true" />
      <strong>{loading ? "正在加载…" : "没有匹配结果"}</strong>
      {!loading && <span>{group !== "all" && items.length
        ? <Button variant="ghost" size="sm" onClick={() => pickGroup("all")}>在全部分类中查看 {items.length} 条</Button>
        : "试试其他关键词，或清空搜索。"}</span>}
    </div>}
  </div>;

  return <div className={styles.palette} onKeyDown={switchScope}>
    <div className={styles.searchRow}>
      <span className={styles.searchIcon}><Search width={18} height={18} strokeWidth={1.75} aria-hidden="true" /></span>
      <input ref={inputRef} id={inputId} role="combobox" aria-label={title} aria-autocomplete="list" aria-expanded="true"
        aria-controls={inputId + "-results"} aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        value={query} onChange={event => change(event.target.value)} onKeyDown={handleKeyDown}
        placeholder={inPage ? "在本页查找" : group === "all" ? placeholder : "搜索" + scopeLabel}
        autoComplete="off" spellCheck={false} enterKeyHint="search" />
      {query && <button className={styles.clearButton} type="button" aria-label="清空全站搜索" onClick={() => change("")}><X size={16} /></button>}
      <button className={styles.closeButton} type="button" aria-label="关闭全站搜索" onClick={() => onOpenChange(false)}>Esc</button>
    </div>
    <div ref={scopesRef} className={styles.scopes + " scroll-fade"} role="group" aria-label="搜索范围">
      {scopes.map(scope => <Button key={scope.id} size="sm" variant={group === scope.id ? "primary" : "ghost"}
        aria-pressed={group === scope.id} onClick={() => pickGroup(scope.id)}>
        {scope.label}{searching && scope.id !== "page" && <span className={styles.count}>{count(scope.id)}</span>}
      </Button>)}
    </div>
    <ScrollArea orientation="vertical" className={styles.scroll} viewportRef={listRef} fade={12}>{results}</ScrollArea>
    <div className={styles.footer}>
      <span role="status" aria-live="polite">{inPage
        ? local ? "本页 " + local.count + " 处" : "本页查找"
        : loading ? "正在加载…" : count(group) + " 条结果"}</span>
      <span className={styles.hint}>←→ 分类　{flat.length > 0 && (inPage ? "↵ 定位　" : "↑↓ 选择　↵ 打开　")}Esc 关闭</span>
      {inPage && <Button variant="secondary" size="sm" onClick={() => pickGroup("all")}>
        搜索全站<ArrowRight size={14} aria-hidden="true" />
      </Button>}
      {!inPage && apply && <Button variant="secondary" size="sm" disabled={apply.disabled} onClick={() => run(apply.onApply)}>
        {apply.label}<ArrowRight size={14} aria-hidden="true" />
      </Button>}
    </div>
  </div>;
}
