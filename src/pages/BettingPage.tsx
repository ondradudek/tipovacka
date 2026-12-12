import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  EyeOff,
  Lock,
  Save,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  CountdownBanner,
  LeagueSelector,
  MatchdayStatusBadge,
  MatchdayTypeBadge,
  MatchStateBadge,
  ScoreStepper,
} from '../components';
import {
  clearDraftsForMatches,
  DEFAULT_ROUND_VISIBILITY_DAYS,
  formatLocalDateTime,
  getNextUpcomingHiddenMatchday,
  getVisibilityUnlockDateIso,
  getVisibleMatchdays,
  loadPredictionDrafts,
  resolveTeamName,
  savePredictionDrafts,
  type DraftMap,
} from '../services';
import type { MatchdayFilterMode, Players, TipovackaDatabase } from '../types';

interface BettingPageProps {
  db: TipovackaDatabase;
  currentPlayer: Players;
  selectedLeagueId: string;
  onSelectLeague: (leagueId: string) => void;
  onSavePredictions: (
    matchdayId: string,
    entries: Array<{ match_id: string; pred_home_goals: number; pred_away_goals: number }>
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenAdmin?: () => void;
  onQuickSync?: () => Promise<{ ok: boolean; message: string }>;
}

export const BettingPage: React.FC<BettingPageProps> = ({
  db,
  currentPlayer,
  selectedLeagueId,
  onSelectLeague,
  onSavePredictions,
  onOpenAdmin,
  onQuickSync,
}) => {
  const [filterMode, setFilterMode] = useState<MatchdayFilterMode>('regular');
  const [selectedMatchdayId, setSelectedMatchdayId] = useState<string>('');
  const [drafts, setDrafts] = useState<DraftMap>(() =>
    loadPredictionDrafts(currentPlayer.player_id)
  );
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isQuickSyncing, setIsQuickSyncing] = useState(false);
  const [quickSyncNotice, setQuickSyncNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setDrafts(loadPredictionDrafts(currentPlayer.player_id));
    setSaveFeedback(null);
  }, [currentPlayer.player_id]);

  const visibleMatchdays = useMemo(() => {
    return getVisibleMatchdays(db.Matchdays, selectedLeagueId, nowMs);
  }, [db.Matchdays, selectedLeagueId, nowMs]);

  const nextHiddenMatchday = useMemo(() => {
    return getNextUpcomingHiddenMatchday(db.Matchdays, selectedLeagueId, nowMs);
  }, [db.Matchdays, selectedLeagueId, nowMs]);

  const leagueMatchdays = useMemo(() => {
    return visibleMatchdays
      .filter((md) => {
        if (filterMode === 'regular') {
          if (md.matchday_type !== 'regular') return false;
        } else if (md.matchday_type !== 'postponed' && md.matchday_type !== 'special') {
          return false;
        }
        // V Tipování nezobrazujeme prázdná historická dohraná kola z období před startem soutěže
        if (md.status === 'scored') {
          return db.Round_Summary.some((rs) => rs.matchday_id === md.matchday_id);
        }
        return true;
      })
      .sort((a, b) => {
        // Otevřená kola řadíme od nejbližšího výkopu, uzavřená/vyhodnocená od nejnovějšího
        if (a.status === 'open' && b.status !== 'open') return -1;
        if (a.status !== 'open' && b.status === 'open') return 1;
        if (a.status === 'open' && b.status === 'open') {
          return new Date(a.first_kickoff_at).getTime() - new Date(b.first_kickoff_at).getTime();
        }
        return new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime();
      });
  }, [visibleMatchdays, db.Round_Summary, filterMode]);

  useEffect(() => {
    const stillValid = leagueMatchdays.some((m) => m.matchday_id === selectedMatchdayId);
    if (!stillValid) {
      const openRounds = leagueMatchdays
        .filter((m) => m.status === 'open')
        .sort((a, b) => new Date(a.deadline_at).getTime() - new Date(b.deadline_at).getTime());
      setSelectedMatchdayId(openRounds[0]?.matchday_id ?? leagueMatchdays[0]?.matchday_id ?? '');
    }
  }, [leagueMatchdays, selectedMatchdayId]);

  const activeMatchday = leagueMatchdays.find((m) => m.matchday_id === selectedMatchdayId) ?? null;

  const roundMatches = useMemo(() => {
    if (!activeMatchday) return [];
    return db.Matches.filter((m) => m.matchday_id === activeMatchday.matchday_id).sort(
      (a, b) => new Date(a.kickoff_at).getTime() - new Date(b.kickoff_at).getTime()
    );
  }, [db.Matches, activeMatchday]);

  const leagueMembers = useMemo(() => {
    const memberIds = new Set(
      db.League_Players.filter((lp) => lp.league_id === selectedLeagueId).map(
        (lp) => lp.player_id
      )
    );
    return db.Players.filter((p) => memberIds.has(p.player_id) && p.is_active);
  }, [db.League_Players, db.Players, selectedLeagueId]);

  const isLocked = useMemo(() => {
    if (!activeMatchday) return true;
    const deadlineMs = new Date(activeMatchday.deadline_at).getTime();
    return activeMatchday.status !== 'open' || nowMs >= deadlineMs;
  }, [activeMatchday, nowMs]);

  const getPredictionValues = (matchId: string): {
    home: string;
    away: string;
    status: 'draft' | 'synced' | 'empty';
  } => {
    const localDraft = drafts[matchId];
    if (localDraft) {
      return {
        home: localDraft.homeGoals,
        away: localDraft.awayGoals,
        status: 'draft',
      };
    }
    const serverPred = db.Predictions.find(
      (p) => p.match_id === matchId && p.player_id === currentPlayer.player_id
    );
    if (serverPred) {
      return {
        home: String(serverPred.pred_home_goals),
        away: String(serverPred.pred_away_goals),
        status: 'synced',
      };
    }
    return { home: '', away: '', status: 'empty' };
  };

  const handleScoreChange = (matchId: string, side: 'home' | 'away', val: string) => {
    if (isLocked) return;
    setSaveFeedback(null);
    const current = getPredictionValues(matchId);
    const nextHome = side === 'home' ? val : current.home;
    const nextAway = side === 'away' ? val : current.away;

    const nextDrafts: DraftMap = {
      ...drafts,
      [matchId]: {
        homeGoals: nextHome,
        awayGoals: nextAway,
        state: 'draft',
        updatedAt: new Date().toISOString(),
      },
    };
    setDrafts(nextDrafts);
    savePredictionDrafts(currentPlayer.player_id, nextDrafts);
  };

  const tipableMatches = roundMatches.filter((m) => m.match_state !== 'postponed');

  const missingTipsCount = tipableMatches.filter((m) => {
    const vals = getPredictionValues(m.match_id);
    return vals.home === '' || vals.away === '';
  }).length;

  const unsavedDraftCount = useMemo(() => {
    return roundMatches.filter((m) => Boolean(drafts[m.match_id])).length;
  }, [roundMatches, drafts]);

  const handleSubmitRound = async () => {
    if (!activeMatchday || isLocked || isSaving) return;

    const entries: Array<{ match_id: string; pred_home_goals: number; pred_away_goals: number }> = [];
    const submittedMatchIds: string[] = [];

    for (const match of tipableMatches) {
      const vals = getPredictionValues(match.match_id);
      if (vals.home !== '' && vals.away !== '') {
        entries.push({
          match_id: match.match_id,
          pred_home_goals: Number(vals.home),
          pred_away_goals: Number(vals.away),
        });
        submittedMatchIds.push(match.match_id);
      }
    }

    if (entries.length === 0) {
      setSaveFeedback({
        ok: false,
        text: 'Vyplňte prosím alespoň jeden kompletní tip (domácí i hosté).',
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await onSavePredictions(activeMatchday.matchday_id, entries);
      if (res.ok) {
        const remainingDrafts = clearDraftsForMatches(currentPlayer.player_id, submittedMatchIds);
        setDrafts(remainingDrafts);
        setSaveFeedback({
          ok: true,
          text: `Uloženo ${entries.length} ${
            entries.length === 1 ? 'tip' : entries.length < 5 ? 'tipy' : 'tipů'
          } pro kolo ${activeMatchday.code}.`,
        });
      } else {
        setSaveFeedback({
          ok: false,
          text: res.error ?? 'Nepodařilo se uložit tipy na server.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const otherLeagueCount = visibleMatchdays.filter(
    (md) =>
      (md.matchday_type === 'postponed' || md.matchday_type === 'special') &&
      (md.status !== 'scored' || db.Round_Summary.some((rs) => rs.matchday_id === md.matchday_id))
  ).length;

  return (
    <div className="space-y-4">
      {/* Výběr ligy */}
      <LeagueSelector
        leagues={db.Leagues.filter((l) => l.status === 'active')}
        selectedLeagueId={selectedLeagueId}
        onSelect={onSelectLeague}
        scoringConfigs={db.Scoring_Config}
      />

      {/* Segmentový přepínač Běžná kola vs Odložená & Speciální */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#30363D] bg-[#161B22] p-1">
        <button
          type="button"
          onClick={() => setFilterMode('regular')}
          className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold transition-all sm:text-sm ${
            filterMode === 'regular'
              ? 'bg-[#00F2FE] text-[#0B0E14] shadow-cyan'
              : 'text-slate-300 hover:bg-[#1C222B]'
          }`}
        >
          Běžná kola
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('other')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all sm:text-sm ${
            filterMode === 'other'
              ? 'bg-[#00F2FE] text-[#0B0E14] shadow-cyan'
              : 'text-slate-300 hover:bg-[#1C222B]'
          }`}
        >
          <span>Odložená & Speciální</span>
          {otherLeagueCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                filterMode === 'other'
                  ? 'bg-[#0B0E14]/20 text-[#0B0E14]'
                  : 'bg-[#00F2FE]/15 text-[#00F2FE]'
              }`}
            >
              {otherLeagueCount}
            </span>
          )}
        </button>
      </div>

      {/* Výběr kola v rámci filtru */}
      {leagueMatchdays.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {leagueMatchdays.map((md) => {
            const active = md.matchday_id === activeMatchday?.matchday_id;
            return (
              <button
                key={md.matchday_id}
                type="button"
                onClick={() => {
                  setSelectedMatchdayId(md.matchday_id);
                  setSaveFeedback(null);
                }}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition min-h-[44px] ${
                  active
                    ? 'border-[#00F2FE] bg-[#00F2FE]/10 text-white'
                    : 'border-[#30363D] bg-[#161B22] text-slate-300 hover:border-slate-500'
                }`}
              >
                <span>{md.code}</span>
                <MatchdayStatusBadge status={md.status} />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-300">
            {nextHiddenMatchday && filterMode === 'regular'
              ? `Nejbližší kolo (${nextHiddenMatchday.code}) má výkop ${formatLocalDateTime(
                  nextHiddenMatchday.first_kickoff_at
                )} a automaticky se odemkne ${DEFAULT_ROUND_VISIBILITY_DAYS} dní před výkopem (od ${formatLocalDateTime(
                  getVisibilityUnlockDateIso(nextHiddenMatchday.first_kickoff_at)
                )}).`
              : db.Matchdays.some((md) => md.league_id === selectedLeagueId)
                ? 'V této kategorii zatím nejsou žádná otevřená kola.'
                : 'Pro tuto ligu zatím nejsou načtena žádná kola ani zápasy.'}
          </p>
          {quickSyncNotice && (
            <div className="rounded-xl border border-[#00F2FE]/35 bg-[#00F2FE]/10 px-3 py-2 text-xs font-semibold text-[#00F2FE]">
              {quickSyncNotice}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!db.Matchdays.some((md) => md.league_id === selectedLeagueId) &&
            currentPlayer.role === 'admin' &&
            onQuickSync ? (
              <>
                <button
                  type="button"
                  disabled={isQuickSyncing}
                  onClick={async () => {
                    setIsQuickSyncing(true);
                    try {
                      const res = await onQuickSync();
                      setQuickSyncNotice(res.message);
                    } finally {
                      setIsQuickSyncing(false);
                    }
                  }}
                  className="rounded-xl bg-[#00E676] px-4 py-2 text-xs font-extrabold text-[#0B0E14] disabled:opacity-60"
                >
                  {isQuickSyncing ? 'Synchronizuji API...' : 'Načíst zápasy z football-data.org'}
                </button>
                {onOpenAdmin && (
                  <button
                    type="button"
                    onClick={onOpenAdmin}
                    className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-4 py-2 text-xs font-bold text-slate-200"
                  >
                    Otevřít Admin
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setFilterMode(filterMode === 'regular' ? 'other' : 'regular')}
                className="rounded-xl border border-[#00F2FE]/40 bg-[#00F2FE]/10 px-4 py-2 text-xs font-bold text-[#00F2FE]"
              >
                Přepnout na {filterMode === 'regular' ? 'Odložená & Speciální' : 'Běžná kola'}
              </button>
            )}
          </div>
        </div>
      )}

      {activeMatchday && (
        <>
          {/* Odpočet do deadline_at */}
          <CountdownBanner
            matchday={activeMatchday}
            missingCount={missingTipsCount}
            totalTipableMatches={tipableMatches.length}
          />

          {/* Hlavička aktivního kola */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-white">{activeMatchday.code}</h2>
              <MatchdayTypeBadge type={activeMatchday.matchday_type} />
            </div>
            <span className="text-xs text-slate-400">
              {roundMatches.length} {roundMatches.length === 1 ? 'zápas' : roundMatches.length < 5 ? 'zápasy' : 'zápasů'}
            </span>
          </div>

          {/* Seznam zápasů pro zadání tipu */}
          <div className="space-y-2.5">
            {roundMatches.map((match) => {
              const homeName = resolveTeamName(
                match.home_external_team_id,
                match.home_team,
                db.Team_Aliases
              );
              const awayName = resolveTeamName(
                match.away_external_team_id,
                match.away_team,
                db.Team_Aliases
              );
              const vals = getPredictionValues(match.match_id);
              const isPostponed = match.match_state === 'postponed';
              const accentState =
                vals.status === 'synced' ? 'saved' : vals.status === 'draft' ? 'draft' : 'default';

              return (
                <div
                  key={match.match_id}
                  className={`rounded-2xl border bg-[#161B22] p-3.5 transition ${
                    vals.status === 'synced'
                      ? 'border-[#00E676]/40'
                      : vals.status === 'draft'
                        ? 'border-[#00F2FE]/50'
                        : 'border-[#30363D]'
                  }`}
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-400">
                      Výkop: {formatLocalDateTime(match.kickoff_at)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {vals.status === 'synced' && !isPostponed && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00E676]/35 bg-[#00E676]/10 px-2 py-0.5 text-[10px] font-bold text-[#00E676]">
                          <CheckCircle2 className="h-3 w-3" />
                          Uloženo
                        </span>
                      )}
                      {vals.status === 'draft' && !isPostponed && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00F2FE]/35 bg-[#00F2FE]/10 px-2 py-0.5 text-[10px] font-bold text-[#00F2FE]">
                          <CloudOff className="h-3 w-3" />
                          Lokální koncept
                        </span>
                      )}
                      <MatchStateBadge state={match.match_state} />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-1 items-center justify-between gap-2 sm:justify-start">
                      <span className="text-sm font-bold text-white sm:text-base">
                        {homeName}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">vs</span>
                      <span className="text-sm font-bold text-white sm:text-base">
                        {awayName}
                      </span>
                    </div>

                    {isPostponed ? (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
                        Odloženo do kola Dohrávka
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-2">
                        <ScoreStepper
                          value={vals.home}
                          onChange={(v) => handleScoreChange(match.match_id, 'home', v)}
                          disabled={isLocked}
                          ariaLabel={`Tip gólů ${homeName}`}
                          accentState={accentState}
                        />
                        <span className="text-base font-extrabold text-slate-500">:</span>
                        <ScoreStepper
                          value={vals.away}
                          onChange={(v) => handleScoreChange(match.match_id, 'away', v)}
                          disabled={isLocked}
                          ariaLabel={`Tip gólů ${awayName}`}
                          accentState={accentState}
                        />
                      </div>
                    )}
                  </div>

                  {/* U ukončených či živých zápasů zobraz i skutečné skóre */}
                  {(match.match_state === 'live' || match.match_state === 'finished') &&
                    match.home_goals !== null &&
                    match.away_goals !== null && (
                      <div className="mt-2.5 flex items-center justify-between border-t border-[#30363D]/70 pt-2 text-xs">
                        <span className="text-slate-400">
                          {match.match_state === 'live' ? 'Průběžné skóre:' : 'Konečný výsledek:'}
                        </span>
                        <span className="font-extrabold tabular-nums text-white">
                          {homeName} {match.home_goals} : {match.away_goals} {awayName}
                        </span>
                      </div>
                    )}
                </div>
              );
            })}
          </div>

          {/* Tlačítko Uložit tipy (jen před uzávěrkou) */}
          {!isLocked && (
            <div className="sticky bottom-16 z-20 rounded-2xl border border-[#30363D] bg-[#0B0E14]/95 p-3 backdrop-blur-md">
              {saveFeedback && (
                <div
                  className={`mb-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    saveFeedback.ok
                      ? 'border-[#00E676]/40 bg-[#00E676]/15 text-[#00E676]'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>{saveFeedback.text}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  {unsavedDraftCount > 0 ? (
                    <span className="font-semibold text-[#00F2FE]">
                      Máte {unsavedDraftCount} neodeslaných lokálních konceptů v prohlížeči.
                    </span>
                  ) : (
                    <span>Tipy jsou synchronizované. Do uzávěrky je můžete kdykoliv upravit.</span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSubmitRound}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E676] px-5 py-2.5 text-sm font-extrabold text-[#0B0E14] shadow-emerald transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 sm:w-auto"
                >
                  <Save className="h-4 w-4" />
                  {isSaving ? 'Ukládám...' : 'Uložit tipy'}
                </button>
              </div>
            </div>
          )}

          {/* Blind Until Lock sekce (utajené vs odkryté tipy soupeřů) */}
          <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isLocked ? (
                  <Users className="h-4 w-4 text-[#00F2FE]" />
                ) : (
                  <EyeOff className="h-4 w-4 text-[#00F2FE]" />
                )}
                <h3 className="text-sm font-bold text-white">
                  {isLocked
                    ? 'Odkryté tipy všech hráčů v kole'
                    : 'Tipy ostatních hráčů (Blind Until Lock)'}
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                {isLocked
                  ? 'Uzávěrka proběhla — kompletní matice'
                  : 'Odkryje se automaticky po uzávěrce'}
              </span>
            </div>

            {!isLocked ? (
              <div className="space-y-2">
                {leagueMembers
                  .filter((p) => p.player_id !== currentPlayer.player_id)
                  .map((player) => (
                    <div
                      key={player.player_id}
                      className="flex items-center justify-between rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2.5"
                    >
                      <span className="text-sm font-medium text-slate-200">
                        {player.display_name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#30363D] bg-[#161B22] px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                        <Lock className="h-3 w-3 text-[#00F2FE]" />
                        Utajeno do uzávěrky
                      </span>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#30363D] text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Zápas</th>
                      {leagueMembers.map((p) => (
                        <th
                          key={p.player_id}
                          className={`px-2 py-2 text-center font-semibold ${
                            p.player_id === currentPlayer.player_id ? 'text-[#00F2FE]' : ''
                          }`}
                        >
                          {p.display_name.split(' ')[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#30363D]/60">
                    {roundMatches.map((match) => {
                      const homeName = resolveTeamName(
                        match.home_external_team_id,
                        match.home_team,
                        db.Team_Aliases
                      );
                      const awayName = resolveTeamName(
                        match.away_external_team_id,
                        match.away_team,
                        db.Team_Aliases
                      );
                      return (
                        <tr key={match.match_id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-slate-200">
                              {homeName} – {awayName}
                            </div>
                            {match.home_goals !== null && match.away_goals !== null && (
                              <div className="text-[11px] text-[#00E676]">
                                Výsledek: {match.home_goals}:{match.away_goals}
                              </div>
                            )}
                          </td>
                          {leagueMembers.map((p) => {
                            const pred = db.Predictions.find(
                              (pr) =>
                                pr.match_id === match.match_id && pr.player_id === p.player_id
                            );
                            const isSelf = p.player_id === currentPlayer.player_id;
                            return (
                              <td key={p.player_id} className="px-2 py-2.5 text-center">
                                {pred ? (
                                  <span
                                    className={`inline-block rounded-lg border px-2 py-1 font-bold tabular-nums ${
                                      isSelf
                                        ? 'border-[#00F2FE]/40 bg-[#00F2FE]/10 text-[#00F2FE]'
                                        : 'border-[#30363D] bg-[#0B0E14] text-slate-200'
                                    }`}
                                  >
                                    {pred.pred_home_goals}:{pred.pred_away_goals}
                                  </span>
                                ) : (
                                  <span className="text-slate-600">–</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {nextHiddenMatchday && (
        <div className="rounded-xl border border-[#30363D] bg-[#161B22]/70 px-3.5 py-2.5 text-xs text-slate-400">
          Další kolo v rozpisu: <strong className="text-slate-200">{nextHiddenMatchday.code}</strong>{' '}
          (výkop {formatLocalDateTime(nextHiddenMatchday.first_kickoff_at)}) · zobrazí se{' '}
          {DEFAULT_ROUND_VISIBILITY_DAYS} dní před výkopem od{' '}
          <span className="text-[#00F2FE]">
            {formatLocalDateTime(getVisibilityUnlockDateIso(nextHiddenMatchday.first_kickoff_at))}
          </span>
          .
        </div>
      )}
    </div>
  );
};
