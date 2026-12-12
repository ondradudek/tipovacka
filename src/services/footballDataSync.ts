import type {
  Leagues,
  Matchdays,
  Matches,
  MatchState,
  Team_Aliases,
} from '../types';

/** Surová struktura zápasu vracená z football-data.org v4 API */
export interface FootballDataApiMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  stage?: string | null;
  homeTeam: {
    id: number | null;
    name: string;
    shortName?: string;
    tla?: string;
  };
  awayTeam: {
    id: number | null;
    name: string;
    shortName?: string;
    tla?: string;
  };
  score?: {
    fullTime?: {
      home: number | null;
      away: number | null;
    };
  };
}

export interface SyncMatchdaysResult {
  matchdays: Matchdays[];
  matches: Matches[];
  teamAliases: Team_Aliases[];
  createdMatchdays: number;
  createdMatches: number;
  updatedMatches: number;
  skippedManualOverride: number;
}

/** Minimální rozestup mezi požadavky na football-data.org Free tier (~10 req/min) */
export const FOOTBALL_DATA_MIN_INTERVAL_MS = 6500;

/**
 * Mapuje externí stav zápasu z football-data.org v4 API na interní MatchState.
 */
export function mapFootballDataStatus(apiStatus: string): MatchState {
  switch (apiStatus.toUpperCase()) {
    case 'IN_PLAY':
    case 'LIVE':
    case 'PAUSED':
      return 'live';
    case 'FINISHED':
      return 'finished';
    case 'POSTPONED':
      return 'postponed';
    case 'SCHEDULED':
    case 'TIMED':
    default:
      return 'scheduled';
  }
}

/**
 * Vypočítá výchozí uzávěrku kola (first_kickoff_at - 90 minut) v UTC ISO 8601.
 */
export function computeDefaultDeadlineUtc(
  firstKickoffUtc: string,
  minutesBefore = 90
): string {
  const kickoffMs = new Date(firstKickoffUtc).getTime();
  return new Date(kickoffMs - minutesBefore * 60 * 1000).toISOString();
}

/**
 * Normalizuje název týmu přes Team_Aliases; neznámý tým automaticky zaregistruje.
 */
export function resolveOrRegisterTeamAlias(
  externalTeamId: string | null,
  apiName: string,
  shortNameHint: string | undefined,
  aliases: Team_Aliases[]
): { displayName: string; aliases: Team_Aliases[] } {
  if (externalTeamId) {
    const foundById = aliases.find((a) => a.external_team_id === externalTeamId);
    if (foundById) {
      return { displayName: foundById.display_name, aliases };
    }
  }

  const foundByName = aliases.find(
    (a) => a.api_name.toLowerCase() === apiName.toLowerCase()
  );
  if (foundByName) {
    return { displayName: foundByName.display_name, aliases };
  }

  const cleaned =
    shortNameHint?.trim() ||
    apiName
      .replace(/\s+(FC|CF|AFC|SC)$/i, '')
      .replace(/^(FC|AC|SK)\s+/i, '')
      .trim() ||
    apiName;

  if (!externalTeamId) {
    return { displayName: cleaned, aliases };
  }

  return {
    displayName: cleaned,
    aliases: [
      ...aliases,
      {
        external_team_id: externalTeamId,
        api_name: apiName,
        display_name: cleaned,
      },
    ],
  };
}

/**
 * Čistá synchronizační funkce zpracovávající odpověď z football-data.org v4 API.
 * - Zakládá nová kola s výchozím `deadline_at = first_kickoff_at - 90 min`.
 * - Parsuje `utcDate` v UTC.
 * - Nikdy nepřepisuje zápasy s `manual_override === true`.
 */
