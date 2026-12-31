import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Cake, CalendarRange, Download, Search } from 'lucide-react';
import { canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import { GeneralStats, PersonStat, PopulationStats, RatePoint, SabrStats } from '../core/statsModels';
import { addDays, errText, isoDate, today } from '../core/util';
import { useFeedback } from '../components/Feedback';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  Modal,
  SectionTitle,
  SlowServerBanner,
  inputClass,
} from '../components/ui';

const SORTS: [string, string][] = [
  ['absence', 'الأكثر غياباً'],
  ['rate', 'الأعلى حضوراً'],
  ['unrecorded', 'الأكثر بلا تسجيل'],
  ['diff', 'الأبعد عن متوسط حلقته'],
  ['circle', 'حسب الحلقة'],
  ['age', 'حسب العمر'],
  ['name', 'حسب الاسم'],
  ['sabr', 'عدد السبر'],
  ['present', 'الحضور'],
  ['late', 'التأخر'],
  ['excused', 'الاستئذان'],
];

const rateColor = (r: number | null) =>
  (r ?? 0) >= 75 ? '#5A9367' : (r ?? 0) >= 50 ? '#D9A441' : '#B5544B';

const Bars: React.FC<{ points: RatePoint[] }> = ({ points }) => (
  <AppCard>
    <div className="overflow-x-auto no-scrollbar">
      <div className="h-[135px] flex items-end gap-1.5" style={{ minWidth: Math.max(280, points.length * 34) }}>
        {points.map((p, idx) => {
          const pct = Math.max(0, Math.min(100, p.rate ?? 0));
          return (
            <div key={`${p.label}-${idx}`} className="flex-1 flex flex-col items-center justify-end h-full">
              <span className="text-[10px] text-muted tabular-nums mb-0.5">
                {p.rate == null ? '' : p.rate}
              </span>
              <div
                className="w-full rounded-[4px]"
                style={{
                  height: `${Math.max(2, (pct / 100) * 82)}px`,
                  backgroundColor: p.rate == null ? 'var(--color-bg-alt)' : rateColor(p.rate),
                }}
              />
              <span className="text-[9.5px] text-muted mt-1 truncate max-w-full tabular-nums">{p.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  </AppCard>
);

const RateRow: React.FC<{ label: string; rate: number | null; extra: string }> = ({ label, rate, extra }) => (
  <AppCard className="py-2.5 px-3.5">
    <div className="flex items-center justify-between gap-2 mb-1">
      <span className="text-sm font-semibold text-ink truncate">{label}</span>
      <span className="text-sm font-bold text-ink tabular-nums shrink-0">{rate == null ? '—' : `${rate}٪`}</span>
    </div>
    <div className="w-full h-[6px] rounded-full bg-bg-alt overflow-hidden mb-1">
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.max(0, Math.min(100, rate ?? 0))}%`, backgroundColor: rateColor(rate) }}
      />
    </div>
    <div className="text-[11px] text-muted tabular-nums">{extra}</div>
  </AppCard>
);

interface GeneralStatsScreenProps {
  onOpenStudent: (id: number, name: string) => void;
}

export const GeneralStatsScreen: React.FC<GeneralStatsScreenProps> = ({ onOpenStudent }) => {
  const { api, user } = useAuth();
  const allowExport = canExportFiles(user);
  const { toast } = useFeedback();
  const [from, setFrom] = useState(() => isoDate(addDays(today(), -29)));
  const [to, setTo] = useState(() => isoDate(today()));
  const [scope, setScope] = useState('all');
  const [who, setWho] = useState<'both' | 'students' | 'staff'>('both');
  const [sort, setSort] = useState('absence');
  const [ageMin, setAgeMin] = useState<number | null>(null);
  const [ageMax, setAgeMax] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [shownStudents, setShownStudents] = useState(30);
  const [stats, setStats] = useState<GeneralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rangeModal, setRangeModal] = useState<{ from: string; to: string } | null>(null);
  const [ageModal, setAgeModal] = useState<{ min: string; max: string } | null>(null);
  const genRef = useRef(0);
  const hasStatsRef = useRef(false);

  const load = useCallback(async () => {
    if (!api) return;
    const gen = ++genRef.current;
    if (!hasStatsRef.current) setLoading(true);
    setError(null);
    try {
      const r = await api.generalStats({ from, to, scope, who, sort, ageMin, ageMax });
      if (gen !== genRef.current) return;
      hasStatsRef.current = true;
      setStats(r);
      setShownStudents(30);
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, from, to, scope, who, sort, ageMin, ageMax]);

  useEffect(() => {
    load();
  }, [load]);

  const renderPerson = (x: PersonStat, isStudent: boolean) => {
    const detail = [
      `حاضر ${x.present}`,
      `متأخر ${x.late}`,
      `إذن ${x.excused}`,
      `غائب ${x.absent}`,
      x.unrecorded > 0 ? `بلا تسجيل ${x.unrecorded}` : '',
      isStudent && x.sabr > 0 ? `سبر ${x.sabr}` : '',
    ]
      .filter(Boolean)
      .join(' • ');
    const sub = [x.sub, isStudent && x.age != null ? `${x.age} سنة` : ''].filter(Boolean).join(' • ');

    return (
      <AppCard
        key={`${isStudent ? 'st' : 'sf'}-${x.id}`}
        onClick={isStudent ? () => onOpenStudent(x.id, x.name) : undefined}
        className="py-2.5 px-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-primary-deep truncate">{x.name}</span>
          <span className="font-bold text-ink tabular-nums shrink-0">{x.rate == null ? '—' : `${x.rate}٪`}</span>
        </div>
        {sub && <div className="text-xs text-muted truncate">{sub}</div>}
        <div className="w-full h-[7px] rounded-full bg-bg-alt overflow-hidden my-1.5">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.max(0, Math.min(100, x.rate ?? 0))}%`, backgroundColor: rateColor(x.rate) }}
          />
        </div>
        <div className="text-[11.5px] text-muted tabular-nums">{detail}</div>
        {x.diff != null && x.rank != null && (
          <div className="text-[11.5px] text-muted tabular-nums mt-0.5">
            الترتيب بين زملائه: {x.rank} • {x.diff >= 0 ? '+' : ''}
            {x.diff}٪ عن المتوسط
          </div>
        )}
      </AppCard>
    );
  };

  const renderPopulation = (p: PopulationStats, title: string, isStudents: boolean) => {
    const trimmed = q.trim();
    const people = !isStudents || !trimmed ? p.people : p.people.filter((x) => `${x.name} ${x.sub}`.includes(trimmed));
    const shown = isStudents ? people.slice(0, shownStudents) : people;

    return (
      <div>
        <SectionTitle text={title} />
        <AppCard className="text-center space-y-2 py-4">
          <div className="text-4xl font-bold text-primary-deep tabular-nums leading-none">
            {p.rate == null ? '—' : `${p.rate}٪`}
          </div>
          <div className="text-sm text-muted">نسبة الحضور</div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <CountChip label="حاضر" value={p.present} color="var(--color-success)" bg="var(--color-success-bg)" />
            <CountChip label="متأخر" value={p.late} color="var(--color-warning)" bg="var(--color-warning-bg)" />
            <CountChip label="إذن" value={p.excused} color="var(--color-primary-dark)" bg="var(--color-accent-light)" />
            <CountChip label="غائب" value={p.absent} color="var(--color-error)" bg="var(--color-error-bg)" />
          </div>
          <div className="text-[12.5px] text-muted tabular-nums">
            {p.sessionDays} يوم دوام • {p.total} تسجيل
          </div>
        </AppCard>

        {p.chart.length > 1 && (
          <div>
            <SectionTitle
              text={p.chartMode === 'day' ? 'الاتجاه اليومي' : p.chartMode === 'week' ? 'الاتجاه الأسبوعي' : 'الاتجاه الشهري'}
            />
            <Bars points={p.chart} />
          </div>
        )}

        {p.monthly.length > 1 && (
          <div>
            <SectionTitle text="حسب الأشهر" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {p.monthly.map((m) => (
                <RateRow key={m.label} label={m.label} rate={m.rate} extra={`${m.total} تسجيل`} />
              ))}
            </div>
          </div>
        )}

        {p.sources.length > 0 && (
          <div>
            <SectionTitle text={isStudents ? 'حسب الحلقة / الدورة' : 'حسب مكان العمل'} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {p.sources.map((r) => (
                <RateRow key={r.label} label={r.label} rate={r.rate} extra={`${r.total} تسجيل`} />
              ))}
            </div>
          </div>
        )}

        <SectionTitle text={`${isStudents ? 'الطلاب' : 'الأساتذة'} (${p.peopleFiltered})`} />
        {isStudents && (
          <div className="relative mb-2.5">
            <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setShownStudents(30);
              }}
              placeholder="بحث بالاسم أو الحلقة"
              className={`${inputClass} pr-10`}
            />
          </div>
        )}
        {shown.length === 0 ? (
          <EmptyState message="لا نتائج." icon={<BarChart3 className="w-10 h-10" />} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {shown.map((x) => renderPerson(x, isStudents))}
          </div>
        )}
        {isStudents && people.length > shown.length && (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => setShownStudents((n) => n + 30)}
              className="text-sm font-bold text-primary-dark hover:underline px-4 py-2 cursor-pointer"
            >
              عرض المزيد ({people.length - shown.length})
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderSabr = (b: SabrStats) => (
    <div>
      <SectionTitle text="السبر" />
      <AppCard className="text-center space-y-2 py-4 mb-2.5">
        <div className="flex flex-wrap justify-center gap-2">
          <CountChip label="عمليات السبر" value={b.count} color="var(--color-primary-dark)" bg="var(--color-accent-light)" />
          <CountChip label="سُبر" value={b.done} color="var(--color-success)" bg="var(--color-success-bg)" />
          <CountChip label="من" value={b.students} color="var(--color-muted)" bg="var(--color-bg-alt)" />
        </div>
        <div className="text-[12.5px] text-muted tabular-nums">
          {b.pct}٪ من الطلاب سُبروا • المتوسط {b.avg} للطالب
        </div>
      </AppCard>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {b.circles.map((c) => (
          <RateRow key={c.label} label={c.label} rate={c.pct} extra={`${c.done}/${c.students} • ${c.count} سبر`} />
        ))}
      </div>
      {b.monthly.length > 0 && (
        <p className="text-xs text-muted mt-2">
          حسب الشهر: {b.monthly.map((m) => `${m.label} (${m.count})`).join('، ')}
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Filters */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(!stats || !stats.limitedToCircles || stats.circles.length > 1) && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">النطاق</label>
              <select value={scope} onChange={(e) => setScope(e.target.value)} className={inputClass}>
                <option value="all">كل الحلقات</option>
                {(stats?.circles ?? []).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {who !== 'staff' && (
            <div>
              <label className="block text-xs font-medium text-muted mb-1">ترتيب الطلاب</label>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className={inputClass}>
                {SORTS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Who toggle */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light">
          {([
            ['both', 'الكل'],
            ['students', 'الطلاب'],
            ['staff', 'الكادر'],
          ] as const).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setWho(k)}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                who === k ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        {/* Quick ranges + custom + age */}
        <div className="flex flex-wrap gap-1.5">
          {(stats?.quickRanges ?? []).map((r) => (
            <button
              key={r.label}
              type="button"
              onClick={() => {
                setFrom(r.from);
                setTo(r.to);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                r.on
                  ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                  : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
              }`}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setRangeModal({ from, to })}
            className="px-3 py-1.5 rounded-full text-xs font-medium border border-accent-light bg-white hover:bg-bg-alt text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <CalendarRange className="w-3.5 h-3.5 text-primary-dark" />
            <span>تخصيص</span>
          </button>
          {who !== 'staff' && (
            <button
              type="button"
              onClick={() => setAgeModal({ min: ageMin?.toString() ?? '', max: ageMax?.toString() ?? '' })}
              className="px-3 py-1.5 rounded-full text-xs font-medium border border-accent-light bg-white hover:bg-bg-alt text-ink inline-flex items-center gap-1 cursor-pointer"
            >
              <Cake className="w-3.5 h-3.5 text-primary-dark" />
              <span>{ageMin == null && ageMax == null ? 'العمر' : `العمر ${ageMin ?? '…'}–${ageMax ?? '…'}`}</span>
            </button>
          )}
          {allowExport && (
            <button
              type="button"
              disabled={exporting}
              onClick={async () => {
                if (!api || exporting) return;
                setExporting(true);
                try {
                  const name = await api.exportStatsPdf({ from, to, scope, who, sort, ageMin, ageMax });
                  toast(`تم تنزيل ${name}`);
                } catch (e) {
                  toast(errText(e));
                } finally {
                  setExporting(false);
                }
              }}
              className="px-3 py-1.5 rounded-full text-xs font-bold border border-primary/40 bg-accent-light/60 hover:bg-accent-light text-primary-deep inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Download className={`w-3.5 h-3.5 ${exporting ? 'animate-pulse' : ''}`} />
              <span>تقرير PDF</span>
            </button>
          )}
        </div>
      </div>

      <SlowServerBanner />

      {loading && !stats ? (
        <LoadingView />
      ) : error && !stats ? (
        <ErrorRetry message={error} onRetry={load} />
      ) : stats ? (
        <div className="space-y-1">
          {error && <p className="text-sm text-error">{error}</p>}
          <p className="text-xs text-muted tabular-nums">
            من {stats.start} إلى {stats.end} • {stats.daysSpan} يوماً
          </p>
          {stats.students && renderPopulation(stats.students, 'الطلاب', true)}
          {stats.sabr && renderSabr(stats.sabr)}
          {stats.staff && renderPopulation(stats.staff, 'الكادر (الأساتذة)', false)}
        </div>
      ) : null}

      {rangeModal && (
        <Modal
          title="تخصيص الفترة"
          onClose={() => setRangeModal(null)}
          footer={
            <>
              <button type="button" onClick={() => setRangeModal(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setFrom(rangeModal.from);
                  setTo(rangeModal.to);
                  setRangeModal(null);
                }}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer"
              >
                تطبيق
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-muted mb-1">من</label>
              <input
                type="date"
                min={stats?.firstRecord || undefined}
                max={rangeModal.to}
                value={rangeModal.from}
                onChange={(e) => setRangeModal((r) => (r ? { ...r, from: e.target.value } : r))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">إلى</label>
              <input
                type="date"
                min={rangeModal.from}
                max={isoDate(today())}
                value={rangeModal.to}
                onChange={(e) => setRangeModal((r) => (r ? { ...r, to: e.target.value } : r))}
                className={inputClass}
              />
            </div>
          </div>
        </Modal>
      )}

      {ageModal && (
        <Modal
          title="فلتر العمر (الطلاب)"
          onClose={() => setAgeModal(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setAgeMin(null);
                  setAgeMax(null);
                  setAgeModal(null);
                }}
                className="px-4 py-2 text-sm text-primary-dark hover:bg-bg-alt rounded-lg cursor-pointer"
              >
                مسح
              </button>
              <button type="button" onClick={() => setAgeModal(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const a = ageModal.min.trim() ? Number.parseInt(ageModal.min.trim(), 10) : null;
                  const b = ageModal.max.trim() ? Number.parseInt(ageModal.max.trim(), 10) : null;
                  setAgeMin(a != null && !Number.isNaN(a) ? a : null);
                  setAgeMax(b != null && !Number.isNaN(b) ? b : null);
                  setAgeModal(null);
                }}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer"
              >
                تطبيق
              </button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-muted mb-1">من</label>
              <input
                type="number"
                value={ageModal.min}
                onChange={(e) => setAgeModal((m) => (m ? { ...m, min: e.target.value } : m))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">إلى</label>
              <input
                type="number"
                value={ageModal.max}
                onChange={(e) => setAgeModal((m) => (m ? { ...m, max: e.target.value } : m))}
                className={inputClass}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
