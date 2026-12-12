/**
 * Tipovačka PWA — Google Apps Script Backend (Web App + Triggers)
 * Pokrývá všech 14 tabulek v Google Sheets, bezheslové pozvánky, utajení tipů před uzávěrkou,
 * Audit_Log, výpočtový engine bodů, synchronizaci football-data.org (v4) a cron pro push připomínky.
 */

var SHEET_SCHEMAS = {
  Players: ['player_id', 'display_name', 'role', 'is_active', 'created_at'],
  Invites: ['invite_id', 'player_id', 'token_hash', 'expires_at', 'used_at', 'status'],
  Leagues: ['league_id', 'name', 'season', 'external_league_id', 'status'],
  League_Players: ['league_id', 'player_id', 'joined_at'],
  Matchdays: [
    'matchday_id',
    'league_id',
    'code',
    'matchday_type',
    'first_kickoff_at',
    'deadline_at',
    'status',
    'last_synced_at',
  ],
  Matches: [
    'match_id',
    'matchday_id',
    'external_match_id',
    'kickoff_at',
    'home_team',
    'away_team',
    'home_goals',
    'away_goals',
    'home_external_team_id',
    'away_external_team_id',
    'match_state',
    'manual_override',
  ],
  Predictions: [
    'prediction_id',
    'match_id',
    'player_id',
    'pred_home_goals',
    'pred_away_goals',
    'updated_at',
  ],
  Scoring_Config: [
    'league_id',
    'win_draw_pts',
    'goal_diff_pts',
    'goal_sum_pts',
    'exact_score_pts',
    'round_winner_bonus_pts',
    'missed_round_penalty_pts',
    'round_stake_czk',
  ],
  Round_Summary: [
    'matchday_id',
    'player_id',
    'match_points',
    'missed_penalty',
    'round_bonus',
    'total_round_points',
    'stake_czk',
    'is_round_winner',
  ],
  Push_Subscriptions: [
    'subscription_id',
    'player_id',
    'endpoint_or_token',
    'keys_json',
    'platform',
    'updated_at',
  ],
  Notification_Log: ['notification_id', 'matchday_id', 'player_id', 'milestone', 'sent_at'],
  Audit_Log: [
    'log_id',
    'timestamp',
    'actor_player_id',
    'action',
    'entity_type',
    'entity_id',
    'before_json',
    'after_json',
  ],
  Team_Aliases: ['external_team_id', 'api_name', 'display_name'],
  Sessions: ['session_token_hash', 'player_id', 'expires_at', 'created_at', 'revoked'],
};

var BOOLEAN_FIELDS = {
  is_active: true,
  manual_override: true,
  is_round_winner: true,
  revoked: true,
};

var NUMBER_FIELDS = {
  home_goals: true,
  away_goals: true,
  pred_home_goals: true,
  pred_away_goals: true,
  win_draw_pts: true,
  goal_diff_pts: true,
  goal_sum_pts: true,
  exact_score_pts: true,
  round_winner_bonus_pts: true,
  missed_round_penalty_pts: true,
  round_stake_czk: true,
  match_points: true,
  missed_penalty: true,
  round_bonus: true,
  total_round_points: true,
  stake_czk: true,
};

var NULLABLE_FIELDS = {
  used_at: true,
  external_league_id: true,
  last_synced_at: true,
  external_match_id: true,
  home_goals: true,
  away_goals: true,
  home_external_team_id: true,
  away_external_team_id: true,
};

/**
 * Bootstrap prázdného Google Sheetu:
 * Vytvoří všech 14 listů s hlavičkami, výchozího admina a vypíše první ?invite= odkaz do logu.
 */
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetNames = Object.keys(SHEET_SCHEMAS);

  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var headers = SHEET_SCHEMAS[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }

  var existingPlayers = readTable_('Players');
  if (existingPlayers.length === 0) {
    var nowIso = new Date().toISOString();
    var adminId = 'usr_admin01';
    var inviteId = 'inv_bootstrap_01';
    var rawToken = generateSecureToken_('adm');
    var tokenHash = sha256Hex_(rawToken);
    var expiresIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    appendRow_('Players', {
      player_id: adminId,
      display_name: 'Hlavní Administrátor',
      role: 'admin',
      is_active: true,
      created_at: nowIso,
    });

    appendRow_('Invites', {
      invite_id: inviteId,
      player_id: adminId,
      token_hash: tokenHash,
      expires_at: expiresIso,
      used_at: null,
      status: 'pending',
    });

    var defaultLeagueId = 'pl_2026';
    appendRow_('Leagues', {
      league_id: defaultLeagueId,
      name: 'Premier League',
      season: '2026/27',
      external_league_id: 'PL',
      status: 'active',
    });

    appendRow_('League_Players', {
      league_id: defaultLeagueId,
      player_id: adminId,
      joined_at: nowIso,
    });

    appendRow_('Scoring_Config', {
      league_id: defaultLeagueId,
      win_draw_pts: 4,
      goal_diff_pts: 1,
      goal_sum_pts: 2,
      exact_score_pts: 4,
      round_winner_bonus_pts: 15,
      missed_round_penalty_pts: -5,
      round_stake_czk: 50,
    });

    var seedAliases = [
      { external_team_id: '65', api_name: 'Manchester City FC', display_name: 'Man City' },
      { external_team_id: '57', api_name: 'Arsenal FC', display_name: 'Arsenal' },
      { external_team_id: '64', api_name: 'Liverpool FC', display_name: 'Liverpool' },
      { external_team_id: '61', api_name: 'Chelsea FC', display_name: 'Chelsea' },
      { external_team_id: '73', api_name: 'Tottenham Hotspur FC', display_name: 'Tottenham' },
      { external_team_id: '66', api_name: 'Manchester United FC', display_name: 'Man Utd' },
      { external_team_id: '76', api_name: 'Wolverhampton Wanderers FC', display_name: 'Wolves' },
    ];
    writeTableBatch_('Team_Aliases', seedAliases);

    Logger.log('=== BOOTSTRAP ADMIN POZVÁNKA ===');
    Logger.log('První přihlašovací token: ?invite=' + rawToken);
    Logger.log('Platnost do (UTC): ' + expiresIso);
  } else {
    Logger.log('Databáze je již inicializována (' + existingPlayers.length + ' hráčů).');
  }
}

/**
 * Nastaví časované triggery pro synchronizaci football-data.org a push připomínky.
 */
function setupTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('syncDailySchedules').timeBased().everyDays(1).atHour(4).create();
  ScriptApp.newTrigger('pollLiveMatches').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('sendDeadlineReminders').timeBased().everyMinutes(15).create();
  Logger.log('Triggery pro syncDailySchedules, pollLiveMatches a sendDeadlineReminders nastaveny.');
}

/**
 * HTTP GET handler:
 * - ?route=state&session_token=... -> vrací stav lig, kol, zápasů a přísně filtrovaných tipů.
 * - ?route=invite/preview&invite=... -> ověří stav pozvánky bez jejího spotřebování.
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var route = params.route || 'state';

    if (route === 'health') {
      return jsonResponse_({ ok: true, service: 'tipovacka-gas', utc: new Date().toISOString() });
    }

    if (route === 'invite/preview') {
      var rawInvite = String(params.invite || '').trim();
      var preview = evaluateInviteToken_(rawInvite);
      return jsonResponse_({ ok: true, ...preview });
    }

    if (route === 'state') {
      var sessionToken = String(params.session_token || '').trim();
      var auth = authenticateSession_(sessionToken);
      if (!auth.valid) {
        return jsonResponse_({
          ok: true,
          authenticated: false,
          reason: auth.reason,
          server_utc: new Date().toISOString(),
        });
      }
      return jsonResponse_(buildStatePayload_(auth.player));
    }

    return jsonResponse_({ ok: false, status: 404, error: 'Neznámá GET routa: ' + route });
  } catch (err) {
    return jsonResponse_({ ok: false, status: 500, error: String(err) });
  }
}

/**
 * HTTP POST handler:
 * Přijímá text/plain;charset=utf-8 s JSON tělem pro obejití CORS preflightu.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, status: 400, error: 'Chybí JSON tělo požadavku.' });
    }

    var body = JSON.parse(e.postData.contents);
    var route = String(body.route || '');

    if (route === 'invite/claim') {
      return jsonResponse_(handleInviteClaim_(body));
    }

    // Všechny ostatní POST routy vyžadují platnou session
    var auth = authenticateSession_(String(body.session_token || ''));
    if (!auth.valid) {
      return jsonResponse_({ ok: false, status: 401, error: 'Neplatná nebo vypršelá session.' });
    }

    if (route === 'predictions') {
      return jsonResponse_(handleSavePredictions_(auth.player, body));
    }

    if (route === 'push/subscribe') {
      return jsonResponse_(handlePushSubscribe_(auth.player, body));
    }

    if (route === 'push/unsubscribe') {
      return jsonResponse_(handlePushUnsubscribe_(auth.player, body));
    }

    // Admin routy vyžadují roli admin
    if (route.indexOf('admin/') === 0) {
      if (auth.player.role !== 'admin') {
        return jsonResponse_({ ok: false, status: 403, error: 'Vyžadována role admin.' });
      }
      return jsonResponse_(handleAdminRoute_(route, auth.player, body));
    }

    return jsonResponse_({ ok: false, status: 404, error: 'Neznámá POST routa: ' + route });
  } catch (err) {
    return jsonResponse_({ ok: false, status: 500, error: String(err) });
  }
}

/* ========================================================================== */
/* Autentizace, pozvánky a přísné utajení tipů                                */
/* ========================================================================== */

function authenticateSession_(rawSessionToken) {
  if (!rawSessionToken) {
    return { valid: false, reason: 'missing_token' };
  }
  var hash = sha256Hex_(rawSessionToken);
  var sessions = readTable_('Sessions');
  var session = null;
  for (var i = 0; i < sessions.length; i++) {
    if (sessions[i].session_token_hash === hash) {
      session = sessions[i];
      break;
    }
  }
  if (!session) return { valid: false, reason: 'not_found' };
  if (session.revoked) return { valid: false, reason: 'revoked' };
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    return { valid: false, reason: 'expired' };
  }

  var players = readTable_('Players');
  for (var j = 0; j < players.length; j++) {
    if (players[j].player_id === session.player_id && players[j].is_active) {
      return { valid: true, session: session, player: players[j] };
    }
  }
  return { valid: false, reason: 'inactive_player' };
}

function evaluateInviteToken_(rawToken) {
  if (!rawToken) return { outcome: 'not_found' };
  var tokenHash = sha256Hex_(rawToken);
  var invites = readTable_('Invites');
  var invite = null;
  for (var i = 0; i < invites.length; i++) {
    if (invites[i].token_hash === tokenHash) {
      invite = invites[i];
      break;
    }
  }
  if (!invite) return { outcome: 'not_found' };
  if (invite.status === 'revoked') return { outcome: 'revoked', expires_at: invite.expires_at };
  if (invite.status === 'used') return { outcome: 'used', expires_at: invite.expires_at };
  if (invite.status === 'expired' || new Date(invite.expires_at).getTime() <= Date.now()) {
    return { outcome: 'expired', expires_at: invite.expires_at };
  }

  var players = readTable_('Players');
  var displayName = '';
  for (var j = 0; j < players.length; j++) {
    if (players[j].player_id === invite.player_id) {
      displayName = players[j].display_name;
      break;
    }
  }
  return {
    outcome: 'valid',
    player_id: invite.player_id,
    display_name: displayName,
    expires_at: invite.expires_at,
  };
}

function handleInviteClaim_(body) {
  var rawToken = String(body.invite_token || '').trim();
  if (!rawToken) {
    return { ok: false, status: 400, error: 'Chybí invite_token.' };
  }

  var tokenHash = sha256Hex_(rawToken);
  var invites = readTable_('Invites');
  var targetIndex = -1;
  for (var i = 0; i < invites.length; i++) {
    if (invites[i].token_hash === tokenHash) {
      targetIndex = i;
      break;
    }
  }

  if (targetIndex === -1) {
    return { ok: false, status: 404, error: 'Pozvánka nenalezena.' };
  }
  var inv = invites[targetIndex];
  if (inv.status !== 'pending') {
    return { ok: false, status: 409, error: 'Pozvánka je ve stavu: ' + inv.status };
  }
  if (new Date(inv.expires_at).getTime() <= Date.now()) {
    inv.status = 'expired';
    writeTableBatch_('Invites', invites);
    return { ok: false, status: 410, error: 'Platnost pozvánky vypršela.' };
  }

  var nowIso = new Date().toISOString();
  inv.status = 'used';
  inv.used_at = nowIso;
  writeTableBatch_('Invites', invites);

  var players = readTable_('Players');
  var claimedPlayer = null;
  var requestedName = String(body.display_name || '').trim();
  for (var j = 0; j < players.length; j++) {
    if (players[j].player_id === inv.player_id) {
      players[j].is_active = true;
      if (requestedName) {
        players[j].display_name = requestedName;
      }
      claimedPlayer = players[j];
      break;
    }
  }
  writeTableBatch_('Players', players);

  var rawSessionToken = generateSecureToken_('sess');
  var sessionHash = sha256Hex_(rawSessionToken);
  var expiresIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  appendRow_('Sessions', {
    session_token_hash: sessionHash,
    player_id: inv.player_id,
    expires_at: expiresIso,
    created_at: nowIso,
    revoked: false,
  });

  return {
    ok: true,
    session_token: rawSessionToken,
    player: claimedPlayer,
    expires_at: expiresIso,
  };
}

