import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, CloudUpload, Download, Hourglass, PenLine, RefreshCw, Users } from 'lucide-react';
import { AbsenteesDay, CircleSummary, circleTeacherName } from '../core/appModels';
import { useAuth } from '../core/auth';
import { PendingQueue } from '../core/pendingQueue';
import { errText, isoDate, prettyDate, today } from '../core/util';
import { AttStatus, STATUS_COLORS, StudentsSheet } from '../models';
import { useFeedback } from '../components/Feedback';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  SectionTitle,
  SlowServerBanner,
} from '../components/ui';

interface HomeScreenProps {
  onOpenCircle: (circle: CircleSummary) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenCircle }) => {
  const { api, user, can } = useAuth();
  const { toast } = useFeedback();
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [days, setDays] = useState<Record<number, StudentsSheet>>({});
  const [abs, setAbs] = useState<AbsenteesDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(PendingQueue.getCount());
  const genRef = useRef(0);
  const hasCirclesRef = useRef(false);

  const todayIso = isoDate(today());

  useEffect(() => PendingQueue.subscribe(setPendingCount), []);

  const load = useCallback(async (isRefresh = false) => {
    if (!api) return;
    const gen = ++genRef.current;
    setError(null);
    if (isRefresh) setRefreshing(true);
    else if (!hasCirclesRef.current) setLoading(true);
    try {
      await PendingQueue.flush(api);
      const list = await api.circles();
      if (gen !== genRef.current) return;
      hasCirclesRef.current = list.length > 0;
      setCircles(list);
      setLoading(false);

      if (can('absentees.read')) {
        api
          .absentees(todayIso)
          .then((a) => {
            if (gen === genRef.current) setAbs(a);
          })
          .catch(() => {});
      }

      await Promise.all(
        list.map(async (c) => {
          try {
            const sheet = await api.circleDay(c.id, todayIso);
            if (gen === genRef.current) {
              setDays((prev) => ({ ...prev, [c.id]: sheet }));
            }
          } catch {
            // keep individual circle card in loading/error gracefully
          }
        }),
      );
    } catch (e) {
      if (gen !== genRef.current) return;
      setLoading(false);
      setError(errText(e));
    } finally {
      if (gen === genRef.current) setRefreshing(false);
    }
  }, [api, can, todayIso]);

  useEffect(() => {
    load(false);
  }, [load]);

  const isComplete = (s: StudentsSheet) =>
    s.students.length > 0 &&
    s.students.every((x) => x.status != null) &&
    (s.teacher == null || s.teacher.status != null);

  const doneCount = circles.filter((c) => days[c.id] && isComplete(days[c.id])).length;

  return (
    <div className="max-w-5xl mx-auto px-4 pt-4 pb-8">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h1 className="text-xl font-bold text-primary-deep">أهلاً {user?.name ?? ''}</h1>
          <p className="text-sm text-muted">{prettyDate(today())}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {can('circles.read') && (
            <button
              type="button"
              onClick={async () => {
                if (!api || exporting) return;
                setExporting(true);
                try {
                  const name = await api.exportAttendanceCsv({ date: todayIso });
                  toast(`تم تنزيل ${name}`);
                } catch (e) {
                  toast(errText(e));
                } finally {
                  setExporting(false);
                }
              }}
              disabled={exporting}
              title="تصدير حضور اليوم CSV"
              aria-label="تصدير حضور اليوم CSV"
              className="w-10 h-10 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-dark hover:bg-bg-alt transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className={`w-4.5 h-4.5 ${exporting ? 'animate-pulse' : ''}`} />
            </button>
          )}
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
      </div>

      <SlowServerBanner />

      {pendingCount > 0 && (
        <AppCard className="mb-3 bg-warning-bg border-warning">
          <div className="flex items-center gap-2.5">
            <CloudUpload className="w-5 h-5 text-warning shrink-0" />
            <span className="flex-1 text-[13px] text-ink">
              {pendingCount} عملية حضور معلّقة بانتظار الاتصال
            </span>
            <button
              type="button"
              onClick={() => load(true)}
              className="text-sm font-bold text-primary-dark hover:underline px-2 py-1 cursor-pointer shrink-0"
            >
              إرسال الآن
            </button>
          </div>
        </AppCard>
      )}

      {abs && (
        <div className="flex flex-wrap gap-2 mb-1">
          <CountChip label="غائب" value={abs.totalAbsent} color={STATUS_COLORS[AttStatus.absent].main} bg={STATUS_COLORS[AttStatus.absent].bg} />
          <CountChip label="متأخر" value={abs.totalLate} color={STATUS_COLORS[AttStatus.late].main} bg={STATUS_COLORS[AttStatus.late].bg} />
          <CountChip label="إذن" value={abs.totalExcused} color={STATUS_COLORS[AttStatus.excused].main} bg={STATUS_COLORS[AttStatus.excused].bg} />
        </div>
      )}

      <SectionTitle
        text="حلقات اليوم"
        trailing={
          circles.length > 0 ? (
            <span className="text-[12.5px] text-muted tabular-nums">
              اكتمل {doneCount} من {circles.length}
            </span>
          ) : undefined
        }
      />

      {loading ? (
        <LoadingView />
      ) : error ? (
        <ErrorRetry message={error} onRetry={() => load(false)} />
      ) : circles.length === 0 ? (
        <EmptyState message="لا توجد حلقات بعد." icon={<Users className="w-11 h-11" />} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {circles.map((c) => {
            const s = days[c.id];
            const complete = s ? isComplete(s) : false;
            const recorded = s ? s.students.filter((x) => x.status != null).length : null;
            const total = s ? s.students.length : c.studentCount;
            const mainColor = !s ? '#9C8A71' : complete ? '#5A9367' : '#B5544B';
            const bgColor = !s ? '#FFFFFF' : complete ? '#E7F0E9' : '#F6E7E5';
            const tName = circleTeacherName(c);

            return (
              <AppCard
                key={c.id}
                onClick={() => onOpenCircle(c)}
                style={{
                  backgroundColor: bgColor,
                  borderColor: `${mainColor}59`,
                }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-10.5 h-10.5 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${mainColor}24`, color: mainColor }}
                  >
                    {!s ? (
                      <Hourglass className="w-5 h-5" />
                    ) : complete ? (
                      <Check className="w-5 h-5" />
                    ) : (
                      <PenLine className="w-5 h-5" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-base font-bold text-ink truncate">{c.name}</div>
                    {tName && <div className="text-[12.5px] text-muted truncate">{tName}</div>}
                  </div>
                  <div className="text-left shrink-0">
                    <div dir="ltr" className="text-sm font-bold tabular-nums" style={{ color: mainColor }}>
                      {!s ? '…' : `${recorded} / ${total}`}
                    </div>
                    <div className="text-[11.5px]" style={{ color: mainColor }}>
                      {!s ? 'جارٍ التحميل' : complete ? 'اكتمل' : 'ناقص'}
                    </div>
                  </div>
                  <ChevronLeft className="w-5 h-5 text-muted shrink-0" />
                </div>
              </AppCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
