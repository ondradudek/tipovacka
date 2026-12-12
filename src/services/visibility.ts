import type { Matchdays } from '../types';

/** Výchozí okno (ve dnech před prvním výkopem), kdy se otevřené kolo zobrazí hráčům */
export const DEFAULT_ROUND_VISIBILITY_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Vrátí true, pokud má být kolo zobrazeno hráčům při postupném odkrývání sezóny:
 * - Kolo je již uzamčené nebo vyhodnocené (`locked` | `scored`), NEBO
 * - První výkop kola (`first_kickoff_at`) je nejvýše `visibilityDays` dnů od aktuálního času.
 */
export function isMatchdayVisibleToPlayer(
  matchday: Matchdays,
  nowMs = Date.now(),
  visibilityDays = DEFAULT_ROUND_VISIBILITY_DAYS
): boolean {
  if (matchday.status !== 'open') return true;
  const kickoffMs = new Date(matchday.first_kickoff_at).getTime();
  if (Number.isNaN(kickoffMs)) return true;
  return kickoffMs <= nowMs + visibilityDays * DAY_MS;
}

/**
 * Vrátí kola viditelná hráčům v dané lize (uzavřená/vyhodnocená + otevřená v okně 7 dní před výkopem).
 */
export function getVisibleMatchdays(
  matchdays: Matchdays[],
  leagueId: string,
  nowMs = Date.now(),
  visibilityDays = DEFAULT_ROUND_VISIBILITY_DAYS
): Matchdays[] {
  return matchdays.filter(
    (md) =>
      md.league_id === leagueId &&
      isMatchdayVisibleToPlayer(md, nowMs, visibilityDays)
  );
}

/**
 * Najde nejbližší budoucí otevřené kolo, které je zatím skryté (výkop za více než `visibilityDays` dnů).
 */
export function getNextUpcomingHiddenMatchday(
  matchdays: Matchdays[],
  leagueId: string,
  nowMs = Date.now(),
  visibilityDays = DEFAULT_ROUND_VISIBILITY_DAYS
): Matchdays | null {
  const hidden = matchdays
    .filter(
      (md) =>
        md.league_id === leagueId &&
        md.status === 'open' &&
        !isMatchdayVisibleToPlayer(md, nowMs, visibilityDays)
    )
    .sort(
      (a, b) =>
        new Date(a.first_kickoff_at).getTime() - new Date(b.first_kickoff_at).getTime()
    );

  return hidden[0] ?? null;
}

/**
 * Vypočítá datum, od kdy se budoucí kolo hráčům automaticky odkryje (`first_kickoff_at - visibilityDays`).
 */
export function getVisibilityUnlockDateIso(
  firstKickoffIso: string,
  visibilityDays = DEFAULT_ROUND_VISIBILITY_DAYS
): string {
  const kickoffMs = new Date(firstKickoffIso).getTime();
  return new Date(kickoffMs - visibilityDays * DAY_MS).toISOString();
}
