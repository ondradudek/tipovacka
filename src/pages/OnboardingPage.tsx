import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Share,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {
  evaluateMockInviteToken,
  formatLocalDateFull,
  previewInviteLive,
  verifyMockSessionToken,
  type DevicePlatformInfo,
  type InvitePreviewLiveResponse,
} from '../services';
import type { Players, TipovackaDatabase } from '../types';

interface OnboardingPageProps {
  db: TipovackaDatabase;
  currentPlayer: Players | null;
  isAuthenticated: boolean;
  apiMode: 'mock' | 'live';
  liveApiUrl: string;
  sessionToken: string | null;
  initialInviteToken: string | null;
  onClaimInvite: (
    inviteIdOrToken: string,
    confirmedDisplayName: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRevokeCurrentSession?: () => void;
  onSwitchMode?: (mode: 'mock' | 'live') => void;
  onGoToBetting?: () => void;
  platform: DevicePlatformInfo;
  canInstallPrompt: boolean;
  onTriggerInstall: () => void;
  pushEnabled: boolean;
  onTogglePush?: () => void;
}

const DEMO_TOKENS: Array<{ label: string; token: string }> = [
  { label: 'Platný odkaz', token: 'demo-valid-token' },
  { label: 'Již použitý', token: 'demo-used-token' },
  { label: 'Expirovaný', token: 'demo-expired-token' },
  { label: 'Zneplatněný', token: 'demo-revoked-token' },
  { label: 'Neexistující', token: 'neplatny-kod-xyz' },
];

export const OnboardingPage: React.FC<OnboardingPageProps> = ({
  db,
  currentPlayer,
  isAuthenticated,
  apiMode,
  liveApiUrl,
  sessionToken,
  initialInviteToken,
  onClaimInvite,
  onRevokeCurrentSession,
  onSwitchMode,
  onGoToBetting,
  platform,
  canInstallPrompt,
  onTriggerInstall,
  pushEnabled,
  onTogglePush,
}) => {
  const [tokenInput, setTokenInput] = useState<string>(
    initialInviteToken ?? (apiMode === 'mock' ? 'demo-valid-token' : '')
  );
  const [nicknameInput, setNicknameInput] = useState<string>('');
  const [claimedSuccess, setClaimedSuccess] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);

