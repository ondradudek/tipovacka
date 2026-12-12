import React, { useMemo, useState } from 'react';
import {
  Archive,
  CalendarClock,
  Check,
  Copy,
  FileText,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Trophy,
  UserPlus,
} from 'lucide-react';
import {
  formatLocalDateFull,
  formatLocalDateTime,
  getVisibilityUnlockDateIso,
  isMatchdayVisibleToPlayer,
  isoUtcToLocalInputValue,
  localInputValueToIsoUtc,
  resolveTeamName,
} from '../services';
import {
  ManualOverrideBadge,
  MatchdayStatusBadge,
  MatchdayTypeBadge,
  MatchStateBadge,
} from '../components';
import type {
  LeagueStatus,
  MatchdayStatus,
  MatchdayType,
  MatchState,
  Players,
  Scoring_Config,
  TipovackaDatabase,
} from '../types';

interface AdminPageProps {
  db: TipovackaDatabase;
  currentPlayer: Players;
  selectedLeagueId: string;
  onCreateLeague: (input: {
    name: string;
    season: string;
    external_league_id: string | null;
  }) => void;
  onToggleLeagueStatus: (leagueId: string, status: LeagueStatus) => void;
  onCreateMatchday: (input: {
    league_id: string;
    code: string;
    matchday_type: MatchdayType;
    first_kickoff_at: string;
  }) => void;
  onUpdateMatchday: (
    matchdayId: string,
    patch: { deadline_at?: string; status?: MatchdayStatus; matchday_type?: MatchdayType }
  ) => void;
  onCreateMatch?: (input: {
    matchday_id: string;
    home_team: string;
    away_team: string;
    kickoff_at: string;
  }) => Promise<void>;
  onOverrideMatch: (
    matchId: string,
    patch: {
      home_goals: number | null;
      away_goals: number | null;
      match_state: MatchState;
      manual_override: boolean;
    }
  ) => void;
  onGenerateInvite: (playerId: string) => Promise<string | null>;
  onCreatePlayer: (displayName: string) => Promise<string | null>;
  onUpdateScoringConfig: (config: Scoring_Config) => void;
  onOpenInvitePreview: (token: string) => void;
  apiMode: 'mock' | 'live';
  liveApiUrl: string;
  onChangeApiConfig: (mode: 'mock' | 'live', liveApiUrl: string) => void;
  onSyncExternalSchedule?: () => Promise<{ ok: boolean; message: string }>;
  onTriggerRemindersPreview?: () => string;
}

type AdminTab = 'leagues_rounds' | 'matches' | 'players' | 'scoring' | 'audit';