/**
 * Sestaví stav aplikace pro přihlášeného hráče.
 * KRITICKÉ PRAVIDLO (Blind Until Lock): Pokud serverový UTC čas < deadline_at kola,
 * vrací z Predictions VÝHRADNĚ tipy přihlášeného hráče!
 */
function buildStatePayload_(authPlayer) {
  var nowMs = Date.now();
  var players = readTable_('Players');
  var leagues = readTable_('Leagues');
  var leaguePlayers = readTable_('League_Players');
  var matchdays = readTable_('Matchdays');
  var matches = readTable_('Matches');
  var allPredictions = readTable_('Predictions');
  var scoringConfig = readTable_('Scoring_Config');
  var roundSummary = readTable_('Round_Summary');
  var teamAliases = readTable_('Team_Aliases');
  var pushSubs = readTable_('Push_Subscriptions');

  var matchdayById = {};
  for (var i = 0; i < matchdays.length; i++) {
    matchdayById[matchdays[i].matchday_id] = matchdays[i];
  }

  var matchToMatchdayId = {};
  for (var j = 0; j < matches.length; j++) {
    matchToMatchdayId[matches[j].match_id] = matches[j].matchday_id;
  }

  // Přísné serverové utajení cizích tipů před uzávěrkou
  // + postupné zobrazování budoucích kol hráčům (výchozí okno: 7 dní před výkopem)
  var visibilityDays = Number(
    PropertiesService.getScriptProperties().getProperty('ROUND_VISIBILITY_DAYS') || 7
  );
  var visibilityCutoffMs = nowMs + visibilityDays * 24 * 60 * 60 * 1000;

  var visibleMatchdays = [];
  var visibleMatchdayIdMap = {};
  for (var vm = 0; vm < matchdays.length; vm++) {
    var candidateMd = matchdays[vm];
    var isWithinWindow =
      candidateMd.status !== 'open' ||
      new Date(candidateMd.first_kickoff_at).getTime() <= visibilityCutoffMs;

    if (authPlayer.role === 'admin' || isWithinWindow) {
      visibleMatchdays.push(candidateMd);
      visibleMatchdayIdMap[candidateMd.matchday_id] = true;
    }
  }

  var visibleMatches = [];
  for (var mIdx = 0; mIdx < matches.length; mIdx++) {
    if (visibleMatchdayIdMap[matches[mIdx].matchday_id]) {
      visibleMatches.push(matches[mIdx]);
    }
  }

  var visiblePredictions = [];
  for (var k = 0; k < allPredictions.length; k++) {
    var pred = allPredictions[k];
    var mdId = matchToMatchdayId[pred.match_id];
    if (!visibleMatchdayIdMap[mdId]) continue;
    var md = matchdayById[mdId];
    var isBeforeDeadline =
      md && md.status === 'open' && nowMs < new Date(md.deadline_at).getTime();

    if (!isBeforeDeadline || pred.player_id === authPlayer.player_id) {
      visiblePredictions.push(pred);
    }
  }

  var myPushSubs = [];
  for (var s = 0; s < pushSubs.length; s++) {
    if (pushSubs[s].player_id === authPlayer.player_id) {
      myPushSubs.push(pushSubs[s]);
    }
  }

  var payload = {
    ok: true,
    authenticated: true,
    server_utc: new Date(nowMs).toISOString(),
    visibility_days: visibilityDays,
    current_player: authPlayer,
    database: {
      Players: players,
      Leagues: leagues,
      League_Players: leaguePlayers,
      Matchdays: visibleMatchdays,
      Matches: visibleMatches,
      Predictions: visiblePredictions,
      Scoring_Config: scoringConfig,
      Round_Summary: roundSummary,
      Team_Aliases: teamAliases,
      Push_Subscriptions: authPlayer.role === 'admin' ? pushSubs : myPushSubs,
      Invites: authPlayer.role === 'admin' ? readTable_('Invites') : [],
      Notification_Log: authPlayer.role === 'admin' ? readTable_('Notification_Log') : [],
      Audit_Log: authPlayer.role === 'admin' ? readTable_('Audit_Log') : [],
      Sessions: [], // Nikdy nevystavovat cizí session hashe klientům
    },
  };
  return payload;
}

/* ========================================================================== */
/* Zápis tipů a Push odběrů                                                   */
/* ========================================================================== */

function handleSavePredictions_(authPlayer, body) {
  var entries = body.entries;
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: false, status: 400, error: 'Chybí pole tipů (entries).' };
  }

  var nowMs = Date.now();
  var nowIso = new Date(nowMs).toISOString();
  var matches = readTable_('Matches');
  var matchdays = readTable_('Matchdays');

  var matchMap = {};
  for (var i = 0; i < matches.length; i++) {
    matchMap[matches[i].match_id] = matches[i];
  }
  var mdMap = {};
  for (var j = 0; j < matchdays.length; j++) {
    mdMap[matchdays[j].matchday_id] = matchdays[j];
  }

  // Serverová kontrola now < deadline_at pro každý zápas
  for (var k = 0; k < entries.length; k++) {
    var entry = entries[k];
    var match = matchMap[entry.match_id];
    if (!match) {
      return { ok: false, status: 404, error: 'Zápas neexistuje: ' + entry.match_id };
    }
    var md = mdMap[match.matchday_id];
    if (!md || md.status !== 'open' || nowMs >= new Date(md.deadline_at).getTime()) {
      return {
        ok: false,
        status: 403,
        error: '403 Forbidden: Uzávěrka kola již vypršela.',
      };
    }
  }

  var predictions = readTable_('Predictions');
  for (var m = 0; m < entries.length; m++) {
    var item = entries[m];
    var homeG = parseInt(item.pred_home_goals, 10);
    var awayG = parseInt(item.pred_away_goals, 10);
    if (isNaN(homeG) || isNaN(awayG) || homeG < 0 || awayG < 0) continue;

    var found = false;
    for (var p = 0; p < predictions.length; p++) {
      if (
        predictions[p].match_id === item.match_id &&
        predictions[p].player_id === authPlayer.player_id
      ) {
        predictions[p].pred_home_goals = homeG;
        predictions[p].pred_away_goals = awayG;
        predictions[p].updated_at = nowIso;
        found = true;
        break;
      }
    }
    if (!found) {
      predictions.push({
        prediction_id: 'pred_' + Date.now() + '_' + m,
        match_id: item.match_id,
        player_id: authPlayer.player_id,
        pred_home_goals: homeG,
        pred_away_goals: awayG,
        updated_at: nowIso,
      });
    }
  }

  writeTableBatch_('Predictions', predictions);
  return { ok: true, saved_count: entries.length, updated_at: nowIso };
}

