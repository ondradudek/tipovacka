import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { AppShell } from './components';
import {
  AdminPage,
  BettingPage,
  MatchesPage,
  OnboardingPage,
  StandingsPage,
} from './pages';
import {
  adminCreateInviteLive,
  adminCreateLeagueLive,
  adminCreateMatchdayLive,
  adminCreateMatchLive,
  adminOverrideMatchLive,
  adminToggleLeagueStatusLive,
  adminTriggerSyncLive,
  adminUpdateMatchdayLive,
  adminUpdateScoringLive,
  calculateRoundPoints,
  claimInviteLive,
  clearStoredSessionToken,
  computeDefaultDeadlineUtc,
  createInitialMockDatabase,
  DEFAULT_SCORING_CONFIG,
  detectDevicePlatform,
  fetchLiveState,
  findPendingDeadlineReminders,
  generateRandomToken,
  loadApiConfig,
  loadStoredSessionToken,
  MOCK_PLAYER_SESSION_TOKENS,
  registerWebPushSubscription,
  saveApiConfig,
  savePredictionsLive,
  saveStoredSessionToken,
  sha256HexSync,
  subscribePushLive,
  type BeforeInstallPromptEvent,
} from './services';
import type {
  AppScreen,
  Audit_Log,
  LeagueStatus,
  MatchdayStatus,
  MatchdayType,
  MatchState,
  Scoring_Config,
  TipovackaDatabase,
} from './types';

function createEmptyLiveDatabase(): TipovackaDatabase {
  return {
    Players: [],
    Invites: [],
    Leagues: [],
    League_Players: [],
    Matchdays: [],
    Matches: [],
    Predictions: [],
    Scoring_Config: [],
    Round_Summary: [],
    Push_Subscriptions: [],
    Notification_Log: [],
    Audit_Log: [],
    Team_Aliases: [],
    Sessions: [],
  };
}

