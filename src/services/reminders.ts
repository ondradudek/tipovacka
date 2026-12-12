import type {
  League_Players,
  Matchdays,
  Matches,
  Notification_Log,
  Players,
  Predictions,
  Push_Subscriptions,
} from '../types';

export interface ReminderCandidate {
  matchday: Matchdays;
  player: Players;
  subscriptions: Push_Subscriptions[];
  milestone: string;
}

export interface SendRemindersResult {
  candidates: ReminderCandidate[];
  sentCount: number;
  newNotificationLogs: Notification_Log[];
}

export const DEFAULT_REMINDER_MILESTONE = '120_min_before_deadline';

/**
 * Identifikuje aktivní hráče v otevřených kolech blížících se `deadline_at` (výchozí okno 120 min),
 * kteří dosud nemají žádný tip v `Predictions`, mají `android` nebo `web` odběr v `Push_Subscriptions`
 * a dosud neobdrželi notifikaci v `Notification_Log` pro daný milník.
 */
export function findPendingDeadlineReminders(params: {
  matchdays: Matchdays[];
  matches: Matches[];
  predictions: Predictions[];
  players: Players[];
  leaguePlayers: League_Players[];
  pushSubscriptions: Push_Subscriptions[];
  notificationLog: Notification_Log[];
  nowUtc?: string;
  windowMinutes?: number;
  milestone?: string;
}): ReminderCandidate[] {
  const nowMs = params.nowUtc ? new Date(params.nowUtc).getTime() : Date.now();
  const windowMs = (params.windowMinutes ?? 120) * 60 * 1000;
  const milestone = params.milestone ?? DEFAULT_REMINDER_MILESTONE;

  const candidates: ReminderCandidate[] = [];

  for (const md of params.matchdays) {
    if (md.status !== 'open') continue;
    const deadlineMs = new Date(md.deadline_at).getTime();
    const remainingMs = deadlineMs - nowMs;
    if (remainingMs <= 0 || remainingMs > windowMs) continue;

    const mdMatchIds = new Set(
      params.matches.filter((m) => m.matchday_id === md.matchday_id).map((m) => m.match_id)
    );
    const memberIds = params.leaguePlayers
      .filter((lp) => lp.league_id === md.league_id)
      .map((lp) => lp.player_id);

    for (const playerId of memberIds) {
      const player = params.players.find(
        (p) => p.player_id === playerId && p.is_active
      );
      if (!player) continue;

      const hasAnyPrediction = params.predictions.some(
        (pr) => pr.player_id === playerId && mdMatchIds.has(pr.match_id)
      );
      if (hasAnyPrediction) continue;

      const alreadySent = params.notificationLog.some(
        (nl) =>
          nl.matchday_id === md.matchday_id &&
          nl.player_id === playerId &&
          nl.milestone === milestone
      );
      if (alreadySent) continue;

      const subs = params.pushSubscriptions.filter(
        (sub) =>
          sub.player_id === playerId &&
          (sub.platform === 'android' || sub.platform === 'web')
      );
      if (subs.length === 0) continue;

      candidates.push({
        matchday: md,
        player,
        subscriptions: subs,
        milestone,
      });
    }
  }

  return candidates;
}

/**
 * Odešle připomínky před uzávěrkou přes externí Web Push endpoint a vytvoří záznamy do Notification_Log.
 */
export async function sendDeadlineReminders(params: {
  matchdays: Matchdays[];
  matches: Matches[];
  predictions: Predictions[];
  players: Players[];
  leaguePlayers: League_Players[];
  pushSubscriptions: Push_Subscriptions[];
  notificationLog: Notification_Log[];
  nowUtc?: string;
  windowMinutes?: number;
  milestone?: string;
  dispatchPush?: (candidate: ReminderCandidate) => Promise<boolean>;
}): Promise<SendRemindersResult> {
  const candidates = findPendingDeadlineReminders(params);
  const nowIso = params.nowUtc ?? new Date().toISOString();
  const newLogs: Notification_Log[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const ok = params.dispatchPush ? await params.dispatchPush(candidate) : true;
    if (!ok) continue;

    newLogs.push({
      notification_id: `notif_${Date.now().toString(36)}_${i}`,
      matchday_id: candidate.matchday.matchday_id,
      player_id: candidate.player.player_id,
      milestone: candidate.milestone,
      sent_at: nowIso,
    });
  }

  return {
    candidates,
    sentCount: newLogs.length,
    newNotificationLogs: newLogs,
  };
}
