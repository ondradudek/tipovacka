import type { TipovackaDatabase, InvitePreviewOutcome, Players, Sessions } from '../types';
import { calculateRoundPoints } from './scoring';
import { sha256HexSync } from './crypto';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function offsetIso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

/**
 * Ukázkové pozvánkové tokeny a jejich SHA-256 otisky pro testování všech stavů (?invite=TOKEN).
 * V databázi (Invites) se ukládá výhradně token_hash, nikdy surový token.
 */
export const MOCK_DEMO_INVITE_TOKENS: Record<string, string> = {
  'demo-valid-token': sha256HexSync('demo-valid-token'),
  'demo-used-token': sha256HexSync('demo-used-token'),
  'demo-expired-token': sha256HexSync('demo-expired-token'),
  'demo-revoked-token': sha256HexSync('demo-revoked-token'),
};

export const MOCK_PLAYER_SESSION_TOKENS: Record<string, string> = {
  usr_admin01: 'mock-session-admin01',
  usr_pavel02: 'mock-session-pavel02',
  usr_kuba03: 'mock-session-kuba03',
  usr_misa04: 'mock-session-misa04',
  usr_tomas05: 'mock-session-tomas05',
};

export function createInitialMockDatabase(): TipovackaDatabase {
  const players: TipovackaDatabase['Players'] = [
    {
      player_id: 'usr_admin01',
      display_name: 'Ondra (Admin)',
      role: 'admin',
      is_active: true,
      created_at: offsetIso(-120 * DAY),
    },
    {
      player_id: 'usr_pavel02',
      display_name: 'Pavel Novák',
      role: 'player',
      is_active: true,
      created_at: offsetIso(-118 * DAY),
    },
    {
      player_id: 'usr_kuba03',
      display_name: 'Jakub Dvořák',
      role: 'player',
      is_active: true,
      created_at: offsetIso(-115 * DAY),
    },
    {
      player_id: 'usr_misa04',
      display_name: 'Míša Králová',
      role: 'player',
      is_active: true,
      created_at: offsetIso(-110 * DAY),
    },
    {
      player_id: 'usr_tomas05',
      display_name: 'Tomáš Svoboda',
      role: 'player',
      is_active: true,
      created_at: offsetIso(-90 * DAY),
    },
    {
      player_id: 'usr_lukas06',
      display_name: 'Lukáš Černý',
      role: 'player',
      is_active: false,
      created_at: offsetIso(-2 * DAY),
    },
  ];

  const invites: TipovackaDatabase['Invites'] = [
    {
      invite_id: 'inv_001',
      player_id: 'usr_lukas06',
      token_hash: MOCK_DEMO_INVITE_TOKENS['demo-valid-token'],
      expires_at: offsetIso(7 * DAY),
      used_at: null,
      status: 'pending',
    },
    {
      invite_id: 'inv_002',
      player_id: 'usr_pavel02',
      token_hash: MOCK_DEMO_INVITE_TOKENS['demo-used-token'],
      expires_at: offsetIso(-80 * DAY),
      used_at: offsetIso(-118 * DAY),
      status: 'used',
    },
    {
      invite_id: 'inv_003',
      player_id: 'usr_tomas05',
      token_hash: MOCK_DEMO_INVITE_TOKENS['demo-expired-token'],
      expires_at: offsetIso(-3 * DAY),
      used_at: null,
      status: 'expired',
    },
    {
      invite_id: 'inv_004',
      player_id: 'usr_kuba03',
      token_hash: MOCK_DEMO_INVITE_TOKENS['demo-revoked-token'],
      expires_at: offsetIso(5 * DAY),
      used_at: null,
      status: 'revoked',
    },
  ];

  const leagues: TipovackaDatabase['Leagues'] = [
    {
      league_id: 'pl_2026',
      name: 'Premier League',
      season: '2026/27',
      external_league_id: 'PL',
      status: 'active',
    },
    {
      league_id: 'cl_2026',
      name: 'Liga mistrů UEFA',
      season: '2026/27',
      external_league_id: 'CL',
      status: 'active',
    },
    {
      league_id: 'cz_2026',
      name: 'Chance Liga',
      season: '2026/27',
      external_league_id: null,
      status: 'active',
    },
  ];

  const leaguePlayers: TipovackaDatabase['League_Players'] = [
    // Premier League
    { league_id: 'pl_2026', player_id: 'usr_admin01', joined_at: offsetIso(-120 * DAY) },
    { league_id: 'pl_2026', player_id: 'usr_pavel02', joined_at: offsetIso(-118 * DAY) },
    { league_id: 'pl_2026', player_id: 'usr_kuba03', joined_at: offsetIso(-115 * DAY) },
    { league_id: 'pl_2026', player_id: 'usr_misa04', joined_at: offsetIso(-110 * DAY) },
    { league_id: 'pl_2026', player_id: 'usr_tomas05', joined_at: offsetIso(-90 * DAY) },
    // Liga mistrů
    { league_id: 'cl_2026', player_id: 'usr_admin01', joined_at: offsetIso(-95 * DAY) },
    { league_id: 'cl_2026', player_id: 'usr_pavel02', joined_at: offsetIso(-95 * DAY) },
    { league_id: 'cl_2026', player_id: 'usr_kuba03', joined_at: offsetIso(-94 * DAY) },
    { league_id: 'cl_2026', player_id: 'usr_misa04', joined_at: offsetIso(-94 * DAY) },
    // Chance Liga
    { league_id: 'cz_2026', player_id: 'usr_admin01', joined_at: offsetIso(-100 * DAY) },
    { league_id: 'cz_2026', player_id: 'usr_pavel02', joined_at: offsetIso(-100 * DAY) },
    { league_id: 'cz_2026', player_id: 'usr_misa04', joined_at: offsetIso(-99 * DAY) },
    { league_id: 'cz_2026', player_id: 'usr_tomas05', joined_at: offsetIso(-85 * DAY) },
  ];

  const scoringConfig: TipovackaDatabase['Scoring_Config'] = [
    {
      league_id: 'pl_2026',
      win_draw_pts: 4,
      goal_diff_pts: 1,
      goal_sum_pts: 2,
      exact_score_pts: 4,
      round_winner_bonus_pts: 15,
      missed_round_penalty_pts: -5,
      round_stake_czk: 50,
    },
    {
      league_id: 'cl_2026',
      win_draw_pts: 4,
      goal_diff_pts: 1,
      goal_sum_pts: 2,
      exact_score_pts: 4,
      round_winner_bonus_pts: 15,
      missed_round_penalty_pts: -5,
      round_stake_czk: 100,
    },
    {
      league_id: 'cz_2026',
      win_draw_pts: 4,
      goal_diff_pts: 1,
      goal_sum_pts: 2,
      exact_score_pts: 4,
      round_winner_bonus_pts: 15,
      missed_round_penalty_pts: -5,
      round_stake_czk: 50,
    },
  ];

  const teamAliases: TipovackaDatabase['Team_Aliases'] = [
    { external_team_id: '65', api_name: 'Manchester City FC', display_name: 'Man City' },
    { external_team_id: '57', api_name: 'Arsenal FC', display_name: 'Arsenal' },
    { external_team_id: '64', api_name: 'Liverpool FC', display_name: 'Liverpool' },
    { external_team_id: '61', api_name: 'Chelsea FC', display_name: 'Chelsea' },
    { external_team_id: '73', api_name: 'Tottenham Hotspur FC', display_name: 'Tottenham' },
    { external_team_id: '66', api_name: 'Manchester United FC', display_name: 'Man Utd' },
    { external_team_id: '67', api_name: 'Newcastle United FC', display_name: 'Newcastle' },
    { external_team_id: '58', api_name: 'Aston Villa FC', display_name: 'Aston Villa' },
    { external_team_id: '397', api_name: 'Brighton & Hove Albion FC', display_name: 'Brighton' },
    { external_team_id: '76', api_name: 'Wolverhampton Wanderers FC', display_name: 'Wolves' },
    { external_team_id: '86', api_name: 'Real Madrid CF', display_name: 'Real Madrid' },
    { external_team_id: '81', api_name: 'FC Barcelona', display_name: 'Barcelona' },
    { external_team_id: '5', api_name: 'FC Bayern München', display_name: 'Bayern' },
    { external_team_id: '524', api_name: 'Paris Saint-Germain FC', display_name: 'PSG' },
    { external_team_id: '108', api_name: 'FC Internazionale Milano', display_name: 'Inter' },
    { external_team_id: '4', api_name: 'Borussia Dortmund', display_name: 'Dortmund' },
    { external_team_id: 'cz_spa', api_name: 'AC Sparta Praha', display_name: 'Sparta' },
    { external_team_id: 'cz_sla', api_name: 'SK Slavia Praha', display_name: 'Slavia' },
    { external_team_id: 'cz_plz', api_name: 'FC Viktoria Plzeň', display_name: 'Plzeň' },
    { external_team_id: 'cz_ban', api_name: 'FC Baník Ostrava', display_name: 'Baník' },
    { external_team_id: 'cz_olo', api_name: 'SK Sigma Olomouc', display_name: 'Olomouc' },
    { external_team_id: 'cz_lib', api_name: 'FC Slovan Liberec', display_name: 'Liberec' },
  ];

  const matchdays: TipovackaDatabase['Matchdays'] = [
    // Premier League - Otevřené kolo (42 min do uzávěrky -> ukazuje varování pod 1 hodinu)
    {
      matchday_id: 'md_pl_16',
      league_id: 'pl_2026',
      code: 'Kolo 16',
      matchday_type: 'regular',
      first_kickoff_at: offsetIso(42 * MINUTE + 90 * MINUTE),
      deadline_at: offsetIso(42 * MINUTE),
      status: 'open',
      last_synced_at: offsetIso(-12 * MINUTE),
    },
    // Premier League - Dohrávka (postponed)
    {
      matchday_id: 'md_pl_post_1',
      league_id: 'pl_2026',
      code: 'Dohrávka 15',
      matchday_type: 'postponed',
      first_kickoff_at: offsetIso(28 * HOUR + 90 * MINUTE),
      deadline_at: offsetIso(28 * HOUR),
      status: 'open',
      last_synced_at: offsetIso(-30 * MINUTE),
    },
    // Premier League - Uzamčené běžící kolo (obsahuje LIVE + FINISHED zápasy)
    {
      matchday_id: 'md_pl_15',
      league_id: 'pl_2026',
      code: 'Kolo 15',
      matchday_type: 'regular',
      first_kickoff_at: offsetIso(-5 * HOUR),
      deadline_at: offsetIso(-6.5 * HOUR),
      status: 'locked',
      last_synced_at: offsetIso(-1 * MINUTE),
    },
    // Premier League - Vyhodnocené kolo 14
    {
      matchday_id: 'md_pl_14',
      league_id: 'pl_2026',
      code: 'Kolo 14',
      matchday_type: 'regular',
      first_kickoff_at: offsetIso(-7 * DAY),
      deadline_at: offsetIso(-7 * DAY - 90 * MINUTE),
      status: 'scored',
      last_synced_at: offsetIso(-6 * DAY),
    },
    // Liga mistrů - Speciální kolo (open)
    {
      matchday_id: 'md_cl_qf',
      league_id: 'cl_2026',
      code: 'Čtvrtfinále',
      matchday_type: 'special',
      first_kickoff_at: offsetIso(3 * DAY + 90 * MINUTE),
      deadline_at: offsetIso(3 * DAY),
      status: 'open',
      last_synced_at: offsetIso(-2 * HOUR),
    },
    // Liga mistrů - Vyhodnocené kolo (special scored)
    {
      matchday_id: 'md_cl_r16',
      league_id: 'cl_2026',
      code: 'Osmifinále',
      matchday_type: 'special',
      first_kickoff_at: offsetIso(-10 * DAY),
      deadline_at: offsetIso(-10 * DAY - 90 * MINUTE),
      status: 'scored',
      last_synced_at: offsetIso(-8 * DAY),
    },
    // Chance Liga - Otevřené kolo
    {
      matchday_id: 'md_cz_18',
      league_id: 'cz_2026',
      code: 'Kolo 18',
      matchday_type: 'regular',
      first_kickoff_at: offsetIso(16 * HOUR + 90 * MINUTE),
      deadline_at: offsetIso(16 * HOUR),
      status: 'open',
      last_synced_at: offsetIso(-1 * HOUR),
    },
    // Chance Liga - Vyhodnocené kolo
    {
      matchday_id: 'md_cz_17',
      league_id: 'cz_2026',
      code: 'Kolo 17',
      matchday_type: 'regular',
      first_kickoff_at: offsetIso(-6 * DAY),
      deadline_at: offsetIso(-6 * DAY - 90 * MINUTE),
      status: 'scored',
      last_synced_at: offsetIso(-5 * DAY),
    },
  ];

  const matches: TipovackaDatabase['Matches'] = [
    // --- PL Kolo 16 (OPEN) ---
    {
      match_id: 'm_pl16_1',
      matchday_id: 'md_pl_16',
      external_match_id: '497510',
      kickoff_at: offsetIso(2 * HOUR + 12 * MINUTE),
      home_team: 'Arsenal FC',
      away_team: 'Manchester City FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '57',
      away_external_team_id: '65',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_pl16_2',
      matchday_id: 'md_pl_16',
      external_match_id: '497511',
      kickoff_at: offsetIso(4 * HOUR + 30 * MINUTE),
      home_team: 'Liverpool FC',
      away_team: 'Chelsea FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '64',
      away_external_team_id: '61',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_pl16_3',
      matchday_id: 'md_pl_16',
      external_match_id: '497512',
      kickoff_at: offsetIso(22 * HOUR),
      home_team: 'Tottenham Hotspur FC',
      away_team: 'Manchester United FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '73',
      away_external_team_id: '66',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_pl16_4',
      matchday_id: 'md_pl_16',
      external_match_id: '497513',
      kickoff_at: offsetIso(25 * HOUR),
      home_team: 'Newcastle United FC',
      away_team: 'Aston Villa FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '67',
      away_external_team_id: '58',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_pl16_5',
      matchday_id: 'md_pl_16',
      external_match_id: '497514',
      kickoff_at: offsetIso(27 * HOUR),
      home_team: 'Brighton & Hove Albion FC',
      away_team: 'Wolverhampton Wanderers FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '397',
      away_external_team_id: '76',
      match_state: 'scheduled',
      manual_override: false,
    },

    // --- PL Dohrávka 15 (POSTPONED round, OPEN) ---
    {
      match_id: 'm_plpost_1',
      matchday_id: 'md_pl_post_1',
      external_match_id: '497499',
      kickoff_at: offsetIso(29 * HOUR + 30 * MINUTE),
      home_team: 'Manchester City FC',
      away_team: 'Brighton & Hove Albion FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '65',
      away_external_team_id: '397',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_plpost_2',
      matchday_id: 'md_pl_post_1',
      external_match_id: '497500',
      kickoff_at: offsetIso(31 * HOUR),
      home_team: 'Wolverhampton Wanderers FC',
      away_team: 'Newcastle United FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '76',
      away_external_team_id: '67',
      match_state: 'scheduled',
      manual_override: false,
    },

    // --- PL Kolo 15 (LOCKED - probíhající kolo s LIVE a FINISHED) ---
    {
      match_id: 'm_pl15_1',
      matchday_id: 'md_pl_15',
      external_match_id: '497491',
      kickoff_at: offsetIso(-5 * HOUR),
      home_team: 'Chelsea FC',
      away_team: 'Arsenal FC',
      home_goals: 1,
      away_goals: 2,
      home_external_team_id: '61',
      away_external_team_id: '57',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_pl15_2',
      matchday_id: 'md_pl_15',
      external_match_id: '497492',
      kickoff_at: offsetIso(-3 * HOUR),
      home_team: 'Aston Villa FC',
      away_team: 'Liverpool FC',
      home_goals: 2,
      away_goals: 2,
      home_external_team_id: '58',
      away_external_team_id: '64',
      match_state: 'finished',
      manual_override: true,
    },
    {
      match_id: 'm_pl15_3',
      matchday_id: 'md_pl_15',
      external_match_id: '497493',
      kickoff_at: offsetIso(-58 * MINUTE),
      home_team: 'Manchester United FC',
      away_team: 'Manchester City FC',
      home_goals: 2,
      away_goals: 1,
      home_external_team_id: '66',
      away_external_team_id: '65',
      match_state: 'live',
      manual_override: false,
    },
    {
      match_id: 'm_pl15_4',
      matchday_id: 'md_pl_15',
      external_match_id: '497494',
      kickoff_at: offsetIso(-34 * MINUTE),
      home_team: 'Newcastle United FC',
      away_team: 'Tottenham Hotspur FC',
      home_goals: 1,
      away_goals: 1,
      home_external_team_id: '67',
      away_external_team_id: '73',
      match_state: 'live',
      manual_override: false,
    },
    {
      match_id: 'm_pl15_5',
      matchday_id: 'md_pl_15',
      external_match_id: '497495',
      kickoff_at: offsetIso(12 * HOUR),
      home_team: 'Brighton & Hove Albion FC',
      away_team: 'Wolverhampton Wanderers FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '397',
      away_external_team_id: '76',
      match_state: 'postponed',
      manual_override: false,
    },

    // --- PL Kolo 14 (SCORED) ---
    {
      match_id: 'm_pl14_1',
      matchday_id: 'md_pl_14',
      external_match_id: '497481',
      kickoff_at: offsetIso(-7 * DAY),
      home_team: 'Liverpool FC',
      away_team: 'Manchester City FC',
      home_goals: 2,
      away_goals: 0,
      home_external_team_id: '64',
      away_external_team_id: '65',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_pl14_2',
      matchday_id: 'md_pl_14',
      external_match_id: '497482',
      kickoff_at: offsetIso(-7 * DAY + 2 * HOUR),
      home_team: 'Arsenal FC',
      away_team: 'Tottenham Hotspur FC',
      home_goals: 3,
      away_goals: 1,
      home_external_team_id: '57',
      away_external_team_id: '73',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_pl14_3',
      matchday_id: 'md_pl_14',
      external_match_id: '497483',
      kickoff_at: offsetIso(-6 * DAY),
      home_team: 'Chelsea FC',
      away_team: 'Newcastle United FC',
      home_goals: 2,
      away_goals: 2,
      home_external_team_id: '61',
      away_external_team_id: '67',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_pl14_4',
      matchday_id: 'md_pl_14',
      external_match_id: '497484',
      kickoff_at: offsetIso(-6 * DAY + 3 * HOUR),
      home_team: 'Aston Villa FC',
      away_team: 'Manchester United FC',
      home_goals: 1,
      away_goals: 0,
      home_external_team_id: '58',
      away_external_team_id: '66',
      match_state: 'finished',
      manual_override: false,
    },

    // --- Liga mistrů Čtvrtfinále (SPECIAL, OPEN) ---
    {
      match_id: 'm_cl_qf_1',
      matchday_id: 'md_cl_qf',
      external_match_id: '501101',
      kickoff_at: offsetIso(3 * DAY + 90 * MINUTE),
      home_team: 'Real Madrid CF',
      away_team: 'Arsenal FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '86',
      away_external_team_id: '57',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_cl_qf_2',
      matchday_id: 'md_cl_qf',
      external_match_id: '501102',
      kickoff_at: offsetIso(3 * DAY + 90 * MINUTE),
      home_team: 'FC Bayern München',
      away_team: 'FC Internazionale Milano',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '5',
      away_external_team_id: '108',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_cl_qf_3',
      matchday_id: 'md_cl_qf',
      external_match_id: '501103',
      kickoff_at: offsetIso(4 * DAY + 90 * MINUTE),
      home_team: 'FC Barcelona',
      away_team: 'Borussia Dortmund',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '81',
      away_external_team_id: '4',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_cl_qf_4',
      matchday_id: 'md_cl_qf',
      external_match_id: '501104',
      kickoff_at: offsetIso(4 * DAY + 90 * MINUTE),
      home_team: 'Paris Saint-Germain FC',
      away_team: 'Liverpool FC',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '524',
      away_external_team_id: '64',
      match_state: 'scheduled',
      manual_override: false,
    },

    // --- Liga mistrů Osmifinále (SPECIAL, SCORED) ---
    {
      match_id: 'm_cl_r16_1',
      matchday_id: 'md_cl_r16',
      external_match_id: '501081',
      kickoff_at: offsetIso(-10 * DAY),
      home_team: 'Real Madrid CF',
      away_team: 'FC Bayern München',
      home_goals: 2,
      away_goals: 1,
      home_external_team_id: '86',
      away_external_team_id: '5',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_cl_r16_2',
      matchday_id: 'md_cl_r16',
      external_match_id: '501082',
      kickoff_at: offsetIso(-9 * DAY),
      home_team: 'FC Barcelona',
      away_team: 'Paris Saint-Germain FC',
      home_goals: 3,
      away_goals: 0,
      home_external_team_id: '81',
      away_external_team_id: '524',
      match_state: 'finished',
      manual_override: false,
    },

    // --- Chance Liga Kolo 18 (OPEN) ---
    {
      match_id: 'm_cz18_1',
      matchday_id: 'md_cz_18',
      external_match_id: null,
      kickoff_at: offsetIso(17 * HOUR + 30 * MINUTE),
      home_team: 'AC Sparta Praha',
      away_team: 'SK Slavia Praha',
      home_goals: null,
      away_goals: null,
      home_external_team_id: 'cz_spa',
      away_external_team_id: 'cz_sla',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_cz18_2',
      matchday_id: 'md_cz_18',
      external_match_id: null,
      kickoff_at: offsetIso(20 * HOUR),
      home_team: 'FC Viktoria Plzeň',
      away_team: 'FC Baník Ostrava',
      home_goals: null,
      away_goals: null,
      home_external_team_id: 'cz_plz',
      away_external_team_id: 'cz_ban',
      match_state: 'scheduled',
      manual_override: false,
    },
    {
      match_id: 'm_cz18_3',
      matchday_id: 'md_cz_18',
      external_match_id: null,
      kickoff_at: offsetIso(24 * HOUR),
      home_team: 'SK Sigma Olomouc',
      away_team: 'FC Slovan Liberec',
      home_goals: null,
      away_goals: null,
      home_external_team_id: 'cz_olo',
      away_external_team_id: 'cz_lib',
      match_state: 'scheduled',
      manual_override: false,
    },

    // --- Chance Liga Kolo 17 (SCORED) ---
    {
      match_id: 'm_cz17_1',
      matchday_id: 'md_cz_17',
      external_match_id: null,
      kickoff_at: offsetIso(-6 * DAY),
      home_team: 'SK Slavia Praha',
      away_team: 'FC Viktoria Plzeň',
      home_goals: 2,
      away_goals: 1,
      home_external_team_id: 'cz_sla',
      away_external_team_id: 'cz_plz',
      match_state: 'finished',
      manual_override: false,
    },
    {
      match_id: 'm_cz17_2',
      matchday_id: 'md_cz_17',
      external_match_id: null,
      kickoff_at: offsetIso(-5 * DAY),
      home_team: 'FC Baník Ostrava',
      away_team: 'AC Sparta Praha',
      home_goals: 1,
      away_goals: 1,
      home_external_team_id: 'cz_ban',
      away_external_team_id: 'cz_spa',
      match_state: 'finished',
      manual_override: false,
    },
  ];

  const predictions: TipovackaDatabase['Predictions'] = [
    // --- Kolo 16 (OPEN): Ondra má 2/5 tipů vyplněné -> chybí 3 tipy! Ostatní hráči mají tipy, ale před uzávěrkou jsou utajené ---
    { prediction_id: 'p_16_1', match_id: 'm_pl16_1', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-2 * HOUR) },
    { prediction_id: 'p_16_2', match_id: 'm_pl16_2', player_id: 'usr_admin01', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-2 * HOUR) },

    { prediction_id: 'p_16_p1', match_id: 'm_pl16_1', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 2, updated_at: offsetIso(-3 * HOUR) },
    { prediction_id: 'p_16_p2', match_id: 'm_pl16_2', player_id: 'usr_pavel02', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-3 * HOUR) },
    { prediction_id: 'p_16_p3', match_id: 'm_pl16_3', player_id: 'usr_pavel02', pred_home_goals: 2, pred_away_goals: 2, updated_at: offsetIso(-3 * HOUR) },
    { prediction_id: 'p_16_k1', match_id: 'm_pl16_1', player_id: 'usr_kuba03', pred_home_goals: 0, pred_away_goals: 0, updated_at: offsetIso(-1 * HOUR) },
    { prediction_id: 'p_16_m1', match_id: 'm_pl16_1', player_id: 'usr_misa04', pred_home_goals: 3, pred_away_goals: 1, updated_at: offsetIso(-40 * MINUTE) },

    // --- Kolo 15 (LOCKED - odkryté tipy všech hráčů + LIVE náhled) ---
    // m_pl15_1 (Chelsea 1:2 Arsenal, FINISHED)
    { prediction_id: 'p_15_a1', match_id: 'm_pl15_1', player_id: 'usr_admin01', pred_home_goals: 1, pred_away_goals: 2, updated_at: offsetIso(-8 * HOUR) }, // 11 b. (přesně)
    { prediction_id: 'p_15_p1', match_id: 'm_pl15_1', player_id: 'usr_pavel02', pred_home_goals: 0, pred_away_goals: 1, updated_at: offsetIso(-9 * HOUR) }, // 5 b. (výhra + rozdíl)
    { prediction_id: 'p_15_k1', match_id: 'm_pl15_1', player_id: 'usr_kuba03', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-7 * HOUR) },  // 0 b.
    { prediction_id: 'p_15_m1', match_id: 'm_pl15_1', player_id: 'usr_misa04', pred_home_goals: 0, pred_away_goals: 3, updated_at: offsetIso(-10 * HOUR) }, // 6 b. (výhra + součet)
    { prediction_id: 'p_15_t1', match_id: 'm_pl15_1', player_id: 'usr_tomas05', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-7 * HOUR) }, // 2 b. (jen součet 3)

    // m_pl15_2 (Aston Villa 2:2 Liverpool, FINISHED, manual_override: true)
    { prediction_id: 'p_15_a2', match_id: 'm_pl15_2', player_id: 'usr_admin01', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-8 * HOUR) }, // 4 b. (remíza, diff=0)
    { prediction_id: 'p_15_p2', match_id: 'm_pl15_2', player_id: 'usr_pavel02', pred_home_goals: 2, pred_away_goals: 2, updated_at: offsetIso(-9 * HOUR) }, // 11 b.
    { prediction_id: 'p_15_k2', match_id: 'm_pl15_2', player_id: 'usr_kuba03', pred_home_goals: 1, pred_away_goals: 3, updated_at: offsetIso(-7 * HOUR) },  // 2 b. (jen součet 4)
    { prediction_id: 'p_15_m2', match_id: 'm_pl15_2', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-10 * HOUR) }, // 0 b.
    { prediction_id: 'p_15_t2', match_id: 'm_pl15_2', player_id: 'usr_tomas05', pred_home_goals: 0, pred_away_goals: 0, updated_at: offsetIso(-7 * HOUR) }, // 4 b.

    // m_pl15_3 (Man Utd 2:1 Man City, LIVE)
    { prediction_id: 'p_15_a3', match_id: 'm_pl15_3', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-8 * HOUR) },
    { prediction_id: 'p_15_p3', match_id: 'm_pl15_3', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 2, updated_at: offsetIso(-9 * HOUR) },
    { prediction_id: 'p_15_k3', match_id: 'm_pl15_3', player_id: 'usr_kuba03', pred_home_goals: 1, pred_away_goals: 0, updated_at: offsetIso(-7 * HOUR) },
    { prediction_id: 'p_15_m3', match_id: 'm_pl15_3', player_id: 'usr_misa04', pred_home_goals: 3, pred_away_goals: 0, updated_at: offsetIso(-10 * HOUR) },
    { prediction_id: 'p_15_t3', match_id: 'm_pl15_3', player_id: 'usr_tomas05', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-7 * HOUR) },

    // m_pl15_4 (Newcastle 1:1 Tottenham, LIVE)
    { prediction_id: 'p_15_a4', match_id: 'm_pl15_4', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-8 * HOUR) },
    { prediction_id: 'p_15_p4', match_id: 'm_pl15_4', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-9 * HOUR) },
    { prediction_id: 'p_15_k4', match_id: 'm_pl15_4', player_id: 'usr_kuba03', pred_home_goals: 0, pred_away_goals: 0, updated_at: offsetIso(-7 * HOUR) },
    { prediction_id: 'p_15_m4', match_id: 'm_pl15_4', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-10 * HOUR) },
    { prediction_id: 'p_15_t4', match_id: 'm_pl15_4', player_id: 'usr_tomas05', pred_home_goals: 1, pred_away_goals: 2, updated_at: offsetIso(-7 * HOUR) },

    // --- Kolo 14 (SCORED) ---
    // Tomáš Svoboda intentionally missed Kolo 14 -> -5 b. & 0 Kč!
    // Ondra & Pavel tie for 1st place -> both get +15 shared bonus!
    // m_pl14_1: Liverpool 2:0 Man City
    { prediction_id: 'p_14_a1', match_id: 'm_pl14_1', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) }, // 11
    { prediction_id: 'p_14_p1', match_id: 'm_pl14_1', player_id: 'usr_pavel02', pred_home_goals: 3, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 5
    { prediction_id: 'p_14_k1', match_id: 'm_pl14_1', player_id: 'usr_kuba03', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) },  // 2
    { prediction_id: 'p_14_m1', match_id: 'm_pl14_1', player_id: 'usr_misa04', pred_home_goals: 1, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) },  // 4

    // m_pl14_2: Arsenal 3:1 Tottenham
    { prediction_id: 'p_14_a2', match_id: 'm_pl14_2', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 4
    { prediction_id: 'p_14_p2', match_id: 'm_pl14_2', player_id: 'usr_pavel02', pred_home_goals: 3, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 11
    { prediction_id: 'p_14_k2', match_id: 'm_pl14_2', player_id: 'usr_kuba03', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) },  // 5
    { prediction_id: 'p_14_m2', match_id: 'm_pl14_2', player_id: 'usr_misa04', pred_home_goals: 4, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) },  // 6

    // m_pl14_3: Chelsea 2:2 Newcastle
    { prediction_id: 'p_14_a3', match_id: 'm_pl14_3', player_id: 'usr_admin01', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 4
    { prediction_id: 'p_14_p3', match_id: 'm_pl14_3', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 4
    { prediction_id: 'p_14_k3', match_id: 'm_pl14_3', player_id: 'usr_kuba03', pred_home_goals: 2, pred_away_goals: 2, updated_at: offsetIso(-8 * DAY) },  // 11
    { prediction_id: 'p_14_m3', match_id: 'm_pl14_3', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) },  // 0

    // m_pl14_4: Aston Villa 1:0 Man Utd
    { prediction_id: 'p_14_a4', match_id: 'm_pl14_4', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) }, // 5 -> total 24
    { prediction_id: 'p_14_p4', match_id: 'm_pl14_4', player_id: 'usr_pavel02', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) }, // 4 -> total 24 (SDÍLENÉ 1. MÍSTO!)
    { prediction_id: 'p_14_k4', match_id: 'm_pl14_4', player_id: 'usr_kuba03', pred_home_goals: 0, pred_away_goals: 1, updated_at: offsetIso(-8 * DAY) },  // 0 -> total 18
    { prediction_id: 'p_14_m4', match_id: 'm_pl14_4', player_id: 'usr_misa04', pred_home_goals: 1, pred_away_goals: 0, updated_at: offsetIso(-8 * DAY) },  // 11 -> total 21

    // --- Liga mistrů Osmifinále (SCORED) ---
    { prediction_id: 'p_cl_1', match_id: 'm_cl_r16_1', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-11 * DAY) },
    { prediction_id: 'p_cl_2', match_id: 'm_cl_r16_2', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-11 * DAY) },
    { prediction_id: 'p_cl_3', match_id: 'm_cl_r16_1', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-11 * DAY) },
    { prediction_id: 'p_cl_4', match_id: 'm_cl_r16_2', player_id: 'usr_pavel02', pred_home_goals: 3, pred_away_goals: 0, updated_at: offsetIso(-11 * DAY) },
    { prediction_id: 'p_cl_5', match_id: 'm_cl_r16_1', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-11 * DAY) },
    { prediction_id: 'p_cl_6', match_id: 'm_cl_r16_2', player_id: 'usr_misa04', pred_home_goals: 3, pred_away_goals: 0, updated_at: offsetIso(-11 * DAY) },

    // --- Chance Liga Kolo 17 (SCORED) ---
    { prediction_id: 'p_cz_1', match_id: 'm_cz17_1', player_id: 'usr_admin01', pred_home_goals: 2, pred_away_goals: 1, updated_at: offsetIso(-7 * DAY) },
    { prediction_id: 'p_cz_2', match_id: 'm_cz17_2', player_id: 'usr_admin01', pred_home_goals: 1, pred_away_goals: 1, updated_at: offsetIso(-7 * DAY) },
    { prediction_id: 'p_cz_3', match_id: 'm_cz17_1', player_id: 'usr_pavel02', pred_home_goals: 1, pred_away_goals: 0, updated_at: offsetIso(-7 * DAY) },
    { prediction_id: 'p_cz_4', match_id: 'm_cz17_2', player_id: 'usr_pavel02', pred_home_goals: 0, pred_away_goals: 2, updated_at: offsetIso(-7 * DAY) },
    { prediction_id: 'p_cz_5', match_id: 'm_cz17_1', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 0, updated_at: offsetIso(-7 * DAY) },
    { prediction_id: 'p_cz_6', match_id: 'm_cz17_2', player_id: 'usr_misa04', pred_home_goals: 2, pred_away_goals: 2, updated_at: offsetIso(-7 * DAY) },
  ];

  // Vypočteme oficiální Round_Summary výhradně pro kola se stavem 'scored' (nikdy pro 'locked' s LIVE!)
  const roundSummary: TipovackaDatabase['Round_Summary'] = [];
  for (const md of matchdays.filter((m) => m.status === 'scored')) {
    const cfg = scoringConfig.find((c) => c.league_id === md.league_id);
    if (!cfg) continue;
    const lp = leaguePlayers.filter((item) => item.league_id === md.league_id);
    const mdMatches = matches.filter((m) => m.matchday_id === md.matchday_id);
    roundSummary.push(...calculateRoundPoints(mdMatches, predictions, cfg, lp, false));
  }

  const pushSubscriptions: TipovackaDatabase['Push_Subscriptions'] = [
    {
      subscription_id: 'sub_001',
      player_id: 'usr_admin01',
      endpoint_or_token: 'https://fcm.googleapis.com/fcm/send/mock-android-endpoint-01',
      keys_json: JSON.stringify({ p256dh: 'BMockP256dhKey01', auth: 'MockAuth01' }),
      platform: 'android',
      updated_at: offsetIso(-14 * DAY),
    },
    {
      subscription_id: 'sub_002',
      player_id: 'usr_pavel02',
      endpoint_or_token: 'https://updates.push.services.mozilla.com/wpush/v2/mock-web-02',
      keys_json: JSON.stringify({ p256dh: 'BMockP256dhKey02', auth: 'MockAuth02' }),
      platform: 'web',
      updated_at: offsetIso(-10 * DAY),
    },
  ];

  const notificationLog: TipovackaDatabase['Notification_Log'] = [
    {
      notification_id: 'notif_001',
      matchday_id: 'md_pl_15',
      player_id: 'usr_kuba03',
      milestone: '120_min_before_deadline',
      sent_at: offsetIso(-8.5 * HOUR),
    },
    {
      notification_id: 'notif_002',
      matchday_id: 'md_pl_14',
      player_id: 'usr_tomas05',
      milestone: '120_min_before_deadline',
      sent_at: offsetIso(-7 * DAY - 3.5 * HOUR),
    },
  ];

  const auditLog: TipovackaDatabase['Audit_Log'] = [
    {
      log_id: 'log_001',
      timestamp: offsetIso(-12 * HOUR),
      actor_player_id: 'usr_admin01',
      action: 'UPDATE_DEADLINE',
      entity_type: 'Matchdays',
      entity_id: 'md_pl_16',
      before_json: JSON.stringify({ deadline_at: offsetIso(-18 * MINUTE) }),
      after_json: JSON.stringify({ deadline_at: offsetIso(42 * MINUTE) }),
    },
    {
      log_id: 'log_002',
      timestamp: offsetIso(-1 * HOUR),
      actor_player_id: 'usr_admin01',
      action: 'OVERRIDE_MATCH_SCORE',
      entity_type: 'Matches',
      entity_id: 'm_pl15_2',
      before_json: JSON.stringify({ home_goals: 2, away_goals: 1, manual_override: false }),
      after_json: JSON.stringify({ home_goals: 2, away_goals: 2, manual_override: true }),
    },
    {
      log_id: 'log_003',
      timestamp: offsetIso(-2 * DAY),
      actor_player_id: 'usr_admin01',
      action: 'CREATE_INVITE',
      entity_type: 'Invites',
      entity_id: 'inv_001',
      before_json: JSON.stringify({}),
      after_json: JSON.stringify({ player_id: 'usr_lukas06', status: 'pending' }),
    },
    {
      log_id: 'log_004',
      timestamp: offsetIso(-15 * DAY),
      actor_player_id: 'usr_admin01',
      action: 'UPDATE_SCORING_CONFIG',
      entity_type: 'Scoring_Config',
      entity_id: 'cl_2026',
      before_json: JSON.stringify({ round_stake_czk: 50 }),
      after_json: JSON.stringify({ round_stake_czk: 100 }),
    },
  ];

  const sessions: TipovackaDatabase['Sessions'] = [
    {
      session_token_hash: sha256HexSync('mock-session-admin01'),
      player_id: 'usr_admin01',
      expires_at: offsetIso(350 * DAY),
      created_at: offsetIso(-15 * DAY),
      revoked: false,
    },
    {
      session_token_hash: sha256HexSync('mock-session-pavel02'),
      player_id: 'usr_pavel02',
      expires_at: offsetIso(247 * DAY),
      created_at: offsetIso(-118 * DAY),
      revoked: false,
    },
    {
      session_token_hash: sha256HexSync('mock-session-kuba03'),
      player_id: 'usr_kuba03',
      expires_at: offsetIso(240 * DAY),
      created_at: offsetIso(-115 * DAY),
      revoked: false,
    },
    {
      session_token_hash: sha256HexSync('mock-session-misa04'),
      player_id: 'usr_misa04',
      expires_at: offsetIso(250 * DAY),
      created_at: offsetIso(-110 * DAY),
      revoked: false,
    },
    {
      session_token_hash: sha256HexSync('mock-session-tomas05'),
      player_id: 'usr_tomas05',
      expires_at: offsetIso(270 * DAY),
      created_at: offsetIso(-90 * DAY),
      revoked: false,
    },
    {
      session_token_hash: sha256HexSync('mock-session-old-revoked'),
      player_id: 'usr_kuba03',
      expires_at: offsetIso(100 * DAY),
      created_at: offsetIso(-115 * DAY),
      revoked: true,
    },
  ];

  return {
    Players: players,
    Invites: invites,
    Leagues: leagues,
    League_Players: leaguePlayers,
    Matchdays: matchdays,
    Matches: matches,
    Predictions: predictions,
    Scoring_Config: scoringConfig,
    Round_Summary: roundSummary,
    Push_Subscriptions: pushSubscriptions,
    Notification_Log: notificationLog,
    Audit_Log: auditLog,
    Team_Aliases: teamAliases,
    Sessions: sessions,
  };
}

