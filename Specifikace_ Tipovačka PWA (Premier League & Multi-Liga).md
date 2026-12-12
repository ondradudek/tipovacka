# **Technická a produktová specifikace: Tipovačka PWA**

**Finální název aplikace:**Tipovačka (krátký název pro ikonu PWA na ploše mobilu).  
Systém multi-ligové sportovní tipovačky s architekturou Progressive Web App (PWA) a relačním úložištěm nad tabulkovým ekosystémem Google Sheets.

# **1\. Product Overview & Cíle**

## **1.1 Definice problému a kontext řešení**

Současné fungování amatérských a poloprofesionálních tipovacích soutěží se často opírá o ruční evidenci v sešitech Google Sheets nebo Excelu. Tento proces vykazuje vysokou chybovost při zadávání kol, nekonzistentní výpočty bodů, prodlevy při publikaci výsledků a praktickou nemožnost operativně spravovat odložená utkání bez narušení integritních vazeb.

Projekt **Tipovačka PWA** nahrazuje manuální tabulkovou správu plnohodnotnou mobilní aplikací typu Progressive Web App (PWA). Jako primární databáze slouží strukturovaný relační model postavený nad Google Sheets, který je odstíněn API vrstvou (Google Apps Script / serverless edge worker). Tím je zachována bezplatná dostupnost dat a možnost rychlého exportu, zatímco uživatelé a administrátor získávají moderní rozhraní.

## **1.2 Cílové skupiny (Persony)**

* **Hráč (Soutěžící):** Přistupuje k aplikaci primárně z mobilních zařízení (Android, iOS) nebo desktopového prohlížeče. Požaduje okamžité přihlášení bez nutnosti pamatovat si hesla, rychlé ukládání tipů, přehledné rozlišení řádných a odložených zápasů a transparentní odkrytí tipů soupeřů po uzávěrce.  
* **Administrátor soutěže:** Spravuje ligové soutěže, zakládá herní kola a konfiguruje uzávěrky (`deadline_at`). Má pravomoc provádět manuální korekce výsledků při selhání externího zdroje a vyžaduje kompletní přehled o změnách skrze Audit Log.

## **1.3 Rozsah řešení (Scope & MVP Boundary)**

| Oblast | Zahrnuto v MVP | Mimo MVP (Budoucí fáze) |
| :---- | :---- | :---- |
| **Ligový model** | Podpora více nezávislých lig, sezónní filtrování | Mezinárodní turnajové pavouky (play-off) |
| **Přístupy** | Pozvánkový tok přes unikátní tokeny (`?invite=...`) | OAuth (Google Login, Apple ID), registrace heslem |
| **Tipování** | Odhad přesného skóre, serverové utajení tipů do uzávěrky | Tipy na střelce, žluté/červené karty, penalty |
| **Speciální mechaniky** | Sdílený bonus (+15 b.), penále za neúčast (-5 b., 0 Kč) | Žolík (zdvojení bodů vybraného zápasu) |
| **Zápasové stavy** | Plánováno, `LIVE` (pouze informativní skóre), Ukončeno | Živý textový online přenos z průběhu utkání |
| **Notifikace** | Web Push notifikace pro Android a desktop | Web Push notifikace pro iOS (WebKit APNs) |
| **Správa & Audit** | Audit log všech akcí administrátora, ruční přepisy | Pokročilá analytika trendů úspěšnosti hráčů |

# **2\. Architektura klíčových funkcí (Core Features)**

## **2.1 Pozvánkový tok a správa identit (Invite Flow)**

Autentizace je navržena bezheslově na bázi kryptograficky náhodných časově omezených tokenů:

1. Administrátor v rozhraní vytvoří profil hráče s unikátním identifikátorem `player_id`.  
2. Systém vygeneruje jednorázový odkaz obsahující `?invite=<token>`.  
3. V databázi se uloží bezpečný hash tohoto tokenu (`token_hash`) spolu s expirací.  
4. Po otevření odkazu v PWA dojde k ověření platnosti. Je-li token platný, nastaví se stav na `used`, v klientském úložišti se uloží šifrovaná klientská session a zařízení se autorizuje pro daný hráčský profil.  
5. V případě ztráty přístupu administrátor jedním kliknutím původní token revokuje a vygeneruje nový.

## **2.2 Serverově řízené utajení tipů (Blind Until Lock)**

Základním bezpečnostním a herním principem je ochrana strategií:

* Před vypršením uzávěrky (`now < deadline_at`) API endpoint pro načtení kola striktně filtruje data z tabulky `Predictions`. V odpovědi jsou navráceny pouze tipy přihlášeného hráče.  
* Klient pro ostatní hráče vykresluje indikátor „Utajeno do uzávěrky".  
* Teprve po dosažení `deadline_at` (validováno serverovým časem v UTC) začne backend vracet kompletní matici tipů všech účastníků daného kola.

## **2.3 Dynamická uzávěrka kola (Deadline Management)**

* Každé kolo obsahuje atribut `deadline_at`.  
* Výchozí automatická hodnota je nastavena na `first_kickoff_at - 90 minut`.  
* Administrátor má pravomoc termín posunout (dopředu i dozadu). Každá změna uzávěrky okamžitě aktualizuje klientské odpočty a recalculuje časové spouštěče pro Web Push notifikace.

## **2.4 Bodovací engine a finanční pravidla**

Systém počítá body aditivně podle konfigurovatelné matice parametrů:

