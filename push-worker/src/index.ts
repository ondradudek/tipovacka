import { buildVapidAuthHeader, encryptWebPushPayload } from './webPushCrypto';

export interface Env {
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  PUSH_WORKER_SECRET: string;
  GAS_WEBAPP_URL?: string;
  GAS_ADMIN_SESSION_TOKEN?: string;
}

interface IncomingSubscription {
  subscription_id: string;
  player_id: string;
  endpoint_or_token: string;
  keys_json: string;
  platform: 'android' | 'web';
}

interface SendPayload {
  title: string;
  body: string;
  url?: string;
  subscriptions: IncomingSubscription[];
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return Response.json({ ok: true, service: 'tipovacka-push-worker' });
    }

    if (request.method === 'POST' && url.pathname === '/send') {
      const authHeader = request.headers.get('Authorization') ?? '';
      if (authHeader !== `Bearer ${env.PUSH_WORKER_SECRET}`) {
        return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }

      const body = (await request.json()) as SendPayload;
      const notificationJson = JSON.stringify({
        title: body.title || 'Tipovačka',
        body: body.body || 'Blíží se uzávěrka kola!',
        url: body.url || '/',
      });

      let sent = 0;
      const failed: Array<{ subscription_id: string; status: number }> = [];
      const expiredEndpoints: string[] = [];

      for (const sub of body.subscriptions || []) {
        if (sub.platform !== 'android' && sub.platform !== 'web') continue;
        try {
          const keys = JSON.parse(sub.keys_json) as { p256dh: string; auth: string };
          const encrypted = await encryptWebPushPayload({
            payload: notificationJson,
            clientPublicKeyB64: keys.p256dh,
            clientAuthSecretB64: keys.auth,
          });
          const vapidAuth = await buildVapidAuthHeader({
            endpoint: sub.endpoint_or_token,
            subject: env.VAPID_SUBJECT || 'mailto:admin@tipovacka.local',
            vapidPublicKey: env.VAPID_PUBLIC_KEY,
            vapidPrivateKey: env.VAPID_PRIVATE_KEY,
          });

          const pushRes = await fetch(sub.endpoint_or_token, {
            method: 'POST',
            headers: {
              Authorization: vapidAuth,
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              TTL: '3600',
            },
            body: encrypted,
          });

          if (pushRes.status >= 200 && pushRes.status < 300) {
            sent++;
          } else {
            failed.push({ subscription_id: sub.subscription_id, status: pushRes.status });
            if (pushRes.status === 404 || pushRes.status === 410) {
              expiredEndpoints.push(sub.endpoint_or_token);
            }
          }
        } catch {
          failed.push({ subscription_id: sub.subscription_id, status: 500 });
        }
      }

      return Response.json({ ok: true, sent, failed, expiredEndpoints });
    }

    return Response.json({ ok: false, error: 'Not Found' }, { status: 404 });
  },

  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    if (!env.GAS_WEBAPP_URL || !env.GAS_ADMIN_SESSION_TOKEN) {
      return;
    }
    await fetch(env.GAS_WEBAPP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        route: 'admin/reminders',
        session_token: env.GAS_ADMIN_SESSION_TOKEN,
      }),
    });
  },
};
