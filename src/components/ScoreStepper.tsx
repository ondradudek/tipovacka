import React from 'react';
import { Minus, Plus } from 'lucide-react';

interface ScoreStepperProps {
  value: string;
  onChange: (nextVal: string) => void;
  disabled?: boolean;
  ariaLabel: string;
  accentState?: 'default' | 'draft' | 'saved';
}

export const ScoreStepper: React.FC<ScoreStepperProps> = ({
  value,
  onChange,
  disabled = false,
  ariaLabel,
  accentState = 'default',
}) => {
  const numeric = value === '' ? null : Number(value);

  const handleStep = (delta: number) => {
    if (disabled) return;
    const base = numeric === null || Number.isNaN(numeric) ? 0 : numeric;
    const next = Math.max(0, Math.min(20, base + delta));
    onChange(String(next));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      onChange('');
      return;
    }
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    if (digits === '') {
      onChange('');
      return;
    }
    const clamped = Math.min(20, Number(digits));
    onChange(String(clamped));
  };

  const borderClass =
    accentState === 'saved'
      ? 'border-[#00E676]/60 bg-[#00E676]/5'
      : accentState === 'draft'
        ? 'border-[#00F2FE]/60 bg-[#00F2FE]/5'
        : 'border-[#30363D] bg-[#0B0E14]';

  if (disabled) {
    return (
      <div className="flex h-11 w-12 items-center justify-center rounded-lg border border-[#30363D] bg-[#0B0E14] text-lg font-extrabold tabular-nums text-slate-200">
        {value === '' ? '–' : value}
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center rounded-xl border ${borderClass} p-0.5 transition-colors`}>
      <button
        type="button"
        onClick={() => handleStep(-1)}
        aria-label={`${ariaLabel} snížit`}
        className="flex h-10 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#1C222B] hover:text-white active:scale-95"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={ariaLabel}
        value={value}
        placeholder="–"
        onChange={handleInputChange}
        className="h-10 w-9 bg-transparent text-center text-base font-extrabold tabular-nums text-white placeholder:text-slate-600 focus:outline-none"
      />
      <button
        type="button"
        onClick={() => handleStep(1)}
        aria-label={`${ariaLabel} zvýšit`}
        className="flex h-10 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#1C222B] hover:text-[#00F2FE] active:scale-95"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