| Položka bodování | Logika a podmínka přidělení | Výchozí body |
| :---- | :---- | :---- |
| **Přesné skóre** | Shoda na góly domácích i hostů (součet všech dílčích složek) | 11 bodů |
| **Vítěz \+ Počet gólů** | Správný vítěz (nebo remíza) a zároveň přesný celkový počet gólů | 6 bodů |
| **Vítěz \+ Gólový rozdíl** | Správný vítěz a shoda v brankovém rozdílu (např. tip 3:1, výsledek 2:0) | 5 bodů |
| **Pouze vítěz / remíza** | Uhodnutá tendence zápasu bez dalších shod | 4 body |
| **Pouze součet gólů** | Chybný vítěz, ale přesná shoda celkového počtu branek | 2 body |
| **Bonus pro vítěze kola** | Přidělen hráči s nejvyšším bodovým ziskem v kole | \+15 bodů |
| **Sdílené 1\. místo** | Shoda nejvyššího počtu bodů – bonus dostávají všichni na 1\. místě | \+15 bodů (každý) |
| **Vynechané kolo** | Hráč neuložil v daném kole ani jeden zápasový tip | \-5 bodů (vklad 0 Kč) |
| **Standardní vklad** | Účast v kole s alespoň jedním uloženým tipem | 50 Kč |

## **2.5 Odložená utkání a speciální kola (Dohrávky)**

Zápasy, které jsou odloženy kvůli nepřízni počasí nebo termínovým kolizím, nejsou ponechány v původním kole, pokud by blokovaly jeho finální vyhodnocení. Systém zavádí typologii kol:

* `regular` – standardní ligové kolo navázané na kalendářní víkend/týden.  
* `postponed` – speciálně vyčleněné kolo sdružující odložená utkání.  
* `special` – pohárová či vložená kola s upravenou strukturou.

V uživatelském rozhraní jsou tyto dohrávky přístupné přes dedikovaný filtr, což zabraňuje nepřehlednosti v tabulce výsledků.

## **2.6 Stav utkání `LIVE` vs. finální přepočet**

Pro automatizaci správy soutěží je integrováno externí rozhraní **football-data.org (v4 API)**. Autentizace probíhá skrze HTTP hlavičku `X-Auth-Token`. Vzhledem k limitům Free tieru (\~10 požadavků/minuta) je strategie dotazování optimalizována na dva režimy: denní synchronizace rozpisu soutěže podle `external_league_id` (automatické založení nového kola v `Matchdays` s výchozím `deadline_at = first_kickoff_at - 90 min` a naplnění zápasů do `Matches`) a častější polling běžících utkání během hracích dnů.  
Mapování stavů API na interní hodnoty atributu `match_state`: `SCHEDULED` a `TIMED` \-\> `scheduled`; `IN_PLAY`, `LIVE` a `PAUSED` \-\> `live`; `FINISHED` \-\> `finished`; `POSTPONED` \-\> `postponed`.  
V aplikaci se u rozehraných zápasů zobrazí průběžný výsledek s pulzujícím štítkem `LIVE`. Zásadní architektonické pravidlo určuje, že **během stavu `live` nedochází k přepočtu tabulky celkového pořadí a zisků bodů kola**. Finální body jsou do souhrnné tabulky `Round_Summary` a žebříčku zapsány až v momentě přechodu do stavu `finished`, čímž se zamezuje matoucím skokům v celkovém pořadí.

## **2.7 Audit Log administrátorských zásahů**

Všechny operace měnící herní stav (editace `deadline_at`, manuální přepis skóre zápasu přes `manual_override`, změna bodovacích vah, vystavení pozvánky) jsou atomicky zapisovány do dedikovaného protokolu `Audit_Log` včetně původní a nové hodnoty ve formátu JSON.

## **2.8 Push notifikace (Android & Web)**

Prohlížečový Service Worker zprostředkovává registraci k odběru zpráv (Web Push API s VAPID klíči). Backendový naplánovaný proces (cron) pravidelně vyhodnocuje blížící se uzávěrky. Pokud do `deadline_at` zbývá definovaný časový interval (např. 120 minut) a daný hráč nemá evidován žádný tip, je odeslána push notifikace. Pro platformu iOS je v MVP notifikační vrstva potlačena s informativní hláškou o nepodporované platformě.

# **3\. UI/UX Design & Uživatelské toky**

## **3.1 Design systém a vizuální styl**

* **Režim:** Výhradně Dark Mode (pozadí `#0B0E14`, karty komponent `#161B22`, ohraničení `#30363D`).  
* **Primární akcent:** Kybernetická azurová (`#00F2FE`) pro interaktivní prvky, odpočty a focus stavy.  
* **Úspěch & Potvrzení:** Kontrastní smaragdová zelená (`#00E676`) pro uložené tipy, zisk maximálních bodů a stav `finished`.  
* **Typografie:** Rodina písem Inter s jasnou hierarchií řezů pro rychlou čitelnost na mobilních zařízeních.  
* **Ergonomie:** Spodní navigační lišta (Bottom Tab Bar) s minimální dotykovou plochou 48×48 px pro bezproblémové ovládání palcem jedné ruky.

## **3.2 Přehled hlavních obrazovek**

