import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { THEME_PALETTES, useTheme } from '../core/theme';

export const ThemeModeButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isDark, toggleMode } = useTheme();
  const label = isDark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي';
  return (
    <button
      type="button"
      onClick={toggleMode}
      title={label}
      aria-label={label}
      aria-pressed={isDark}
      className={`w-9 h-9 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep flex items-center justify-center transition-colors cursor-pointer shrink-0 ${className}`}
    >
      {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
    </button>
  );
};

export const ThemeSettingsPanel: React.FC = () => {
  const { mode, palette, setMode, setPalette } = useTheme();

  return (
    <div className="space-y-3">
      {/* الوضع: نهاري / ليلي */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-bg-alt border border-accent-light">
        <button
          type="button"
          onClick={() => setMode('light')}
          aria-pressed={mode === 'light'}
          className={`min-h-[40px] rounded-[9px] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer border ${
            mode === 'light'
              ? 'bg-white border-primary/50 text-primary-deep shadow-xs'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          <Sun className="w-4 h-4" />
          <span>نهاري</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('dark')}
          aria-pressed={mode === 'dark'}
          className={`min-h-[40px] rounded-[9px] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer border ${
            mode === 'dark'
              ? 'bg-primary border-primary text-white shadow-xs'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          <Moon className="w-4 h-4" />
          <span>ليلي</span>
        </button>
      </div>

      {/* لوحات الألوان الأربع */}
      <div className="grid grid-cols-2 gap-2">
        {THEME_PALETTES.map((p) => {
          const selected = palette === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPalette(p.id)}
              aria-pressed={selected}
              className={`rounded-xl border p-3 text-right transition-all cursor-pointer flex items-center gap-2.5 ${
                selected
                  ? 'border-primary bg-bg-alt ring-2 ring-primary/25'
                  : 'border-accent-light bg-white hover:border-primary/60'
              }`}
            >
              <span
                className="w-9 h-9 rounded-lg border border-black/10 shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden"
                aria-hidden="true"
              >
                <span style={{ backgroundColor: p.preview.navy }} />
                <span style={{ backgroundColor: p.preview.forest }} />
                <span style={{ backgroundColor: p.preview.primary }} />
                <span style={{ backgroundColor: p.preview.bg }} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13.5px] font-bold text-ink truncate">{p.label}</span>
                <span className="block text-[11px] text-muted truncate">{p.description}</span>
              </span>
              {selected && <Check className="w-4 h-4 text-primary-dark shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