function handlePushSubscribe_(authPlayer, body) {
  var endpoint = String(body.endpoint_or_token || '').trim();
  var keysJson = typeof body.keys_json === 'string' ? body.keys_json : JSON.stringify(body.keys || {});
  var platform = body.platform === 'android' ? 'android' : 'web';
  if (!endpoint) {
    return { ok: false, status: 400, error: 'Chybí endpoint_or_token.' };
  }

  var nowIso = new Date().toISOString();
  var subs = readTable_('Push_Subscriptions');
  var updated = false;
  for (var i = 0; i < subs.length; i++) {
    if (subs[i].endpoint_or_token === endpoint) {
      subs[i].player_id = authPlayer.player_id;
      subs[i].keys_json = keysJson;
      subs[i].platform = platform;
      subs[i].updated_at = nowIso;
      updated = true;
      break;
    }
  }
  if (!updated) {
    subs.push({
      subscription_id: 'sub_' + Date.now().toString(36),
      player_id: authPlayer.player_id,
      endpoint_or_token: endpoint,
      keys_json: keysJson,
      platform: platform,
      updated_at: nowIso,
    });
  }
  writeTableBatch_('Push_Subscriptions', subs);
  return { ok: true };
}

function handlePushUnsubscribe_(authPlayer, body) {
  var endpoint = String(body.endpoint_or_token || '').trim();
  var subs = readTable_('Push_Subscriptions');
  var kept = [];
  for (var i = 0; i < subs.length; i++) {
    if (
      subs[i].player_id === authPlayer.player_id &&
      (!endpoint || subs[i].endpoint_or_token === endpoint)
    ) {
      continue;
    }
    kept.push(subs[i]);
  }
  writeTableBatch_('Push_Subscriptions', kept);
  return { ok: true };
}

/* ========================================================================== */
/* Admin operace s povinným zápisem do Audit_Log                              */
/* ========================================================================== */