1. **Aktivace / Onboarding:** Zpracování odkazu `?invite=...`. V případě úspěchu uvítací modal, potvrzení přezdívky a výzva k instalaci PWA na plochu a povolení notifikací.  
2. **Kolo / Tipování:** Horní pruh s volbou ligy a segmentovým přepínačem (`Běžná kola` / `Odložená & Speciální`). Dynamický odpočet uzávěrky. **Poslední šance před uzávěrkou:** Pokud zbývá méně než 60 minut do `deadline_at`, odpočet vizuálně varuje stavem „Zbývá pod 1 hodinu" a zobrazí informační badge s počtem neotrackovaných zápasů (např. „Chybí vyplnit 3 tipy"). Seznam zápasů se vstupy pro skóre (steppery \+/- nebo klávesnice s čísly). Po uzávěrce transformace do přehledu tipů všech hráčů.  
3. **Žebříček / Pořadí:** Tabulka účastníků s indikací bodů z aktuálního kola, celkového počtu bodů, počtu získaných bonusů (+15), počtu penalizací (-5) a celkové bilance vkladů.  
4. **Zápasy & Výsledky:** Karty jednotlivých zápasů. U rozehraných zápasů výrazný štítek `LIVE`. **Simulátor a rozpad bodů:** U každého ukončeného zápasu (`finished`) se zobrazuje přehledná dekompozice bodového zisku po dílčích složkách (např. `+4 výhra +1 rozdíl +2 součet +4 přesně = 11 b.`), díky čemuž je okamžitě transparentní, jak byl výsledek bodován.  
5. **Administrátorská konzole:** Dostupné pouze pro uživatele s rolí `admin`. Správa kol, uzávěrek, manuální synchronizace s API, přepis výsledků s přepínačem `manual_override`, tvorba pozvánek a zobrazení protokolu `Audit Log`.

## **3.3 Uživatelské cesty (User Journeys)**

### **Cesta A: Registrace \-\> Tipování kola \-\> Zápas `LIVE` \-\> Vyhodnocení**

1. Uživatel obdrží zprávu s odkazem obsahujícím unikátní token.  
2. Kliknutím otevře aplikaci, backend token validuje a uloží identitu do lokálního úložiště.  
3. Uživatel otevře aktuální otevřené kolo, vyplní tipy na skóre a klikne na „Uložit tipy". Zobrazí se potvrzení se zeleným stavem. Cizí tipy zůstávají skryté.  
4. Nastává uzávěrka kola (`deadline_at`). Formulář se uzamkne, tipy ostatních hráčů se okamžitě zobrazí.  
5. Zápasy začínají. U probíhajících svítí štítek `LIVE` a aktuální skóre. Bodové hodnocení kola v žebříčku se nemění.  
6. Zápasy jsou ukončeny (`finished`). Automatický proces vypočte body podle pravidel, vítězům kola přidělí sdílený bonus \+15 bodů a aktualizuje celkovou ligovou tabulku.

### **Cesta B: Správa uzávěrky a řešení chyb administrátorem**

1. Z důvodu posunu televizního utkání administrátor otevírá Admin panel daného kola.  
2. Posune `deadline_at` o 2 hodiny dopředu a uloží změnu.  
3. Backend změnu zapíše do databáze, vytvoří záznam v `Audit_Log` a aktualizuje termín pro notifikační cron.  
4. Hráči v aplikaci okamžitě vidí aktualizovaný odpočet a odložený zámek formuláře.

# **4\. Uživatelské scénáře (Detailed User Stories)**

## **US-1: Aktivace účtu přes pozvánkový odkaz**

* **Role:** Nový hráč  
* **Vstup:** URL parametr `?invite=<token>`  
* **Akceptační kritéria:**  
  * Systém ověří existenci hashe tokenu a platnost expirace.  
  * Pokud je token platný a ve stavu `pending`, profil se aktivuje, token přejde do stavu `used` a klient obdrží trvalý autorizační identifikátor.  
  * Pokud je token expirovaný nebo již použitý, rozhraní zobrazí chybový stav s vysvětlením a možností kontaktovat administrátora.

## **US-2: Zadání a serverová ochrana tipů**

* **Role:** Hráč  
* **Vstup:** Celočíselné hodnoty skóre pro jednotlivá utkání  
* **Akceptační kritéria:**  
  * Tipy lze odeslat a měnit pouze v případě, že serverový čas je striktně nižší než `deadline_at`.  
  * Před uzávěrkou API v odpovědích nevrací tipy jiných hráčů (ani v metadatech).  
  * Po překročení času uzávěrky API odmítne jakýkoliv pokus o zápis kódem `403 Forbidden` a naopak zpřístupní tipy všech hráčů.

## **US-3: Změna uzávěrky kola administrátorem**

* **Role:** Administrátor  
* **Vstup:** Nová hodnota `deadline_at` (datum a čas v UTC)  
* **Akceptační kritéria:**  
  * Změna se propíše do entity `Matchdays`.  
  * Do entity `Audit_Log` se uloží záznam obsahující původní čas, nový čas, ID administrátora a čas provedení akce.  
  * Uživatelům se v reálném čase aktualizuje odpočet na obrazovce tipování.

## **US-4: Živý stav zápasu bez předčasného přepočtu**

* **Role:** Hráč  
* **Vstup:** Změna stavu zápasu z `scheduled` na `live`  
* **Akceptační kritéria:**  
  * Karta zápasu zobrazuje pulzující komponentu `LIVE` s průběžným stavem gólů.  
  * V detailu zápasu je vidět orientační dílčí bodový zisk hráčů.  
  * Celková tabulka kola a kumulativní ligový žebříček zůstávají beze změny až do momentu, kdy je zápas označen stavem `finished`.

