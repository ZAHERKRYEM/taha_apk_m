import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Phone, UserCheck } from 'lucide-react';
import { useAuth } from '../core/auth';
import { addDays, errText, isoDate, prettyIso, today } from '../core/util';
import { ATT_STATUS_LABEL, AttStatus, STATUS_COLORS, statusFromValue } from '../models';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  inputClass,
} from '../components/ui';

type JsonMap = Record<string, unknown>;

interface TeacherProfileScreenProps {
  teacherId: number;
  teacherName: string;
  onBack: () => void;
}

const asInt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);

export const TeacherProfileScreen: React.FC<TeacherProfileScreenProps> = ({
  teacherId,
  teacherName,
  onBack,
}) => {
  const { api } = useAuth();
  const [from, setFrom] = useState(() => isoDate(addDays(today(), -29)));
  const [to, setTo] = useState(() => isoDate(today()));
  const [data, setData] = useState<JsonMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setLoading(true);
    setError(null);
    try {
      const body = await api.teacherProfile(teacherId, { from, to });
      setData(body);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, teacherId, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const teacher = (data?.teacher as JsonMap | undefined) ?? {};
  const att = (data?.attendance as JsonMap | undefined) ?? (data?.stats as JsonMap | undefined) ?? (data?.summary as JsonMap | undefined) ?? {};
  const phone = typeof teacher.phone === 'string' ? teacher.phone : '';
  const circles = Array.isArray(data?.circles) ? (data!.circles as unknown[]) : [];
  const courses = Array.isArray(data?.courses) ? (data!.courses as unknown[]) : [];
  const sources = Array.isArray(data?.sources ?? att.sources) ? ((data?.sources ?? att.sources) as JsonMap[]) : [];
  const recentRaw = (data?.recent ?? att.recent ?? data?.records ?? data?.history) as unknown;
  const recent = Array.isArray(recentRaw) ? (recentRaw as JsonMap[]) : [];

  const rate =
    typeof att.rate === 'number'
      ? att.rate
      : typeof att.rate_30 === 'number'
        ? att.rate_30
        : typeof data?.rate === 'number'
          ? data.rate
          : null;
  const present = asInt(att.present ?? data?.present);
  const late = asInt(att.late ?? data?.late);
  const excused = asInt(att.excused ?? data?.excused);
  const absent = asInt(att.absent ?? data?.absent);
  const total = asInt(att.total ?? data?.total) || present + late + excused + absent;

  const telHref = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '';

  return (
    <div className="min-h-full">
      <PageHeader title={String(teacher.name ?? teacherName)} onBack={onBack} />

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12 space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-muted mb-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>من</span>
            </label>
            <input
              type="date"
              max={to}
              value={from}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-muted mb-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>إلى</span>
            </label>
            <input
              type="date"
              min={from}
              max={isoDate(today())}
              value={to}
              onChange={(e) => e.target.value && setTo(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {loading && !data ? (
          <LoadingView />
        ) : error && !data ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : data ? (
          <>
            <AppCard className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-accent-light flex items-center justify-center text-primary-deep shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-bold text-primary-deep truncate">
                    {String(teacher.name ?? teacherName)}
                  </div>
                  {phone && (
                    <a
                      href={telHref}
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-xs text-primary-dark hover:underline mt-0.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{phone}</span>
                    </a>
                  )}
                </div>
                <div className="text-left shrink-0">
                  <div className="text-2xl font-bold text-primary-deep tabular-nums">
                    {rate == null ? '—' : `${rate}٪`}
                  </div>
                  <div className="text-[11px] text-muted">نسبة الحضور</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <CountChip label="حاضر" value={present} color={STATUS_COLORS[AttStatus.present].main} bg={STATUS_COLORS[AttStatus.present].bg} />
                <CountChip label="متأخر" value={late} color={STATUS_COLORS[AttStatus.late].main} bg={STATUS_COLORS[AttStatus.late].bg} />
                <CountChip label="إذن" value={excused} color={STATUS_COLORS[AttStatus.excused].main} bg={STATUS_COLORS[AttStatus.excused].bg} />
                <CountChip label="غائب" value={absent} color={STATUS_COLORS[AttStatus.absent].main} bg={STATUS_COLORS[AttStatus.absent].bg} />
                <CountChip label="الإجمالي" value={total} color="var(--color-muted)" bg="var(--color-bg-alt)" />
              </div>

              {(circles.length > 0 || courses.length > 0) && (
                <div className="pt-2 border-t border-accent-light/60 space-y-1 text-xs text-muted">
                  {circles.length > 0 && (
                    <div>
                      الحلقات: {circles.map((c) => (typeof c === 'string' ? c : String((c as JsonMap).name ?? ''))).filter(Boolean).join('، ')}
                    </div>
                  )}
                  {courses.length > 0 && (
                    <div>
                      الدورات: {courses.map((c) => (typeof c === 'string' ? c : String((c as JsonMap).name ?? ''))).filter(Boolean).join('، ')}
                    </div>
                  )}
                </div>
              )}
            </AppCard>

            {sources.length > 0 && (
              <>
                <SectionTitle text="التفصيل حسب المصدر" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sources.map((s, idx) => (
                    <AppCard key={idx} className="py-2.5 px-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink truncate">
                          {String(s.label ?? s.name ?? s.source ?? '—')}
                        </span>
                        <span className="text-sm font-bold text-primary-deep tabular-nums">
                          {typeof s.rate === 'number' ? `${s.rate}٪` : '—'}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-muted mt-0.5 tabular-nums">
                        {asInt(s.total)} تسجيل • حاضر {asInt(s.present)} • غائب {asInt(s.absent)}
                      </div>
                    </AppCard>
                  ))}
                </div>
              </>
            )}

            <SectionTitle text={`السجل (${recent.length})`} />
            {recent.length === 0 ? (
              <EmptyState message="لا توجد سجلات حضور في هذه الفترة." />
            ) : (
              <AppCard className="p-0 divide-y divide-accent-light/60 overflow-hidden">
                {recent.map((r, i) => {
                  const st = statusFromValue(typeof r.status === 'string' ? r.status : null);
                  const d = typeof r.date === 'string' ? prettyIso(r.date) : '—';
                  const src = typeof r.source === 'string' ? r.source : typeof r.source_label === 'string' ? r.source_label : typeof r.circle === 'string' ? r.circle : '';
                  const c = st ? STATUS_COLORS[st] : null;
                  return (
                    <div key={`${String(r.date ?? i)}-${i}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">{d}</div>
                        {src && <div className="text-xs text-muted truncate">{src}</div>}
                      </div>
                      {st && c ? (
                        <span
                          className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0"
                          style={{ backgroundColor: c.bg, color: c.main }}
                        >
                          {ATT_STATUS_LABEL[st]}
                        </span>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </div>
                  );
                })}
              </AppCard>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
