import type { PredictionDraft } from '../types';

const DRAFT_STORAGE_KEY = 'tipovacka_prediction_drafts_v1';

export type DraftMap = Record<string, PredictionDraft>;

function getScopedKey(playerId: string): string {
  return `${DRAFT_STORAGE_KEY}:${playerId}`;
}

export function loadPredictionDrafts(playerId: string): DraftMap {
  try {
    const raw = localStorage.getItem(getScopedKey(playerId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DraftMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function savePredictionDrafts(playerId: string, drafts: DraftMap): void {
  try {
    localStorage.setItem(getScopedKey(playerId), JSON.stringify(drafts));
  } catch {
    // Ignorujeme chybu kvóty úložiště v anonymním režimu
  }
}

export function clearDraftsForMatches(playerId: string, matchIds: string[]): DraftMap {
  const current = loadPredictionDrafts(playerId);
  const next: DraftMap = { ...current };
  for (const id of matchIds) {
    delete next[id];
  }
  savePredictionDrafts(playerId, next);
  return next;
}