function handleAdminRoute_(route, adminPlayer, body) {
  var nowIso = new Date().toISOString();

  if (route === 'admin/league/create') {
    var leagues = readTable_('Leagues');
    var leagueId = 'lg_' + Date.now().toString(36);
    var newLeague = {
      league_id: leagueId,
      name: String(body.name || 'Nová liga'),
      season: String(body.season || '2026/27'),
      external_league_id: body.external_league_id ? String(body.external_league_id) : null,
      status: 'active',
    };
    leagues.push(newLeague);
    writeTableBatch_('Leagues', leagues);

    appendRow_('Scoring_Config', {
      league_id: leagueId,
      win_draw_pts: 4,
      goal_diff_pts: 1,
      goal_sum_pts: 2,
      exact_score_pts: 4,
      round_winner_bonus_pts: 15,
      missed_round_penalty_pts: -5,
      round_stake_czk: 50,
    });
    appendRow_('League_Players', {
      league_id: leagueId,
      player_id: adminPlayer.player_id,
      joined_at: nowIso,
    });

    logAudit_(adminPlayer.player_id, 'CREATE_LEAGUE', 'Leagues', leagueId, {}, newLeague);
    return { ok: true, league: newLeague };
  }

  if (route === 'admin/league/status') {
    var allLeagues = readTable_('Leagues');
    for (var lIdx = 0; lIdx < allLeagues.length; lIdx++) {
      if (allLeagues[lIdx].league_id === body.league_id) {
        var beforeLg = JSON.parse(JSON.stringify(allLeagues[lIdx]));
        allLeagues[lIdx].status = body.status === 'archived' ? 'archived' : 'active';
        writeTableBatch_('Leagues', allLeagues);
        logAudit_(
          adminPlayer.player_id,
          'UPDATE_LEAGUE_STATUS',
          'Leagues',
          allLeagues[lIdx].league_id,
          beforeLg,
          allLeagues[lIdx]
        );
        return { ok: true, league: allLeagues[lIdx] };
      }
    }
    return { ok: false, status: 404, error: 'Liga nenalezena.' };
  }

  if (route === 'admin/matchday/create') {
    var existingMds = readTable_('Matchdays');
    var firstKickIso = new Date(String(body.first_kickoff_at)).toISOString();
    var defaultDeadlineIso = new Date(new Date(firstKickIso).getTime() - 90 * 60 * 1000).toISOString();
    var newMd = {
      matchday_id: 'md_' + Date.now().toString(36),
      league_id: String(body.league_id),
      code: String(body.code || 'Nové kolo'),
      matchday_type: String(body.matchday_type || 'regular'),
      first_kickoff_at: firstKickIso,
      deadline_at: body.deadline_at ? String(body.deadline_at) : defaultDeadlineIso,
      status: 'open',
      last_synced_at: null,
    };
    existingMds.push(newMd);
    writeTableBatch_('Matchdays', existingMds);
    logAudit_(adminPlayer.player_id, 'CREATE_MATCHDAY', 'Matchdays', newMd.matchday_id, {}, newMd);
    return { ok: true, matchday: newMd };
  }

  if (route === 'admin/matchday/update') {
    var matchdays = readTable_('Matchdays');
    var targetMd = null;
    for (var i = 0; i < matchdays.length; i++) {
      if (matchdays[i].matchday_id === body.matchday_id) {
        var beforeMd = JSON.parse(JSON.stringify(matchdays[i]));
        if (body.deadline_at !== undefined) matchdays[i].deadline_at = String(body.deadline_at);
        if (body.status !== undefined) matchdays[i].status = String(body.status);
        if (body.matchday_type !== undefined) matchdays[i].matchday_type = String(body.matchday_type);
        targetMd = matchdays[i];
        writeTableBatch_('Matchdays', matchdays);
        logAudit_(
          adminPlayer.player_id,
          body.deadline_at !== undefined ? 'UPDATE_DEADLINE' : 'UPDATE_MATCHDAY',
          'Matchdays',
          targetMd.matchday_id,
          beforeMd,
          targetMd
        );
        if (targetMd.status === 'scored') {
          recomputeRoundSummaryForMatchday_(targetMd.matchday_id);
        }
        return { ok: true, matchday: targetMd };
      }
    }
    return { ok: false, status: 404, error: 'Kolo nenalezeno.' };
  }

  if (route === 'admin/match/create') {
    var curMatches = readTable_('Matches');
    var kickIso = new Date(String(body.kickoff_at)).toISOString();
    var createdMatch = {
      match_id: 'm_man_' + Date.now().toString(36),
      matchday_id: String(body.matchday_id),
      external_match_id: null,
      kickoff_at: kickIso,
      home_team: String(body.home_team || 'Domácí'),
      away_team: String(body.away_team || 'Hosté'),
      home_goals: null,
      away_goals: null,
      home_external_team_id: null,
      away_external_team_id: null,
      match_state: 'scheduled',
      manual_override: true,
    };
    curMatches.push(createdMatch);
    writeTableBatch_('Matches', curMatches);
    logAudit_(adminPlayer.player_id, 'CREATE_MATCH', 'Matches', createdMatch.match_id, {}, createdMatch);
    return { ok: true, match: createdMatch };
  }

  if (route === 'admin/match/override') {
    var matches = readTable_('Matches');
    for (var j = 0; j < matches.length; j++) {
      if (matches[j].match_id === body.match_id) {
        var beforeMatch = JSON.parse(JSON.stringify(matches[j]));
        matches[j].home_goals =
          body.home_goals === null || body.home_goals === '' ? null : Number(body.home_goals);
        matches[j].away_goals =
          body.away_goals === null || body.away_goals === '' ? null : Number(body.away_goals);
        if (body.match_state !== undefined) matches[j].match_state = String(body.match_state);
        if (body.manual_override !== undefined) {
          matches[j].manual_override = Boolean(body.manual_override);
        }
        writeTableBatch_('Matches', matches);
        logAudit_(
          adminPlayer.player_id,
          'OVERRIDE_MATCH_SCORE',
          'Matches',
          matches[j].match_id,
          beforeMatch,
          matches[j]
        );
        recomputeRoundSummaryForMatchday_(matches[j].matchday_id);
        return { ok: true, match: matches[j] };
      }
    }
    return { ok: false, status: 404, error: 'Zápas nenalezen.' };
  }

  if (route === 'admin/invite/create') {
    var playerId = String(body.player_id || '').trim();
    var players = readTable_('Players');
    if (!playerId) {
      playerId = 'usr_' + Date.now().toString(36);
      players.push({
        player_id: playerId,
        display_name: String(body.display_name || 'Nový hráč'),
        role: 'player',
        is_active: false,
        created_at: nowIso,
      });
      writeTableBatch_('Players', players);
      if (body.league_id) {
        appendRow_('League_Players', {
          league_id: String(body.league_id),
          player_id: playerId,
          joined_at: nowIso,
        });
      }
    }

    var invites = readTable_('Invites');
    for (var k = 0; k < invites.length; k++) {
      if (invites[k].player_id === playerId && invites[k].status === 'pending') {
        invites[k].status = 'revoked';
      }
    }

    var rawToken = generateSecureToken_('inv');
    var inviteId = 'inv_' + Date.now().toString(36);
    var expiresIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    var newInvite = {
      invite_id: inviteId,
      player_id: playerId,
      token_hash: sha256Hex_(rawToken),
      expires_at: expiresIso,
      used_at: null,
      status: 'pending',
    };
    invites.push(newInvite);
    writeTableBatch_('Invites', invites);

    logAudit_(
      adminPlayer.player_id,
      'CREATE_INVITE',
      'Invites',
      inviteId,
      {},
      { player_id: playerId, status: 'pending', expires_at: expiresIso }
    );
    return { ok: true, invite_token: rawToken, invite_id: inviteId, player_id: playerId };
  }

  if (route === 'admin/scoring/update') {
    var configs = readTable_('Scoring_Config');
    for (var c = 0; c < configs.length; c++) {
      if (configs[c].league_id === body.league_id) {
        var beforeCfg = JSON.parse(JSON.stringify(configs[c]));
        var fields = [
          'win_draw_pts',
          'goal_diff_pts',
          'goal_sum_pts',
          'exact_score_pts',
          'round_winner_bonus_pts',
          'missed_round_penalty_pts',
          'round_stake_czk',
        ];
        for (var f = 0; f < fields.length; f++) {
          var key = fields[f];
          if (body[key] !== undefined) configs[c][key] = Number(body[key]);
        }
        writeTableBatch_('Scoring_Config', configs);
        logAudit_(
          adminPlayer.player_id,
          'UPDATE_SCORING_CONFIG',
          'Scoring_Config',
          configs[c].league_id,
          beforeCfg,
          configs[c]
        );
        return { ok: true, scoring_config: configs[c] };
      }
    }
    return { ok: false, status: 404, error: 'Scoring_Config nenalezena.' };
  }

  if (route === 'admin/sync') {
    var syncResult = syncCompetitions_(false);
    return syncResult;
  }

  if (route === 'admin/reminders') {
    var sent = sendDeadlineReminders();
    return { ok: true, reminders_sent: sent };
  }

  return { ok: false, status: 404, error: 'Neznámá admin routa.' };
}

function logAudit_(actorId, action, entityType, entityId, beforeObj, afterObj) {
  appendRow_('Audit_Log', {
    log_id: 'log_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    timestamp: new Date().toISOString(),
    actor_player_id: actorId,
    action: action,
    entity_type: entityType,
    entity_id: entityId,
    before_json: JSON.stringify(beforeObj || {}),
    after_json: JSON.stringify(afterObj || {}),
  });
}

/* ========================================================================== */
/* Fáze 4: Výpočtový engine bodů & Integrace football-data.org (v4)           */
/* ========================================================================== */