## **US-5: Izolace odložených zápasů**

* **Role:** Administrátor / Hráč  
* **Vstup:** Zápas označený jako `postponed`  
* **Akceptační kritéria:**  
  * Odložený zápas je vyjmut z běžného kola a zařazen do kola typu `postponed`.  
  * Běžné kolo lze uzavřít a vyhodnotit bez čekání na dohrávku.  
  * Dohrávané utkání má vlastní uzávěrku a jeho body se přičtou do celkového žebříčku samostatně.

## **US-6: Záznam auditní stopy (Audit Trail)**

* **Role:** Administrátor  
* **Vstup:** Jakákoliv modifikace herních pravidel, uzávěrek nebo manuální oprava výsledku  
* **Akceptační kritéria:**  
  * Každá změna vytvoří neměnný záznam v `Audit_Log`.  
  * V rozhraní administrátora existuje tabulkový pohled umožňující filtrovat změny dle typu entity a data.

## **US-7: Automatický sync a manuální override výsledků**

* **Role:** Systém / Administrátor  
* **Vstup:** Data z fotbalového API vs. manuální zásah administrátora  
* **Akceptační kritéria:**  
  * Při automatické synchronizaci worker zapisuje skóre a přepíná stavy zápasů.  
  * Pokud administrátor ručně opraví skóre, nastaví se příznak `manual_override = true`.  
  * Automatický sync nesmí přepsat zápas s příznakem `manual_override = true`, dokud administrátor tento zámek výslovně neodstraní.

## **US-8: Odesílání Web Push notifikací**

* **Role:** Systém  
* **Vstup:** Časový spouštěč (např. 120 minut před `deadline_at`)  
* **Akceptační kritéria:**  
  * Systém identifikuje všechny aktivní hráče dané ligy, kteří k danému kolu nemají uložen žádný záznam v `Predictions`.  
  * Notifikace je doručena pouze na registrované koncové body platforem Android a Web.  
  * Do tabulky `Notification_Log` je zapsán záznam, který zabrání opakovanému odeslání pro stejný milník.

# **5\. Technická architektura a datové schéma**

Aplikace je navržena jako bezserverová (serverless) PWA aplikace komunikující s tabulkovým datovým skladem Google Sheets přes zprostředkující API rozhraní.

## **5.1 Doporučený technologický stack**

* **Klientská vrstva (Frontend):** React 18, Vite, TypeScript, Tailwind CSS. PWA funkcionalita řízena přes Service Worker (Workbox). Hosting na Cloudflare Pages nebo Vercel.  
* **Backendová vrstva (API & Workers):** Google Apps Script publikovaný jako Web App (s přístupem k sheetu) nebo Cloudflare Worker využívající Google Sheets API v4 přes Service Account pro zajištění nízké latence a exaktních cron triggerů.  
* **Push Notifikace:** Web Push Protocol s využitím standardu VAPID.

## **5.2 Relační datový model (Google Sheets struktura)**

Datový model je rozdělen do 14 normalizovaných tabulek (listů):

```
+--------------------+       +--------------------+       +---------------------+
|      Players       |       |      Leagues       |       |     Matchdays       |
+--------------------+       +--------------------+       +---------------------+
| player_id (PK)     |<--+   | league_id (PK)     |<--+   | matchday_id (PK)    |
| display_name       |   |   | name               |   |   | league_id (FK)      |
| role               |   |   | season             |   |   | code                |
| is_active          |   |   | external_league_id |   +---| matchday_type       |
| created_at         |   |   | status             |       | first_kickoff_at    |
+--------------------+   |   +--------------------+       | deadline_at         |
                         |                                | status              |
+--------------------+   |   +--------------------+       | last_synced_at      |
|      Invites       |   |   |   League_Players   |       +---------------------+
+--------------------+   |   +--------------------+                  |
| invite_id (PK)     |   |   | league_id (FK)     |                  |
| player_id (FK) ----+   +---| player_id (FK)     |                  v
| token_hash         |       | joined_at          |       +---------------------+
| expires_at         |       +--------------------+       |       Matches       |
| used_at            |                                    +---------------------+
| status             |                                    | match_id (PK)       |
+--------------------+                                    | matchday_id (FK)    |
                                                          | external_match_id   |
+--------------------+       +--------------------+       | kickoff_at          |
|    Predictions     |       |   Scoring_Config   |       | home_team           |
+--------------------+       +--------------------+       | away_team           |
| prediction_id (PK) |       | league_id (PK, FK) |       | home_goals          |
| match_id (FK)      |       | win_draw_pts       |       | away_goals          |
| player_id (FK)     |       | goal_diff_pts      |       | home_external_team_id|
| pred_home_goals    |       | goal_sum_pts       |       | away_external_team_id|
| pred_away_goals    |       | exact_score_pts    |       | match_state         |
| updated_at         |       | round_winner_bonus |       | manual_override     |
+--------------------+       | missed_penalty_pts |       +---------------------+
                             | round_stake_czk    |
                             +--------------------+
```

## **5.3 Detailní specifikace tabulek**

### **1\. Tabulka: `Players`**

Uchovává profily uživatelů a jejich systémové role.

