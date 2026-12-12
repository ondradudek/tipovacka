import { describe, expect, it } from 'vitest';
import {
  calculateMatchPointsBreakdown,
  calculateRoundPoints,
  DEFAULT_SCORING_CONFIG,
  formatPointsBreakdownText,
} from '../scoring';
import type { League_Players, Matches, Predictions, Scoring_Config } from '../../types';

const CONFIG: Scoring_Config = {
  league_id: 'pl_2026',
  ...DEFAULT_SCORING_CONFIG,
};

describe('calculateMatchPointsBreakdown', () => {
  it('udělí 11 bodů za přesné skóre (4 + 1 + 2 + 4)', () => {
    const res = calculateMatchPointsBreakdown(2, 1, 2, 1, CONFIG);
    expect(res).toEqual({
      winDrawPts: 4,
      goalDiffPts: 1,
      goalSumPts: 2,
      exactScorePts: 4,
      totalPts: 11,
      isExact: true,
      isWinnerHit: true,
    });
    expect(formatPointsBreakdownText(res)).toBe('+4 výhra +1 rozdíl +2 součet +4 přesně = 11 b.');
  });

  it('udělí 11 bodů i za přesnou remízu (1:1 na 1:1)', () => {
    const res = calculateMatchPointsBreakdown(1, 1, 1, 1, CONFIG);
    expect(res.totalPts).toBe(11);
    expect(res.goalDiffPts).toBe(1);
    expect(res.isExact).toBe(true);
  });

  it('udělí pouze 4 body za ne-přesnou remízu (tip 1:1 při výsledku 2:2 -> goal_diff_pts = 0)', () => {
    const res = calculateMatchPointsBreakdown(2, 2, 1, 1, CONFIG);
    expect(res).toEqual({
      winDrawPts: 4,
      goalDiffPts: 0,
      goalSumPts: 0,
      exactScorePts: 0,
      totalPts: 4,
      isExact: false,
      isWinnerHit: true,
    });
  });

  it('udělí 6 bodů za vítěze + přesný součet gólů (tip 3:1 na výsledek 4:0)', () => {
    const res = calculateMatchPointsBreakdown(4, 0, 3, 1, CONFIG);
    expect(res.winDrawPts).toBe(4);
    expect(res.goalDiffPts).toBe(0);
    expect(res.goalSumPts).toBe(2);
    expect(res.exactScorePts).toBe(0);
    expect(res.totalPts).toBe(6);
  });

  it('udělí 5 bodů za vítěze + brankový rozdíl (tip 3:1 na výsledek 2:0)', () => {
    const res = calculateMatchPointsBreakdown(2, 0, 3, 1, CONFIG);
    expect(res.winDrawPts).toBe(4);
    expect(res.goalDiffPts).toBe(1);
    expect(res.goalSumPts).toBe(0);
    expect(res.totalPts).toBe(5);
  });

  it('udělí 2 body za samotný součet gólů při chybném vítězi (tip 1:1 na výsledek 2:0)', () => {
    const res = calculateMatchPointsBreakdown(2, 0, 1, 1, CONFIG);
    expect(res.winDrawPts).toBe(0);
    expect(res.goalDiffPts).toBe(0);
    expect(res.goalSumPts).toBe(2);
    expect(res.totalPts).toBe(2);
  });

  it('udělí 0 bodů při úplné neshodě', () => {
    const res = calculateMatchPointsBreakdown(2, 0, 0, 1, CONFIG);
    expect(res.totalPts).toBe(0);
  });
});