function calculateRoundPoints_(matches, predictions, scoringConfig, leaguePlayers, includeLivePreview) {
  var matchdayId = matches.length > 0 ? matches[0].matchday_id : '';
  var roundMatchIds = {};
  var eligibleMatches = [];

  for (var i = 0; i < matches.length; i++) {
    var m = matches[i];
    roundMatchIds[m.match_id] = true;
    if (m.home_goals === null || m.away_goals === null) continue;
    if (m.match_state === 'finished' || (includeLivePreview && m.match_state === 'live')) {
      eligibleMatches.push(m);
    }
  }

  var raw = [];
  for (var p = 0; p < leaguePlayers.length; p++) {
    var lp = leaguePlayers[p];
    var playerPreds = [];
    for (var k = 0; k < predictions.length; k++) {
      if (predictions[k].player_id === lp.player_id && roundMatchIds[predictions[k].match_id]) {
        playerPreds.push(predictions[k]);
      }
    }
    var hasAny = playerPreds.length > 0;
    var matchPoints = 0;

    for (var e = 0; e < eligibleMatches.length; e++) {
      var em = eligibleMatches[e];
      var pred = null;
      for (var q = 0; q < playerPreds.length; q++) {
        if (playerPreds[q].match_id === em.match_id) {
          pred = playerPreds[q];
          break;
        }
      }
      if (!pred) continue;
      matchPoints += scoreSingleMatch_(
        Number(em.home_goals),
        Number(em.away_goals),
        Number(pred.pred_home_goals),
        Number(pred.pred_away_goals),
        scoringConfig
      );
    }

    var penalty = hasAny ? 0 : Number(scoringConfig.missed_round_penalty_pts);
    var stake = hasAny ? Number(scoringConfig.round_stake_czk) : 0;

    raw.push({
      matchday_id: matchdayId,
      player_id: lp.player_id,
      hasAny: hasAny,
      match_points: matchPoints,
      missed_penalty: penalty,
      round_bonus: 0,
      total_round_points: matchPoints + penalty,
      stake_czk: stake,
      is_round_winner: false,
    });
  }

  if (eligibleMatches.length > 0) {
    var maxPts = -999999;
    var activeCount = 0;
    for (var r = 0; r < raw.length; r++) {
      if (raw[r].hasAny) {
        activeCount++;
        if (raw[r].match_points > maxPts) maxPts = raw[r].match_points;
      }
    }
    if (activeCount > 0 && maxPts > 0) {
      for (var w = 0; w < raw.length; w++) {
        if (raw[w].hasAny && raw[w].match_points === maxPts) {
          raw[w].is_round_winner = true;
          raw[w].round_bonus = Number(scoringConfig.round_winner_bonus_pts);
          raw[w].total_round_points =
            raw[w].match_points + raw[w].missed_penalty + raw[w].round_bonus;
        }
      }
    }
  }

  return raw.map(function (item) {
    return {
      matchday_id: item.matchday_id,
      player_id: item.player_id,
      match_points: item.match_points,
      missed_penalty: item.missed_penalty,
      round_bonus: item.round_bonus,
      total_round_points: item.total_round_points,
      stake_czk: item.stake_czk,
      is_round_winner: item.is_round_winner,
    };
  });
}

function scoreSingleMatch_(actualH, actualA, predH, predA, cfg) {
  var actualDiff = actualH - actualA;
  var predDiff = predH - predA;
  var actualSum = actualH + actualA;
  var predSum = predH + predA;

  var actualOutcome = actualDiff > 0 ? 1 : actualDiff < 0 ? -1 : 0;
  var predOutcome = predDiff > 0 ? 1 : predDiff < 0 ? -1 : 0;

  var isExact = predH === actualH && predA === actualA;
  var isWinnerHit = actualOutcome === predOutcome;

  var pts = 0;
  if (isWinnerHit) pts += Number(cfg.win_draw_pts);
  if (actualSum === predSum) pts += Number(cfg.goal_sum_pts);
  if (isExact) {
    pts += Number(cfg.goal_diff_pts) + Number(cfg.exact_score_pts);
  } else if (actualOutcome !== 0 && actualDiff === predDiff) {
    pts += Number(cfg.goal_diff_pts);
  }
  return pts;
}

function recomputeRoundSummaryForMatchday_(matchdayId) {
  var matchdays = readTable_('Matchdays');
  var md = null;
  for (var i = 0; i < matchdays.length; i++) {
    if (matchdays[i].matchday_id === matchdayId) {
      md = matchdays[i];
      break;
    }
  }
  if (!md || md.status !== 'scored') return;

  var matches = readTable_('Matches').filter(function (m) {
    return m.matchday_id === matchdayId;
  });
  var predictions = readTable_('Predictions');
  var configs = readTable_('Scoring_Config');
  var cfg = configs.filter(function (c) {
    return c.league_id === md.league_id;
  })[0];
  if (!cfg) return;

  var leaguePlayers = readTable_('League_Players').filter(function (lp) {
    return lp.league_id === md.league_id;
  });

  var newRows = calculateRoundPoints_(matches, predictions, cfg, leaguePlayers, false);
  var existingSummaries = readTable_('Round_Summary').filter(function (rs) {
    return rs.matchday_id !== matchdayId;
  });
  writeTableBatch_('Round_Summary', existingSummaries.concat(newRows));
}

function mapFootballDataState_(apiStatus) {
  if (apiStatus === 'IN_PLAY' || apiStatus === 'LIVE' || apiStatus === 'PAUSED') return 'live';
  if (apiStatus === 'FINISHED') return 'finished';
  if (apiStatus === 'POSTPONED') return 'postponed';
  return 'scheduled';
}

function syncDailySchedules() {
  return syncCompetitions_(false);
}

function pollLiveMatches() {
  return syncCompetitions_(true);
}