/** Vyhodnotí stav pozvánkového tokenu z URL (?invite=TOKEN) přes SHA-256 hash proti tabulce Invites */
export function evaluateMockInviteToken(
  rawToken: string,
  invites: TipovackaDatabase['Invites']
): { outcome: InvitePreviewOutcome; invite: TipovackaDatabase['Invites'][number] | null } {
  const tokenHash = sha256HexSync(rawToken);
  const invite =
    invites.find((inv) => inv.token_hash === tokenHash || inv.token_hash === rawToken) ?? null;

  if (!invite) {
    return { outcome: 'not_found', invite: null };
  }
  if (invite.status === 'revoked') {
    return { outcome: 'revoked', invite };
  }
  if (invite.status === 'used') {
    return { outcome: 'used', invite };
  }
  if (invite.status === 'expired' || new Date(invite.expires_at).getTime() <= Date.now()) {
    return { outcome: 'expired', invite };
  }
  return { outcome: 'valid', invite };
}

/** Ověří klientský session token přes SHA-256 session_token_hash proti tabulce Sessions */
export function verifyMockSessionToken(
  rawSessionToken: string | null,
  sessions: Sessions[],
  players: Players[]
): { valid: boolean; session: Sessions | null; player: Players | null; reason?: string } {
  if (!rawSessionToken) {
    return { valid: false, session: null, player: null, reason: 'missing_token' };
  }
  const hash = sha256HexSync(rawSessionToken);
  const session = sessions.find((s) => s.session_token_hash === hash) ?? null;
  if (!session) {
    return { valid: false, session: null, player: null, reason: 'not_found' };
  }
  if (session.revoked) {
    return { valid: false, session, player: null, reason: 'revoked' };
  }
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    return { valid: false, session, player: null, reason: 'expired' };
  }
  const player = players.find((p) => p.player_id === session.player_id && p.is_active) ?? null;
  if (!player) {
    return { valid: false, session, player: null, reason: 'inactive_player' };
  }
  return { valid: true, session, player };
}