export function syncFootballDataMatches(params: {
  league: Leagues;
  apiMatches: FootballDataApiMatch[];
  existingMatchdays: Matchdays[];
  existingMatches: Matches[];
  teamAliases: Team_Aliases[];
  nowUtc?: string;
}): SyncMatchdaysResult {
  const nowIso = params.nowUtc ?? new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  const nextMatchdays = [...params.existingMatchdays];
  const nextMatches = [...params.existingMatches];
  let nextAliases = [...params.teamAliases];

  let createdMatchdays = 0;
  let createdMatches = 0;
  let updatedMatches = 0;
  let skippedManualOverride = 0;

  // Seskupíme zápasy podle čísla kola (matchday) nebo fáze (stage)
  const grouped = new Map<string, FootballDataApiMatch[]>();
  for (const item of params.apiMatches) {
    const code = item.matchday
      ? `Kolo ${item.matchday}`
      : item.stage
        ? String(item.stage)
        : 'Kolo';
    const list = grouped.get(code) ?? [];
    list.push(item);
    grouped.set(code, list);
  }

  for (const [code, group] of grouped.entries()) {
    let mdIndex = nextMatchdays.findIndex(
      (md) => md.league_id === params.league.league_id && md.code === code
    );

    if (mdIndex === -1) {
      const kickoffTimes = group.map((g) => new Date(g.utcDate).getTime());
      const firstKickoffMs = Math.min(...kickoffTimes);
      const firstKickoffIso = new Date(firstKickoffMs).toISOString();
      const deadlineIso = computeDefaultDeadlineUtc(firstKickoffIso, 90);
      const deadlineMs = new Date(deadlineIso).getTime();
      const activeInGroup = group.filter(
        (g) => mapFootballDataStatus(g.status) !== 'postponed'
      );
      const allAlreadyFinished =
        activeInGroup.length > 0 &&
        activeInGroup.every((g) => mapFootballDataStatus(g.status) === 'finished');

      const newMd: Matchdays = {
        matchday_id: `md_${params.league.league_id}_${code.replace(/\s+/g, '_').toLowerCase()}`,
        league_id: params.league.league_id,
        code,
        matchday_type: 'regular',
        first_kickoff_at: firstKickoffIso,
        deadline_at: deadlineIso,
        status: allAlreadyFinished
          ? 'scored'
          : nowMs < deadlineMs
            ? 'open'
            : 'locked',
        last_synced_at: nowIso,
      };
      nextMatchdays.push(newMd);
      mdIndex = nextMatchdays.length - 1;
      createdMatchdays++;
    } else {
      nextMatchdays[mdIndex] = {
        ...nextMatchdays[mdIndex],
        last_synced_at: nowIso,
      };
    }

    const md = nextMatchdays[mdIndex];

    for (const apiMatch of group) {
      const extMatchId = String(apiMatch.id);
      const homeExtId =
        apiMatch.homeTeam.id !== null ? String(apiMatch.homeTeam.id) : null;
      const awayExtId =
        apiMatch.awayTeam.id !== null ? String(apiMatch.awayTeam.id) : null;

      const homeAliasRes = resolveOrRegisterTeamAlias(
        homeExtId,
        apiMatch.homeTeam.name,
        apiMatch.homeTeam.shortName,
        nextAliases
      );
      nextAliases = homeAliasRes.aliases;

      const awayAliasRes = resolveOrRegisterTeamAlias(
        awayExtId,
        apiMatch.awayTeam.name,
        apiMatch.awayTeam.shortName,
        nextAliases
      );
      nextAliases = awayAliasRes.aliases;

      const mappedState = mapFootballDataStatus(apiMatch.status);
      const kickoffIso = new Date(apiMatch.utcDate).toISOString();
      const homeGoals = apiMatch.score?.fullTime?.home ?? null;
      const awayGoals = apiMatch.score?.fullTime?.away ?? null;

      const existingIdx = nextMatches.findIndex(
        (m) => m.external_match_id === extMatchId
      );

      if (existingIdx >= 0) {
        const existing = nextMatches[existingIdx];
        if (existing.manual_override) {
          skippedManualOverride++;
          continue;
        }
        nextMatches[existingIdx] = {
          ...existing,
          kickoff_at: kickoffIso,
          home_team: apiMatch.homeTeam.name,
          away_team: apiMatch.awayTeam.name,
          home_external_team_id: homeExtId,
          away_external_team_id: awayExtId,
          home_goals: homeGoals,
          away_goals: awayGoals,
          match_state: mappedState,
        };
        updatedMatches++;
      } else {
        nextMatches.push({
          match_id: `m_${extMatchId}`,
          matchday_id: md.matchday_id,
          external_match_id: extMatchId,
          kickoff_at: kickoffIso,
          home_team: apiMatch.homeTeam.name,
          away_team: apiMatch.awayTeam.name,
          home_goals: homeGoals,
          away_goals: awayGoals,
          home_external_team_id: homeExtId,
          away_external_team_id: awayExtId,
          match_state: mappedState,
          manual_override: false,
        });
        createdMatches++;
      }
    }
  }

  return {
    matchdays: nextMatchdays,
    matches: nextMatches,
    teamAliases: nextAliases,
    createdMatchdays,
    createdMatches,
    updatedMatches,
    skippedManualOverride,
  };
}

