import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_REMINDER_MILESTONE,
  findPendingDeadlineReminders,
  sendDeadlineReminders,
} from '../reminders';
import { sha256HexSync } from '../crypto';
import {
  base64UrlEncode,
  buildVapidAuthHeader,
  encryptWebPushPayload,
} from '../../../push-worker/src/webPushCrypto';
import type {
  League_Players,
  Matchdays,
  Matches,
  Notification_Log,
  Players,
  Predictions,
  Push_Subscriptions,
} from '../../types';

describe('sendDeadlineReminders (Fáze 5)', () => {
  const now = '2026-12-20T12:00:00.000Z';
  const players: Players[] = [
    { player_id: 'u1', display_name: 'Hráč bez tipu', role: 'player', is_active: true, created_at: now },
    { player_id: 'u2', display_name: 'Hráč s tipem', role: 'player', is_active: true, created_at: now },
    { player_id: 'u3', display_name: 'Již notifikován', role: 'player', is_active: true, created_at: now },
  ];
  const leaguePlayers: League_Players[] = [
    { league_id: 'lg1', player_id: 'u1', joined_at: now },
    { league_id: 'lg1', player_id: 'u2', joined_at: now },
    { league_id: 'lg1', player_id: 'u3', joined_at: now },
  ];
  const matchdays: Matchdays[] = [
    {
      matchday_id: 'md_soon',
      league_id: 'lg1',
      code: 'Kolo 16',
      matchday_type: 'regular',
      first_kickoff_at: '2026-12-20T15:00:00.000Z',
      deadline_at: '2026-12-20T13:30:00.000Z', // Za 90 min -> v okně <= 120 min
      status: 'open',
      last_synced_at: null,
    },
  ];
  const matches: Matches[] = [
    {
      match_id: 'm1',
      matchday_id: 'md_soon',
      external_match_id: null,
      kickoff_at: '2026-12-20T15:00:00.000Z',
      home_team: 'Arsenal',
      away_team: 'Chelsea',
      home_goals: null,
      away_goals: null,
      home_external_team_id: '57',
      away_external_team_id: '61',
      match_state: 'scheduled',
      manual_override: false,
    },
  ];
  const predictions: Predictions[] = [
    {
      prediction_id: 'pr1',
      match_id: 'm1',
      player_id: 'u2',
      pred_home_goals: 2,
      pred_away_goals: 1,
      updated_at: now,
    },
  ];
  const pushSubscriptions: Push_Subscriptions[] = [
    {
      subscription_id: 's1',
      player_id: 'u1',
      endpoint_or_token: 'https://fcm.googleapis.com/fcm/send/u1',
      keys_json: '{}',
      platform: 'android',
      updated_at: now,
    },
    {
      subscription_id: 's2',
      player_id: 'u2',
      endpoint_or_token: 'https://fcm.googleapis.com/fcm/send/u2',
      keys_json: '{}',
      platform: 'web',
      updated_at: now,
    },
    {
      subscription_id: 's3',
      player_id: 'u3',
      endpoint_or_token: 'https://fcm.googleapis.com/fcm/send/u3',
      keys_json: '{}',
      platform: 'android',
      updated_at: now,
    },
  ];
  const notificationLog: Notification_Log[] = [
    {
      notification_id: 'n_old',
      matchday_id: 'md_soon',
      player_id: 'u3',
      milestone: DEFAULT_REMINDER_MILESTONE,
      sent_at: now,
    },
  ];

  it('vybere pouze aktivního hráče bez tipu a bez duplicitního záznamu v Notification_Log', async () => {
    const candidates = findPendingDeadlineReminders({
      matchdays,
      matches,
      predictions,
      players,
      leaguePlayers,
      pushSubscriptions,
      notificationLog,
      nowUtc: now,
      windowMinutes: 120,
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].player.player_id).toBe('u1');

    const dispatchPush = vi.fn(async () => true);
    const result = await sendDeadlineReminders({
      matchdays,
      matches,
      predictions,
      players,
      leaguePlayers,
      pushSubscriptions,
      notificationLog,
      nowUtc: now,
      dispatchPush,
    });

    expect(dispatchPush).toHaveBeenCalledTimes(1);
    expect(result.sentCount).toBe(1);
    expect(result.newNotificationLogs[0].player_id).toBe('u1');
    expect(result.newNotificationLogs[0].milestone).toBe(DEFAULT_REMINDER_MILESTONE);
  });

  it('sha256HexSync vrací standardní 64znakový SHA-256 hex otisk', () => {
    expect(sha256HexSync('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('zašifruje Web Push payload (RFC 8291) a podepíše VAPID hlavičku pomocí Web Crypto', async () => {
    const serverVapid = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const vapidJwk = await crypto.subtle.exportKey('jwk', serverVapid.privateKey);
    const vapidPubRaw = new Uint8Array(
      await crypto.subtle.exportKey('raw', serverVapid.publicKey)
    );

    const vapidHeader = await buildVapidAuthHeader({
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      subject: 'mailto:admin@tipovacka.local',
      vapidPublicKey: base64UrlEncode(vapidPubRaw),
      vapidPrivateKey: vapidJwk.d!,
    });
    expect(vapidHeader.startsWith('vapid t=')).toBe(true);

    const uaKeyPair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    )) as CryptoKeyPair;
    const uaPubRaw = new Uint8Array(
      await crypto.subtle.exportKey('raw', uaKeyPair.publicKey)
    );
    const authSecret = crypto.getRandomValues(new Uint8Array(16));

    const encrypted = await encryptWebPushPayload({
      payload: JSON.stringify({ title: 'Tipovačka', body: 'Zbývá 60 min!' }),
      clientPublicKeyB64: base64UrlEncode(uaPubRaw),
      clientAuthSecretB64: base64UrlEncode(authSecret),
    });
    // Minimální velikost = 86 B hlavička + ciphertext + 16 B GCM tag
    expect(encrypted.byteLength).toBeGreaterThan(100);
  });
});
