# Tipovačka PWA — Backend (Google Apps Script + Google Sheets)

Tento adresář obsahuje bezserverový backend `Code.gs` určený pro nasazení jako Google Apps Script Web App nad novým dokumentem Google Sheets (14 normalizovaných listů).

## 1. Vytvoření databáze v Google Sheets

1. Vytvořte nový prázdný sešit na [sheets.new](https://sheets.new).
2. V horním menu otevřete **Rozšíření → Apps Script**.
3. Nahraďte výchozí obsah souboru `Code.gs` obsahem souboru `backend/Code.gs` z tohoto repozitáře.
4. Uložte projekt (`Ctrl+S`).
5. V horní liště editoru vyberte funkci `setupDatabase` a klikněte na **Spustit**.
   - Při prvním spuštění povolte aplikaci oprávnění k přístupu ke Google Sheets.
   - Skript automaticky založí všech **14 listů** s hlavičkami (`Players`, `Invites`, `Leagues`, `League_Players`, `Matchdays`, `Matches`, `Predictions`, `Scoring_Config`, `Round_Summary`, `Push_Subscriptions`, `Notification_Log`, `Audit_Log`, `Team_Aliases`, `Sessions`), výchozího administrátora a počáteční ligu.
   - V **Protokolu spuštění** (`Logger`) zkopírujte vygenerovaný bootstrap token `?invite=adm_...` pro vaše první přihlášení do PWA.

## 2. Konfigurace Script Properties (Externí API a Push Worker)

V editoru Apps Script otevřete **Nastavení projektu (ozubené kolečko) → Vlastnosti skriptu** a přidejte:

- `FOOTBALL_DATA_API_KEY`: Váš API token z [football-data.org](https://www.football-data.org/) (pro synchronizaci lig a live zápasů přes hlavičku `X-Auth-Token`).
- `PUSH_WORKER_URL`: URL nasazeného Cloudflare Workeru ze složky `push-worker/` (bez koncového lomítka, např. `https://tipovacka-push.workers.dev`).
- `PUSH_WORKER_SECRET`: Sdílený tajný klíč pro autorizaci volání `POST /send` na Push Worker.

Poté můžete v editoru jednorázově spustit funkci `setupTriggers`, která automaticky nastaví časované spouštěče:
- `syncDailySchedules` (1× denně)
- `pollLiveMatches` (každých 5 minut)
- `sendDeadlineReminders` (každých 15 minut)

## 3. Nasazení jako Web App

1. Vpravo nahoře klikněte na **Nasadit → Nové nasazení**.
2. Jako typ vyberte **Webová aplikace**.
3. Nastavte:
   - **Spustit jako:** `Já` (vlastník dokumentu)
   - **Kdo má přístup:** `Kdokoli` (zabezpečení probíhá přes SHA-256 `session_token_hash` a pozvánkové tokeny)
4. Zkopírujte výslednou URL končící `/exec`.
5. V aplikaci Tipovačka v záložce **Admin → Datový zdroj** vložte tuto URL a přepněte režim na **LIVE API**.

## 4. Ošetření CORS u Google Apps Script

Frontend odesílá všechny `POST` požadavky s hlavičkou `Content-Type: text/plain;charset=utf-8` a tělem serializovaným pomocí `JSON.stringify(...)`, takže prohlížeč nevystavuje CORS preflight (`OPTIONS`) požadavek.