  // LIVE preview ze serveru
  const [livePreview, setLivePreview] = useState<InvitePreviewLiveResponse | null>(null);
  const [isCheckingLive, setIsCheckingLive] = useState(false);
  const [livePreviewError, setLivePreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (initialInviteToken) {
      setTokenInput(initialInviteToken);
    }
  }, [initialInviteToken]);

  useEffect(() => {
    if (apiMode !== 'live' || !liveApiUrl) {
      setLivePreview(null);
      setLivePreviewError(null);
      return;
    }

    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setLivePreview(null);
      setLivePreviewError(null);
      return;
    }

    let cancelled = false;
    setIsCheckingLive(true);
    setLivePreviewError(null);

    const timer = window.setTimeout(() => {
      previewInviteLive(liveApiUrl, trimmed)
        .then((res) => {
          if (cancelled) return;
          setLivePreview(res);
          if (res.display_name) {
            setNicknameInput(res.display_name);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setLivePreview(null);
          setLivePreviewError(
            err instanceof Error ? err.message : 'Nepodařilo se ověřit token na serveru.'
          );
        })
        .finally(() => {
          if (!cancelled) setIsCheckingLive(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [apiMode, liveApiUrl, tokenInput]);

  const mockEvaluation = useMemo(
    () => evaluateMockInviteToken(tokenInput.trim(), db.Invites),
    [tokenInput, db.Invites]
  );

  const mockInvitedPlayer = useMemo(() => {
    if (!mockEvaluation.invite) return null;
    return db.Players.find((p) => p.player_id === mockEvaluation.invite?.player_id) ?? null;
  }, [mockEvaluation.invite, db.Players]);

  useEffect(() => {
    if (apiMode === 'mock' && mockInvitedPlayer) {
      setNicknameInput(mockInvitedPlayer.display_name);
    }
  }, [apiMode, mockInvitedPlayer]);

  const mockSessionVerification = useMemo(() => {
    return verifyMockSessionToken(sessionToken, db.Sessions, db.Players);
  }, [sessionToken, db.Sessions, db.Players]);

  const resolvedOutcome =
    apiMode === 'live' ? livePreview?.outcome ?? null : mockEvaluation.outcome;
  const resolvedExpiresAt =
    apiMode === 'live'
      ? livePreview?.expires_at ?? null
      : mockEvaluation.invite?.expires_at ?? null;

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setClaimedSuccess(null);

    if (apiMode === 'mock') {
      if (mockEvaluation.outcome !== 'valid' || !mockEvaluation.invite) return;
      const finalName = nicknameInput.trim() || mockInvitedPlayer?.display_name || 'Nový hráč';
      const res = await onClaimInvite(mockEvaluation.invite.invite_id, finalName);
      if (res.ok) {
        setClaimedSuccess(
          `Účet ${finalName} byl aktivován, token označen jako used a uložena 365denní klientská relace.`
        );
      } else {
        setClaimError(res.error ?? 'Aktivace selhala.');
      }
      return;
    }

    // LIVE režim proti Google Apps Scriptu
    const trimmed = tokenInput.trim();
    if (!trimmed || livePreview?.outcome !== 'valid') return;
    setIsClaiming(true);
    try {
      const finalName = nicknameInput.trim() || livePreview.display_name || 'Hráč';
      const res = await onClaimInvite(trimmed, finalName);
      if (res.ok) {
        setClaimedSuccess(
          `Účet ${finalName} byl aktivován v Google Sheets a relace uložena do prohlížeče!`
        );
      } else {
        setClaimError(res.error ?? 'Nepodařilo se aktivovat pozvánku.');
      }
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Stav relace a režimu */}
      <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isAuthenticated
                  ? 'border-[#00E676]/35 bg-[#00E676]/10 text-[#00E676]'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
              }`}
            >
              {isAuthenticated ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {isAuthenticated && currentPlayer
                  ? `Přihlášen: ${currentPlayer.display_name}`
                  : 'Zařízení není autorizováno'}
              </h2>
              <p className="text-xs text-slate-400">
                {apiMode === 'live'
                  ? isAuthenticated
                    ? 'LIVE relace ověřena proti Google Sheets (Sessions)'
                    : 'Pro vstup použijte jednorázový pozvánkový odkaz ?invite=...'
                  : mockSessionVerification.valid && mockSessionVerification.session
                    ? `MOCK relace ověřena přes SHA-256 · do ${formatLocalDateFull(
                        mockSessionVerification.session.expires_at
                      )}`
                    : `MOCK relace není platná (${mockSessionVerification.reason ?? 'neověřeno'})`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated && currentPlayer && (
              <span className="rounded-full border border-[#00E676]/35 bg-[#00E676]/10 px-2.5 py-1 text-[11px] font-bold text-[#00E676]">
                {currentPlayer.role === 'admin' ? 'Admin' : 'Hráč'}
              </span>
            )}
            {isAuthenticated && onGoToBetting && (
              <button
                type="button"
                onClick={onGoToBetting}
                className="rounded-xl bg-[#00F2FE] px-3 py-1.5 text-xs font-extrabold text-[#0B0E14]"
              >
                Přejít na tipování
              </button>
            )}
            {onRevokeCurrentSession && isAuthenticated && (
              <button
                type="button"
                onClick={onRevokeCurrentSession}
                className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-rose-400/50 hover:text-rose-300"
              >
                Odhlásit zařízení
              </button>
            )}
          </div>
        </div>

        {apiMode === 'mock' && mockSessionVerification.session && (
          <div className="rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2 text-[11px] text-slate-400">
            <span className="font-semibold text-slate-300">session_token_hash: </span>
            <code className="break-all text-[#00F2FE]">
              {mockSessionVerification.session.session_token_hash}
            </code>
          </div>
        )}

        {onSwitchMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#30363D]/70 pt-2.5 text-[11px] text-slate-400">
            <span>
              Režim dat: <strong className="text-slate-200">{apiMode.toUpperCase()}</strong>
            </span>
            <button
              type="button"
              onClick={() => onSwitchMode(apiMode === 'live' ? 'mock' : 'live')}
              className="font-semibold text-[#00F2FE] underline hover:brightness-125"
            >
              {apiMode === 'live'
                ? 'Přepnout na offline Mock demo'
                : 'Přepnout zpět na LIVE Google Sheets'}
            </button>
          </div>
        )}
      </section>

      {/* Zpracování pozvánkového tokenu (?invite=TOKEN) */}
      <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 space-y-3.5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#00F2FE]" />
          <h2 className="text-base font-extrabold text-white">
            Aktivace účtu přes pozvánku (?invite=TOKEN)
          </h2>
        </div>

        {apiMode === 'mock' && (
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Náhled stavů pozvánkového tokenu (Mock)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_TOKENS.map((item) => {
                const active = tokenInput === item.token;
                return (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => {
                      setTokenInput(item.token);
                      setClaimedSuccess(null);
                      setClaimError(null);
                    }}
                    className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#00F2FE] bg-[#00F2FE]/15 text-[#00F2FE]'
                        : 'border-[#30363D] bg-[#0B0E14] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-400">
            Pozvánkový token (<code className="text-slate-300">?invite=</code>)
          </label>
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => {
              setTokenInput(e.target.value);
              setClaimedSuccess(null);
              setClaimError(null);
            }}
            placeholder="Vložte token z pozvánkového odkazu (např. adm_...)"
            className="w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2.5 text-sm text-white focus:border-[#00F2FE] focus:outline-none"
          />
        </div>

        {claimedSuccess && (
          <div className="space-y-2.5 rounded-xl border border-[#00E676]/40 bg-[#00E676]/15 p-3 text-xs font-semibold text-[#00E676]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{claimedSuccess}</span>
            </div>
            {onGoToBetting && (
              <button
                type="button"
                onClick={onGoToBetting}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#00E676] px-4 py-2 text-xs font-extrabold text-[#0B0E14]"
              >
                Otevřít aktivní kolo →
              </button>
            )}
          </div>
        )}

        {claimError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-semibold text-rose-300">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{claimError}</span>
          </div>
        )}

        {isCheckingLive && (
          <div className="flex items-center gap-2 rounded-xl border border-[#30363D] bg-[#0B0E14] p-3 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-[#00F2FE]" />
            <span>Ověřuji pozvánku proti Google Apps Script serveru...</span>
          </div>
        )}

        {livePreviewError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
            Chyba ověření pozvánky: {livePreviewError}
          </div>
        )}

        {!isCheckingLive && !livePreviewError && tokenInput.trim() !== '' && resolvedOutcome === 'valid' && (
          <form
            onSubmit={handleActivate}
            className="space-y-3 rounded-2xl border border-[#00F2FE]/40 bg-[#00F2FE]/5 p-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#00F2FE]">
              <CheckCircle2 className="h-4 w-4" />
              Pozvánka je platná (status: pending)
            </div>
            <p className="text-xs text-slate-300">
              Potvrďte svou zobrazovanou přezdívku a aktivujte si trvalé přihlášení bez hesla.
              {resolvedExpiresAt && (
                <>
                  {' '}
                  Platnost odkazu do:{' '}
                  <strong className="text-white">{formatLocalDateFull(resolvedExpiresAt)}</strong>.
                </>
              )}
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Vaše přezdívka v lize
              </label>
              <input
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                required
                className="w-full rounded-xl border border-[#30363D] bg-[#0B0E14] px-3 py-2.5 text-sm font-semibold text-white focus:border-[#00F2FE] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isClaiming}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00E676] px-4 py-2.5 text-sm font-extrabold text-[#0B0E14] shadow-emerald transition hover:brightness-110 disabled:opacity-60"
            >
              {isClaiming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {isClaiming ? 'Aktivuji účet...' : 'Aktivovat účet a uložit relaci'}
            </button>
          </form>
        )}

        {!isCheckingLive &&
          !livePreviewError &&
          tokenInput.trim() !== '' &&
          resolvedOutcome !== null &&
          resolvedOutcome !== 'valid' &&
          !claimedSuccess && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-100">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-300">
                {resolvedOutcome === 'used' ? (
                  <>
                    <AlertCircle className="h-4 w-4" />
                    Pozvánkový odkaz již byl uplatněn (used)
                  </>
                ) : resolvedOutcome === 'expired' ? (
                  <>
                    <XCircle className="h-4 w-4" />
                    Platnost pozvánkového odkazu vypršela (expired)
                  </>
                ) : resolvedOutcome === 'revoked' ? (
                  <>
                    <XCircle className="h-4 w-4" />
                    Pozvánka byla zneplatněna administrátorem (revoked)
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4" />
                    Neplatný pozvánkový token
                  </>
                )}
              </div>
              <p className="mt-1.5 text-slate-300">
                Tento odkaz nelze znovu použít. Pokud potřebujete nový přístup, požádejte
                administrátora o vygenerování nového vstupního odkazu.
              </p>
            </div>
          )}
      </section>

      {/* Instalace PWA na Android & iOS */}
      <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[#00F2FE]" />
            <h3 className="text-sm font-bold text-white">
              Instalace PWA na plochu (Android & iOS)
            </h3>
          </div>
          <span className="rounded-full border border-[#30363D] bg-[#0B0E14] px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
            {platform.isStandalone
              ? 'Spuštěno jako PWA'
              : platform.isIos
                ? 'iOS Safari'
                : platform.isAndroid
                  ? 'Android'
                  : 'Web prohlížeč'}
          </span>
        </div>

        {canInstallPrompt ? (
          <button
            type="button"
            onClick={onTriggerInstall}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00F2FE] px-4 py-2.5 text-sm font-extrabold text-[#0B0E14] shadow-cyan transition hover:brightness-110"
          >
            <Download className="h-4 w-4" />
            Nainstalovat aplikaci Tipovačka
          </button>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-[#30363D] bg-[#0B0E14] p-3">
              <div className="font-bold text-[#00F2FE]">Android (Chrome / Edge)</div>
              <p className="mt-1 text-slate-300">
                Otevřete menu prohlížeče (<strong>⋮</strong>) a klepněte na{' '}
                <strong>Instalovat aplikaci</strong> nebo <strong>Přidat na plochu</strong>.
              </p>
            </div>
            <div className="rounded-xl border border-[#30363D] bg-[#0B0E14] p-3">
              <div className="flex items-center gap-1.5 font-bold text-[#00F2FE]">
                <Share className="h-3.5 w-3.5" />
                iOS (Safari)
              </div>
              <p className="mt-1 text-slate-300">
                Klepněte na ikonu <strong>Sdílet</strong> ve spodní liště Safari a zvolte{' '}
                <strong>Přidat na plochu</strong> (název: Tipovačka).
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Push notifikace */}
      <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {platform.isIos ? (
              <BellOff className="h-5 w-5 text-amber-400" />
            ) : (
              <Bell className="h-5 w-5 text-[#00F2FE]" />
            )}
            <div>
              <h3 className="text-sm font-bold text-white">
                Připomínky před uzávěrkou (Web Push)
              </h3>
              <p className="text-xs text-slate-400">
                {platform.isIos
                  ? 'Na iOS nejsou push notifikace v MVP podporovány — aplikace funguje bez omezení.'
                  : 'Upozornění 120 minut před deadline_at, pokud ještě nemáte uložené tipy.'}
              </p>
            </div>
          </div>

          {!platform.isIos && onTogglePush && isAuthenticated && (
            <button
              type="button"
              onClick={onTogglePush}
              className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                pushEnabled
                  ? 'border-[#00E676]/45 bg-[#00E676]/15 text-[#00E676]'
                  : 'border-[#00F2FE]/45 bg-[#00F2FE]/10 text-[#00F2FE]'
              }`}
            >
              {pushEnabled ? 'Připomínky zapnuty' : 'Zapnout připomínky'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
