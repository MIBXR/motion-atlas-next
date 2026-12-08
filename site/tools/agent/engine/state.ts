import { safeStorageGet, safeStorageSet } from "@/core/store";
import type { AgentState } from "./types";

export function readState(ids: Set<string>): AgentState {
  const S: AgentState = { sel: ['map-pilgrimage', 'split-compare-stamp'], kind: 'all', target: 'code', brief: '', ...JSON.parse(safeStorageGet('ma-agent') || '{}') };
  S.sel = S.sel.filter(id => ids.has(id));
  return S;
}
export function saveState(S: AgentState) { safeStorageSet('ma-agent', JSON.stringify(S)); }
