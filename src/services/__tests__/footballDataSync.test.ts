import { describe, expect, it, vi } from 'vitest';
import {
  computeDefaultDeadlineUtc,
  fetchCompetitionMatches,
  isolatePostponedMatch,
  mapFootballDataStatus,
  syncFootballDataMatches,
  type FootballDataApiMatch,
} from '../footballDataSync';
import type { Leagues, Matchdays, Matches, Team_Aliases } from '../../types';

describe('footballDataSync', () => {
  it('správně mapuje stavy z football-data.org v4 API', () => {
    expect(mapFootballDataStatus('SCHEDULED')).toBe('scheduled');
    expect(mapFootballDataStatus('TIMED')).toBe('scheduled');
    expect(mapFootballDataStatus('IN_PLAY')).toBe('live');
    expect(mapFootballDataStatus('LIVE')).toBe('live');
    expect(mapFootballDataStatus('PAUSED')).toBe('live');
    expect(mapFootballDataStatus('FINISHED')).toBe('finished');
    expect(mapFootballDataStatus('POSTPONED')).toBe('postponed');
  });

  it('vypočítá výchozí uzávěrku přesně 90 minut před prvním výkopem v UTC', () => {
    expect(computeDefaultDeadlineUtc('2026-12-20T15:00:00.000Z', 90)).toBe(
      '2026-12-20T13:30:00.000Z'
    );
  });

  it('založí nová kola s deadline_at -90 min, aktualizuje Team_Aliases a striktně chrání manual_override = true', () => {
    const league: Leagues = {
      league_id: 'pl_2026',
      name: 'Premier League',
      season: '2026/27',
      external_league_id: 'PL',
      status: 'active',
    };

    const existingMatchdays: Matchdays[] = [];
    const existingMatches: Matches[] = [
      {
        match_id: 'm_9001',
        matchday_id: 'md_pl_2026_kolo_17',
        external_match_id: '9001',
        kickoff_at: '2026-12-26T15:00:00.000Z',
        home_team: 'Arsenal FC',
        away_team: 'Chelsea FC',
        home_goals: 3,
        away_goals: 2,
        home_external_team_id: '57',
        away_external_team_id: '61',
        match_state: 'finished',
        manual_override: true, // Chráněno proti přepisu z API!
      },
    ];

    const aliases: Team_Aliases[] = [
      { external_team_id: '57', api_name: 'Arsenal FC', display_name: 'Arsenal' },
    ];

    const apiMatches: FootballDataApiMatch[] = [
      {
        id: 9001,
        utcDate: '2026-12-26T15:00:00Z',
        status: 'FINISHED',
        matchday: 17,
        homeTeam: { id: 57, name: 'Arsenal FC', shortName: 'Arsenal' },
        awayTeam: { id: 61, name: 'Chelsea FC', shortName: 'Chelsea' },
        score: { fullTime: { home: 1, away: 1 } }, // API hlásí 1:1, ale manuální přepis je 3:2
      },
      {
        id: 9002,
        utcDate: '2026-12-26T17:30:00Z',
        status: 'IN_PLAY',
        matchday: 17,
        homeTeam: { id: 64, name: 'Liverpool FC', shortName: 'Liverpool' },
        awayTeam: { id: 65, name: 'Manchester City FC', shortName: 'Man City' },
        score: { fullTime: { home: 2, away: 1 } },
      },
    ];

    const res = syncFootballDataMatches({
      league,
      apiMatches,
      existingMatchdays,
      existingMatches,
      teamAliases: aliases,
      nowUtc: '2026-12-26T10:00:00.000Z',
    });

    expect(res.createdMatchdays).toBe(1);
    expect(res.createdMatches).toBe(1);
    expect(res.skippedManualOverride).toBe(1);

    const md = res.matchdays[0];
    expect(md.code).toBe('Kolo 17');
    expect(md.first_kickoff_at).toBe('2026-12-26T15:00:00.000Z');
    expect(md.deadline_at).toBe('2026-12-26T13:30:00.000Z');
    expect(md.status).toBe('open');

    // Chráněný zápas zůstal 3:2
    const protectedMatch = res.matches.find((m) => m.external_match_id === '9001')!;
    expect(protectedMatch.home_goals).toBe(3);
    expect(protectedMatch.away_goals).toBe(2);
    expect(protectedMatch.manual_override).toBe(true);

    // Nový zápas byl vytvořen včetně external_team_id a LIVE stavu
    const newMatch = res.matches.find((m) => m.external_match_id === '9002')!;
    expect(newMatch.match_state).toBe('live');
    expect(newMatch.home_external_team_id).toBe('64');
    expect(newMatch.away_external_team_id).toBe('65');
    expect(res.teamAliases.some((a) => a.external_team_id === '65')).toBe(true);
  });

  it('izoluje odložený zápas do kola typu postponed', () => {
    const matchdays: Matchdays[] = [
      {
        matchday_id: 'md1',
        league_id: 'pl_2026',
        code: 'Kolo 15',
        matchday_type: 'regular',
        first_kickoff_at: '2026-12-01T15:00:00.000Z',
        deadline_at: '2026-12-01T13:30:00.000Z',
        status: 'locked',
        last_synced_at: null,
      },
    ];
    const matches: Matches[] = [
      {
        match_id: 'm_post',
        matchday_id: 'md1',
        external_match_id: '123',
        kickoff_at: '2026-12-01T15:00:00.000Z',
        home_team: 'Brighton',
        away_team: 'Wolves',
        home_goals: null,
        away_goals: null,
        home_external_team_id: '397',
        away_external_team_id: '76',
        match_state: 'postponed',
        manual_override: false,
      },
    ];

    const isolated = isolatePostponedMatch({
      matchId: 'm_post',
      matchdays,
      matches,
      newKickoffUtc: '2026-12-18T19:45:00.000Z',
    });

    const postMd = isolated.matchdays.find((d) => d.matchday_id === isolated.targetMatchdayId)!;
    expect(postMd.matchday_type).toBe('postponed');
    expect(postMd.deadline_at).toBe('2026-12-18T18:15:00.000Z');
    expect(isolated.matches[0].matchday_id).toBe(postMd.matchday_id);
    expect(isolated.matches[0].match_state).toBe('scheduled');
  });

  it('odesílá požadavky na football-data.org s hlavičkou X-Auth-Token', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ matches: [] }),
    })) as unknown as typeof fetch;

    await fetchCompetitionMatches('PL', 'secret-api-key', mockFetch);

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.football-data.org/v4/competitions/PL/matches',
      expect.objectContaining({
        method: 'GET',
        headers: { 'X-Auth-Token': 'secret-api-key' },
      })
    );
  });
});