function syncCompetitions_(onlyActiveMatchdays) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('FOOTBALL_DATA_API_KEY');
  if (!apiKey) {
    Logger.log('FOOTBALL_DATA_API_KEY není nastaven v Script Properties.');
    return {
      ok: false,
      error: 'Chybí Script Property FOOTBALL_DATA_API_KEY v Google Apps Scriptu.',
    };
  }
  apiKey = String(apiKey).trim();

  var leagues = readTable_('Leagues');
  var matchdays = readTable_('Matchdays');
  var matches = readTable_('Matches');
  var aliases = readTable_('Team_Aliases');
  var nowIso = new Date().toISOString();

  var createdMatchdays = 0;
  var createdMatches = 0;
  var updatedMatches = 0;
  var skippedHistoricalMatchdays = 0;
  var apiErrors = [];
  var leaguesSynced = 0;

  for (var i = 0; i < leagues.length; i++) {
    var league = leagues[i];
    if (league.status !== 'active' || !league.external_league_id) continue;

    if (onlyActiveMatchdays) {
      var hasOpenOrLocked = matchdays.some(function (md) {
        return md.league_id === league.league_id && md.status !== 'scored';
      });
      if (!hasOpenOrLocked) continue;
    }

    var url =
      'https://api.football-data.org/v4/competitions/' +
      encodeURIComponent(league.external_league_id) +
      '/matches';
    var res = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { 'X-Auth-Token': apiKey },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) {
      var errMsg =
        league.name +
        ' (' +
        league.external_league_id +
        '): HTTP ' +
        res.getResponseCode() +
        ' ' +
        res.getContentText().slice(0, 180);
      Logger.log('Chyba football-data.org: ' + errMsg);
      apiErrors.push(errMsg);
      continue;
    }

    leaguesSynced++;
    var json = JSON.parse(res.getContentText());
    var apiMatches = json.matches || [];
    var grouped = {};

    for (var m = 0; m < apiMatches.length; m++) {
      var am = apiMatches[m];
      var code = am.matchday ? 'Kolo ' + am.matchday : String(am.stage || 'Kolo');
      if (!grouped[code]) grouped[code] = [];
      grouped[code].push(am);
    }

    var codes = Object.keys(grouped);
    for (var c = 0; c < codes.length; c++) {
      var roundCode = codes[c];
      var group = grouped[roundCode];
      var md = null;
      for (var d = 0; d < matchdays.length; d++) {
        if (matchdays[d].league_id === league.league_id && matchdays[d].code === roundCode) {
          md = matchdays[d];
          break;
        }
      }

      if (!md) {
        var activeInGroup = group.filter(function (x) {
          return mapFootballDataState_(x.status) !== 'postponed';
        });
        var allAlreadyFinished =
          activeInGroup.length > 0 &&
          activeInGroup.every(function (x) {
            return mapFootballDataState_(x.status) === 'finished';
          });

        var kickoffs = group.map(function (x) {
          return new Date(x.utcDate).getTime();
        });
        var firstKickMs = Math.min.apply(null, kickoffs);
        var deadlineMs = firstKickMs - 90 * 60 * 1000;
        var hasAnyFinished = activeInGroup.some(function (x) {
          return mapFootballDataState_(x.status) === 'finished';
        });
        var isHistoricalPreLaunchRound =
          firstKickMs < Date.now() - 14 * 24 * 60 * 60 * 1000 && hasAnyFinished;
        var initialStatus =
          allAlreadyFinished || isHistoricalPreLaunchRound
            ? 'scored'
            : deadlineMs > Date.now()
              ? 'open'
              : 'locked';

        // Načítáme celou sezónu (včetně již dohraných kol jako 'scored' bez zpětných penalizací)
        md = {
          matchday_id: 'md_' + league.league_id + '_' + Date.now().toString(36) + '_' + c,
          league_id: league.league_id,
          code: roundCode,
          matchday_type: 'regular',
          first_kickoff_at: new Date(firstKickMs).toISOString(),
          deadline_at: new Date(deadlineMs).toISOString(),
          status: initialStatus,
          last_synced_at: nowIso,
        };
        matchdays.push(md);
        createdMatchdays++;
      } else {
        md.last_synced_at = nowIso;
        if (md.status === 'open' && Date.now() >= new Date(md.deadline_at).getTime()) {
          md.status = 'locked';
        }
      }

      for (var g = 0; g < group.length; g++) {
        var item = group[g];
        var extMatchId = String(item.id);
        var homeExtId = item.homeTeam && item.homeTeam.id ? String(item.homeTeam.id) : null;
        var awayExtId = item.awayTeam && item.awayTeam.id ? String(item.awayTeam.id) : null;
        var rawHomeName = (item.homeTeam && item.homeTeam.name) || 'TBD';
        var rawAwayName = (item.awayTeam && item.awayTeam.name) || 'TBD';
        var homeName = resolveOrRegisterAlias_(homeExtId, rawHomeName, aliases);
        var awayName = resolveOrRegisterAlias_(awayExtId, rawAwayName, aliases);
        var nextState = mapFootballDataState_(item.status);
        var fullTime = item.score && item.score.fullTime ? item.score.fullTime : {};

        var existingMatch = null;
        for (var ex = 0; ex < matches.length; ex++) {
          if (matches[ex].external_match_id === extMatchId) {
            existingMatch = matches[ex];
            break;
          }
        }

        if (existingMatch) {
          // Striktní respektování manual_override = true
          if (existingMatch.manual_override) continue;
          existingMatch.kickoff_at = new Date(item.utcDate).toISOString();
          existingMatch.home_team = homeName;
          existingMatch.away_team = awayName;
          existingMatch.home_external_team_id = homeExtId;
          existingMatch.away_external_team_id = awayExtId;
          existingMatch.home_goals = fullTime.home !== undefined ? fullTime.home : null;
          existingMatch.away_goals = fullTime.away !== undefined ? fullTime.away : null;
          existingMatch.match_state = nextState;
          updatedMatches++;
        } else {
          matches.push({
            match_id: 'm_' + extMatchId,
            matchday_id: md.matchday_id,
            external_match_id: extMatchId,
            kickoff_at: new Date(item.utcDate).toISOString(),
            home_team: homeName,
            away_team: awayName,
            home_goals: fullTime.home !== undefined ? fullTime.home : null,
            away_goals: fullTime.away !== undefined ? fullTime.away : null,
            home_external_team_id: homeExtId,
            away_external_team_id: awayExtId,
            match_state: nextState,
            manual_override: false,
          });
          createdMatches++;
        }
      }
    }

    // Respektování Free tier limitu (~10 req/min)
    if (i < leagues.length - 1) {
      Utilities.sleep(6500);
    }
  }

  var newlyScoredIds = [];
  for (var mdIdx = 0; mdIdx < matchdays.length; mdIdx++) {
    var curMd = matchdays[mdIdx];
    if (curMd.status !== 'locked') continue;
    var mdMatches = matches.filter(function (m) {
      return m.matchday_id === curMd.matchday_id;
    });
    if (mdMatches.length === 0) continue;
    var activeMatches = mdMatches.filter(function (m) {
      return m.match_state !== 'postponed';
    });
    if (
      activeMatches.length > 0 &&
      activeMatches.every(function (m) {
        return m.match_state === 'finished';
      })
    ) {
      curMd.status = 'scored';
      newlyScoredIds.push(curMd.matchday_id);
    }
  }

  writeTableBatch_('Team_Aliases', aliases);
  writeTableBatch_('Matchdays', matchdays);
  writeTableBatch_('Matches', matches);

  for (var ns = 0; ns < newlyScoredIds.length; ns++) {
    recomputeRoundSummaryForMatchday_(newlyScoredIds[ns]);
  }

  if (apiErrors.length > 0 && leaguesSynced === 0) {
    return { ok: false, error: apiErrors.join(' | '), synced_at: nowIso };
  }

  return {
    ok: true,
    synced_at: nowIso,
    leagues_synced: leaguesSynced,
    created_matchdays: createdMatchdays,
    created_matches: createdMatches,
    updated_matches: updatedMatches,
    skipped_historical_matchdays: skippedHistoricalMatchdays,
    warnings: apiErrors,
  };
}

