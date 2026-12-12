import React, { useMemo } from 'react';
import { Award, Ban, Coins, Crown, Info, Trophy } from 'lucide-react';
import { LeagueSelector, MatchdayTypeBadge } from '../components';
import { DEFAULT_SCORING_CONFIG } from '../services';
import type { LeaderboardRow, Players, TipovackaDatabase } from '../types';

interface StandingsPageProps {
  db: TipovackaDatabase;
  currentPlayer: Players;
  selectedLeagueId: string;
  onSelectLeague: (leagueId: string) => void;
}

export const StandingsPage: React.FC<StandingsPageProps> = ({
  db,
  currentPlayer,
  selectedLeagueId,
  onSelectLeague,
}) => {
  const scoringConfig = useMemo(() => {
    return (
      db.Scoring_Config.find((c) => c.league_id === selectedLeagueId) ?? {
        league_id: selectedLeagueId,
        ...DEFAULT_SCORING_CONFIG,
      }
    );
  }, [db.Scoring_Config, selectedLeagueId]);

  const scoredMatchdays = useMemo(() => {
    const summarizedMatchdayIds = new Set(db.Round_Summary.map((rs) => rs.matchday_id));
    return db.Matchdays.filter(
      (md) =>
        md.league_id === selectedLeagueId &&
        md.status === 'scored' &&
        summarizedMatchdayIds.has(md.matchday_id)
    ).sort(
      (a, b) => new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime()
    );
  }, [db.Matchdays, db.Round_Summary, selectedLeagueId]);

  const latestScoredMatchday = scoredMatchdays[0] ?? null;

  const hasLiveInLeague = useMemo(() => {
    const mdIds = new Set(
      db.Matchdays.filter((md) => md.league_id === selectedLeagueId).map(
        (md) => md.matchday_id
      )
    );
    return db.Matches.some((m) => mdIds.has(m.matchday_id) && m.match_state === 'live');
  }, [db.Matchdays, db.Matches, selectedLeagueId]);

  const leaderboard: LeaderboardRow[] = useMemo(() => {
    const scoredIds = new Set(scoredMatchdays.map((m) => m.matchday_id));
    const memberIds = db.League_Players.filter(
      (lp) => lp.league_id === selectedLeagueId
    ).map((lp) => lp.player_id);

    const rows: LeaderboardRow[] = memberIds
      .map((playerId) => {
        const player = db.Players.find((p) => p.player_id === playerId);
        if (!player || !player.is_active) return null;

        const playerSummaries = db.Round_Summary.filter(
          (rs) => rs.player_id === playerId && scoredIds.has(rs.matchday_id)
        );

        const latestSummary = latestScoredMatchday
          ? playerSummaries.find((s) => s.matchday_id === latestScoredMatchday.matchday_id)
          : undefined;

        const totalPoints = playerSummaries.reduce(
          (acc, s) => acc + s.total_round_points,
          0
        );
        const roundBonusesCount = playerSummaries.filter((s) => s.is_round_winner).length;
        const missedPenaltiesCount = playerSummaries.filter(
          (s) => s.missed_penalty < 0
        ).length;
        const totalStakeCzk = playerSummaries.reduce((acc, s) => acc + s.stake_czk, 0);

        return {
          playerId: player.player_id,
          displayName: player.display_name,
          role: player.role,
          currentRoundPoints: latestSummary?.total_round_points ?? 0,
          totalPoints,
          roundBonusesCount,
          missedPenaltiesCount,
          totalStakeCzk,
          playedRoundsCount: playerSummaries.filter((s) => s.stake_czk > 0).length,
        };
      })
      .filter((r): r is LeaderboardRow => r !== null);

    return rows.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.roundBonusesCount !== a.roundBonusesCount)
        return b.roundBonusesCount - a.roundBonusesCount;
      return a.displayName.localeCompare(b.displayName, 'cs');
    });
  }, [db.League_Players, db.Players, db.Round_Summary, scoredMatchdays, latestScoredMatchday, selectedLeagueId]);

  const totalBankCzk = leaderboard.reduce((acc, row) => acc + row.totalStakeCzk, 0);

  return (
    <div className="space-y-4">
      <LeagueSelector
        leagues={db.Leagues.filter((l) => l.status === 'active')}
        selectedLeagueId={selectedLeagueId}
        onSelect={onSelectLeague}
        scoringConfigs={db.Scoring_Config}
      />

      {/* Přehled bodování a banku ligy */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3">
          <div className="text-[11px] font-medium text-slate-400">Vyhodnoceno kol</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-white">
            {scoredMatchdays.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3">
          <div className="text-[11px] font-medium text-slate-400">Bank ligy</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-[#00E676]">
            {totalBankCzk} Kč
          </div>
        </div>
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3">
          <div className="text-[11px] font-medium text-slate-400">Bonus za kolo</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-[#00F2FE]">
            +{scoringConfig.round_winner_bonus_pts} b.
          </div>
        </div>
        <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3">
          <div className="text-[11px] font-medium text-slate-400">Penále neúčast</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-rose-400">
            {scoringConfig.missed_round_penalty_pts} b.
          </div>
        </div>
      </div>

      {hasLiveInLeague && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00F2FE]/30 bg-[#00F2FE]/10 p-3 text-xs text-slate-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#00F2FE]" />
          <span>
            V lize právě probíhají zápasy <strong className="text-white">LIVE</strong>. Body do
            žebříčku se započítají až po jejich ukončení (<code className="text-[#00F2FE]">finished</code>).
          </span>
        </div>
      )}

      {/* Hlavní tabulka pořadí */}
      <section className="overflow-hidden rounded-2xl border border-[#30363D] bg-[#161B22]">
        <div className="flex items-center justify-between border-b border-[#30363D] px-4 py-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#00F2FE]" />
            <h2 className="text-sm font-bold text-white">Ligové pořadí</h2>
          </div>
          {latestScoredMatchday && (
            <span className="text-xs text-slate-400">
              Poslední kolo: <strong className="text-slate-200">{latestScoredMatchday.code}</strong>
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#30363D] bg-[#0B0E14]/60 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-3.5 py-2.5 font-semibold">#</th>
                <th className="px-3 py-2.5 font-semibold">Hráč</th>
                <th className="px-2.5 py-2.5 text-center font-semibold">Poslední kolo</th>
                <th className="px-2.5 py-2.5 text-center font-semibold">
                  Bonus +{scoringConfig.round_winner_bonus_pts}
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold">
                  Penále {scoringConfig.missed_round_penalty_pts}
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold">Vklady</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Celkem b.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#30363D]/60">
              {leaderboard.map((row, index) => {
                const isMe = row.playerId === currentPlayer.player_id;
                const isFirst = index === 0;
                return (
                  <tr
                    key={row.playerId}
                    className={
                      isMe ? 'bg-[#00F2FE]/8' : 'hover:bg-[#1C222B]/60'
                    }
                  >
                    <td className="px-3.5 py-3 font-extrabold tabular-nums">
                      {isFirst ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#00F2FE]/15 text-[#00F2FE]">
                          <Crown className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <span className="text-slate-400">{index + 1}.</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-bold ${isMe ? 'text-[#00F2FE]' : 'text-white'}`}>
                          {row.displayName}
                        </span>
                        {isMe && (
                          <span className="rounded bg-[#00F2FE]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#00F2FE]">
                            Vy
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 text-center font-semibold tabular-nums text-slate-300">
                      {latestScoredMatchday ? `${row.currentRoundPoints} b.` : '–'}
                    </td>
                    <td className="px-2.5 py-3 text-center tabular-nums">
                      {row.roundBonusesCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00E676]/35 bg-[#00E676]/10 px-2 py-0.5 font-bold text-[#00E676]">
                          <Award className="h-3 w-3" />
                          {row.roundBonusesCount}×
                        </span>
                      ) : (
                        <span className="text-slate-600">0</span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 text-center tabular-nums">
                      {row.missedPenaltiesCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-bold text-rose-400">
                          <Ban className="h-3 w-3" />
                          {row.missedPenaltiesCount}×
                        </span>
                      ) : (
                        <span className="text-slate-600">0</span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 text-right font-semibold tabular-nums text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Coins className="h-3 w-3 text-slate-500" />
                        {row.totalStakeCzk} Kč
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-right text-base font-black tabular-nums text-white">
                      {row.totalPoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Historie vyhodnocených kol (Round_Summary) */}
      {scoredMatchdays.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="px-1 text-sm font-bold text-slate-200">
            Historie vyhodnocených kol (Round_Summary)
          </h3>
          {scoredMatchdays.map((md) => {
            const summaries = db.Round_Summary.filter((rs) => rs.matchday_id === md.matchday_id).sort(
              (a, b) => b.total_round_points - a.total_round_points
            );
            return (
              <div
                key={md.matchday_id}
                className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">{md.code}</span>
                    <MatchdayTypeBadge type={md.matchday_type} />
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Vklad kola: {scoringConfig.round_stake_czk} Kč
                  </span>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {summaries.map((s) => {
                    const player = db.Players.find((p) => p.player_id === s.player_id);
                    return (
                      <div
                        key={`${s.matchday_id}-${s.player_id}`}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          s.is_round_winner
                            ? 'border-[#00E676]/40 bg-[#00E676]/10'
                            : s.missed_penalty < 0
                              ? 'border-rose-500/30 bg-rose-500/5'
                              : 'border-[#30363D] bg-[#0B0E14]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-1.5 font-bold text-white">
                            <span>{player?.display_name ?? s.player_id}</span>
                            {s.is_round_winner && (
                              <span className="rounded bg-[#00E676]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[#00E676]">
                                +{s.round_bonus} b. VÍTĚZ
                              </span>
                            )}
                            {s.missed_penalty < 0 && (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                Neúčast {s.missed_penalty} b.
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            Zápasy: {s.match_points} b. · Vklad: {s.stake_czk} Kč
                          </div>
                        </div>
                        <span className="text-sm font-black tabular-nums text-white">
                          {s.total_round_points} b.
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
};
