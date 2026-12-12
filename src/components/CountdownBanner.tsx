import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle, Lock, CheckCircle2 } from 'lucide-react';
import { formatLocalDateTime, getCountdown } from '../services';
import type { Matchdays } from '../types';

interface CountdownBannerProps {
  matchday: Matchdays;
  missingCount: number;
  totalTipableMatches: number;
}

export const CountdownBanner: React.FC<CountdownBannerProps> = ({
  matchday,
  missingCount,
  totalTipableMatches,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const countdown = getCountdown(matchday.deadline_at, nowMs);
  const isLocked = countdown.isExpired || matchday.status !== 'open';

  if (isLocked) {
    return (
      <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#30363D] bg-[#0B0E14] text-amber-400">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-100">
                Uzávěrka kola proběhla
              </div>
              <div className="text-xs text-slate-400">
                Uzavřeno {formatLocalDateTime(matchday.deadline_at)} · Tipy všech hráčů jsou odkryté
              </div>
            </div>
          </div>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
            Formulář uzamčen
          </span>
        </div>
      </div>
    );
  }

  if (countdown.isUrgentUnderHour) {
    return (
      <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/15 via-[#161B22] to-[#161B22] p-3.5 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <AlertTriangle className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Zbývá pod 1 hodinu
                </span>
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  POSLEDNÍ ŠANCE
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-xl font-extrabold tabular-nums text-white">
                  {countdown.formatted}
                </span>
                <span className="text-xs text-slate-400">
                  do {formatLocalDateTime(matchday.deadline_at)}
                </span>
              </div>
            </div>
          </div>

          {missingCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200">
              Chybí vyplnit {missingCount} {missingCount === 1 ? 'tip' : missingCount < 5 ? 'tipy' : 'tipů'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00E676]/40 bg-[#00E676]/15 px-3 py-1.5 text-xs font-bold text-[#00E676]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Všechny tipy ({totalTipableMatches}) připraveny
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#00F2FE]/35 bg-gradient-to-r from-[#00F2FE]/10 via-[#161B22] to-[#161B22] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00F2FE]/30 bg-[#00F2FE]/10 text-[#00F2FE]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#00F2FE]">
              Odpočet do uzávěrky kola
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="text-xl font-extrabold tabular-nums text-white">
                {countdown.formatted}
              </span>
              <span className="text-xs text-slate-400">
                (uzávěrka {formatLocalDateTime(matchday.deadline_at)})
              </span>
            </div>
          </div>
        </div>

        {missingCount > 0 ? (
          <span className="inline-flex items-center rounded-full border border-[#30363D] bg-[#0B0E14] px-3 py-1 text-xs font-semibold text-slate-200">
            Chybí vyplnit {missingCount} {missingCount === 1 ? 'tip' : missingCount < 5 ? 'tipy' : 'tipů'}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00E676]/40 bg-[#00E676]/15 px-3 py-1 text-xs font-bold text-[#00E676]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Kompletně natipováno
          </span>
        )}
      </div>
    </div>
  );
};
