import React from 'react';
import type { MatchState, MatchdayStatus, MatchdayType } from '../types';
import { Clock, CheckCircle2, PauseCircle, ShieldAlert } from 'lucide-react';

export const LiveBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 font-bold tracking-wider text-rose-400 uppercase ${
      compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
    }`}
  >
    <span className="relative flex h-2 w-2">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-80" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
    </span>
    LIVE
  </span>
);

export const MatchStateBadge: React.FC<{ state: MatchState }> = ({ state }) => {
  switch (state) {
    case 'live':
      return <LiveBadge />;
    case 'finished':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#00E676]/30 bg-[#00E676]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#00E676]">
          <CheckCircle2 className="h-3 w-3" />
          Ukončeno
        </span>
      );
    case 'postponed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
          <PauseCircle className="h-3 w-3" />
          Odloženo
        </span>
      );
    case 'scheduled':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#30363D] bg-[#0B0E14] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
          <Clock className="h-3 w-3 text-[#00F2FE]" />
          Plánováno
        </span>
      );
  }
};

export const MatchdayTypeBadge: React.FC<{ type: MatchdayType }> = ({ type }) => {
  if (type === 'postponed') {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
        Dohrávka
      </span>
    );
  }
  if (type === 'special') {
    return (
      <span className="inline-flex items-center rounded-md border border-purple-400/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
        Speciál
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-[#30363D] bg-[#0B0E14] px-2 py-0.5 text-[11px] font-medium text-slate-400">
      Řádné kolo
    </span>
  );
};

export const MatchdayStatusBadge: React.FC<{ status: MatchdayStatus }> = ({ status }) => {
  if (status === 'open') {
    return (
      <span className="inline-flex items-center rounded-full border border-[#00F2FE]/35 bg-[#00F2FE]/10 px-2 py-0.5 text-[11px] font-semibold text-[#00F2FE]">
        Otevřeno
      </span>
    );
  }
  if (status === 'locked') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
        Uzamčeno
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[#00E676]/35 bg-[#00E676]/10 px-2 py-0.5 text-[11px] font-semibold text-[#00E676]">
      Vyhodnoceno
    </span>
  );
};

export const ManualOverrideBadge: React.FC = () => (
  <span
    title="Chráněno proti automatickému přepisu z externího API (manual_override = true)"
    className="inline-flex items-center gap-1 rounded-md border border-[#00F2FE]/30 bg-[#00F2FE]/10 px-2 py-0.5 text-[10px] font-semibold text-[#00F2FE]"
  >
    <ShieldAlert className="h-3 w-3" />
    Manual Override
  </span>
);
