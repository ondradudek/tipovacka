import type {
  InvitePreviewOutcome,
  LeagueStatus,
  MatchdayStatus,
  MatchdayType,
  MatchState,
  Players,
  PushPlatform,
  Scoring_Config,
  TipovackaDatabase,
} from '../types';

export interface ApiClientConfig {
  mode: 'mock' | 'live';
  liveApiUrl: string;
}

export interface LiveStateResponse {
  ok: boolean;
  authenticated: boolean;
  server_utc?: string;
  current_player?: Players;
  database?: TipovackaDatabase;
  reason?: string;
  error?: string;
}

export interface InvitePreviewLiveResponse {
  ok: boolean;
  outcome: InvitePreviewOutcome;
  player_id?: string;
  display_name?: string;
  expires_at?: string;
  error?: string;
}

export interface InviteClaimResponse {
  ok: boolean;
  session_token?: string;
  player?: Players;
  expires_at?: string;
  error?: string;
  status?: number;
}

export interface GenericApiResponse {
  ok: boolean;
  status?: number;
  error?: string;
  invite_token?: string;
  invite_id?: string;
  player_id?: string;
  reminders_sent?: number;
  synced_at?: string;
  leagues_synced?: number;
  created_matchdays?: number;
  created_matches?: number;
  updated_matches?: number;
  skipped_historical_matchdays?: number;
  warnings?: string[];
  [key: string]: unknown;
}

/**
 * Odesílá POST požadavek na Google Apps Script s hlavičkou `text/plain;charset=utf-8`,
 * aby prohlížeč nevyvolal CORS preflight (OPTIONS) chybu.
 */
async function postGasPlainJson<T>(
  baseUrl: string,
  route: string,
  payload: Record<string, unknown>
): Promise<T> {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ route, ...payload }),
  });

  if (!response.ok) {
    throw new Error(`HTTP chyba ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function previewInviteLive(
  baseUrl: string,
  inviteToken: string
): Promise<InvitePreviewLiveResponse> {
  const url = new URL(baseUrl);
  url.searchParams.set('route', 'invite/preview');
  url.searchParams.set('invite', inviteToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Chyba ověření pozvánky (${response.status})`);
  }
  return (await response.json()) as InvitePreviewLiveResponse;
}

export async function fetchLiveState(
  baseUrl: string,
  sessionToken: string
): Promise<LiveStateResponse> {
  const url = new URL(baseUrl);
  url.searchParams.set('route', 'state');
  url.searchParams.set('session_token', sessionToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Chyba načtení stavu (${response.status})`);
  }
  return (await response.json()) as LiveStateResponse;
}

export async function claimInviteLive(
  baseUrl: string,
  inviteToken: string,
  displayName?: string
): Promise<InviteClaimResponse> {
  return postGasPlainJson<InviteClaimResponse>(baseUrl, 'invite/claim', {
    invite_token: inviteToken,
    display_name: displayName,
  });
}

export async function savePredictionsLive(
  baseUrl: string,
  sessionToken: string,
  entries: Array<{ match_id: string; pred_home_goals: number; pred_away_goals: number }>
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'predictions', {
    session_token: sessionToken,
    entries,
  });
}

export async function subscribePushLive(
  baseUrl: string,
  sessionToken: string,
  sub: { endpoint_or_token: string; keys_json: string; platform: PushPlatform }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'push/subscribe', {
    session_token: sessionToken,
    ...sub,
  });
}

export async function adminCreateLeagueLive(
  baseUrl: string,
  sessionToken: string,
  input: { name: string; season: string; external_league_id: string | null }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/league/create', {
    session_token: sessionToken,
    ...input,
  });
}

export async function adminToggleLeagueStatusLive(
  baseUrl: string,
  sessionToken: string,
  leagueId: string,
  status: LeagueStatus
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/league/status', {
    session_token: sessionToken,
    league_id: leagueId,
    status,
  });
}

export async function adminCreateMatchdayLive(
  baseUrl: string,
  sessionToken: string,
  input: {
    league_id: string;
    code: string;
    matchday_type: MatchdayType;
    first_kickoff_at: string;
  }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/matchday/create', {
    session_token: sessionToken,
    ...input,
  });
}

export async function adminUpdateMatchdayLive(
  baseUrl: string,
  sessionToken: string,
  matchdayId: string,
  patch: { deadline_at?: string; status?: MatchdayStatus; matchday_type?: MatchdayType }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/matchday/update', {
    session_token: sessionToken,
    matchday_id: matchdayId,
    ...patch,
  });
}

export async function adminCreateMatchLive(
  baseUrl: string,
  sessionToken: string,
  input: {
    matchday_id: string;
    home_team: string;
    away_team: string;
    kickoff_at: string;
  }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/match/create', {
    session_token: sessionToken,
    ...input,
  });
}

export async function adminOverrideMatchLive(
  baseUrl: string,
  sessionToken: string,
  matchId: string,
  patch: {
    home_goals: number | null;
    away_goals: number | null;
    match_state: MatchState;
    manual_override: boolean;
  }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/match/override', {
    session_token: sessionToken,
    match_id: matchId,
    ...patch,
  });
}

export async function adminCreateInviteLive(
  baseUrl: string,
  sessionToken: string,
  input: { player_id?: string; display_name?: string; league_id?: string }
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/invite/create', {
    session_token: sessionToken,
    ...input,
  });
}

export async function adminUpdateScoringLive(
  baseUrl: string,
  sessionToken: string,
  config: Scoring_Config
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/scoring/update', {
    session_token: sessionToken,
    ...config,
  });
}

export async function adminTriggerSyncLive(
  baseUrl: string,
  sessionToken: string
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/sync', {
    session_token: sessionToken,
  });
}

export async function adminTriggerRemindersLive(
  baseUrl: string,
  sessionToken: string
): Promise<GenericApiResponse> {
  return postGasPlainJson<GenericApiResponse>(baseUrl, 'admin/reminders', {
    session_token: sessionToken,
  });
}
