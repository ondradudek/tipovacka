export type AppScreen = 'betting' | 'standings' | 'matches' | 'admin' | 'onboarding';

export type MatchdayFilterMode = 'regular' | 'other';

export interface PointsBreakdown {
  winDrawPts: number;
  goalDiffPts: number;
  goalSumPts: number;
  exactScorePts: number;
  totalPts: number;
  isExact: boolean;
  isWinnerHit: boolean;
}

export interface PredictionDraft {
  homeGoals: string;
  awayGoals: string;
  state: 'draft' | 'synced' | 'error';
  updatedAt: string;
}

export interface LeaderboardRow {
  playerId: string;
  displayName: string;
  role: 'player' | 'admin';
  currentRoundPoints: number;
  totalPoints: number;
  roundBonusesCount: number;
  missedPenaltiesCount: number;
  totalStakeCzk: number;
  playedRoundsCount: number;
}

export type InvitePreviewOutcome = 'valid' | 'used' | 'expired' | 'revoked' | 'not_found';
