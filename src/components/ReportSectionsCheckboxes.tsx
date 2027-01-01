import React from 'react';
import type { ReportSections } from '../core/dailyReport';

interface ReportSectionsCheckboxesProps {
  value: ReportSections;
  onChange: (next: ReportSections) => void;
  disabled?: boolean;
}

const ITEMS: { key: keyof ReportSections; label: string }[] = [
  { key: 'attendance', label: 'الحضور' },
  { key: 'recitations', label: 'التسميع والسرد' },
  { key: 'sabr', label: 'المحفوظات والسبر' },
];

export const ReportSectionsCheckboxes: React.FC<ReportSectionsCheckboxesProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const anySelected = value.attendance || value.recitations || value.sabr;

  return (
    <div className="space-y-1.5">
      <div className="text-[11.5px] font-bold text-primary-dark">محتوى التقرير</div>
      <div className="flex flex-wrap gap-2">
        {ITEMS.map((item) => {
          const checked = value[item.key];
          return (
            <label
              key={item.key}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                checked
                  ? 'bg-accent-light/45 border-primary/50 text-primary-deep'
                  : 'bg-white border-accent-light text-muted'
              } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange({ ...value, [item.key]: e.target.checked })}
                className="w-3.5 h-3.5 accent-primary shrink-0"
              />
              <span>{item.label}</span>
            </label>
          );
        })}
      </div>
      {!anySelected && (
        <p className="text-[11px] text-error">اختر قسماً واحداً على الأقل لإنتاج التقرير.</p>
      )}
    </div>
  );
};
