import { describe, expect, it } from 'vitest';
import {
  getNextUpcomingHiddenMatchday,
  getVisibilityUnlockDateIso,
  getVisibleMatchdays,
  isMatchdayVisibleToPlayer,
  pickDefaultBettingMatchdayId,
  pickDefaultMatchesMatchdayId,
} from '../visibility';
import type { Matchdays, Matches } from '../../types';

describe('visibility (postupné odkrývání kol 7 dní před výkopem)', () => {
  const nowMs = new Date('2026-12-12T12:00:00.000Z').getTime();

  const matchdays: Matchdays[] = [
    {
      matchday_id: 'md_past',
      league_id: 'pl_2026',
      code: 'Kolo 15',
      matchday_type: 'regular',
      first_kickoff_at: '2026-12-05T15:00:00.000Z',
      deadline_at: '2026-12-05T13:30:00.000Z',
      status: 'scored',
      last_synced_at: null,
    },
    {
      matchday_id: 'md_soon',
      league_id: 'pl_2026',
      code: 'Kolo 16',
      matchday_type: 'regular',
      first_kickoff_at: '2026-12-15T19:00:00.000Z', // za 3 dny -> viditelné
      deadline_at: '2026-12-15T17:30:00.000Z',
      status: 'open',
      last_synced_at: null,
    },
    {
      matchday_id: 'md_far_1',
      league_id: 'pl_2026',
      code: 'Kolo 17',
      matchday_type: 'regular',
      first_kickoff_at: '2026-12-22T15:00:00.000Z', // za 10 dnů -> skryté
      deadline_at: '2026-12-22T13:30:00.000Z',
      status: 'open',
      last_synced_at: null,
    },
    {
      matchday_id: 'md_far_2',
      league_id: 'pl_2026',
      code: 'Kolo 18',
      matchday_type: 'regular',
      first_kickoff_at: '2026-12-29T15:00:00.000Z', // za 17 dnů -> skryté
      deadline_at: '2026-12-29T13:30:00.000Z',
      status: 'open',
      last_synced_at: null,
    },
  ];

  it('skryje budoucí otevřená kola s výkopem dále než 7 dní, ale ponechá dohraná/aktuální kola', () => {
    expect(isMatchdayVisibleToPlayer(matchdays[0], nowMs, 7)).toBe(true);
    expect(isMatchdayVisibleToPlayer(matchdays[1], nowMs, 7)).toBe(true);
    expect(isMatchdayVisibleToPlayer(matchdays[2], nowMs, 7)).toBe(false);
    expect(isMatchdayVisibleToPlayer(matchdays[3], nowMs, 7)).toBe(false);

    const visible = getVisibleMatchdays(matchdays, 'pl_2026', nowMs, 7);
    expect(visible.map((m) => m.code)).toEqual(['Kolo 15', 'Kolo 16']);
  });

  it('identifikuje nejbližší skryté budoucí kolo a spočítá datum jeho odkrytí', () => {
    const nextHidden = getNextUpcomingHiddenMatchday(matchdays, 'pl_2026', nowMs, 7);
    expect(nextHidden?.code).toBe('Kolo 17');
    expect(getVisibilityUnlockDateIso(nextHidden!.first_kickoff_at, 7)).toBe(
      '2026-12-15T15:00:00.000Z'
    );
  });

  it('vybere hráčům jako první aktivní kolo (ne staré locked kolo s dohrávkou)', () => {
    const staleLocked: Matchdays = {
      matchday_id: 'md_old_locked',
      league_id: 'pl_2026',
      code: 'Kolo 8',
      matchday_type: 'regular',
      first_kickoff_at: '2026-10-10T14:00:00.000Z',
      deadline_at: '2026-10-10T12:30:00.000Z',
      status: 'locked',
      last_synced_at: null,
    };
    const matches: Matches[] = [
      {
        match_id: 'm_old_resched',
        matchday_id: 'md_old_locked',
        external_match_id: null,
        kickoff_at: '2027-01-15T19:45:00.000Z',
        home_team: 'Arsenal',
        away_team: 'Wolves',
        home_goals: null,
        away_goals: null,
        home_external_team_id: '57',
        away_external_team_id: '76',
        match_state: 'scheduled',
        manual_override: false,
      },
    ];

    const list = [staleLocked, ...matchdays.slice(0, 2)];
    expect(pickDefaultBettingMatchdayId(list, matches, nowMs)).toBe('md_soon');
    expect(pickDefaultMatchesMatchdayId(list, matches, nowMs)).toBe('md_soon');
  });
});
