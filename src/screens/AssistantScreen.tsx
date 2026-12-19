import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { AppCard, EmptyState, PageHeader, SectionTitle, SlowServerBanner, Spinner, inputClass, primaryBtnClass } from '../components/ui';

const EXAMPLES = [
  'من هم الطلاب الأكثر غياباً هذا الشهر؟',
  'رتّب الحلقات حسب نسبة الحضور في آخر 3 أشهر',
  'من غاب أكثر من 3 مرات في الشهر الماضي؟',
  'كم آية سمّع كل طالب هذا الشهر؟',
  'نسبة حضور الأساتذة شهرياً',
];

function fmtCell(v: unknown, kind: string | undefined): string {
  if (v == null) return '—';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
    return kind === 'pct' ? `${s}%` : s;
  }
  return String(v);
}

export const AssistantScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const ask = async (preset?: string) => {
    if (!api || busy) return;
    const text = (preset ?? question).trim();
    if (preset) setQuestion(preset);
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api.post('assistant/ask/', { question: text });
      const res = body.result && typeof body.result === 'object' ? (body.result as Record<string, unknown>) : null;
      if (!res) {
        setResult(null);
        setError('لم يُعِد الخادم نتيجة لهذا السؤال.');
      } else {
        setResult(res);
      }
      setWarnings(Array.isArray(body.warnings) ? body.warnings.map(String) : []);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const renderResult = (r: Record<string, unknown>) => {
    const cols = (Array.isArray(r.columns) ? r.columns : []).filter(
      (c): c is Record<string, unknown> => c !== null && typeof c === 'object',
    );
    const rows = (Array.isArray(r.rows) ? r.rows : []).filter((row): row is unknown[] => Array.isArray(row));
    const summary = Array.isArray(r.summary) ? r.summary : null;
    const notes = [...(Array.isArray(r.notes) ? r.notes.map(String) : []), ...warnings];
    const understood = String(r.understood ?? '');
    const title = String(r.title ?? 'النتيجة');
    const count = typeof r.row_count === 'number' ? r.row_count : rows.length;

    return (
      <div className="pt-2">
        <SectionTitle text={title} />
        {understood && (
          <AppCard className="mb-2.5 bg-bg-alt py-2.5 px-3">
            <p className="text-[12.5px] text-ink">كيف فهمتُ سؤالك: {understood}</p>
          </AppCard>
        )}
        {cols.length === 0 || rows.length === 0 ? (
          <EmptyState message="لا نتائج مطابقة." />
        ) : (
          <AppCard className="p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right border-collapse">
                <thead>
                  <tr className="border-b border-accent-light bg-bg/60">
                    {cols.map((c, idx) => (
                      <th key={idx} className="px-4 py-2.5 font-bold text-primary-deep whitespace-nowrap">
                        {String(c.label ?? '')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-accent-light/50">
                  {rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-bg/40">
                      {cols.map((c, ci) => (
                        <td key={ci} className="px-4 py-2.5 text-ink whitespace-nowrap tabular-nums">
                          {fmtCell(ci < row.length ? row[ci] : null, c.kind as string | undefined)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {summary && (
                    <tr className="bg-bg-alt/60 font-bold border-t border-accent-light">
                      {cols.map((c, ci) => (
                        <td key={ci} className="px-4 py-2.5 text-primary-deep whitespace-nowrap tabular-nums">
                          {fmtCell(ci < summary.length ? summary[ci] : null, c.kind as string | undefined)}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </AppCard>
        )}
        <p className="text-xs text-muted mt-2 px-1 tabular-nums">عدد الصفوف: {count}</p>
        {notes.map((n, idx) => (
          <p key={idx} className="text-xs text-muted mt-1 px-1">
            • {n}
          </p>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-full">
      <PageHeader title="المساعد الإحصائي" onBack={onBack} />
      <div className="max-w-4xl mx-auto px-4 pt-3 pb-12 space-y-3">
        <SlowServerBanner />

        <div>
          <textarea
            rows={3}
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                ask();
              }
            }}
            placeholder="اكتب سؤالك عن الحضور أو السبر أو التسميع…"
            className={inputClass}
          />
          <div className="text-[11px] text-muted text-left tabular-nums mt-1">{question.length}/500</div>
        </div>

        <button type="button" disabled={busy} onClick={() => ask()} className={primaryBtnClass}>
          {busy ? (
            <>
              <Spinner className="w-4 h-4 border-white/40 border-t-white" />
              <span>جارٍ التحليل…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4.5 h-4.5" />
              <span>اسأل</span>
            </>
          )}
        </button>

        <SectionTitle text="أمثلة" />
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={busy}
              onClick={() => ask(ex)}
              className="px-3 py-2 rounded-full border border-accent-light bg-white hover:bg-bg-alt text-[12.5px] text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>

        {error && (
          <AppCard className="bg-error-bg border-error">
            <p className="text-sm text-ink">{error}</p>
          </AppCard>
        )}

        {result && renderResult(result)}
      </div>
    </div>
  );
};
