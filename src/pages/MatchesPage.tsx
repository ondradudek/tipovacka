import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Info, Lock, Radio } from 'lucide-react';
import {
  LeagueSelector,
  ManualOverrideBadge,
  MatchdayStatusBadge,
  MatchdayTypeBadge,
  MatchStateBadge,
} from '../components';
import {
  calculateMatchPointsBreakdown,
  DEFAULT_ROUND_VISIBILITY_DAYS,
  DEFAULT_SCORING_CONFIG,
  formatLocalDateTime,
  formatPointsBreakdownText,
  getNextUpcomingHiddenMatchday,
  getVisibilityUnlockDateIso,
  getVisibleMatchdays,
  resolveTeamName,
} from '../services';
import type { Players, TipovackaDatabase } from '../types';

interface MatchesPageProps {
  db: TipovackaDatabase;
  currentPlayer: Players;
  selectedLeagueId: string;
  onSelectLeague: (leagueId: string) => void;
}

export const MatchesPage: React.FC<MatchesPageProps> = ({
  db,
  currentPlayer,
  selectedLeagueId,
  onSelectLeague,
}) => {
  const leagueMatchdays = useMemo(() => {
    const visible = getVisibleMatchdays(db.Matchdays, selectedLeagueId);
    return visible.sort((a, b) => {
      const rank = (s: string) => (s === 'locked' ? 0 : s === 'open' ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      if (a.status === 'open') {
        return new Date(a.first_kickoff_at).getTime() - new Date(b.first_kickoff_at).getTime();
      }
      return new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime();
    });
  }, [db.Matchdays, selectedLeagueId]);

  const nextHiddenMatchday = useMemo(() => {
    return getNextUpcomingHiddenMatchday(db.Matchdays, selectedLeagueId);
  }, [db.Matchdays, selectedLeagueId]);

  const [selectedMatchdayId, setSelectedMatchdayId] = useState<string>('');
  const [expandedMatchIds, setExpandedMatchIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const valid = leagueMatchdays.some((m) => m.matchday_id === selectedMatchdayId);
    if (!valid) {
      // Upřednostníme uzamčené kolo s LIVE zápasy, poté locked, poté nejbližší open, poté poslední scored
      const withLive = leagueMatchdays.find((md) =>
        db.Matches.some((m) => m.matchday_id === md.matchday_id && m.match_state === 'live')
      );
      const locked = leagueMatchdays.find((md) => md.status === 'locked');
      const open = leagueMatchdays.find((md) => md.status === 'open');
      const scored = leagueMatchdays.find((md) => md.status === 'scored');
      setSelectedMatchdayId(
        withLive?.matchday_id ??
          locked?.matchday_id ??
          open?.matchday_id ??
          scored?.matchday_id ??
          leagueMatchdays[0]?.matchday_id ??
          ''
      );
    }
  }, [leagueMatchdays, selectedMatchdayId, db.Matches]);

  const activeMatchday =
    leagueMatchdays.find((md) => md.matchday_id === selectedMatchdayId) ?? null;

  const scoringConfig = useMemo(() => {
    return (
      db.Scoring_Config.find((c) => c.league_id === selectedLeagueId) ?? {
        league_id: selectedLeagueId,
        ...DEFAULT_SCORING_CONFIG,
      }
    );
  }, [db.Scoring_Config, selectedLeagueId]);

  const roundMatches = useMemo(() => {
    if (!activeMatchday) return [];
    return db.Matches.filter((m) => m.matchday_id === activeMatchday.matchday_id).sort(
      (a, b) => new Date(a.kickoff_at).getTime() - new Date(b.kickoff_at).getTime()
    );
  }, [db.Matches, activeMatchday]);

  const leaguePlayers = useMemo(() => {
    const ids = new Set(
      db.League_Players.filter((lp) => lp.league_id === selectedLeagueId).map(
        (lp) => lp.player_id
      )
    );
    return db.Players.filter((p) => ids.has(p.player_id) && p.is_active);
  }, [db.League_Players, db.Players, selectedLeagueId]);

  const hasLiveInRound = roundMatches.some((m) => m.match_state === 'live');
  const isRoundRevealed = activeMatchday
    ? activeMatchday.status !== 'open' ||
      Date.now() >= new Date(activeMatchday.deadline_at).getTime()
    : false;

  const toggleExpand = (matchId: string) => {
    setExpandedMatchIds((prev) => ({ ...prev, [matchId]: !prev[matchId] }));
  };

  return (
    <div className="space-y-4">
      <LeagueSelector
        leagues={db.Leagues.filter((l) => l.status === 'active')}
        selectedLeagueId={selectedLeagueId}
        onSelect={onSelectLeague}
        scoringConfigs={db.Scoring_Config}
      />

      {/* Přepínač kol */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {leagueMatchdays.map((md) => {
          const active = md.matchday_id === activeMatchday?.matchday_id;
          const mdHasLive = db.Matches.some(
            (m) => m.matchday_id === md.matchday_id && m.match_state === 'live'
          );
          return (
            <button
              key={md.matchday_id}
              type="button"
              onClick={() => setSelectedMatchdayId(md.matchday_id)}
              className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition min-h-[44px] ${
                active
                  ? 'border-[#00F2FE] bg-[#00F2FE]/10 text-white'
                  : 'border-[#30363D] bg-[#161B22] text-slate-300 hover:border-slate-500'
              }`}
            >
              {mdHasLive && <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />}
              <span>{md.code}</span>
              <MatchdayStatusBadge status={md.status} />
            </button>
          );
        })}
      </div>

      {/* Architektonické pravidlo pro LIVE stav */}
      {hasLiveInRound && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-100">
          <Radio className="mt-0.5 h-4 w-4 shrink-0 text-rose-400 animate-pulse" />
          <div>
            <span className="font-bold text-rose-300">Živé zápasy (LIVE): </span>
            Průběžné skóre a orientační body jsou pouze informativní. Celková tabulka pořadí a
            zápisy do <code className="text-rose-200">Round_Summary</code> se provedou až po
            přechodu utkání do stavu <code className="text-rose-200">finished</code>.
          </div>
        </div>
      )}

      {activeMatchday && (
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-extrabold text-white">{activeMatchday.code}</h2>
            <MatchdayTypeBadge type={activeMatchday.matchday_type} />
          </div>
          {activeMatchday.last_synced_at && (
            <span className="text-[11px] text-slate-400">
              Sync: {formatLocalDateTime(activeMatchday.last_synced_at)}
            </span>
          )}
        </div>
      )}

      {/* Karty zápasů */}
      {roundMatches.length === 0 && (
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-6 text-center text-sm text-slate-300">
          {nextHiddenMatchday ? (
            <>
              Nejbližší budoucí kolo (<strong className="text-white">{nextHiddenMatchday.code}</strong>) se
              zobrazí {DEFAULT_ROUND_VISIBILITY_DAYS} dní před výkopem (od{' '}
              <span className="text-[#00F2FE]">
                {formatLocalDateTime(getVisibilityUnlockDateIso(nextHiddenMatchday.first_kickoff_at))}
              </span>
              ).
            </>
          ) : (
            <>
              Zatím nejsou načteny žádné zápasy pro vybranou ligu. Administrátor je může stáhnout v
              záložce <strong className="text-[#00F2FE]">Admin → Sync API</strong>.
            </>
          )}
        </div>
      )}
      <div className="space-y-3">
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

          const myPrediction = db.Predictions.find(
            (p) => p.match_id === match.match_id && p.player_id === currentPlayer.player_id
          );

          const hasScore = match.home_goals !== null && match.away_goals !== null;
          const canComputePreview =
            hasScore && (match.match_state === 'finished' || match.match_state === 'live');

          const myBreakdown =
            canComputePreview && myPrediction && match.home_goals !== null && match.away_goals !== null
              ? calculateMatchPointsBreakdown(
                  match.home_goals,
                  match.away_goals,
                  myPrediction.pred_home_goals,
                  myPrediction.pred_away_goals,
                  scoringConfig
                )
              : null;

          const expanded = Boolean(expandedMatchIds[match.match_id]);

          return (
            <div
              key={match.match_id}
              className={`rounded-2xl border bg-[#161B22] p-4 ${
                match.match_state === 'live'
                  ? 'border-rose-500/45 shadow-lg'
                  : match.match_state === 'finished'
                    ? 'border-[#30363D]'
                    : 'border-[#30363D]/80'
              }`}
            >
              {/* Horní řádek stavu */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">
                  {formatLocalDateTime(match.kickoff_at)}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {match.manual_override && <ManualOverrideBadge />}
                  <MatchStateBadge state={match.match_state} />
                </div>
              </div>

              {/* Týmy a skóre */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="text-right text-sm font-bold text-white sm:text-base">
                  {homeName}
                </div>
                <div className="flex min-w-[78px] items-center justify-center rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2 text-lg font-black tabular-nums text-white">
                  {hasScore ? `${match.home_goals} : ${match.away_goals}` : '– : –'}
                </div>
                <div className="text-left text-sm font-bold text-white sm:text-base">
                  {awayName}
                </div>
              </div>

              {/* Tip přihlášeného hráče & rozpad bodů */}
              <div className="mt-3 rounded-xl border border-[#30363D] bg-[#0B0E14] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Váš tip:{' '}
                    <strong className="text-white tabular-nums">
                      {myPrediction
                        ? `${myPrediction.pred_home_goals}:${myPrediction.pred_away_goals}`
                        : 'Nezadáno'}
                    </strong>
                  </span>

                  {myBreakdown ? (
                    <span
                      className={`font-bold ${
                        match.match_state === 'live'
                          ? 'text-[#00F2FE]'
                          : myBreakdown.totalPts >= 11
                            ? 'text-[#00E676]'
                            : myBreakdown.totalPts > 0
                              ? 'text-slate-100'
                              : 'text-slate-500'
                      }`}
                    >
                      {match.match_state === 'live' ? 'Orientačně: ' : ''}
                      {formatPointsBreakdownText(myBreakdown)}
                    </span>
                  ) : (
                    <span className="text-slate-500">Čeká na výsledek</span>
                  )}
                </div>

                {match.match_state === 'live' && myBreakdown && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Info className="h-3.5 w-3.5 shrink-0 text-[#00F2FE]" />
                    <span>
                      Orientační LIVE náhled — nezapisuje se do tabulky pořadí před stavem finished.
                    </span>
                  </div>
                )}
              </div>

              {/* Rozbalení tipů ostatních hráčů */}
              <div className="mt-2.5">
                {!isRoundRevealed ? (
                  <div className="flex items-center justify-center gap-1.5 py-1.5 text-xs text-slate-500">
                    <Lock className="h-3.5 w-3.5" />
                    Tipy ostatních hráčů jsou utajeny do uzávěrky
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleExpand(match.match_id)}
                      className="flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#30363D] bg-[#0B0E14]/60 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-[#00F2FE]/50 hover:text-white"
                    >
                      <span>{expanded ? 'Skrýt tipy hráčů' : 'Zobrazit tipy a body hráčů'}</span>
                      {expanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>

                    {expanded && (
                      <div className="mt-2.5 divide-y divide-[#30363D]/60 rounded-xl border border-[#30363D] bg-[#0B0E14] px-3">
                        {leaguePlayers.map((player) => {
                          const pred = db.Predictions.find(
                            (p) =>
                              p.match_id === match.match_id && p.player_id === player.player_id
                          );
                          const breakdown =
                            canComputePreview &&
                            pred &&
                            match.home_goals !== null &&
                            match.away_goals !== null
                              ? calculateMatchPointsBreakdown(
                                  match.home_goals,
                                  match.away_goals,
                                  pred.pred_home_goals,
                                  pred.pred_away_goals,
                                  scoringConfig
                                )
                              : null;

                          return (
                            <div
                              key={player.player_id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-semibold ${
                                    player.player_id === currentPlayer.player_id
                                      ? 'text-[#00F2FE]'
                                      : 'text-slate-200'
                                  }`}
                                >
                                  {player.display_name}
                                </span>
                                <span className="rounded border border-[#30363D] bg-[#161B22] px-2 py-0.5 font-bold tabular-nums text-white">
                                  {pred ? `${pred.pred_home_goals}:${pred.pred_away_goals}` : '–'}
                                </span>
                              </div>
                              <div className="text-[11px] font-medium text-slate-400">
                                {breakdown ? (
                                  <span
                                    className={
                                      breakdown.isExact
                                        ? 'font-bold text-[#00E676]'
                                        : breakdown.totalPts > 0
                                          ? 'text-slate-200'
                                          : 'text-slate-500'
                                    }
                                  >
                                    {formatPointsBreakdownText(breakdown)}
                                  </span>
                                ) : (
                                  '–'
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
