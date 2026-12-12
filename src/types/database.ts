/**
 * Datové schéma pro 14 tabulek aplikace Tipovačka PWA.
 * Všechny časové údaje jsou v normalizovaném formátu ISO 8601 UTC.
 */

export type PlayerRole = 'player' | 'admin';
export type InviteStatus = 'pending' | 'used' | 'expired' | 'revoked';
export type LeagueStatus = 'active' | 'archived';
export type MatchdayType = 'regular' | 'postponed' | 'special';
export type MatchdayStatus = 'open' | 'locked' | 'scored';
export type MatchState = 'scheduled' | 'live' | 'finished' | 'postponed';
export type PushPlatform = 'android' | 'web';

/** 1. Tabulka: Players */
export interface Players {
  player_id: string;
  display_name: string;
  role: PlayerRole;
  is_active: boolean;
  created_at: string;
}

/** 2. Tabulka: Invites */
export interface Invites {
  invite_id: string;
  player_id: string;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  status: InviteStatus;
}

/** 3. Tabulka: Leagues */
export interface Leagues {
  league_id: string;
  name: string;
  season: string;
  external_league_id: string | null;
  status: LeagueStatus;
}

/** 4. Tabulka: League_Players */
export interface League_Players {
  league_id: string;
  player_id: string;
  joined_at: string;
}

/** 5. Tabulka: Matchdays */
export interface Matchdays {
  matchday_id: string;
  league_id: string;
  code: string;
  matchday_type: MatchdayType;
  first_kickoff_at: string;
  deadline_at: string;
  status: MatchdayStatus;
  last_synced_at: string | null;
}

/** 6. Tabulka: Matches */
export interface Matches {
  match_id: string;
  matchday_id: string;
  external_match_id: string | null;
  kickoff_at: string;
  home_team: string;
  away_team: string;
  home_goals: number | null;
  away_goals: number | null;
  home_external_team_id: string | null;
  away_external_team_id: string | null;
  match_state: MatchState;
  manual_override: boolean;
}

/** 7. Tabulka: Predictions */
export interface Predictions {
  prediction_id: string;
  match_id: string;
  player_id: string;
  pred_home_goals: number;
  pred_away_goals: number;
  updated_at: string;
}

/** 8. Tabulka: Scoring_Config */
export interface Scoring_Config {
  league_id: string;
  win_draw_pts: number;
  goal_diff_pts: number;
  goal_sum_pts: number;
  exact_score_pts: number;
  round_winner_bonus_pts: number;
  missed_round_penalty_pts: number;
  round_stake_czk: number;
}

/** 9. Tabulka: Round_Summary */
export interface Round_Summary {
  matchday_id: string;
  player_id: string;
  match_points: number;
  missed_penalty: number;
  round_bonus: number;
  total_round_points: number;
  stake_czk: number;
  is_round_winner: boolean;
}

/** 10. Tabulka: Push_Subscriptions */
export interface Push_Subscriptions {
  subscription_id: string;
  player_id: string;
  endpoint_or_token: string;
  keys_json: string;
  platform: PushPlatform;
  updated_at: string;
}

/** 11. Tabulka: Notification_Log */
export interface Notification_Log {
  notification_id: string;
  matchday_id: string;
  player_id: string;
  milestone: string;
  sent_at: string;
}

/** 12. Tabulka: Audit_Log */
export interface Audit_Log {
  log_id: string;
  timestamp: string;
  actor_player_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: string;
  after_json: string;
}

/** 13. Tabulka: Team_Aliases */
export interface Team_Aliases {
  external_team_id: string;
  api_name: string;
  display_name: string;
}

/** 14. Tabulka: Sessions */
export interface Sessions {
  session_token_hash: string;
  player_id: string;
  expires_at: string;
  created_at: string;
  revoked: boolean;
}

/** Kompletní datový model 14 tabulek */
export interface TipovackaDatabase {
  Players: Players[];
  Invites: Invites[];
  Leagues: Leagues[];
  League_Players: League_Players[];
  Matchdays: Matchdays[];
  Matches: Matches[];
  Predictions: Predictions[];
  Scoring_Config: Scoring_Config[];
  Round_Summary: Round_Summary[];
  Push_Subscriptions: Push_Subscriptions[];
  Notification_Log: Notification_Log[];
  Audit_Log: Audit_Log[];
  Team_Aliases: Team_Aliases[];
  Sessions: Sessions[];
}

// Jednotné aliasy typů pro pohodlný import v komponentách
export type Player = Players;
export type Invite = Invites;
export type League = Leagues;
export type LeaguePlayer = League_Players;
export type Matchday = Matchdays;
export type Match = Matches;
export type Prediction = Predictions;
export type ScoringConfig = Scoring_Config;
export type RoundSummary = Round_Summary;
export type PushSubscriptionEntry = Push_Subscriptions;
export type NotificationLogEntry = Notification_Log;
export type AuditLogEntry = Audit_Log;
export type TeamAlias = Team_Aliases;
export type Session = Sessions;
