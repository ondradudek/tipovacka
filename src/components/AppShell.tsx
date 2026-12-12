import React from 'react';
import {
  Target,
  Tv,
  Trophy,
  KeyRound,
  ShieldCheck,
  Download,
  UserCheck,
  Smartphone,
  RefreshCw,
} from 'lucide-react';
import type { AppScreen, Players } from '../types';
import type { DevicePlatformInfo } from '../services';

interface AppShellProps {
  activeScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  currentPlayer: Players | null;
  allPlayers: Players[];
  onSwitchPlayer: (playerId: string) => void;
  hasLiveMatches: boolean;
  canInstallPrompt: boolean;
  onTriggerInstall: () => void;
  platform: DevicePlatformInfo;
  apiMode: 'mock' | 'live';
  isAuthenticated: boolean;
  isSyncing?: boolean;
  onRefreshLive?: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeScreen,
  onNavigate,
  currentPlayer,
  allPlayers,
  onSwitchPlayer,
  hasLiveMatches,
  canInstallPrompt,
  onTriggerInstall,
  platform,
  apiMode,
  isAuthenticated,
  isSyncing = false,
  onRefreshLive,
  children,
}) => {
  const navItems: Array<{
    id: AppScreen;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeDot?: boolean;
  }> = isAuthenticated
    ? [
        { id: 'betting', label: 'Tipování', icon: Target },
        { id: 'matches', label: 'Zápasy', icon: Tv, badgeDot: hasLiveMatches },
        { id: 'standings', label: 'Pořadí', icon: Trophy },
        { id: 'onboarding', label: 'Aktivace', icon: KeyRound },
      ]
    : [{ id: 'onboarding', label: 'Aktivace', icon: KeyRound }];

  if (isAuthenticated && currentPlayer?.role === 'admin') {
    navItems.push({ id: 'admin', label: 'Admin', icon: ShieldCheck });
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100">
      {/* Horní hlavička */}
      <header className="sticky top-0 z-30 border-b border-[#30363D] bg-[#0B0E14]/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-2.5">
            <img
              src="./icons/icon-192.png"
              alt="Tipovačka logo"
              className="h-9 w-9 rounded-xl border border-[#30363D] object-cover shadow-cyan"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-white">
                  Tipovačka
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    apiMode === 'live'
                      ? 'border-[#00E676]/40 bg-[#00E676]/15 text-[#00E676]'
                      : 'border-[#00F2FE]/30 bg-[#00F2FE]/10 text-[#00F2FE]'
                  }`}
                >
                  {apiMode.toUpperCase()}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Multi-ligová PWA tipovačka
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canInstallPrompt && !platform.isStandalone && (
              <button
                type="button"
                onClick={onTriggerInstall}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#00E676]/40 bg-[#00E676]/15 px-2.5 py-1.5 text-xs font-bold text-[#00E676] transition hover:bg-[#00E676]/25"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Instalovat PWA</span>
                <span className="sm:hidden">PWA</span>
              </button>
            )}

            {!canInstallPrompt && platform.isIos && !platform.isStandalone && (
              <button
                type="button"
                onClick={() => onNavigate('onboarding')}
                className="inline-flex items-center gap-1 rounded-xl border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-[#00F2FE]/50"
                title="Návod pro přidání na plochu iOS"
              >
                <Smartphone className="h-3.5 w-3.5 text-[#00F2FE]" />
                <span className="hidden sm:inline">iOS PWA</span>
              </button>
            )}

            {apiMode === 'live' ? (
              <div className="flex items-center gap-1.5">
                {isAuthenticated && onRefreshLive && (
                  <button
                    type="button"
                    onClick={onRefreshLive}
                    disabled={isSyncing}
                    title="Obnovit data ze serveru"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#30363D] bg-[#161B22] text-slate-300 hover:border-[#00F2FE]/50 hover:text-[#00F2FE]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-[#00F2FE]' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('onboarding')}
                  className="flex items-center gap-1.5 rounded-xl border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:border-[#00F2FE]/50"
                >
                  <UserCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isAuthenticated ? 'text-[#00E676]' : 'text-amber-400'
                    }`}
                  />
                  <span className="max-w-[120px] truncate sm:max-w-[160px]">
                    {isAuthenticated && currentPlayer
                      ? `${currentPlayer.display_name}${currentPlayer.role === 'admin' ? ' ★' : ''}`
                      : 'Nepřihlášeno'}
                  </span>
                </button>
              </div>
            ) : (
              currentPlayer && (
                <label className="relative flex items-center gap-1.5 rounded-xl border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs">
                  <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#00F2FE]" />
                  <span className="sr-only">Přepnout zobrazovaný profil</span>
                  <select
                    value={currentPlayer.player_id}
                    onChange={(e) => onSwitchPlayer(e.target.value)}
                    aria-label="Aktivní profil (náhled)"
                    className="max-w-[130px] cursor-pointer bg-transparent font-semibold text-slate-100 focus:outline-none sm:max-w-[170px]"
                  >
                    {allPlayers
                      .filter((p) => p.is_active)
                      .map((p) => (
                        <option key={p.player_id} value={p.player_id} className="bg-[#161B22] text-slate-100">
                          {p.display_name} {p.role === 'admin' ? '★' : ''}
                        </option>
                      ))}
                  </select>
                </label>
              )
            )}
          </div>
        </div>
      </header>

      {/* Hlavní obsah */}
      <main className="mx-auto max-w-4xl px-3 pb-24 pt-3 sm:px-4 sm:pt-4">
        {children}
      </main>

      {/* Spodní navigační lišta (min dotyková plocha 48x48 px dle specifikace) */}
      <nav
        aria-label="Hlavní navigace"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#30363D] bg-[#0B0E14]/95 backdrop-blur-lg safe-bottom"
      >
        <div className="mx-auto flex max-w-4xl items-stretch justify-around px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex min-h-[52px] min-w-[48px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-colors ${
                  active ? 'text-[#00F2FE]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-[#00F2FE] shadow-cyan" />
                )}
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badgeDot && (
                    <span className="absolute -right-1.5 -top-1 flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-80" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