describe('calculateRoundPoints', () => {
  const players: League_Players[] = [
    { league_id: 'pl_2026', player_id: 'p1', joined_at: '2026-08-01T00:00:00Z' },
    { league_id: 'pl_2026', player_id: 'p2', joined_at: '2026-08-01T00:00:00Z' },
    { league_id: 'pl_2026', player_id: 'p3', joined_at: '2026-08-01T00:00:00Z' },
  ];

  const matches: Matches[] = [
    {
      match_id: 'm1',
      matchday_id: 'md1',
      external_match_id: null,
      kickoff_at: '2026-10-01T14:00:00Z',
      home_team: 'Arsenal',
      away_team: 'Chelsea',
      home_goals: 2,
      away_goals: 1,
      home_external_team_id: '57',
      away_external_team_id: '61',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm2',
      matchday_id: 'md1',
      external_match_id: null,
      kickoff_at: '2026-10-01T16:30:00Z',
      home_team: 'Liverpool',
      away_team: 'Man City',
      home_goals: 1,
      away_goals: 0,
      home_external_team_id: '64',
      away_external_team_id: '65',
      match_state: 'live',
      manual_override: false,
    },
    {
      match_id: 'm3',
      matchday_id: 'md1',
      external_match_id: null,
      kickoff_at: '2026-10-01T19:00:00Z',
      home_team: 'Newcastle',
      away_team: 'Wolves',
      home_goals: 3,
      away_goals: 3,
      home_external_team_id: '67',
      away_external_team_id: '76',
      match_state: 'postponed',
      manual_override: false,
    },
  ];

  const predictions: Predictions[] = [
    // p1 a p2 mají shodný výsledek na m1 (oba 2:1 -> 11 b.) => sdílené 1. místo (+15 pro každého)
    { prediction_id: 'pr1', match_id: 'm1', player_id: 'p1', pred_home_goals: 2, pred_away_goals: 1, updated_at: '2026-10-01T10:00:00Z' },
    { prediction_id: 'pr2', match_id: 'm2', player_id: 'p1', pred_home_goals: 1, pred_away_goals: 0, updated_at: '2026-10-01T10:00:00Z' },
    { prediction_id: 'pr3', match_id: 'm1', player_id: 'p2', pred_home_goals: 2, pred_away_goals: 1, updated_at: '2026-10-01T10:00:00Z' },
    // p3 netipoval ani jeden zápas -> penalizace -5 a vklad 0 Kč
  ];

  it('ignoruje zápasy ve stavu live a postponed při finálním vyhodnocení a udělí sdílený bonus +15 i penále -5', () => {
    const result = calculateRoundPoints(matches, predictions, CONFIG, players, false);

    const p1 = result.find((r) => r.player_id === 'p1')!;
    const p2 = result.find((r) => r.player_id === 'p2')!;
    const p3 = result.find((r) => r.player_id === 'p3')!;

    expect(p1.match_points).toBe(11);
    expect(p1.round_bonus).toBe(15);
    expect(p1.is_round_winner).toBe(true);
    expect(p1.total_round_points).toBe(26);
    expect(p1.stake_czk).toBe(50);

    expect(p2.match_points).toBe(11);
    expect(p2.round_bonus).toBe(15);
    expect(p2.is_round_winner).toBe(true);
    expect(p2.total_round_points).toBe(26);
    expect(p2.stake_czk).toBe(50);

    expect(p3.match_points).toBe(0);
    expect(p3.missed_penalty).toBe(-5);
    expect(p3.round_bonus).toBe(0);
    expect(p3.total_round_points).toBe(-5);
    expect(p3.stake_czk).toBe(0);
    expect(p3.is_round_winner).toBe(false);
  });

  it('při includeLivePreview=true započítá i LIVE zápas pro orientační náhled, ale stále ignoruje postponed', () => {
    const preview = calculateRoundPoints(matches, predictions, CONFIG, players, true);

    const p1 = preview.find((r) => r.player_id === 'p1')!;
    const p2 = preview.find((r) => r.player_id === 'p2')!;

    expect(p1.match_points).toBe(22); // 11 (finished m1) + 11 (live m2)
    expect(p1.is_round_winner).toBe(true);
    expect(p2.match_points).toBe(11);
    expect(p2.is_round_winner).toBe(false);
  });
});
