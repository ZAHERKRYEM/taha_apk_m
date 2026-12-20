import React from 'react';
import { ATT_STATUS_LABEL, HistoryCell, STATUS_COLORS } from '../models';
import { prettyIso } from '../core/util';

export const WeekStrip: React.FC<{ cells: HistoryCell[]; rate: number | null }> = ({ cells, rate }) => (
  <div className="flex items-center gap-2">
    <div className="flex-1 flex items-center gap-[3px] overflow-x-auto no-scrollbar py-0.5">
      {cells.map((c, idx) => (
        <span
          key={`${c.date}-${idx}`}
          title={`${prettyIso(c.date)} — ${c.status ? ATT_STATUS_LABEL[c.status] : 'بلا تسجيل'}`}
          className="w-3 h-3 rounded-full shrink-0"
          style={{
            backgroundColor: c.status ? `color-mix(in srgb, ${STATUS_COLORS[c.status].main} 88%, transparent)` : 'var(--color-bg-alt)',
          }}
        />
      ))}
    </div>
    <span
      dir="ltr"
      className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0"
      style={{
        backgroundColor: rate == null ? 'var(--color-bg-alt)' : 'var(--color-success-bg)',
        color: rate == null ? 'var(--color-muted)' : 'var(--color-success)',
      }}
    >
      {rate == null ? '—' : `${rate}%`}
    </span>
  </div>
);