/**
 * Izoluje odložený zápas z běžného kola do samostatného kola typu `postponed` (US-5),
 * aby neblokoval vyhodnocení řádného kola.
 */
export function isolatePostponedMatch(params: {
  matchId: string;
  matchdays: Matchdays[];
  matches: Matches[];
  newKickoffUtc: string;
}): { matchdays: Matchdays[]; matches: Matches[]; targetMatchdayId: string } {
  const match = params.matches.find((m) => m.match_id === params.matchId);
  if (!match) {
    throw new Error(`Zápas ${params.matchId} nenalezen.`);
  }
  const sourceMd = params.matchdays.find((md) => md.matchday_id === match.matchday_id);
  if (!sourceMd) {
    throw new Error(`Zdrojové kolo ${match.matchday_id} nenalezeno.`);
  }

  const postponedCode = `Dohrávka (${sourceMd.code})`;
  let targetMd = params.matchdays.find(
    (md) => md.league_id === sourceMd.league_id && md.code === postponedCode
  );
  const nextMatchdays = [...params.matchdays];

  if (!targetMd) {
    targetMd = {
      matchday_id: `md_post_${sourceMd.matchday_id}`,
      league_id: sourceMd.league_id,
      code: postponedCode,
      matchday_type: 'postponed',
      first_kickoff_at: new Date(params.newKickoffUtc).toISOString(),
      deadline_at: computeDefaultDeadlineUtc(params.newKickoffUtc, 90),
      status: 'open',
      last_synced_at: new Date().toISOString(),
    };
    nextMatchdays.push(targetMd);
  }

  const nextMatches = params.matches.map((m) =>
    m.match_id === params.matchId
      ? {
          ...m,
          matchday_id: targetMd!.matchday_id,
          kickoff_at: new Date(params.newKickoffUtc).toISOString(),
          match_state: 'scheduled' as const,
        }
      : m
  );

  return {
    matchdays: nextMatchdays,
    matches: nextMatches,
    targetMatchdayId: targetMd.matchday_id,
  };
}

/**
 * Zavolá football-data.org v4 API s povinnou hlavičkou `X-Auth-Token`.
 */
export async function fetchCompetitionMatches(
  externalLeagueId: string,
  apiToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<FootballDataApiMatch[]> {
  const url = `https://api.football-data.org/v4/competitions/${encodeURIComponent(
    externalLeagueId
  )}/matches`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      'X-Auth-Token': apiToken,
    },
  });
  if (!response.ok) {
    throw new Error(`football-data.org API chyba ${response.status}`);
  }
  const data = (await response.json()) as { matches?: FootballDataApiMatch[] };
  return data.matches ?? [];
}