export function App() {
  const [apiConfig, setApiConfig] = useState(() => loadApiConfig());
  const [mockDb, setMockDb] = useState<TipovackaDatabase>(() => createInitialMockDatabase());
  const [liveDb, setLiveDb] = useState<TipovackaDatabase>(() => createEmptyLiveDatabase());

  const initialInviteToken = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite');
  }, []);

  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    const stored = loadStoredSessionToken();
    if (stored) return stored;
    return apiConfig.mode === 'mock' ? MOCK_PLAYER_SESSION_TOKENS.usr_admin01 : null;
  });

  const [isLiveAuthenticated, setIsLiveAuthenticated] = useState<boolean>(false);
  const [isSyncingLive, setIsSyncingLive] = useState<boolean>(false);
  const [liveLoadError, setLiveLoadError] = useState<string | null>(null);

  const [activeScreen, setActiveScreen] = useState<AppScreen>(() => {
    if (initialInviteToken) return 'onboarding';
    if (apiConfig.mode === 'live' && !loadStoredSessionToken()) return 'onboarding';
    return 'betting';
  });

  const [currentPlayerId, setCurrentPlayerId] = useState<string>('usr_admin01');
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>('pl_2026');
  const [invitePreviewOverride, setInvitePreviewOverride] = useState<string | null>(
    initialInviteToken
  );

  const db = apiConfig.mode === 'live' ? liveDb : mockDb;
  const isAuthenticated = apiConfig.mode === 'mock' ? true : isLiveAuthenticated;

  const refreshLiveState = useCallback(
    async (overrideToken?: string, overrideUrl?: string) => {
      const targetUrl = overrideUrl ?? apiConfig.liveApiUrl;
      const targetToken = overrideToken ?? sessionToken;
      if (!targetUrl || !targetToken) {
        setIsLiveAuthenticated(false);
        return false;
      }

      setIsSyncingLive(true);
      setLiveLoadError(null);
      try {
        const res = await fetchLiveState(targetUrl, targetToken);
        if (res.ok && res.authenticated && res.database && res.current_player) {
          setLiveDb(res.database);
          setCurrentPlayerId(res.current_player.player_id);
          setIsLiveAuthenticated(true);

          const activeLeagues = res.database.Leagues.filter((l) => l.status === 'active');
          setSelectedLeagueId((prevLeague) => {
            if (activeLeagues.some((l) => l.league_id === prevLeague)) return prevLeague;
            return activeLeagues[0]?.league_id ?? res.database?.Leagues[0]?.league_id ?? prevLeague;
          });
          return true;
        }

        // Session je neplatná nebo vypršela
        clearStoredSessionToken();
        setSessionToken(null);
        setIsLiveAuthenticated(false);
        setActiveScreen('onboarding');
        return false;
      } catch (err) {
        setLiveLoadError(
          err instanceof Error ? err.message : 'Nepodařilo se načíst data ze serveru.'
        );
        return false;
      } finally {
        setIsSyncingLive(false);
      }
    },
    [apiConfig.liveApiUrl, sessionToken]
  );

  useEffect(() => {
    if (apiConfig.mode !== 'live') {
      setLiveLoadError(null);
      return;
    }
    if (!sessionToken || !apiConfig.liveApiUrl) {
      setIsLiveAuthenticated(false);
      if (!initialInviteToken) {
        setActiveScreen('onboarding');
      }
      return;
    }
    void refreshLiveState();
  }, [apiConfig.mode, apiConfig.liveApiUrl, sessionToken, refreshLiveState, initialInviteToken]);

  // PWA install prompt & platform detekce
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const platform = useMemo(() => detectDevicePlatform(), []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleTriggerInstall = async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    await installPromptEvent.userChoice;
    setInstallPromptEvent(null);
  };

  const currentPlayer = useMemo(() => {
    if (db.Players.length === 0) return null;
    return db.Players.find((p) => p.player_id === currentPlayerId) ?? db.Players[0];
  }, [db.Players, currentPlayerId]);

  const handleSwitchPlayer = (playerId: string) => {
    if (apiConfig.mode !== 'mock') return;
    const target = mockDb.Players.find((p) => p.player_id === playerId);
    setCurrentPlayerId(playerId);
    const mockTok = MOCK_PLAYER_SESSION_TOKENS[playerId] ?? null;
    if (mockTok) {
      setSessionToken(mockTok);
      saveStoredSessionToken(mockTok);
    }
    if (target && target.role !== 'admin' && activeScreen === 'admin') {
      setActiveScreen('betting');
    }
  };

  const hasLiveMatches = useMemo(
    () => db.Matches.some((m) => m.match_state === 'live'),
    [db.Matches]
  );

  const pushEnabled = useMemo(() => {
    if (!currentPlayer) return false;
    return db.Push_Subscriptions.some((s) => s.player_id === currentPlayer.player_id);
  }, [db.Push_Subscriptions, currentPlayer]);

  const appendAudit = (
    prevAudit: Audit_Log[],
    action: string,
    entityType: string,
    entityId: string,
    beforeObj: unknown,
    afterObj: unknown
  ): Audit_Log[] => {
    const entry: Audit_Log = {
      log_id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actor_player_id: currentPlayer?.player_id ?? 'usr_admin01',
      action,
      entity_type: entityType,
      entity_id: entityId,
      before_json: JSON.stringify(beforeObj),
      after_json: JSON.stringify(afterObj),
    };
    return [entry, ...prevAudit];
  };

  // Uložení tipů
  const handleSavePredictions = async (
    matchdayId: string,
    entries: Array<{ match_id: string; pred_home_goals: number; pred_away_goals: number }>
  ): Promise<{ ok: boolean; error?: string }> => {
    if (apiConfig.mode === 'live') {
      if (!sessionToken) return { ok: false, error: 'Chybí aktivní session.' };
      try {
        const res = await savePredictionsLive(apiConfig.liveApiUrl, sessionToken, entries);
        if (!res.ok) {
          return { ok: false, error: res.error ?? 'Chyba při ukládání tipů.' };
        }
        await refreshLiveState();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Síťová chyba při ukládání tipů.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    let blockedByDeadline = false;
    setMockDb((prev) => {
      const md = prev.Matchdays.find((m) => m.matchday_id === matchdayId);
      if (!md || md.status !== 'open' || Date.now() >= new Date(md.deadline_at).getTime()) {
        blockedByDeadline = true;
        return prev;
      }

      const nextPredictions = [...prev.Predictions];
      for (const entry of entries) {
        const idx = nextPredictions.findIndex(
          (p) =>
            p.match_id === entry.match_id &&
            p.player_id === (currentPlayer?.player_id ?? '')
        );
        if (idx >= 0) {
          nextPredictions[idx] = {
            ...nextPredictions[idx],
            pred_home_goals: entry.pred_home_goals,
            pred_away_goals: entry.pred_away_goals,
            updated_at: nowIso,
          };
        } else {
          nextPredictions.push({
            prediction_id: `pred_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            match_id: entry.match_id,
            player_id: currentPlayer?.player_id ?? '',
            pred_home_goals: entry.pred_home_goals,
            pred_away_goals: entry.pred_away_goals,
            updated_at: nowIso,
          });
        }
      }
      return { ...prev, Predictions: nextPredictions };
    });

    if (blockedByDeadline) {
      return { ok: false, error: 'Uzávěrka kola již vypršela.' };
    }
    return { ok: true };
  };

  // Aktivace pozvánky (?invite=TOKEN)
  const handleClaimInvite = async (
    inviteIdOrToken: string,
    confirmedDisplayName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (apiConfig.mode === 'live') {
      try {
        const res = await claimInviteLive(
          apiConfig.liveApiUrl,
          inviteIdOrToken,
          confirmedDisplayName
        );
        if (!res.ok || !res.session_token) {
          return { ok: false, error: res.error ?? 'Pozvánku se nepodařilo uplatnit.' };
        }
        saveStoredSessionToken(res.session_token);
        setSessionToken(res.session_token);
        setInvitePreviewOverride(null);
        // Vyčistíme ?invite= z URL, aby se po reloadu zbytečně znovu neověřoval použitý token
        if (window.location.search.includes('invite=')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
        await refreshLiveState(res.session_token, apiConfig.liveApiUrl);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Síťová chyba při aktivaci účtu.',
        };
      }
    }

    const targetInvite = mockDb.Invites.find((i) => i.invite_id === inviteIdOrToken);
    if (!targetInvite || targetInvite.status !== 'pending') {
      return { ok: false, error: 'Pozvánka není ve stavu pending.' };
    }

    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const rawSessionToken = generateRandomToken('sess');
    const sessionHash = sha256HexSync(rawSessionToken);

    setMockDb((prev) => {
      const inv = prev.Invites.find((i) => i.invite_id === inviteIdOrToken);
      if (!inv || inv.status !== 'pending') return prev;

      const updatedInvites = prev.Invites.map((i) =>
        i.invite_id === inviteIdOrToken
          ? { ...i, status: 'used' as const, used_at: nowIso }
          : i
      );

      const updatedPlayers = prev.Players.map((p) =>
        p.player_id === inv.player_id
          ? { ...p, is_active: true, display_name: confirmedDisplayName }
          : p
      );

      const alreadyInLeague = prev.League_Players.some(
        (lp) => lp.league_id === selectedLeagueId && lp.player_id === inv.player_id
      );
      const updatedLeaguePlayers = alreadyInLeague
        ? prev.League_Players
        : [
            ...prev.League_Players,
            { league_id: selectedLeagueId, player_id: inv.player_id, joined_at: nowIso },
          ];

      const newSession = {
        session_token_hash: sessionHash,
        player_id: inv.player_id,
        expires_at: expiresIso,
        created_at: nowIso,
        revoked: false,
      };

      return {
        ...prev,
        Invites: updatedInvites,
        Players: updatedPlayers,
        League_Players: updatedLeaguePlayers,
        Sessions: [newSession, ...prev.Sessions],
      };
    });

    MOCK_PLAYER_SESSION_TOKENS[targetInvite.player_id] = rawSessionToken;
    saveStoredSessionToken(rawSessionToken);
    setSessionToken(rawSessionToken);
    setCurrentPlayerId(targetInvite.player_id);
    return { ok: true };
  };

  const handleRevokeCurrentSession = () => {
    if (apiConfig.mode === 'live') {
      clearStoredSessionToken();
      setSessionToken(null);
      setIsLiveAuthenticated(false);
      setLiveDb(createEmptyLiveDatabase());
      setActiveScreen('onboarding');
      return;
    }

    if (!sessionToken) return;
    const hash = sha256HexSync(sessionToken);
    setMockDb((prev) => ({
      ...prev,
      Sessions: prev.Sessions.map((s) =>
        s.session_token_hash === hash ? { ...s, revoked: true } : s
      ),
    }));
    clearStoredSessionToken();
  };

  const handleTogglePush = async () => {
    if (!currentPlayer) return;
    if (pushEnabled) {
      setMockDb((prev) => ({
        ...prev,
        Push_Subscriptions: prev.Push_Subscriptions.filter(
          (s) => s.player_id !== currentPlayer.player_id
        ),
      }));
      return;
    }

    const result = await registerWebPushSubscription({
      mockMode: apiConfig.mode === 'mock',
    });
    if (!result.subscription) return;

    if (apiConfig.mode === 'live' && sessionToken) {
      await subscribePushLive(apiConfig.liveApiUrl, sessionToken, result.subscription);
      await refreshLiveState();
      return;
    }

    const newSub = {
      subscription_id: `sub_${Date.now().toString(36)}`,
      player_id: currentPlayer.player_id,
      ...result.subscription,
      updated_at: new Date().toISOString(),
    };
    setMockDb((prev) => ({
      ...prev,
      Push_Subscriptions: [...prev.Push_Subscriptions, newSub],
    }));
  };

  // Admin akce
  const handleCreateLeague = async (input: {
    name: string;
    season: string;
    external_league_id: string | null;
  }) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminCreateLeagueLive(apiConfig.liveApiUrl, sessionToken, input);
      await refreshLiveState();
      return;
    }

    const nowIso = new Date().toISOString();
    const leagueId = `lg_${Date.now().toString(36)}`;
    const newLeague = {
      league_id: leagueId,
      name: input.name,
      season: input.season,
      external_league_id: input.external_league_id,
      status: 'active' as const,
    };

    setMockDb((prev) => ({
      ...prev,
      Leagues: [...prev.Leagues, newLeague],
      Scoring_Config: [
        ...prev.Scoring_Config,
        { league_id: leagueId, ...DEFAULT_SCORING_CONFIG },
      ],
      League_Players: [
        ...prev.League_Players,
        {
          league_id: leagueId,
          player_id: currentPlayer?.player_id ?? 'usr_admin01',
          joined_at: nowIso,
        },
      ],
      Audit_Log: appendAudit(
        prev.Audit_Log,
        'CREATE_LEAGUE',
        'Leagues',
        leagueId,
        {},
        newLeague
      ),
    }));
  };

  const handleToggleLeagueStatus = async (leagueId: string, status: LeagueStatus) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminToggleLeagueStatusLive(apiConfig.liveApiUrl, sessionToken, leagueId, status);
      await refreshLiveState();
      return;
    }

    setMockDb((prev) => {
      const existing = prev.Leagues.find((l) => l.league_id === leagueId);
      if (!existing) return prev;
      const updated = { ...existing, status };
      return {
        ...prev,
        Leagues: prev.Leagues.map((l) => (l.league_id === leagueId ? updated : l)),
        Audit_Log: appendAudit(
          prev.Audit_Log,
          'UPDATE_LEAGUE_STATUS',
          'Leagues',
          leagueId,
          { status: existing.status },
          { status }
        ),
      };
    });
  };

  const handleCreateMatchday = async (input: {
    league_id: string;
    code: string;
    matchday_type: MatchdayType;
    first_kickoff_at: string;
  }) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminCreateMatchdayLive(apiConfig.liveApiUrl, sessionToken, input);
      await refreshLiveState();
      return;
    }

    const mdId = `md_${Date.now().toString(36)}`;
    const newMd = {
      matchday_id: mdId,
      league_id: input.league_id,
      code: input.code,
      matchday_type: input.matchday_type,
      first_kickoff_at: input.first_kickoff_at,
      deadline_at: computeDefaultDeadlineUtc(input.first_kickoff_at, 90),
      status: 'open' as const,
      last_synced_at: null,
    };

    setMockDb((prev) => ({
      ...prev,
      Matchdays: [newMd, ...prev.Matchdays],
      Audit_Log: appendAudit(prev.Audit_Log, 'CREATE_MATCHDAY', 'Matchdays', mdId, {}, newMd),
    }));
  };

  const handleUpdateMatchday = async (
    matchdayId: string,
    patch: { deadline_at?: string; status?: MatchdayStatus; matchday_type?: MatchdayType }
  ) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminUpdateMatchdayLive(apiConfig.liveApiUrl, sessionToken, matchdayId, patch);
      await refreshLiveState();
      return;
    }

    setMockDb((prev) => {
      const existing = prev.Matchdays.find((m) => m.matchday_id === matchdayId);
      if (!existing) return prev;

      const updated = { ...existing, ...patch };
      const nextMatchdays = prev.Matchdays.map((m) =>
        m.matchday_id === matchdayId ? updated : m
      );

      const beforeObj: Record<string, unknown> = {};
      const afterObj: Record<string, unknown> = {};
      if (patch.deadline_at !== undefined) {
        beforeObj.deadline_at = existing.deadline_at;
        afterObj.deadline_at = updated.deadline_at;
      }
      if (patch.status !== undefined) {
        beforeObj.status = existing.status;
        afterObj.status = updated.status;
      }
      if (patch.matchday_type !== undefined) {
        beforeObj.matchday_type = existing.matchday_type;
        afterObj.matchday_type = updated.matchday_type;
      }

      const nextAudit = appendAudit(
        prev.Audit_Log,
        patch.deadline_at !== undefined ? 'UPDATE_DEADLINE' : 'UPDATE_MATCHDAY',
        'Matchdays',
        matchdayId,
        beforeObj,
        afterObj
      );

      return { ...prev, Matchdays: nextMatchdays, Audit_Log: nextAudit };
    });
  };

  const handleOverrideMatch = async (
    matchId: string,
    patch: {
      home_goals: number | null;
      away_goals: number | null;
      match_state: MatchState;
      manual_override: boolean;
    }
  ) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminOverrideMatchLive(apiConfig.liveApiUrl, sessionToken, matchId, patch);
      await refreshLiveState();
      return;
    }

    setMockDb((prev) => {
      const existing = prev.Matches.find((m) => m.match_id === matchId);
      if (!existing) return prev;

      const nextMatches = prev.Matches.map((m) =>
        m.match_id === matchId ? { ...m, ...patch } : m
      );

      const nextAudit = appendAudit(
        prev.Audit_Log,
        'OVERRIDE_MATCH_SCORE',
        'Matches',
        matchId,
        {
          home_goals: existing.home_goals,
          away_goals: existing.away_goals,
          match_state: existing.match_state,
          manual_override: existing.manual_override,
        },
        patch
      );

      const md = prev.Matchdays.find((d) => d.matchday_id === existing.matchday_id);
      let nextRoundSummary = prev.Round_Summary;
      if (md && md.status === 'scored') {
        const cfg = prev.Scoring_Config.find((c) => c.league_id === md.league_id);
        if (cfg) {
          const lp = prev.League_Players.filter((item) => item.league_id === md.league_id);
          const roundMatches = nextMatches.filter((m) => m.matchday_id === md.matchday_id);
          const recomputed = calculateRoundPoints(
            roundMatches,
            prev.Predictions,
            cfg,
            lp,
            false
          );
          nextRoundSummary = [
            ...prev.Round_Summary.filter((rs) => rs.matchday_id !== md.matchday_id),
            ...recomputed,
          ];
        }
      }

      return {
        ...prev,
        Matches: nextMatches,
        Round_Summary: nextRoundSummary,
        Audit_Log: nextAudit,
      };
    });
  };

  const handleGenerateInvite = async (playerId: string): Promise<string | null> => {
    if (apiConfig.mode === 'live' && sessionToken) {
      const res = await adminCreateInviteLive(apiConfig.liveApiUrl, sessionToken, {
        player_id: playerId,
      });
      await refreshLiveState();
      return res.ok && res.invite_token ? res.invite_token : null;
    }

    const rawToken = generateRandomToken('inv');
    const tokenHash = sha256HexSync(rawToken);
    const inviteId = `inv_${Date.now().toString(36)}`;
    const expiresIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    setMockDb((prev) => {
      const revokedCount = prev.Invites.filter(
        (i) => i.player_id === playerId && i.status === 'pending'
      ).length;

      const updatedInvites = prev.Invites.map((i) =>
        i.player_id === playerId && i.status === 'pending'
          ? { ...i, status: 'revoked' as const }
          : i
      );

      const createdInvite = {
        invite_id: inviteId,
        player_id: playerId,
        token_hash: tokenHash,
        expires_at: expiresIso,
        used_at: null,
        status: 'pending' as const,
      };

      const nextAudit = appendAudit(
        prev.Audit_Log,
        'CREATE_INVITE',
        'Invites',
        inviteId,
        { revoked_previous_pending: revokedCount },
        { player_id: playerId, status: 'pending', expires_at: expiresIso }
      );

      return {
        ...prev,
        Invites: [...updatedInvites, createdInvite],
        Audit_Log: nextAudit,
      };
    });

    return rawToken;
  };

  const handleCreatePlayer = async (displayName: string): Promise<string | null> => {
    if (apiConfig.mode === 'live' && sessionToken) {
      const res = await adminCreateInviteLive(apiConfig.liveApiUrl, sessionToken, {
        display_name: displayName,
        league_id: selectedLeagueId,
      });
      await refreshLiveState();
      return res.ok && res.invite_token ? res.invite_token : null;
    }

    const nowIso = new Date().toISOString();
    const playerId = `usr_${Math.random().toString(36).slice(2, 9)}`;
    const rawToken = generateRandomToken('inv');
    const tokenHash = sha256HexSync(rawToken);
    const inviteId = `inv_${Date.now().toString(36)}`;
    const expiresIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    setMockDb((prev) => {
      const newPlayer = {
        player_id: playerId,
        display_name: displayName,
        role: 'player' as const,
        is_active: false,
        created_at: nowIso,
      };

      const newInvite = {
        invite_id: inviteId,
        player_id: playerId,
        token_hash: tokenHash,
        expires_at: expiresIso,
        used_at: null,
        status: 'pending' as const,
      };

      const newMembership = {
        league_id: selectedLeagueId,
        player_id: playerId,
        joined_at: nowIso,
      };

      const nextAudit = appendAudit(
        prev.Audit_Log,
        'CREATE_INVITE',
        'Invites',
        inviteId,
        {},
        { player_id: playerId, display_name: displayName, status: 'pending' }
      );

      return {
        ...prev,
        Players: [...prev.Players, newPlayer],
        Invites: [...prev.Invites, newInvite],
        League_Players: [...prev.League_Players, newMembership],
        Audit_Log: nextAudit,
      };
    });

    return rawToken;
  };

  const handleUpdateScoringConfig = async (nextConfig: Scoring_Config) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminUpdateScoringLive(apiConfig.liveApiUrl, sessionToken, nextConfig);
      await refreshLiveState();
      return;
    }

    setMockDb((prev) => {
      const existing = prev.Scoring_Config.find(
        (c) => c.league_id === nextConfig.league_id
      );
      const nextConfigs = prev.Scoring_Config.map((c) =>
        c.league_id === nextConfig.league_id ? nextConfig : c
      );
      const nextAudit = appendAudit(
        prev.Audit_Log,
        'UPDATE_SCORING_CONFIG',
        'Scoring_Config',
        nextConfig.league_id,
        existing ?? {},
        nextConfig
      );
      return { ...prev, Scoring_Config: nextConfigs, Audit_Log: nextAudit };
    });
  };

  const handleChangeApiConfig = (mode: 'mock' | 'live', liveApiUrl: string) => {
    const next = { mode, liveApiUrl };
    setApiConfig(next);
    saveApiConfig(next);

    if (mode === 'mock') {
      const mockAdminTok = MOCK_PLAYER_SESSION_TOKENS.usr_admin01;
      setSessionToken(mockAdminTok);
      setCurrentPlayerId('usr_admin01');
      setSelectedLeagueId('pl_2026');
    } else {
      const stored = loadStoredSessionToken();
      setSessionToken(stored);
      if (!stored) {
        setIsLiveAuthenticated(false);
        setActiveScreen('onboarding');
      }
    }
  };

  const handleCreateMatch = async (input: {
    matchday_id: string;
    home_team: string;
    away_team: string;
    kickoff_at: string;
  }) => {
    if (apiConfig.mode === 'live' && sessionToken) {
      await adminCreateMatchLive(apiConfig.liveApiUrl, sessionToken, input);
      await refreshLiveState();
      return;
    }

    const matchId = `m_man_${Date.now().toString(36)}`;
    const newMatch = {
      match_id: matchId,
      matchday_id: input.matchday_id,
      external_match_id: null,
      kickoff_at: input.kickoff_at,
      home_team: input.home_team,
      away_team: input.away_team,
      home_goals: null,
      away_goals: null,
      home_external_team_id: null,
      away_external_team_id: null,
      match_state: 'scheduled' as const,
      manual_override: true,
    };

    setMockDb((prev) => ({
      ...prev,
      Matches: [...prev.Matches, newMatch],
      Audit_Log: appendAudit(prev.Audit_Log, 'CREATE_MATCH', 'Matches', matchId, {}, newMatch),
    }));
  };

  const handleSyncExternalSchedule = async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (apiConfig.mode === 'live' && sessionToken) {
      const res = await adminTriggerSyncLive(apiConfig.liveApiUrl, sessionToken);
      await refreshLiveState();
      if (!res.ok) {
        return {
          ok: false,
          message: res.error || 'Synchronizace s football-data.org selhala.',
        };
      }
      const createdMds = res.created_matchdays ?? 0;
      const createdMatches = res.created_matches ?? 0;
      const updatedMatches = res.updated_matches ?? 0;
      const skipped = res.skipped_historical_matchdays ?? 0;
      return {
        ok: true,
        message: `Sync dokončen: +${createdMds} kol, +${createdMatches} nových zápasů, ${updatedMatches} aktualizováno${
          skipped ? ` (přeskočeno ${skipped} historických kol)` : ''
        }.`,
      };
    }

    const nowIso = new Date().toISOString();
    setMockDb((prev) => ({
      ...prev,
      Matchdays: prev.Matchdays.map((md) =>
        md.status !== 'scored' ? { ...md, last_synced_at: nowIso } : md
      ),
    }));
    return { ok: true, message: 'Mock synchronizace časů dokončena.' };
  };

  const handleTriggerRemindersPreview = (): string => {
    const candidates = findPendingDeadlineReminders({
      matchdays: db.Matchdays,
      matches: db.Matches,
      predictions: db.Predictions,
      players: db.Players,
      leaguePlayers: db.League_Players,
      pushSubscriptions: db.Push_Subscriptions,
      notificationLog: db.Notification_Log,
      windowMinutes: 120,
    });
    if (candidates.length === 0) {
      return 'Žádní hráči v okně 120 min bez tipů (nebo již notifikováni).';
    }
    return `Nalezeno ${candidates.length} adresátů připomínky: ${candidates
      .map((c) => `${c.player.display_name} (${c.matchday.code})`)
      .join(', ')}.`;
  };

  return (
    <AppShell
      activeScreen={activeScreen}
      onNavigate={setActiveScreen}
      currentPlayer={currentPlayer}
      allPlayers={db.Players}
      onSwitchPlayer={handleSwitchPlayer}
      hasLiveMatches={hasLiveMatches}
      canInstallPrompt={Boolean(installPromptEvent)}
      onTriggerInstall={handleTriggerInstall}
      platform={platform}
      apiMode={apiConfig.mode}
      isAuthenticated={isAuthenticated}
      isSyncing={isSyncingLive}
      onRefreshLive={() => void refreshLiveState()}
    >
      {apiConfig.mode === 'live' && isSyncingLive && !isLiveAuthenticated && (
        <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-[#00F2FE]/35 bg-[#161B22] p-4 text-xs font-semibold text-slate-200">
          <Loader2 className="h-4 w-4 animate-spin text-[#00F2FE]" />
          <span>Načítám aktuální stav soutěže z Google Sheets...</span>
        </div>
      )}

      {apiConfig.mode === 'live' && liveLoadError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-rose-400" />
            <span>Chyba komunikace se serverem: {liveLoadError}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshLiveState()}
              className="rounded-xl bg-[#00F2FE] px-3 py-1.5 font-bold text-[#0B0E14]"
            >
              Zkusit znovu
            </button>
            <button
              type="button"
              onClick={() => handleChangeApiConfig('mock', apiConfig.liveApiUrl)}
              className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-1.5 font-semibold text-slate-200"
            >
              Mock demo
            </button>
          </div>
        </div>
      )}

      {isAuthenticated && currentPlayer && activeScreen === 'betting' && (
        <BettingPage
          db={db}
          currentPlayer={currentPlayer}
          selectedLeagueId={selectedLeagueId}
          onSelectLeague={setSelectedLeagueId}
          onSavePredictions={handleSavePredictions}
          onOpenAdmin={() => setActiveScreen('admin')}
          onQuickSync={handleSyncExternalSchedule}
        />
      )}

      {isAuthenticated && currentPlayer && activeScreen === 'matches' && (
        <MatchesPage
          db={db}
          currentPlayer={currentPlayer}
          selectedLeagueId={selectedLeagueId}
          onSelectLeague={setSelectedLeagueId}
        />
      )}

      {isAuthenticated && currentPlayer && activeScreen === 'standings' && (
        <StandingsPage
          db={db}
          currentPlayer={currentPlayer}
          selectedLeagueId={selectedLeagueId}
          onSelectLeague={setSelectedLeagueId}
        />
      )}

      {(activeScreen === 'onboarding' || !isAuthenticated) && (
        <OnboardingPage
          db={db}
          currentPlayer={currentPlayer}
          isAuthenticated={isAuthenticated}
          apiMode={apiConfig.mode}
          liveApiUrl={apiConfig.liveApiUrl}
          sessionToken={sessionToken}
          initialInviteToken={invitePreviewOverride}
          onClaimInvite={handleClaimInvite}
          onRevokeCurrentSession={handleRevokeCurrentSession}
          onSwitchMode={(nextMode) =>
            handleChangeApiConfig(nextMode, apiConfig.liveApiUrl)
          }
          onGoToBetting={() => setActiveScreen('betting')}
          platform={platform}
          canInstallPrompt={Boolean(installPromptEvent)}
          onTriggerInstall={handleTriggerInstall}
          pushEnabled={pushEnabled}
          onTogglePush={() => void handleTogglePush()}
        />
      )}

      {isAuthenticated && currentPlayer && activeScreen === 'admin' && (
        <AdminPage
          db={db}
          currentPlayer={currentPlayer}
          selectedLeagueId={selectedLeagueId}
          onCreateLeague={(inp) => void handleCreateLeague(inp)}
          onToggleLeagueStatus={(id, st) => void handleToggleLeagueStatus(id, st)}
          onCreateMatchday={(inp) => void handleCreateMatchday(inp)}
          onUpdateMatchday={(id, p) => void handleUpdateMatchday(id, p)}
          onCreateMatch={handleCreateMatch}
          onOverrideMatch={(id, p) => void handleOverrideMatch(id, p)}
          onGenerateInvite={handleGenerateInvite}
          onCreatePlayer={handleCreatePlayer}
          onUpdateScoringConfig={(cfg) => void handleUpdateScoringConfig(cfg)}
          onOpenInvitePreview={(token) => {
            setInvitePreviewOverride(token);
            setActiveScreen('onboarding');
          }}
          apiMode={apiConfig.mode}
          liveApiUrl={apiConfig.liveApiUrl}
          onChangeApiConfig={handleChangeApiConfig}
          onSyncExternalSchedule={handleSyncExternalSchedule}
          onTriggerRemindersPreview={handleTriggerRemindersPreview}
        />
      )}
    </AppShell>
  );
}

export default App;
