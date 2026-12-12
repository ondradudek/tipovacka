import type { Matchdays, Matches } from '../types';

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

/**
 * Zjistí, zda uzamčené kolo (`locked`) skutečně probíhá v aktuálním týdnu
 * (má LIVE zápas nebo zápasy kolem aktuálního času ±4 dny), nikoli staré kolo s odloženým utkáním.
 */
export function isActivelyPlayingLockedRound(
  matchday: Matchdays,
  matches: Matches[],
  nowMs = Date.now()
): boolean {
  if (matchday.status !== 'locked') return false;
  const mdMatches = matches.filter((m) => m.matchday_id === matchday.matchday_id);
  if (mdMatches.some((m) => m.match_state === 'live')) return true;

  const windowStart = nowMs - 4 * DAY_MS;
  const windowEnd = nowMs + 4 * DAY_MS;
  return mdMatches.some((m) => {
    if (m.match_state === 'postponed') return false;
    const kick = new Date(m.kickoff_at).getTime();
    return kick >= windowStart && kick <= windowEnd;
  });
}

/**
 * Vybere výchozí kolo na obrazovce Tipování:
 * 1. Nejbližší otevřené kolo (`open`) s dosud nevypršelou uzávěrkou
 * 2. Aktuálně hrané uzamčené kolo (`locked` probíhající kolem dneška)
 * 3. Nejbližší `open` / první dostupné kolo
 */
export function pickDefaultBettingMatchdayId(
  matchdays: Matchdays[],
  matches: Matches[],
  nowMs = Date.now()
): string {
  if (matchdays.length === 0) return '';

  const activeOpen = matchdays
    .filter((m) => m.status === 'open' && new Date(m.deadline_at).getTime() > nowMs)
    .sort((a, b) => new Date(a.deadline_at).getTime() - new Date(b.deadline_at).getTime());
  if (activeOpen[0]) return activeOpen[0].matchday_id;

  const liveOrCurrentLocked = matchdays
    .filter((m) => isActivelyPlayingLockedRound(m, matches, nowMs))
    .sort(
      (a, b) =>
        new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime()
    );
  if (liveOrCurrentLocked[0]) return liveOrCurrentLocked[0].matchday_id;

  const anyOpen = matchdays
    .filter((m) => m.status === 'open')
    .sort((a, b) => new Date(a.deadline_at).getTime() - new Date(b.deadline_at).getTime());
  if (anyOpen[0]) return anyOpen[0].matchday_id;

  return matchdays[0].matchday_id;
}

/**
 * Vybere výchozí kolo na obrazovce Zápasy & Výsledky:
 * 1. Kolo s běžícím `live` zápasem
 * 2. Aktuálně hrané `locked` kolo (zápasy kolem dneška ±4 dny)
 * 3. Nejbližší aktivní `open` kolo
 * 4. Poslední odehrané (`scored`) kolo
 */
export function pickDefaultMatchesMatchdayId(
  matchdays: Matchdays[],
  matches: Matches[],
  nowMs = Date.now()
): string {
  if (matchdays.length === 0) return '';

  const withLive = matchdays.find((md) =>
    matches.some((m) => m.matchday_id === md.matchday_id && m.match_state === 'live')
  );
  if (withLive) return withLive.matchday_id;

  const currentLocked = matchdays
    .filter((md) => isActivelyPlayingLockedRound(md, matches, nowMs))
    .sort(
      (a, b) =>
        new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime()
    );
  if (currentLocked[0]) return currentLocked[0].matchday_id;

  const nearestOpen = matchdays
    .filter((md) => md.status === 'open')
    .sort(
      (a, b) =>
        new Date(a.first_kickoff_at).getTime() - new Date(b.first_kickoff_at).getTime()
    );
  if (nearestOpen[0]) return nearestOpen[0].matchday_id;

  const latestScored = matchdays
    .filter((md) => md.status === 'scored')
    .sort(
      (a, b) =>
        new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime()
    );
  if (latestScored[0]) return latestScored[0].matchday_id;

  return matchdays[0].matchday_id;
}