function resolveOrRegisterAlias_(externalId, apiName, aliases) {
  if (!externalId) return apiName;
  for (var i = 0; i < aliases.length; i++) {
    if (aliases[i].external_team_id === externalId) {
      return aliases[i].display_name;
    }
  }
  var clean = String(apiName).replace(/\s+FC$|\s+CF$|^FC\s+/g, '').trim();
  aliases.push({
    external_team_id: externalId,
    api_name: apiName,
    display_name: clean || apiName,
  });
  return clean || apiName;
}

/* ========================================================================== */
/* Fáze 5: Cron pro Web Push připomínky před uzávěrkou                        */
/* ========================================================================== */

function sendDeadlineReminders() {
  var workerUrl = PropertiesService.getScriptProperties().getProperty('PUSH_WORKER_URL');
  var workerSecret = PropertiesService.getScriptProperties().getProperty('PUSH_WORKER_SECRET');

  var nowMs = Date.now();
  var windowMs = 120 * 60 * 1000;
  var milestone = '120_min_before_deadline';

  var matchdays = readTable_('Matchdays');
  var matches = readTable_('Matches');
  var predictions = readTable_('Predictions');
  var players = readTable_('Players');
  var leaguePlayers = readTable_('League_Players');
  var pushSubs = readTable_('Push_Subscriptions');
  var notifLog = readTable_('Notification_Log');

  var sentCount = 0;

  for (var i = 0; i < matchdays.length; i++) {
    var md = matchdays[i];
    if (md.status !== 'open') continue;
    var diff = new Date(md.deadline_at).getTime() - nowMs;
    if (diff <= 0 || diff > windowMs) continue;

    var mdMatchIds = {};
    for (var m = 0; m < matches.length; m++) {
      if (matches[m].matchday_id === md.matchday_id) mdMatchIds[matches[m].match_id] = true;
    }

    var members = leaguePlayers.filter(function (lp) {
      return lp.league_id === md.league_id;
    });

    for (var p = 0; p < members.length; p++) {
      var playerId = members[p].player_id;
      var player = players.filter(function (pl) {
        return pl.player_id === playerId && pl.is_active;
      })[0];
      if (!player) continue;

      var hasPrediction = predictions.some(function (pr) {
        return pr.player_id === playerId && mdMatchIds[pr.match_id];
      });
      if (hasPrediction) continue;

      var alreadyNotified = notifLog.some(function (nl) {
        return (
          nl.matchday_id === md.matchday_id &&
          nl.player_id === playerId &&
          nl.milestone === milestone
        );
      });
      if (alreadyNotified) continue;

      var playerSubs = pushSubs.filter(function (sub) {
        return (
          sub.player_id === playerId &&
          (sub.platform === 'android' || sub.platform === 'web')
        );
      });
      if (playerSubs.length === 0) continue;

      if (workerUrl && workerSecret) {
        UrlFetchApp.fetch(workerUrl + '/send', {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + workerSecret },
          payload: JSON.stringify({
            title: 'Tipovačka: Brzy uzávěrka!',
            body: 'Kolo ' + md.code + ' se uzavírá za méně než 2 hodiny. Ještě nemáte uložené tipy.',
            url: '/',
            subscriptions: playerSubs,
          }),
          muteHttpExceptions: true,
        });
      }

      notifLog.push({
        notification_id: 'notif_' + Date.now().toString(36) + '_' + sentCount,
        matchday_id: md.matchday_id,
        player_id: playerId,
        milestone: milestone,
        sent_at: new Date().toISOString(),
      });
      sentCount++;
    }
  }

  if (sentCount > 0) {
    writeTableBatch_('Notification_Log', notifLog);
  }
  return sentCount;
}

/* ========================================================================== */
/* Google Sheets dávkové čtení/zápisy s exponenciálním backoffem              */
/* ========================================================================== */

function withRetry_(fn) {
  var delays = [250, 750, 2000];
  for (var attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return fn();
    } catch (e) {
      if (attempt === delays.length) throw e;
      Utilities.sleep(delays[attempt]);
    }
  }
}

function readTable_(sheetName) {
  return withRetry_(function () {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
    if (!sheet) return [];
    var lastRow = sheet.getLastRow();
    var headers = SHEET_SCHEMAS[sheetName];
    if (lastRow <= 1) return [];

    var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    var rows = [];
    for (var r = 0; r < values.length; r++) {
      var obj = {};
      var allEmpty = true;
      for (var c = 0; c < headers.length; c++) {
        var key = headers[c];
        var val = values[r][c];
        if (val !== '' && val !== null && val !== undefined) allEmpty = false;

        if (BOOLEAN_FIELDS[key]) {
          obj[key] = val === true || String(val).toUpperCase() === 'TRUE';
        } else if (NUMBER_FIELDS[key]) {
          obj[key] = val === '' || val === null ? null : Number(val);
        } else if (NULLABLE_FIELDS[key] && (val === '' || val === null)) {
          obj[key] = null;
        } else {
          obj[key] = val instanceof Date ? val.toISOString() : String(val);
        }
      }
      if (!allEmpty) rows.push(obj);
    }
    return rows;
  });
}

function writeTableBatch_(sheetName, rows) {
  return withRetry_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    var headers = SHEET_SCHEMAS[sheetName];
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
    }
    if (rows.length === 0) return;

    var matrix = rows.map(function (row) {
      return headers.map(function (key) {
        var v = row[key];
        return v === null || v === undefined ? '' : v;
      });
    });
    sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  });
}

function appendRow_(sheetName, rowObj) {
  return withRetry_(function () {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
    var headers = SHEET_SCHEMAS[sheetName];
    var rowArr = headers.map(function (key) {
      var v = rowObj[key];
      return v === null || v === undefined ? '' : v;
    });
    sheet.appendRow(rowArr);
  });
}

function sha256Hex_(input) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    out.push(('0' + b.toString(16)).slice(-2));
  }
  return out.join('');
}

function generateSecureToken_(prefix) {
  var raw = Utilities.getUuid() + '-' + Date.now().toString(36);
  var digest = sha256Hex_(raw).slice(0, 32);
  return prefix + '_' + digest;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
