import React from 'react';
import { GOJO_MODES, gojoModeDisabled, type GojoRenderStatus, type GojoVisualMode } from './GojoHybridRenderer';
import type { Language } from '../../types/iconify';

export function GojoModeControls({ mode, status, lang, onChange }: {
  mode: GojoVisualMode; status: GojoRenderStatus; lang: Language; onChange: (mode: GojoVisualMode) => void;
}) {
  return (
    <div role="group" aria-label="Gojo visual mode" className="flex flex-wrap gap-1 pointer-events-auto">
      {GOJO_MODES.map(value => {
        const disabled = gojoModeDisabled(value, status);
        return <button key={value} type="button" data-testid={`gojo-mode-${value}`}
          disabled={disabled} aria-pressed={mode === value}
          onClick={() => { if (!disabled) onChange(value); }}
          className="px-2 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold disabled:opacity-40 disabled:cursor-not-allowed aria-pressed:ring-2 ring-white">
          {value === 'normal' ? 'Normal' : value === 'blindfold' ? (lang === 'vi' ? 'Bịt mắt' : 'Blindfold') : (lang === 'vi' ? 'Lục Nhãn' : 'Six Eyes')}
        </button>;
      })}
    </div>
  );
}