* `player_id` (String, PK): Unikátní identifikátor (např. `usr_98a7df8b`).  
* `display_name` (String): Zobrazované jméno / přezdívka hráče.  
* `role` (String): Systémová role (`player` \| `admin`).  
* `is_active` (Boolean): Příznak aktivního účtu (`TRUE` \| `FALSE`).  
* `created_at` (String, ISO 8601): Datum a čas vytvoření záznamu.

### **2\. Tabulka: `Invites`**

Správa autorizačních tokenů pro bezheslový onboarding.

* `invite_id` (String, PK): Unikátní identifikátor pozvánky.  
* `player_id` (String, FK): Vazba na tabulku `Players`.  
* `token_hash` (String): Bezpečný kryptografický otisk (SHA-256) vygenerovaného tokenu.  
* `expires_at` (String, ISO 8601): Čas vypršení platnosti pozvánky.  
* `used_at` (String, ISO 8601, Nullable): Čas uplatnění pozvánky.  
* `status` (String): Stav pozvánky (`pending` \| `used` \| `expired` \| `revoked`).

### **3\. Tabulka: `Leagues`**

Seznam spravovaných ligových soutěží.

* `league_id` (String, PK): Identifikátor ligy (např. `champions_league_2024`).  
* `name` (String): Název ligy (např. „Premier League 24/25").  
* `season` (String): Označení sezóny.  
* `external_league_id` (String, Nullable): Kód soutěže v externím fotbalovém API.  
* `status` (String): Stav soutěže (`active` \| `archived`).

### **4\. Tabulka: `League_Players`**

Vazební tabulka definující účast hráčů v jednotlivých ligách (M:N).

* `league_id` (String, FK): Vazba na `Leagues`.  
* `player_id` (String, FK): Vazba na `Players`.  
* `joined_at` (String, ISO 8601): Datum zařazení do ligy.

### **5\. Tabulka: `Matchdays`**

Jednotlivá herní kola v rámci lig.

* `matchday_id` (String, PK): Unikátní identifikátor kola.  
* `league_id` (String, FK): Vazba na `Leagues`.  
* `code` (String): Krátké označení kola (např. „Kolo 14", „Dohrávka 2").  
* `matchday_type` (String): Typ kola (`regular` \| `postponed` \| `special`).  
* `first_kickoff_at` (String, ISO 8601): Čas výkopu prvního zápasu kola.  
* `deadline_at` (String, ISO 8601): Čas uzávěrky tipů řízený administrátorem.  
* `status` (String): Stav kola (`open` \| `locked` \| `scored`).  
* `last_synced_at` (String, ISO 8601, Nullable): Poslední čas kontroly výsledků.

### **6\. Tabulka: `Matches`**

Zápasové jednotky přiřazené k herním kolům.

* `match_id` (String, PK): Unikátní identifikátor zápasu.  
* `matchday_id` (String, FK): Vazba na `Matchdays`.  
* `external_match_id` (String, Nullable): ID zápasu v externím API.  
* `kickoff_at` (String, ISO 8601): Plánovaný čas výkopu.  
* `home_team` (String): Název domácího týmu.  
* `away_team` (String): Název hostujícího týmu.  
* `home_goals` (Integer, Nullable): Skutečný počet branek domácích.  
* `away_goals` (Integer, Nullable): Skutečný počet branek hostů.  
* `home_external_team_id` (String, Nullable): Externí ID domácího týmu z football-data.org API.  
* `away_external_team_id` (String, Nullable): Externí ID hostujícího týmu z football-data.org API.  
* `match_state` (String): Stav zápasu (`scheduled` \| `live` \| `finished` \| `postponed`).  
* `manual_override` (Boolean): Příznak ochrany před automatickým přepisem z API (`TRUE` \| `FALSE`).

### **7\. Tabulka: `Predictions`**

Uložené tipy jednotlivých hráčů.

* `prediction_id` (String, PK): Unikátní identifikátor tipu.  
* `match_id` (String, FK): Vazba na `Matches`.  
* `player_id` (String, FK): Vazba na `Players`.  
* `pred_home_goals` (Integer): Tipované branky domácích.  
* `pred_away_goals` (Integer): Tipované branky hostů.  
* `updated_at` (String, ISO 8601): Čas posledního uložení tipu.

### **8\. Tabulka: `Scoring_Config`**

Konfigurace bodových vah a finančních parametrů ligy (1:1 k `Leagues`).

* `league_id` (String, PK, FK): Vazba na `Leagues`.  
* `win_draw_pts` (Integer): Body za uhodnutí vítěze nebo remízy (výchozí: 4).  
* `goal_diff_pts` (Integer): Body za brankový rozdíl (výchozí: 1).  
* `goal_sum_pts` (Integer): Body za celkový počet gólů (výchozí: 2).  
* `exact_score_pts` (Integer): Dodatečný bonus za přesné skóre (výchozí: 4).  
* `round_winner_bonus_pts` (Integer): Bonus pro vítěze kola (výchozí: 15).  
* `missed_round_penalty_pts` (Integer): Penalizace za vynechání kola (výchozí: \-5).  
* `round_stake_czk` (Integer): Finanční vklad za tipované kolo v Kč (výchozí: 50).

### **9\. Tabulka: `Round_Summary`**

Vypočtené výsledky a uzávěrky jednotlivých kol po odehrání.

* `matchday_id` (String, FK): Vazba na `Matchdays`.  
* `player_id` (String, FK): Vazba na `Players`.  
* `match_points` (Integer): Získané body ze samotných zápasů kola.  
* `missed_penalty` (Integer): Uplatněná penalizace za neúčast (0 nebo záporná hodnota).  
* `round_bonus` (Integer): Přidělený bonus za vítězství v kole (0 nebo 15).  
* `total_round_points` (Integer): Celkový bodový zisk z kola (`match_points + missed_penalty + round_bonus`).  
* `stake_czk` (Integer): Předepsaný vklad za kolo (0 Kč při absenci, jinak standardní vklad).  
* `is_round_winner` (Boolean): Příznak, zda byl hráč vítězem kola (`TRUE` \| `FALSE`).

### **10\. Tabulka: `Push_Subscriptions`**

Registrace klientských koncových bodů pro push zprávy.

* `subscription_id` (String, PK): Unikátní identifikátor registrace.  
* `player_id` (String, FK): Vazba na `Players`.  
* `endpoint_or_token` (String): Cílový Web Push endpoint prohlížeče.  
* `keys_json` (String): Šifrovací klíče (`p256dh`, `auth`) ve formátu JSON.  
* `platform` (String): Platforma zařízení (`android` \| `web`).  
* `updated_at` (String, ISO 8601): Čas registrace či obnovení odběru.

### **11\. Tabulka: `Notification_Log`**

Historie odeslaných zpráv zabraňující duplicitním notifikacím.

* `notification_id` (String, PK): Unikátní identifikátor odeslané zprávy.  
* `matchday_id` (String, FK): Vazba na `Matchdays`.  
* `player_id` (String, FK): Vazba na `Players`.  
* `milestone` (String): Časový milník (např. `120_min_before_deadline`).  
* `sent_at` (String, ISO 8601): Čas úspěšného doručení do fronty.

### **12\. Tabulka: `Audit_Log`**

Neměnný protokol administrátorských zásahů do systému.

* `log_id` (String, PK): Unikátní identifikátor záznamu auditu.  
* `timestamp` (String, ISO 8601): Přesný čas provedení akce.  
* `actor_player_id` (String, FK): Vazba na administrátora, který změnu provedl.  
* `action` (String): Typ operace (např. `UPDATE_DEADLINE`, `OVERRIDE_MATCH_SCORE`).  
* `entity_type` (String): Název modifikované tabulky (např. `Matchdays`, `Matches`).  
* `entity_id` (String): Identifikátor dotčeného záznamu.  
* `before_json` (String): Původní stav atributů v JSON.  
* `after_json` (String): Nový stav atributů v JSON.

### **13\. Tabulka: `Team_Aliases`**

Slovník aliasů pro normalizaci a čisté názvy týmů v mobilním rozhraní.

* `external_team_id` (String, PK): ID týmu v football-data.org API.  
* `api_name` (String): Surový název vracený API (např. „Manchester City FC“).  
* `display_name` (String): Zkrácený název pro mobilní UI (např. „Man City“).

### **14\. Tabulka: `Sessions`**

Správa trvalých klientských přihlášení bez nutnosti externích JWT knihoven.

* `session_token_hash` (String, PK): SHA-256 hash náhodného session tokenu.  
* `player_id` (String, FK): Vazba na tabulku `Players`.  
* `expires_at` (String, ISO 8601): Platnost relace (výchozí 365 dní).  
* `created_at` (String, ISO 8601): Datum vytvoření relace.  
* `revoked` (Boolean): Příznak odhlášení / zneplatnění (`TRUE` \| `FALSE`).

# **6\. Hraniční stavy a implementační pravidla (Edge Cases)**

* **Integrita utajení dat na API úrovni:** Zabezpečení cizích tipů nesmí být prováděno pouze vizuálním skrytím v CSS/DOM. Pokud `now < deadline_at`, backend v JSON response vrací prázdné pole či vynechává položky cizích uživatelů.  
* **Priorita manuálního zásahu (Manual Override):** Zápas s nastaveným `manual_override = true` je automatickým synchronizačním procesem ignorován. Nedojde k přepsání skóre ani stavu, i kdyby externí API hlásilo jiné hodnoty.  
* **Izolace stavu `LIVE`:** Zápasy ve stavu `live` nesmí vyvolat zápis do tabulky `Round_Summary`. Živý stav slouží pouze pro zobrazení v detailu kola.  
* **Zabezpečení autorizačních tokenů:** Do tabulky `Invites` se nikdy neukládá surový token z URL, ale výhradně jeho SHA-256 hash. Klientská aplikace posílá token, server jej zahashuje a porovnává shodu otisků.  
* **Offline odolnost (Optimistic UI):** Klient ukládá koncepty tipů do `localStorage`. V rozhraní je vizuálně odlišeno, zda je tip potvrzen backendem (zelená fajfka), nebo pouze lokálně zafrontován k odeslání při výpadku sítě.  
* **Shoda na prvním místě kola:** Pokud mají po ukončení všech zápasů kola dva nebo více hráčů shodný nejvyšší bodový zisk, bonusové body (+15 b.) obdrží každý z nich v plné výši. Nedochází k dělení bonusu.  
* **Google Sheets limity a výkon:** Zápisy do tabulky jsou striktně dávkovány (batch updates po celých kolech/balících), aby nedocházelo k vyčerpání kvót Google Sheets API. Všechny požadavky implementují retry mechanismus s exponenciálním backoffem. Žádná obchodní logika ani vzorce nejsou vkládány do buněk listů – veškeré výpočty bodů i agregace probíhají výhradně v aplikačním kódu backendu/workeru.  
* **Párování týmů a správa názvů:** Propojení s externími daty probíhá primárně přes neměnná externí ID (`external_match_id`, `external_team_id`). Systém disponuje jednoduchou mapovací tabulkou / slovníkem aliasů, která transformuje surové API názvy na čisté a zkrácené zobrazované názvy vhodné pro mobilní rozhraní.  
* **Jednoznačné bodování remíz:** V konfiguraci `Scoring_Config` je explicitně zafixováno, že u remízových zápasů (při shodném počtu gólů) se složka `goal_sum_pts` uděluje výhradně při přesné shodě celkového součtu branek (např. při tipu 1:1 a výsledku 2:2 hráč získává body za správnou tendenci `win_draw_pts` a brankový rozdíl `goal_diff_pts = 0`, ale nezískává `goal_sum_pts`, jelikož součet 2 \!= 4).  
* **Trvalá session a obnova přístupu:** Po uplatnění pozvánkového tokenu klient obdrží a uloží dlouhodobou autorizační session (platnost např. 365 dní), aby nebyl uživatel odhlašován. V administrátorském panelu u detailu hráče je k dispozici tlačítko „Vygenerovat nový vstupní odkaz", které jedním kliknutím zneplatní předchozí token a vytvoří novou pozvánku.  
* **Časová pásma (UTC vs. UI):** Veškerá časová data v databázi Google Sheets, API zprávách a vnitřních výpočtech uzávěrek jsou striktně uložena v normalizovaném formátu ISO 8601 v UTC. Konverze do lokálního pásma uživatele (např. `Europe/Prague`) se provádí výhradně až při finálním formátování a vykreslení v uživatelském rozhraní PWA.  
* **Bootstrap prvního administrátora:** Při prvním spuštění prázdného Google Sheetu se inicializační funkcí (`setupDatabase()`) v `Code.gs` automaticky vytvoří všech 14 listů včetně hlaviček, založí první `Players` záznam s rolí `admin` a vygeneruje jednorázový pozvánkový token do `Invites` (vypsaný do logu skriptu pro první přihlášení).  
* **CORS u Google Apps Script Web App:** Všechny `POST` požadavky z React PWA na Google Apps Script musí být odesílány s hlavičkou `Content-Type: text/plain;charset=utf-8` a JSON tělem jako string, aby prohlížeč nevyvolal CORS preflight (`OPTIONS`) chybu.  
* **Náhledové (dry-run) body u `LIVE` zápasů:** Funkce pro výpočet bodů obsahuje parametr `includeLivePreview` — pro detail zápasu ve stavu `live` vrací orientační dílčí body hráčů bez zápisu do `Round_Summary` a bez změny ligového pořadí.  
* **Web Push (VAPID) architektura:** Čistý Google Apps Script neumí nativně podepisovat Web Push payloady (`ECDH` / `AES-128-GCM`), proto se odesílání push notifikací ve Fázi 5 řeší přes lehkou externí bezplatnou serverless funkci (např. **Cloudflare Worker** s balíčkem `web-push` nebo Node.js endpoint), kterou může volat cron nebo `Code.gs`.

# **7\. Prompty pro Google Antigravity (Postupná realizace)**

Při vývoji aplikace v prostředí Google Antigravity postupujte striktně v následujících pěti fázích. Každou fázi spusťte až po úspěšném otestování předchozího kroku.

## **Fáze 1: Inicializace projektu, UI kostra a datové typy**

```
Vytvoř novou webovou aplikaci PWA (React + Vite + TypeScript + Tailwind CSS) pro fotbalovou tipovačku více lig s tmavým režimem (dark mode) a výraznými akcenty #00F2FE a kontrastní zelenou pro potvrzené akce.
Vytvoř čistou strukturu projektu (src/types, src/services, src/components, src/pages) a definuj TypeScript rozhraní přesně podle schématu pro 14 tabulek:
- Players, Invites, Leagues, League_Players, Matchdays (včetně matchday_type: 'regular' | 'postponed' | 'special' a deadline_at), Matches (včetně home_external_team_id, away_external_team_id, match_state: 'scheduled' | 'live' | 'finished' | 'postponed' a manual_override), Predictions, Scoring_Config, Round_Summary, Push_Subscriptions, Notification_Log, Audit_Log, Team_Aliases, Sessions.

Přidej manifest.json (kde nastav name: "Tipovačka" a short_name: "Tipovačka") a základní Service Worker pro PWA instalaci na Android a iOS.
Zatím použij mock data v src/services/mockData.ts, abychom mohli okamžitě prohlížet všechny obrazovky.
```

## **Fáze 2: Obrazovky, filtry kol, `LIVE` štítek a utajení tipů**

```
Postav mobilně přívětivou navigaci se spodní lištou a pěti obrazovkami:
1. Aktivace / Přihlášení (zpracování pozvánkového odkazu ?invite=TOKEN s ošetřením stavů valid, used, expired a ověření session_token_hash).
2. Kolo / Tipování: přepínač ligy, filtr kol (Běžná kola vs. Odložená & Speciální kola), odpočet do deadline_at. Před uzávěrkou umožni zadávat a ukládat jen vlastní tipy na skóre (bez červených karet) a ostatní hráče zobrazuj jako „Utajeno do uzávěrky". Po uzávěrce formulář zamkni a odkryj tipy všech hráčů v kole.
3. Pořadí: tabulka ligy s celkovými body, bonusy +15, penále -5 a vkladovou bilancí.
4. Zápasy & Výsledky: u rozehraných zápasů (`match_state === 'live'`) zobraz pulzující štítek LIVE s průběžným skóre a orientačním náhledem bodů hráčů s poznámkou, že body se finálně započítávají až po skončení utkání. U ukončených (`finished`) zobraz rozpis dílčích bodů. Použij zkrácené názvy týmů z Team_Aliases.
5. Admin (jen pro role === 'admin'): správa lig, kol a jejich deadline_at, správa hráčů a generování pozvánek, editor bodových vah a záložka Audit Log.
```

## **Fáze 3: Backend (Google Apps Script / API vrstva), pozvánky a Audit Log**

```
Vytvoř backendovou službu (např. Google Apps Script Web App v /backend/Code.gs s README návodem na nasazení nad novým Google Sheetem) pokrývající všech 14 tabulek ze schématu.
Implementuj:
- Inicializační funkci setupDatabase() pro bootstrap: automatické vytvoření 14 listů s hlavičkami, založení výchozího profilu admina a vypsání počátečního pozvánkového tokenu do logu skriptu.
- GET state: vrací stav ligy, kol a zápasů. Přísná serverová kontrola: pokud aktuální UTC čas < deadline_at kola, filtruj z tabulky Predictions všechny cizí tipy (vracej jen tipy přihlášeného hráče).
- POST invite/claim: ověření hashe pozvánkového tokenu, aktivace hráče, nastavení status='used', uložení session_token_hash do Sessions a vydání klientského session tokenu.
- POST predictions: ověření platnosti session_token_hash v Sessions a serverová kontrola now < deadline_at před zápisem.
- POST admin/*: chráněno ověřením role admin v Sessions; každá změna deadline_at, bodování, výsledků nebo pozvánek musí automaticky zapsat řádek do tabulky Audit_Log (timestamp, actor_player_id, action, entity_type, entity_id, before_json, after_json).
- Ošetření CORS: Všechny POST požadavky z frontendu odesílej jako `Content-Type: text/plain;charset=utf-8` s JSON tělem jako string, aby se obešel CORS preflight u Google Apps Scriptu.
Napoj frontend přes src/services/api.ts s přepínačem MOCK vs. LIVE API URL.
```

## **Fáze 4: Výpočtový engine bodů a externí fotbalové API**

```
Implementuj čistou, unit-testovanou funkci calculateRoundPoints(matches, predictions, scoringConfig, leaguePlayers, includeLivePreview = false) podle pravidel:
- Body se sčítají z dílčích složek: vítěz/remíza + gólový rozdíl + součet gólů + přesné skóre (výchozí: 4 + 1 + 2 + 4 = 11 za přesný výsledek; 2 za samotný součet gólů). U remíz se goal_sum_pts uděluje pouze při přesné shodě součtu gólů. Červené karty nepočítej.
- Zápasy ve stavu `live` nebo `postponed` se do finálních bodů v Round_Summary nezapočítávají (pouze `finished`). Je-li aktivní volitelný příznak includeLivePreview, funkce spočítá orientační dílčí body pro LIVE zápasy pouze pro zobrazení náhledu bez perzistence.
- Hráč bez jakéhokoli uloženého tipu v kole dostane penalizaci -5 bodů a vklad 0 Kč.
- Sdílený bonus +15 bodů dostávají všichni hráči se shodným nejvyšším počtem bodů na 1. místě v daném kole (pokud kolo hrálo alespoň jednoho tipujícího).
Přidej modul pro integraci football-data.org (v4 API) s hlavičkou X-Auth-Token:
- Respektuj limit Free tieru (~10 req/min): denní sync rozpisu soutěže dle external_league_id pro automatické zakládání nových Matchdays (deadline_at = first_kickoff_at - 90 min) a Matches (včetně home_external_team_id a away_external_team_id), plus častější polling během hracích dnů.
- Mapuj API stavy (SCHEDULED, TIMED -> scheduled; IN_PLAY, LIVE, PAUSED -> live; FINISHED -> finished; POSTPONED -> postponed), data parsuj z utcDate v UTC.
- Využij tabulku Team_Aliases pro normalizaci surových názvů týmů z API a striktně respektuj příznak manual_override = true.
```

## **Fáze 5: Push notifikace před uzávěrkou (Android & Web)**

```
Přidej podporu Web Push notifikací pro Android a desktopové prohlížeče s využitím oddělené serverless funkce (např. Cloudflare Worker s web-push knihovnou pro ECDH/VAPID podepisování, kterou volá cron nebo Code.gs).
Implementuj:
- Registraci odběru v UI (tlačítko Zapnout připomínky) a uložení do Push_Subscriptions.
- Serverless funkci pro šifrované doručování push zpráv, napojenou na Push_Subscriptions a Notification_Log.
- Naplánovanou úlohu sendDeadlineReminders(), která najde otevřená kola blížící se deadline_at (např. 2 h před uzávěrkou), vybere hráče bez uložených tipů, odešle jim push notifikaci a zapíše záznam do Notification_Log, aby nedošlo k duplicitnímu odeslání.
- Na platformě iOS zobraz informativní hlášku o nepodporované platformě bez blokování aplikace.
```

