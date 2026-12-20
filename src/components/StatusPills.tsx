import React from 'react';
import { ATT_STATUS_LABEL, ATT_STATUS_ORDER, AttStatus, STATUS_COLORS } from '../models';

export const StatusPills: React.FC<{
  current: AttStatus | null;
  onSelect: (s: AttStatus) => void;
  disabled?: boolean;
  compact?: boolean;
}> = ({ current, onSelect, disabled = false, compact = false }) => (
  <div className={`flex items-center gap-1.5 ${disabled ? 'opacity-70 pointer-events-none' : ''}`}>
    {ATT_STATUS_ORDER.map((s) => {
      const selected = current === s;
      const c = STATUS_COLORS[s];
      return (
        <button
          key={s}
          type="button"
          onClick={() => onSelect(s)}
          className={`flex-1 rounded-[9px] border text-center transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'py-1.5 px-2 text-[11.5px]' : 'py-2 text-[12.5px] min-h-[38px]'
          } ${selected ? 'font-bold text-white' : 'font-medium hover:brightness-95'}`}
          style={{
            backgroundColor: selected ? c.main : c.bg,
            borderColor: selected ? c.main : `color-mix(in srgb, ${c.main} 28%, transparent)`,
            color: selected ? 'var(--app-status-on)' : c.main,
          }}
        >
          {ATT_STATUS_LABEL[s]}
        </button>
      );
    })}
  </div>
);
