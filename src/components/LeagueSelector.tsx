import React from 'react';
import type { Leagues, Scoring_Config } from '../types';
import { Trophy } from 'lucide-react';

interface LeagueSelectorProps {
  leagues: Leagues[];
  selectedLeagueId: string;
  onSelect: (leagueId: string) => void;
  scoringConfigs?: Scoring_Config[];
}

export const LeagueSelector: React.FC<LeagueSelectorProps> = ({
  leagues,
  selectedLeagueId,
  onSelect,
  scoringConfigs,
}) => {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
      {leagues.map((league) => {
        const active = league.league_id === selectedLeagueId;
        const cfg = scoringConfigs?.find((c) => c.league_id === league.league_id);

        return (
          <button
            key={league.league_id}
            type="button"
            onClick={() => onSelect(league.league_id)}
            className={`group flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all min-h-[48px] ${
              active
                ? 'border-[#00F2FE] bg-[#00F2FE]/10 text-white shadow-cyan'
                : 'border-[#30363D] bg-[#161B22] text-slate-300 hover:border-slate-500 hover:bg-[#1C222B]'
            }`}
          >
            <Trophy
              className={`h-4 w-4 shrink-0 ${
                active ? 'text-[#00F2FE]' : 'text-slate-500 group-hover:text-slate-300'
              }`}
            />
            <div>
              <div className="text-xs font-bold leading-tight">{league.name}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                <span>{league.season}</span>
                {cfg && (
                  <>
                    <span>·</span>
                    <span className={active ? 'text-[#00F2FE]' : 'text-slate-400'}>
                      {cfg.round_stake_czk} Kč
                    </span>
                  </>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