export const AdminPage: React.FC<AdminPageProps> = ({
  db,
  currentPlayer,
  selectedLeagueId,
  onCreateLeague,
  onToggleLeagueStatus,
  onCreateMatchday,
  onUpdateMatchday,
  onCreateMatch,
  onOverrideMatch,
  onGenerateInvite,
  onCreatePlayer,
  onUpdateScoringConfig,
  onOpenInvitePreview,
  apiMode,
  liveApiUrl,
  onChangeApiConfig,
  onSyncExternalSchedule,
  onTriggerRemindersPreview,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('leagues_rounds');
  const [auditFilter, setAuditFilter] = useState<string>('ALL');
  const [adminToast, setAdminToast] = useState<string | null>(null);

  // Nová liga
  const [newLeagueName, setNewLeagueName] = useState('');
  const [newLeagueSeason, setNewLeagueSeason] = useState('2026/27');
  const [newLeagueExtId, setNewLeagueExtId] = useState('');

  // Nové kolo
  const [newMdLeagueId, setNewMdLeagueId] = useState(selectedLeagueId);
  const [newMdCode, setNewMdCode] = useState('');
  const [newMdType, setNewMdType] = useState<MatchdayType>('regular');
  const [newMdKickoff, setNewMdKickoff] = useState(() =>
    isoUtcToLocalInputValue(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString())
  );

  // Editace deadline a filtr kol v adminu
  const [deadlineDrafts, setDeadlineDrafts] = useState<Record<string, string>>({});
  const [adminMatchdayFilter, setAdminMatchdayFilter] = useState<'active' | 'all' | 'scored'>('active');

  // Override zápasů + manuální přidání zápasu
  const [selectedMatchdayForOverride, setSelectedMatchdayForOverride] = useState<string>(
    db.Matchdays[0]?.matchday_id ?? ''
  );
  React.useEffect(() => {
    if (
      db.Matchdays.length > 0 &&
      !db.Matchdays.some((m) => m.matchday_id === selectedMatchdayForOverride)
    ) {
      setSelectedMatchdayForOverride(db.Matchdays[0].matchday_id);
    }
  }, [db.Matchdays, selectedMatchdayForOverride]);

  const [newHomeTeam, setNewHomeTeam] = useState('');
  const [newAwayTeam, setNewAwayTeam] = useState('');
  const [newMatchKickoff, setNewMatchKickoff] = useState(() =>
    isoUtcToLocalInputValue(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString())
  );
  const [matchEdits, setMatchEdits] = useState<
    Record<
      string,
      { homeGoals: string; awayGoals: string; state: MatchState; override: boolean }
    >
  >({});

  // Hráči a pozvánky
  const [newPlayerName, setNewPlayerName] = useState('');
  const [generatedLinks, setGeneratedLinks] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // API nastavení & sync stav
  const [apiUrlInput, setApiUrlInput] = useState(liveApiUrl);
  const [isSyncRunning, setIsSyncRunning] = useState(false);

  // Bodová konfigurace
  const [scoringLeagueId, setScoringLeagueId] = useState(selectedLeagueId);
  const currentConfig = useMemo(() => {
    return (
      db.Scoring_Config.find((c) => c.league_id === scoringLeagueId) ??
      db.Scoring_Config[0]
    );
  }, [db.Scoring_Config, scoringLeagueId]);

  const [configDraft, setConfigDraft] = useState<Scoring_Config>(currentConfig);
  React.useEffect(() => {
    if (currentConfig) setConfigDraft(currentConfig);
  }, [currentConfig]);

  if (currentPlayer.role !== 'admin') {
    return (
      <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-6 text-center text-sm text-rose-200">
        Přístup do administrátorské konzole vyžaduje roli <code className="font-bold">admin</code>.
      </div>
    );
  }

  const notify = (msg: string) => setAdminToast(msg);

  const handleSaveDeadline = (matchdayId: string, fallbackIso: string) => {
    const localVal = deadlineDrafts[matchdayId] ?? isoUtcToLocalInputValue(fallbackIso);
    const nextIso = localInputValueToIsoUtc(localVal);
    onUpdateMatchday(matchdayId, { deadline_at: nextIso });
    notify('Uzávěrka kola aktualizována a zapsána do Audit_Log.');
  };

  const handleCreateLeagueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLeagueName.trim();
    const season = newLeagueSeason.trim() || '2026/27';
    if (!name) return;
    onCreateLeague({
      name,
      season,
      external_league_id: newLeagueExtId.trim() || null,
    });
    setNewLeagueName('');
    setNewLeagueExtId('');
    notify(`Liga "${name}" založena s výchozí konfigurací bodování.`);
  };

  const handleCreateMatchdaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = newMdCode.trim();
    if (!code) return;
    onCreateMatchday({
      league_id: newMdLeagueId,
      code,
      matchday_type: newMdType,
      first_kickoff_at: localInputValueToIsoUtc(newMdKickoff),
    });
    setNewMdCode('');
    notify(`Kolo "${code}" založeno (výchozí deadline = výkop − 90 min).`);
  };

  const handleCreatePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlayerName.trim();
    if (!trimmed) return;
    const token = await onCreatePlayer(trimmed);
    setNewPlayerName('');
    if (token) {
      notify(`Vytvořen hráč "${trimmed}" a vygenerován pozvánkový token (${token}).`);
    } else {
      notify(`Nepodařilo se vytvořit pozvánku na serveru.`);
    }
  };

  const handleCopyInvite = async (playerId: string, token: string) => {
    const basePath = `${window.location.origin}${window.location.pathname}`;
    const url = `${basePath}?invite=${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(playerId);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify(`Pozvánkový odkaz: ${url}`);
    }
  };

  const filteredAudit = useMemo(() => {
    const sorted = [...db.Audit_Log].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    if (auditFilter === 'ALL') return sorted;
    return sorted.filter((entry) => entry.entity_type === auditFilter);
  }, [db.Audit_Log, auditFilter]);

  const overrideMatches = db.Matches.filter(
    (m) => m.matchday_id === selectedMatchdayForOverride
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#00F2FE]/35 bg-[#00F2FE]/10 px-4 py-3">
        <div>
          <h2 className="text-base font-extrabold text-white">Administrátorská konzole</h2>
          <p className="text-xs text-slate-300">
            Každá změna ligy, uzávěrky, skóre, bodování nebo pozvánky zapisuje záznam do{' '}
            <code className="text-[#00F2FE]">Audit_Log</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onSyncExternalSchedule && (
            <button
              type="button"
              disabled={isSyncRunning}
              onClick={async () => {
                setIsSyncRunning(true);
                try {
                  const res = await onSyncExternalSchedule();
                  notify(res.message);
                } catch (err) {
                  notify(
                    err instanceof Error
                      ? `Chyba synchronizace: ${err.message}`
                      : 'Chyba synchronizace API.'
                  );
                } finally {
                  setIsSyncRunning(false);
                }
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#00F2FE]/40 bg-[#0B0E14] px-3 text-xs font-bold text-[#00F2FE] hover:bg-[#00F2FE]/15 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncRunning ? 'animate-spin' : ''}`} />
              {isSyncRunning ? 'Synchronizuji...' : 'Sync API'}
            </button>
          )}
          <span className="rounded-full border border-[#00F2FE]/40 bg-[#0B0E14] px-3 py-1 text-xs font-bold text-[#00F2FE]">
            {db.Audit_Log.length} audit záznamů
          </span>
        </div>
      </div>

      {/* Přepínač MOCK vs LIVE API URL */}
      <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-200">
            Datový zdroj: <span className="text-[#00F2FE]">{apiMode.toUpperCase()}</span>
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              type="url"
              value={apiUrlInput}
              onChange={(e) => setApiUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="min-h-[38px] min-w-[220px] flex-1 rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-slate-200 focus:border-[#00F2FE] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                onChangeApiConfig('mock', apiUrlInput);
                notify('Přepnuto na lokální MOCK databázi.');
              }}
              className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold ${
                apiMode === 'mock'
                  ? 'border-[#00F2FE] bg-[#00F2FE]/15 text-[#00F2FE]'
                  : 'border-[#30363D] bg-[#0B0E14] text-slate-300'
              }`}
            >
              MOCK
            </button>
            <button
              type="button"
              onClick={() => {
                if (!apiUrlInput.trim()) {
                  notify('Nejprve zadejte URL nasazeného Google Apps Script Web App.');
                  return;
                }
                onChangeApiConfig('live', apiUrlInput.trim());
                notify('Uložena LIVE API URL pro komunikaci s Google Sheets backendem.');
              }}
              className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold ${
                apiMode === 'live'
                  ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                  : 'border-[#30363D] bg-[#0B0E14] text-slate-300'
              }`}
            >
              LIVE API
            </button>
          </div>
        </div>
      </div>

      {adminToast && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#00E676]/40 bg-[#00E676]/15 px-3.5 py-2.5 text-xs font-semibold text-[#00E676]">
          <span>{adminToast}</span>
          <button
            type="button"
            onClick={() => setAdminToast(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100"
          >
            Zavřít
          </button>
        </div>
      )}

      {/* Sub-navigace Admina (5 záložek dle Fáze 2) */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#30363D] bg-[#161B22] p-1 sm:grid-cols-5">
        {[
          { id: 'leagues_rounds' as const, label: 'Ligy & Kola', icon: CalendarClock },
          { id: 'matches' as const, label: 'Zápasy & Override', icon: ShieldAlert },
          { id: 'players' as const, label: 'Hráči & Pozvánky', icon: KeyRound },
          { id: 'scoring' as const, label: 'Bodování', icon: Sliders },
          { id: 'audit' as const, label: 'Audit Log', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#00F2FE] text-[#0B0E14] shadow-cyan'
                  : 'text-slate-300 hover:bg-[#1C222B]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Ligy, kola a deadline_at */}
      {activeTab === 'leagues_rounds' && (
        <div className="space-y-4">
          {/* Správa lig */}
          <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-bold text-white">
                <Trophy className="h-4 w-4 text-[#00F2FE]" />
                Správa lig ({db.Leagues.length})
              </span>
              {onTriggerRemindersPreview && (
                <button
                  type="button"
                  onClick={() => notify(onTriggerRemindersPreview())}
                  className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-[#00F2FE]"
                >
                  Test připomínek (120m)
                </button>
              )}
            </div>

            <form onSubmit={handleCreateLeagueSubmit} className="grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={newLeagueName}
                onChange={(e) => setNewLeagueName(e.target.value)}
                placeholder="Název nové ligy (např. Bundesliga)"
                className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-white focus:border-[#00F2FE] focus:outline-none sm:col-span-2"
              />
              <input
                type="text"
                value={newLeagueSeason}
                onChange={(e) => setNewLeagueSeason(e.target.value)}
                placeholder="Sezóna (2026/27)"
                className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-white focus:border-[#00F2FE] focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newLeagueExtId}
                  onChange={(e) => setNewLeagueExtId(e.target.value)}
                  placeholder="API ID (BL1)"
                  className="min-h-[40px] w-24 rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 text-xs text-white focus:border-[#00F2FE] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[40px] flex-1 rounded-xl bg-[#00E676] px-3 text-xs font-extrabold text-[#0B0E14] hover:brightness-110"
                >
                  + Liga
                </button>
              </div>
            </form>

            <div className="grid gap-2 sm:grid-cols-2">
              {db.Leagues.map((l) => (
                <div
                  key={l.league_id}
                  className="flex items-center justify-between rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      {l.name}{' '}
                      <span className="font-normal text-slate-400">({l.season})</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      API: {l.external_league_id ?? 'manuální'} · stav:{' '}
                      <strong
                        className={
                          l.status === 'active' ? 'text-[#00E676]' : 'text-amber-300'
                        }
                      >
                        {l.status}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus: LeagueStatus =
                        l.status === 'active' ? 'archived' : 'active';
                      onToggleLeagueStatus(l.league_id, nextStatus);
                      notify(`Liga ${l.name} přepnuta do stavu ${nextStatus}.`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-[#00F2FE]"
                  >
                    <Archive className="h-3 w-3" />
                    {l.status === 'active' ? 'Archivovat' : 'Aktivovat'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Založení nového kola */}
          <form
            onSubmit={handleCreateMatchdaySubmit}
            className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 space-y-2.5"
          >
            <div className="text-xs font-bold text-white">
              Přidat nové herní kolo (výchozí uzávěrka = první výkop − 90 min)
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <select
                value={newMdLeagueId}
                onChange={(e) => setNewMdLeagueId(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 text-xs font-semibold text-white"
              >
                {db.Leagues.map((l) => (
                  <option key={l.league_id} value={l.league_id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newMdCode}
                onChange={(e) => setNewMdCode(e.target.value)}
                placeholder="Název kola (např. Kolo 17)"
                className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-white focus:border-[#00F2FE] focus:outline-none"
              />
              <select
                value={newMdType}
                onChange={(e) => setNewMdType(e.target.value as MatchdayType)}
                className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 text-xs font-semibold text-white"
              >
                <option value="regular">regular (Řádné)</option>
                <option value="postponed">postponed (Dohrávka)</option>
                <option value="special">special (Speciál)</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={newMdKickoff}
                  onChange={(e) => setNewMdKickoff(e.target.value)}
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-[#30363D] bg-[#0B0E14] px-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#00F2FE] px-3 text-xs font-extrabold text-[#0B0E14]"
                >
                  + Kolo
                </button>
              </div>
            </div>
          </form>

          {/* Filtr a seznam kol sezóny */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-xs font-bold text-slate-300">
              Kola sezóny ({db.Matchdays.length})
            </span>
            <div className="flex gap-1 rounded-xl border border-[#30363D] bg-[#161B22] p-1 text-xs">
              {[
                { id: 'active' as const, label: 'Otevřená & zamčená' },
                { id: 'all' as const, label: 'Celá sezóna' },
                { id: 'scored' as const, label: 'Dohraná' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAdminMatchdayFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    adminMatchdayFilter === opt.id
                      ? 'bg-[#00F2FE] text-[#0B0E14]'
                      : 'text-slate-300 hover:bg-[#1C222B]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {db.Matchdays.filter((md) => {
            if (adminMatchdayFilter === 'active') return md.status !== 'scored';
            if (adminMatchdayFilter === 'scored') return md.status === 'scored';
            return true;
          })
            .sort((a, b) => {
              if (a.status !== 'scored' && b.status === 'scored') return -1;
              if (a.status === 'scored' && b.status !== 'scored') return 1;
              if (a.status !== 'scored') {
                return (
                  new Date(a.first_kickoff_at).getTime() - new Date(b.first_kickoff_at).getTime()
                );
              }
              return (
                new Date(b.first_kickoff_at).getTime() - new Date(a.first_kickoff_at).getTime()
              );
            })
            .map((md) => {
            const league = db.Leagues.find((l) => l.league_id === md.league_id);
            const draftInput =
              deadlineDrafts[md.matchday_id] ?? isoUtcToLocalInputValue(md.deadline_at);
            const playerVisible = isMatchdayVisibleToPlayer(md);

            return (
              <div
                key={md.matchday_id}
                className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#00F2FE]">
                      {league?.name}
                    </span>
                    <span className="text-sm font-extrabold text-white">{md.code}</span>
                    <MatchdayTypeBadge type={md.matchday_type} />
                    <MatchdayStatusBadge status={md.status} />
                    {!playerVisible && (
                      <span className="rounded-md border border-slate-600 bg-[#0B0E14] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                        Hráčům skryto · od {formatLocalDateTime(getVisibilityUnlockDateIso(md.first_kickoff_at))}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Výkop: {formatLocalDateFull(md.first_kickoff_at)}
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input
                    type="datetime-local"
                    value={draftInput}
                    onChange={(e) =>
                      setDeadlineDrafts((prev) => ({
                        ...prev,
                        [md.matchday_id]: e.target.value,
                      }))
                    }
                    className="min-h-[42px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs font-semibold text-white focus:border-[#00F2FE] focus:outline-none"
                  />
                  <select
                    value={md.status}
                    onChange={(e) => {
                      onUpdateMatchday(md.matchday_id, {
                        status: e.target.value as MatchdayStatus,
                      });
                      notify(`Stav kola ${md.code} změněn na ${e.target.value}.`);
                    }}
                    className="min-h-[42px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs font-semibold text-slate-200"
                  >
                    <option value="open">open (Otevřeno)</option>
                    <option value="locked">locked (Uzamčeno)</option>
                    <option value="scored">scored (Vyhodnoceno)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSaveDeadline(md.matchday_id, md.deadline_at)}
                    className="min-h-[42px] rounded-xl bg-[#00E676] px-4 text-xs font-extrabold text-[#0B0E14] hover:brightness-110"
                  >
                    Uložit uzávěrku
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Přepis výsledků a manual_override */}
      {activeTab === 'matches' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5">
            <label className="mb-1.5 block text-xs font-bold text-slate-300">
              Vyberte kolo pro správu výsledků
            </label>
            <select
              value={selectedMatchdayForOverride}
              onChange={(e) => setSelectedMatchdayForOverride(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-sm font-semibold text-white"
            >
              {db.Matchdays.map((md) => {
                const league = db.Leagues.find((l) => l.league_id === md.league_id);
                return (
                  <option key={md.matchday_id} value={md.matchday_id}>
                    {league?.name} — {md.code} ({md.status})
                  </option>
                );
              })}
            </select>
          </div>

          {onCreateMatch && selectedMatchdayForOverride && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newHomeTeam.trim() || !newAwayTeam.trim()) return;
                await onCreateMatch({
                  matchday_id: selectedMatchdayForOverride,
                  home_team: newHomeTeam.trim(),
                  away_team: newAwayTeam.trim(),
                  kickoff_at: localInputValueToIsoUtc(newMatchKickoff),
                });
                notify(`Přidán zápas ${newHomeTeam.trim()} vs ${newAwayTeam.trim()}.`);
                setNewHomeTeam('');
                setNewAwayTeam('');
              }}
              className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold text-white">Přidat zápas ručně do vybraného kola</div>
              <div className="grid gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  value={newHomeTeam}
                  onChange={(e) => setNewHomeTeam(e.target.value)}
                  placeholder="Domácí tým"
                  className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={newAwayTeam}
                  onChange={(e) => setNewAwayTeam(e.target.value)}
                  placeholder="Hostující tým"
                  className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs text-white"
                />
                <input
                  type="datetime-local"
                  value={newMatchKickoff}
                  onChange={(e) => setNewMatchKickoff(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[#30363D] bg-[#0B0E14] px-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#00F2FE] px-3 text-xs font-extrabold text-[#0B0E14]"
                >
                  + Přidat zápas
                </button>
              </div>
            </form>
          )}

          {overrideMatches.map((match) => {
            const edit = matchEdits[match.match_id] ?? {
              homeGoals: match.home_goals === null ? '' : String(match.home_goals),
              awayGoals: match.away_goals === null ? '' : String(match.away_goals),
              state: match.match_state,
              override: match.manual_override,
            };

            const homeName = resolveTeamName(
              match.home_external_team_id,
              match.home_team,
              db.Team_Aliases
            );
            const awayName = resolveTeamName(
              match.away_external_team_id,
              match.away_team,
              db.Team_Aliases
            );

            return (
              <div
                key={match.match_id}
                className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-white">
                    {homeName} vs {awayName}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {match.manual_override && <ManualOverrideBadge />}
                    <MatchStateBadge state={match.match_state} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Góly {homeName}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={edit.homeGoals}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [match.match_id]: { ...edit, homeGoals: e.target.value },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-sm font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Góly {awayName}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={edit.awayGoals}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [match.match_id]: { ...edit, awayGoals: e.target.value },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-sm font-bold text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Stav utkání</label>
                    <select
                      value={edit.state}
                      onChange={(e) =>
                        setMatchEdits((prev) => ({
                          ...prev,
                          [match.match_id]: {
                            ...edit,
                            state: e.target.value as MatchState,
                          },
                        }))
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 text-xs font-semibold text-white"
                    >
                      <option value="scheduled">scheduled</option>
                      <option value="live">live</option>
                      <option value="finished">finished</option>
                      <option value="postponed">postponed</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-xs font-semibold text-slate-200">
                      <input
                        type="checkbox"
                        checked={edit.override}
                        onChange={(e) =>
                          setMatchEdits((prev) => ({
                            ...prev,
                            [match.match_id]: { ...edit, override: e.target.checked },
                          }))
                        }
                        className="accent-[#00F2FE]"
                      />
                      <span>manual_override</span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onOverrideMatch(match.match_id, {
                        home_goals: edit.homeGoals === '' ? null : Number(edit.homeGoals),
                        away_goals: edit.awayGoals === '' ? null : Number(edit.awayGoals),
                        match_state: edit.state,
                        manual_override: edit.override,
                      });
                      notify(`Zápas ${homeName} vs ${awayName} upraven a zapsán do Audit_Log.`);
                    }}
                    className="min-h-[42px] rounded-xl bg-[#00E676] px-4 text-xs font-extrabold text-[#0B0E14] hover:brightness-110"
                  >
                    Uložit korekci zápasu
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: Hráči & Pozvánky */}
      {activeTab === 'players' && (
        <div className="space-y-3">
          <form
            onSubmit={handleCreatePlayerSubmit}
            className="flex flex-col gap-2 rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5 sm:flex-row"
          >
            <input
              type="text"
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
              placeholder="Jméno nebo přezdívka nového hráče..."
              className="min-h-[44px] flex-1 rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-sm text-white focus:border-[#00F2FE] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#00E676] px-4 text-xs font-extrabold text-[#0B0E14] hover:brightness-110"
            >
              <UserPlus className="h-4 w-4" />
              Přidat hráče & pozvánku
            </button>
          </form>

          <div className="space-y-2">
            {db.Players.map((player) => {
              const latestInvite = [...db.Invites]
                .reverse()
                .find((inv) => inv.player_id === player.player_id);
              const rawDemoToken = generatedLinks[player.player_id];

              return (
                <div
                  key={player.player_id}
                  className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {player.display_name}
                        </span>
                        <span className="rounded border border-[#30363D] bg-[#0B0E14] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {player.role}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            player.is_active
                              ? 'bg-[#00E676]/15 text-[#00E676]'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {player.is_active ? 'Aktivní' : 'Čeká na aktivaci'}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        ID: <code>{player.player_id}</code> · Poslední pozvánka:{' '}
                        <strong>{latestInvite?.status ?? 'žádná'}</strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const token = await onGenerateInvite(player.player_id);
                        if (token) {
                          setGeneratedLinks((prev) => ({ ...prev, [player.player_id]: token }));
                          notify(`Vygenerován nový vstupní odkaz pro ${player.display_name}.`);
                        } else {
                          notify(`Chyba při generování odkazu na serveru.`);
                        }
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#00F2FE]/40 bg-[#00F2FE]/10 px-3 text-xs font-bold text-[#00F2FE] hover:bg-[#00F2FE]/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Vygenerovat nový vstupní odkaz
                    </button>
                  </div>

                  {rawDemoToken && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#00E676]/35 bg-[#0B0E14] px-3 py-2 text-xs">
                      <code className="truncate text-[#00E676]">
                        ?invite={rawDemoToken}
                      </code>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyInvite(player.player_id, rawDemoToken)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#00F2FE]"
                        >
                          {copiedId === player.player_id ? (
                            <>
                              <Check className="h-3 w-3 text-[#00E676]" />
                              Zkopírováno
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Kopírovat
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInvitePreview(rawDemoToken)}
                          className="rounded-lg bg-[#00F2FE]/15 px-2.5 py-1 text-[11px] font-bold text-[#00F2FE] hover:bg-[#00F2FE]/25"
                        >
                          Otevřít v Aktivaci
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Editor bodových vah (Scoring_Config) */}
      {activeTab === 'scoring' && configDraft && (
        <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#00F2FE]" />
              <h3 className="text-sm font-bold text-white">
                Editor bodových vah (Scoring_Config)
              </h3>
            </div>
            <select
              value={scoringLeagueId}
              onChange={(e) => setScoringLeagueId(e.target.value)}
              className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-1.5 text-xs font-semibold text-[#00F2FE]"
            >
              {db.Leagues.map((l) => (
                <option key={l.league_id} value={l.league_id}>
                  {l.name} ({l.season})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { key: 'win_draw_pts' as const, label: 'Vítěz / remíza' },
              { key: 'goal_diff_pts' as const, label: 'Brankový rozdíl' },
              { key: 'goal_sum_pts' as const, label: 'Součet gólů' },
              { key: 'exact_score_pts' as const, label: 'Bonus přesné skóre' },
              { key: 'round_winner_bonus_pts' as const, label: 'Bonus vítěze kola' },
              { key: 'missed_round_penalty_pts' as const, label: 'Penále neúčast' },
              { key: 'round_stake_czk' as const, label: 'Vklad kola (Kč)' },
            ].map((field) => (
              <div key={field.key}>
                <label className="mb-1 block text-[11px] text-slate-400">
                  {field.label}
                </label>
                <input
                  type="number"
                  value={configDraft[field.key]}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({
                      ...prev,
                      [field.key]: Number(e.target.value),
                    }))
                  }
                  className="min-h-[40px] w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 text-sm font-bold text-white focus:border-[#00F2FE] focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#30363D] bg-[#0B0E14] p-3 text-xs text-slate-300">
            <div>
              Součet za přesné skóre:{' '}
              <strong className="text-[#00E676]">
                {configDraft.win_draw_pts +
                  configDraft.goal_diff_pts +
                  configDraft.goal_sum_pts +
                  configDraft.exact_score_pts}{' '}
                b.
              </strong>{' '}
              ({configDraft.win_draw_pts} + {configDraft.goal_diff_pts} +{' '}
              {configDraft.goal_sum_pts} + {configDraft.exact_score_pts})
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                onUpdateScoringConfig(configDraft);
                notify('Bodová konfigurace uložena a zapsána do Audit_Log.');
              }}
              className="min-h-[42px] rounded-xl bg-[#00E676] px-4 text-xs font-extrabold text-[#0B0E14] hover:brightness-110"
            >
              Uložit bodovací matici
            </button>
          </div>
        </section>
      )}

      {/* TAB 5: Samostatná záložka Audit Log */}
      {activeTab === 'audit' && (
        <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#00F2FE]" />
              <h3 className="text-sm font-bold text-white">Protokol změn (Audit_Log)</h3>
            </div>
            <select
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              <option value="ALL">Všechny entity</option>
              <option value="Leagues">Leagues</option>
              <option value="Matchdays">Matchdays</option>
              <option value="Matches">Matches</option>
              <option value="Invites">Invites</option>
              <option value="Scoring_Config">Scoring_Config</option>
            </select>
          </div>

          <div className="space-y-2">
            {filteredAudit.map((entry) => {
              const actor = db.Players.find((p) => p.player_id === entry.actor_player_id);
              return (
                <div
                  key={entry.log_id}
                  className="rounded-xl border border-[#30363D] bg-[#0B0E14] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#00F2FE]/15 px-2 py-0.5 font-bold text-[#00F2FE]">
                        {entry.action}
                      </span>
                      <span className="font-semibold text-slate-200">
                        {entry.entity_type} · <code>{entry.entity_id}</code>
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatLocalDateFull(entry.timestamp)} ·{' '}
                      {actor?.display_name ?? entry.actor_player_id}
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#30363D]/70 bg-[#161B22] p-2">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Before
                      </div>
                      <code className="break-all text-[11px] text-slate-300">
                        {entry.before_json}
                      </code>
                    </div>
                    <div className="rounded-lg border border-[#00E676]/25 bg-[#161B22] p-2">
                      <div className="text-[10px] font-bold uppercase text-[#00E676]">
                        After
                      </div>
                      <code className="break-all text-[11px] text-slate-200">
                        {entry.after_json}
                      </code>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
