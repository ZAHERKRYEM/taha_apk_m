import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Users,
} from 'lucide-react';
import { CircleSummary, isTeacherRole } from '../core/appModels';
import { useAuth } from '../core/auth';
import { PendingQueue } from '../core/pendingQueue';
import { subscribeSyncCompleted } from '../core/sync';
import { addDays, errText, isoDate, openDatePicker, parseIsoDate, prettyDate, sameDay, today } from '../core/util';
import { AttStatus, STATUS_COLORS, StudentsSheet, countSheetStatus } from '../models';
import { AppCard, EmptyState, ErrorRetry, LoadingView, SlowServerBanner } from '../components/ui';

interface DailyScreenProps {
  onOpenCircle: (circle: CircleSummary, allCircles: CircleSummary[], initialDate?: string) => void;
}

export const DailyScreen: React.FC<DailyScreenProps> = ({ onOpenCircle }) => {
  const { api, user } = useAuth();
  const teacherScoped = isTeacherRole(user);

  const [date, setDate] = useState<Date>(() => today());
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [days, setDays] = useState<Record<number, StudentsSheet>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);
  const hasDataRef = useRef(false);

  const todayIso = isoDate(today());
  const dateIso = isoDate(date);
  const isToday = sameDay(date, today());

  const load = useCallback(
    async (isRefresh = false) => {
      if (!api) return;
      const gen = ++genRef.current;
      const getOpts = isRefresh ? { forceRefresh: true } : undefined;
      if (isRefresh) setRefreshing(true);
      else if (!hasDataRef.current) setLoading(true);
      setError(null);
      try {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          void PendingQueue.flush(api);
        }
        const list = await api.circles(getOpts);
        if (gen !== genRef.current) return;
        hasDataRef.current = list.length > 0;
        setCircles(list);
        setLoading(false);

        const nextDays: Record<number, StudentsSheet> = {};
        await Promise.all(
          list.map(async (c) => {
            try {
              const raw = await api.circleDay(c.id, dateIso, getOpts);
              nextDays[c.id] = PendingQueue.applyToSheet(raw, c.id, dateIso);
            } catch {
              // ignore individual sheet error gracefully
            }
          }),
        );
        if (gen === genRef.current) setDays(nextDays);
      } catch (e) {
        if (gen === genRef.current) {
          setLoading(false);
          if (!hasDataRef.current) setError(errText(e));
        }
      } finally {
        if (gen === genRef.current) setRefreshing(false);
      }
    },
    [api, dateIso],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(
    () =>
      subscribeSyncCompleted(() => {
        void load(false);
      }),
    [load],
  );

  const shift = (daysDelta: number) => {
    const next = addDays(date, daysDelta);
    if (isoDate(next) > todayIso) return;
    setDate(next);
  };

  const totals = useMemo(() => {
    let students = 0;
    let recorded = 0;
    let absent = 0;
    for (const c of circles) {
      const sh = days[c.id];
      if (!sh) {
        students += c.studentCount;
        continue;
      }
      students += sh.students.length;
      const p = countSheetStatus(sh, AttStatus.present);
      const l = countSheetStatus(sh, AttStatus.late);
      const e = countSheetStatus(sh, AttStatus.excused);
      const a = countSheetStatus(sh, AttStatus.absent);
      recorded += p + l + e + a;
      absent += a;
    }
    return { students, recorded, absent };
  }, [circles, days]);

  return (
    <div className="max-w-4xl mx-auto px-4 pt-3 pb-10 space-y-3">
      {/* Date bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="اليوم السابق"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer shrink-0"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        <div className="relative flex-1 text-center">
          <button
            type="button"
            onClick={() => openDatePicker(dateInputRef.current)}
            className="inline-flex items-center gap-2 text-base font-bold text-primary-deep hover:bg-bg-alt px-4 py-2 rounded-xl transition-colors cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-primary-dark" />
            <span>{prettyDate(date)}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            max={todayIso}
            value={dateIso}
            onChange={(e) => {
              if (e.target.value) setDate(parseIsoDate(e.target.value));
            }}
            className="sr-only"
            tabIndex={-1}
          />
        </div>

        <button
          type="button"
          onClick={() => shift(1)}
          disabled={isToday}
          aria-label="اليوم التالي"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => load(true)}
          disabled={refreshing}
          aria-label="تحديث"
          className="w-10 h-10 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-dark hover:bg-bg-alt transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4.5 h-4.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!isToday && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setDate(today())}
            className="px-3 py-1 rounded-full border border-primary/40 bg-bg-alt text-primary-deep text-xs font-bold cursor-pointer"
          >
            العودة إلى اليوم
          </button>
        </div>
      )}

      <SlowServerBanner />

      {/* Summary strip */}
      {!loading && circles.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          <AppCard className="py-2.5 px-3 text-center">
            <div className="text-[20px] font-bold text-primary-deep tabular-nums">
              {totals.recorded}/{totals.students}
            </div>
            <div className="text-[11px] text-muted">سُجّلت حالتهم</div>
          </AppCard>
          <AppCard className="py-2.5 px-3 text-center">
            <div className="text-[20px] font-bold text-ink tabular-nums">{circles.length}</div>
            <div className="text-[11px] text-muted">{teacherScoped ? 'حلقتي' : 'الحلقات'}</div>
          </AppCard>
          <AppCard className="py-2.5 px-3 text-center">
            <div className="text-[20px] font-bold tabular-nums" style={{ color: STATUS_COLORS[AttStatus.absent].main }}>
              {totals.absent}
            </div>
            <div className="text-[11px] text-muted">غائبون</div>
          </AppCard>
        </div>
      )}

      {loading ? (
        <LoadingView />
      ) : error && circles.length === 0 ? (
        <ErrorRetry message={error} onRetry={() => load(false)} />
      ) : circles.length === 0 ? (
        <EmptyState message="لا توجد حلقات متاحة لحسابك." icon={<Users className="w-11 h-11" />} />
      ) : (
        <div className="space-y-2.5">
          {circles.map((c) => {
            const sh = days[c.id];
            const total = sh ? sh.students.length : c.studentCount;
            const present = sh ? countSheetStatus(sh, AttStatus.present) : 0;
            const late = sh ? countSheetStatus(sh, AttStatus.late) : 0;
            const excused = sh ? countSheetStatus(sh, AttStatus.excused) : 0;
            const absent = sh ? countSheetStatus(sh, AttStatus.absent) : 0;
            const recorded = present + late + excused + absent;
            const done = total > 0 && recorded === total && (!sh?.teacher || sh.teacher.status != null);
            const pct = total > 0 ? Math.round((recorded / total) * 100) : 0;

            return (
              <AppCard
                key={c.id}
                onClick={() => onOpenCircle(c, circles, dateIso)}
                className="p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[16px] font-bold text-primary-deep truncate">{c.name}</div>
                    <div className="text-xs text-muted mt-0.5 truncate">
                      {c.teacher ? `الأستاذ: ${c.teacher.name}` : 'بلا أستاذ'}
                      {c.substitute ? ` • بديل مؤقت: ${c.substitute.name}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {done ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-bg text-success text-[11.5px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مكتمل</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-bg text-warning text-[11.5px] font-bold tabular-nums">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {recorded}/{total}
                        </span>
                      </span>
                    )}
                    <ChevronLeft className="w-4.5 h-4.5 text-muted" />
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-bg-alt overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: done ? 'var(--color-success)' : 'var(--color-primary)',
                    }}
                  />
                </div>

                {sh && (
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums">
                    <span className="text-success font-bold">حاضر {present}</span>
                    <span className="text-late font-bold">متأخر {late}</span>
                    <span className="text-warning font-bold">إذن {excused}</span>
                    <span className="text-error font-bold">غائب {absent}</span>
                    {sh.teacher && (
                      <span className="mr-auto text-muted">
                        الأستاذ: {sh.teacher.status ? 'مسجّل' : 'غير مسجّل'}
                      </span>
                    )}
                  </div>
                )}
              </AppCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
