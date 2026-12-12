# Tipovačka Push Worker (Cloudflare Workers)

Serverless služba pro šifrované doručování Web Push zpráv (VAPID + ECDH / AES-128-GCM dle RFC 8291) pro Android a desktopové prohlížeče.

## Nasazení

1. Vygenerujte VAPID klíče (např. přes `npx web-push generate-vapid-keys`).
2. V adresáři `push-worker/` nainstalujte závislosti a nastavte tajné proměnné:
   ```bash
   npm install
   npx wrangler secret put VAPID_PUBLIC_KEY
   npx wrangler secret put VAPID_PRIVATE_KEY
   npx wrangler secret put VAPID_SUBJECT
   npx wrangler secret put PUSH_WORKER_SECRET
   ```
3. Volitelně nastavte `GAS_WEBAPP_URL` a `GAS_ADMIN_SESSION_TOKEN`, pokud má cron spouštět `admin/reminders` přímo z Cloudflare Workeru.
4. Nasaďte příkazem:
   ```bash
   npx wrangler deploy
   ```
5. Výslednou URL a `PUSH_WORKER_SECRET` uložte do Script Properties v `backend/Code.gs`.
