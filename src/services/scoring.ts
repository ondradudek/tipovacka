import type {
  Matches,
  Predictions,
  Scoring_Config,
  Team_Aliases,
  PointsBreakdown,
  Round_Summary,
  League_Players,
} from '../types';

/** Výchozí bodovací konfigurace dle technické specifikace */
export const DEFAULT_SCORING_CONFIG: Omit<Scoring_Config, 'league_id'> = {
  win_draw_pts: 4,
  goal_diff_pts: 1,
  goal_sum_pts: 2,
  exact_score_pts: 4,
  round_winner_bonus_pts: 15,
  missed_round_penalty_pts: -5,
  round_stake_czk: 50,
};

/**
 * Vypočítá dílčí složky bodového zisku pro jeden zápas a jeden tip.
 * U ne-přesných remíz (např. tip 1:1 při výsledku 2:2) se goal_diff_pts neuděluje (0 b.),
 * aby byl výsledek přesně win_draw_pts (4 b.).
 */
export function calculateMatchPointsBreakdown(
  actualHome: number,
  actualAway: number,
  predHome: number,
  predAway: number,
  config: Scoring_Config
): PointsBreakdown {
  const actualDiff = actualHome - actualAway;
  const predDiff = predHome - predAway;
  const actualSum = actualHome + actualAway;
  const predSum = predHome + predAway;

  const actualOutcome = Math.sign(actualDiff);
  const predOutcome = Math.sign(predDiff);

  const isExact = predHome === actualHome && predAway === actualAway;
  const isWinnerHit = actualOutcome === predOutcome;

  const winDrawPts = isWinnerHit ? config.win_draw_pts : 0;
  const goalSumPts = actualSum === predSum ? config.goal_sum_pts : 0;
  const exactScorePts = isExact ? config.exact_score_pts : 0;

  let goalDiffPts = 0;
  if (isExact) {
    goalDiffPts = config.goal_diff_pts;
  } else if (actualOutcome !== 0 && actualDiff === predDiff) {
    goalDiffPts = config.goal_diff_pts;
  }

  return {
    winDrawPts,
    goalDiffPts,
    goalSumPts,
    exactScorePts,
    totalPts: winDrawPts + goalDiffPts + goalSumPts + exactScorePts,
    isExact,
    isWinnerHit,
  };
}

/**
 * Čistá funkce pro výpočet bodů kola dle specifikace:
 * calculateRoundPoints(matches, predictions, scoringConfig, leaguePlayers, includeLivePreview = false)
 *
 * - Zápasy ve stavu `live` a `postponed` se do finálních bodů nezapočítávají (pouze `finished`).
 * - Při `includeLivePreview = true` zahrne i rozehrané `live` zápasy pro orientační náhled.
 * - Hráč bez jakéhokoli tipu v kole obdrží penalizaci (výchozí -5 b.) a vklad 0 Kč.
 * - Sdílený bonus (výchozí +15 b.) obdrží každý hráč na sdíleném 1. místě, pokud v kole někdo tipoval.
 */
export function calculateRoundPoints(
  matches: Matches[],
  predictions: Predictions[],
  scoringConfig: Scoring_Config,
  leaguePlayers: League_Players[],
  includeLivePreview = false
): Round_Summary[] {
  const matchdayId = matches[0]?.matchday_id ?? '';
  const roundMatchIds = new Set(matches.map((m) => m.match_id));

  const eligibleMatches = matches.filter((m) => {
    if (m.home_goals === null || m.away_goals === null) return false;
    if (m.match_state === 'finished') return true;
    return includeLivePreview && m.match_state === 'live';
  });

  const rawSummaries = leaguePlayers.map((lp) => {
    const playerPreds = predictions.filter(
      (p) => p.player_id === lp.player_id && roundMatchIds.has(p.match_id)
    );
    const hasAnyPrediction = playerPreds.length > 0;

    let matchPoints = 0;
    for (const match of eligibleMatches) {
      const pred = playerPreds.find((p) => p.match_id === match.match_id);
      if (!pred || match.home_goals === null || match.away_goals === null) continue;
      const breakdown = calculateMatchPointsBreakdown(
        match.home_goals,
        match.away_goals,
        pred.pred_home_goals,
        pred.pred_away_goals,
        scoringConfig
      );
      matchPoints += breakdown.totalPts;
    }

    const missedPenalty = hasAnyPrediction ? 0 : scoringConfig.missed_round_penalty_pts;
    const stakeCzk = hasAnyPrediction ? scoringConfig.round_stake_czk : 0;

    return {
      matchday_id: matchdayId,
      player_id: lp.player_id,
      hasAnyPrediction,
      match_points: matchPoints,
      missed_penalty: missedPenalty,
      round_bonus: 0,
      total_round_points: matchPoints + missedPenalty,
      stake_czk: stakeCzk,
      is_round_winner: false,
    };
  });

  const activeParticipants = rawSummaries.filter((s) => s.hasAnyPrediction);
  if (activeParticipants.length > 0 && eligibleMatches.length > 0) {
    const maxPoints = Math.max(...activeParticipants.map((s) => s.match_points));
    if (maxPoints > 0) {
      for (const summary of rawSummaries) {
        if (summary.hasAnyPrediction && summary.match_points === maxPoints) {
          summary.is_round_winner = true;
          summary.round_bonus = scoringConfig.round_winner_bonus_pts;
          summary.total_round_points =
            summary.match_points + summary.missed_penalty + summary.round_bonus;
        }
      }
    }
  }

  return rawSummaries.map(({ hasAnyPrediction: _omit, ...rest }) => rest);
}

/**
 * Získá zkrácený název týmu podle Team_Aliases, případně vrátí původní název.
 */
export function resolveTeamName(
  externalTeamId: string | null,
  fallbackName: string,
  aliases: Team_Aliases[]
): string {
  if (externalTeamId) {
    const byId = aliases.find((a) => a.external_team_id === externalTeamId);
    if (byId) return byId.display_name;
  }
  const byApiName = aliases.find(
    (a) => a.api_name.toLowerCase() === fallbackName.toLowerCase()
  );
  return byApiName ? byApiName.display_name : fallbackName;
}

/**
 * Formátuje rozpad bodů pro UI dle specifikace (např. `+4 výhra +1 rozdíl +2 součet +4 přesně = 11 b.`).
 */
export function formatPointsBreakdownText(b: PointsBreakdown): string {
  const parts: string[] = [];
  if (b.winDrawPts > 0) parts.push(`+${b.winDrawPts} výhra`);
  if (b.goalDiffPts > 0) parts.push(`+${b.goalDiffPts} rozdíl`);
  if (b.goalSumPts > 0) parts.push(`+${b.goalSumPts} součet`);
  if (b.exactScorePts > 0) parts.push(`+${b.exactScorePts} přesně`);

  if (parts.length === 0) return '0 b.';
  return `${parts.join(' ')} = ${b.totalPts} b.`;
}
