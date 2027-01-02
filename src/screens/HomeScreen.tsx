import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarX,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Clock,
  CloudUpload,
  Download,
  Hourglass,
  RefreshCw,
  StickyNote,
  UserX,
  Users,
} from 'lucide-react';
import { CircleSummary, StudentNoteItem, canExportFiles, isTeacherRole, roleScopedLabels } from '../core/appModels';
import { useAuth } from '../core/auth';
import { computeDashboardMetrics, getFirstActionableCircle, statusBreakdownEntries } from '../core/dashboard';
import { PendingQueue } from '../core/pendingQueue';
import { GeneralStats } from '../core/statsModels';
import { subscribeSyncCompleted } from '../core/sync';
import { addDays, errText, isoDate, openDatePicker, parseIsoDate, prettyDate, sameDay, today } from '../core/util';
import { StudentsSheet } from '../models';
import { useFeedback } from '../components/Feedback';
import { StudentNotesList } from '../components/StudentNotesList';
import { AppCard, EmptyState, ErrorRetry, LoadingView, SlowServerBanner } from '../components/ui';

type NavTab = 'home' | 'daily' | 'students' | 'absentees' | 'stats' | 'more';

interface HomeScreenProps {
  onOpenCircle: (circle: CircleSummary, allCircles: CircleSummary[], initialDate?: string) => void;
  onNavigateTab?: (tab: NavTab) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenCircle, onNavigateTab }) => {
  const { api, user, can } = useAuth();
  const { toast } = useFeedback();
  const labels = roleScopedLabels(user);
  const teacherScoped = isTeacherRole(user);
  const allowExport = canExportFiles(user);

  const [selectedDate, setSelectedDate] = useState<Date>(() => today());
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [days, setDays] = useState<Record<number, StudentsSheet>>({});
  const [waitingCount, setWaitingCount] = useState<number | null>(null);
  const [general, setGeneral] = useState<GeneralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(PendingQueue.getCount());
  const [showIncomplete, setShowIncomplete] = useState(true);
  const [showAllCircles, setShowAllCircles] = useState(true);
  const [internalNotes, setInternalNotes] = useState<StudentNoteItem[]>([]);
  const [notesPage, setNotesPage] = useState(1);
  const [notesPages, setNotesPages] = useState(1);
  const [notesTotal, setNotesTotal] = useState(0);
  const [notesLoadingMore, setNotesLoadingMore] = useState(false);

  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);
  const hasCirclesRef = useRef(false);

  const todayDate = today();
  const todayIso = isoDate(todayDate);
  const selectedIso = isoDate(selectedDate);
  const isToday = sameDay(selectedDate, todayDate);

  useEffect(() => PendingQueue.subscribe(setPendingCount), []);

  const handleLoadMoreNotes = async () => {
    if (!api || notesLoadingMore || notesPage >= notesPages) return;
    setNotesLoadingMore(true);
    try {
      const res = await api.studentNotes({ page: notesPage + 1 });
      setInternalNotes((prev) => [...prev, ...res.notes]);
      setNotesPage(res.page);
      setNotesPages(res.pages);
      setNotesTotal(res.total);
    } catch (e) {
      toast(errText(e));
    } finally {
      setNotesLoadingMore(false);
    }
  };

  const handleUpdateHomeNote = async (noteId: number, text: string) => {
    if (!api) return;
    const updated = await api.updateStudentNote(noteId, text);
    setInternalNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
  };

  const handleDeleteHomeNote = async (noteId: number) => {
    if (!api) return;
    await api.deleteStudentNote(noteId);
    setInternalNotes((prev) => prev.filter((n) => n.id !== noteId));
    setNotesTotal((t) => Math.max(0, t - 1));
  };

  const load = useCallback(
    async (isRefresh = false) => {
      if (!api) return;
      const gen = ++genRef.current;
      const getOpts = isRefresh ? { forceRefresh: true } : undefined;
      setError(null);
      if (isRefresh) setRefreshing(true);
      else if (!hasCirclesRef.current) setLoading(true);
      try {
        // Non-blocking upload of pending offline changes when online
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          void PendingQueue.flush(api);
        }
        const list = await api.circles(getOpts);
        if (gen !== genRef.current) return;
        hasCirclesRef.current = list.length > 0;
        setCircles(list);
        setLoading(false);

        // Load each circle sheet for selectedDate in parallel (cache-first => instant)
        await Promise.all(
          list.map(async (c) => {
            try {
              const raw = await api.circleDay(c.id, selectedIso, getOpts);
              const sheet = PendingQueue.applyToSheet(raw, c.id, selectedIso);
              if (gen === genRef.current) {
                setDays((prev) => ({ ...prev, [c.id]: sheet }));
              }
            } catch {
              // keep previous/loading row gracefully
            }
          }),
        );

        // Optional waiting/withdrawn students count
        if (can('students.read')) {
          api
            .withdrawnStudents(getOpts)
            .then((rows) => {
              if (gen === genRef.current) setWaitingCount(rows.length);
            })
            .catch(() => {});
        }

        // Optional 30-day general statistics summary
        if (can('stats.read')) {
          const fromIso = isoDate(addDays(selectedDate, -29));
          api
            .generalStats({ from: fromIso, to: selectedIso, scope: 'all', who: 'both', sort: 'absence' }, getOpts)
            .then((gs) => {
              if (gen === genRef.current) setGeneral(gs);
            })
            .catch(() => {});
        }

        // Load internal teacher-admin notes (newest first, up to 25 per page)
        api
          .studentNotes({ page: 1 }, getOpts)
          .then((res) => {
            if (gen !== genRef.current) return;
            setInternalNotes(res.notes);
            setNotesPage(res.page);
            setNotesPages(res.pages);
            setNotesTotal(res.total);
          })
          .catch(() => {});
      } catch (e) {
        if (gen !== genRef.current) return;
        setLoading(false);
        if (!hasCirclesRef.current) setError(errText(e));
        else toast(errText(e));
      } finally {
        if (gen === genRef.current) setRefreshing(false);
      }
    },
    [api, can, selectedDate, selectedIso, toast],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  // Smoothly refresh dashboard when periodic background sync saves fresh data
  useEffect(
    () =>
      subscribeSyncCompleted(() => {
        void load(false);
      }),
    [load],
  );

  const metrics = useMemo(() => computeDashboardMetrics(circles, days), [circles, days]);
  const breakdown = useMemo(() => statusBreakdownEntries(metrics.counts), [metrics.counts]);
  const firstActionable = getFirstActionableCircle(metrics);

  const openCircleForDate = (circle: CircleSummary) => {
    onOpenCircle(circle, circles, selectedIso);
  };

  const completionPct =
    metrics.totalStudents > 0 ? Math.round((metrics.totalRecorded / metrics.totalStudents) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-10">
      {/* Header matching base site dashboard */}
      <header className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-primary-dark">مسجد طه · لوحة المتابعة</div>
          <h1 className="text-[24px] sm:text-[28px] font-bold text-primary-deep leading-tight mt-0.5">
            {teacherScoped ? 'نظرة على حلقتي' : 'نظرة على الحلقات'}
          </h1>
          <p className="text-[13px] text-muted mt-0.5">
            ملخص واضح لما سُجّل وما يحتاج إلى مراجعة — {prettyDate(selectedDate)}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => openDatePicker(dateInputRef.current)}
            className="min-h-[40px] px-3 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-primary-dark" />
            <span dir="ltr" className="tabular-nums">{selectedIso}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            max={todayIso}
            value={selectedIso}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(parseIsoDate(e.target.value));
            }}
            className="sr-only"
            tabIndex={-1}
          />
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(today())}
              className="min-h-[40px] px-3 rounded-xl border border-primary/40 bg-bg-alt text-primary-deep text-[12.5px] font-bold hover:brightness-95 transition-all cursor-pointer"
            >
              اليوم
            </button>
          )}
          {can('circles.read') && allowExport && (
            <button
              type="button"
              onClick={async () => {
                if (!api || exporting) return;
                setExporting(true);
                try {
                  const name = await api.exportAttendanceCsv({ date: selectedIso });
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
      </header>

      <SlowServerBanner />

      {pendingCount > 0 && (
        <AppCard className="mb-4 bg-warning-bg border-warning">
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

      {internalNotes.length > 0 && (
        <AppCard className="mb-4 border-warning/50 bg-warning-bg/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-warning-bg text-warning flex items-center justify-center shrink-0">
                <StickyNote className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-primary-deep truncate">
                  ملاحظات داخلية على الطلاب ({notesTotal})
                </h2>
                <p className="text-[11px] text-muted">خاصة بين الأستاذ والإدارة — لا تظهر في التقارير</p>
              </div>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <StudentNotesList
              notes={internalNotes}
              showStudentName
              compact
              hasMore={notesPage < notesPages}
              loadingMore={notesLoadingMore}
              onLoadMore={handleLoadMoreNotes}
              onUpdate={handleUpdateHomeNote}
              onDelete={handleDeleteHomeNote}
            />
          </div>
        </AppCard>
      )}

      {loading ? (
        <LoadingView />
      ) : error ? (
        <ErrorRetry message={error} onRetry={() => load(false)} />
      ) : (
        <>
          {/* Section 1: KPI Cards (الأرقام في لمحة) */}
          <section className="mb-5" aria-labelledby="dash-overview-title">
            <div className="flex items-end justify-between gap-2 mb-2.5">
              <div>
                <div className="text-[11.5px] font-bold text-primary-dark">نظرة سريعة</div>
                <h2 id="dash-overview-title" className="text-[18px] font-bold text-ink">
                  الأرقام في لمحة
                </h2>
              </div>
              <span dir="ltr" className="text-xs text-muted tabular-nums">
                {selectedIso}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <AppCard
                className="p-3.5 sm:p-4 flex flex-col items-start text-right gap-1"
                onClick={onNavigateTab && can('students.read') ? () => onNavigateTab('students') : undefined}
              >
                <span className="w-9 h-9 rounded-xl bg-bg-alt text-primary-dark flex items-center justify-center mb-1">
                  <Users className="w-4.5 h-4.5" />
                </span>
                <span className="text-[12px] font-bold text-muted">طلاب منتظمون حالياً</span>
                <strong className="text-[26px] sm:text-[28px] font-bold text-ink leading-tight tabular-nums">
                  {metrics.totalStudents}
                </strong>
                <span className="text-[11.5px] text-muted tabular-nums">ضمن {circles.length} حلقة</span>
              </AppCard>

              <AppCard className="p-3.5 sm:p-4 flex flex-col items-start text-right gap-1">
                <span className="w-9 h-9 rounded-xl bg-success-bg text-success flex items-center justify-center mb-1">
                  <CheckCircle2 className="w-4.5 h-4.5" />
                </span>
                <span className="text-[12px] font-bold text-muted">سُجّلت حالتهم</span>
                <strong dir="ltr" className="text-[26px] sm:text-[28px] font-bold text-ink leading-tight tabular-nums">
                  {metrics.totalRecorded}{' '}
                  <small className="text-[14px] font-medium text-muted">/ {metrics.totalStudents}</small>
                </strong>
                <div className="w-full h-1.5 rounded-full bg-bg-alt overflow-hidden mt-0.5">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${completionPct}%`, backgroundColor: 'var(--color-success)' }}
                  />
                </div>
              </AppCard>

              <AppCard className="p-3.5 sm:p-4 flex flex-col items-start text-right gap-1">
                <span className="w-9 h-9 rounded-xl bg-warning-bg text-warning flex items-center justify-center mb-1">
                  <Clock className="w-4.5 h-4.5" />
                </span>
                <span className="text-[12px] font-bold text-muted">لم تُسجّل حالتهم</span>
                <strong className="text-[26px] sm:text-[28px] font-bold text-ink leading-tight tabular-nums">
                  {metrics.counts.unrecorded}
                </strong>
                <span className="text-[11.5px] text-muted">ليسوا غائبين تلقائياً</span>
              </AppCard>

              <AppCard
                className="p-3.5 sm:p-4 flex flex-col items-start text-right gap-1"
                onClick={onNavigateTab && can('absentees.read') ? () => onNavigateTab('absentees') : undefined}
              >
                <span className="w-9 h-9 rounded-xl bg-error-bg text-error flex items-center justify-center mb-1">
                  <UserX className="w-4.5 h-4.5" />
                </span>
                <span className="text-[12px] font-bold text-muted">غائبون بلا إذن</span>
                <strong className="text-[26px] sm:text-[28px] font-bold text-ink leading-tight tabular-nums">
                  {metrics.counts.absent}
                </strong>
                <span className="text-[11.5px] text-primary-dark font-medium inline-flex items-center gap-1">
                  <span>عرض الغياب</span>
                  <ArrowLeft className="w-3 h-3 shrink-0" />
                </span>
              </AppCard>
            </div>
          </section>

          {/* Section 2: Main 2-column Dashboard Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(290px,1fr)] gap-4 items-start">
            {/* Main column: Follow-ups & Circles */}
            <section className="space-y-3" aria-labelledby="dash-attention-title">
              <div>
                <div className="text-[11.5px] font-bold text-primary-dark">للمتابعة</div>
                <h2 id="dash-attention-title" className="text-[18px] font-bold text-ink">
                  يحتاج إلى انتباهك
                </h2>
                <p className="text-[12.5px] text-muted mt-0.5">
                  مؤشرات مباشرة من البيانات المسجّلة لهذا التاريخ.
                </p>
              </div>

              {/* Incomplete circles accordion */}
              <AppCard className="p-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowIncomplete((v) => !v)}
                  className="w-full p-3.5 flex items-center gap-3 text-right hover:bg-bg-alt/40 transition-colors cursor-pointer"
                >
                  <span className="w-9.5 h-9.5 rounded-xl bg-warning-bg text-warning flex items-center justify-center shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14.5px] font-bold text-ink">حلقات لم يكتمل تسجيلها</span>
                    <span className="block text-[11.5px] text-muted">سجلات الطلاب أو الأستاذ المسؤول</span>
                  </span>
                  <span dir="ltr" className="text-[20px] font-bold text-ink tabular-nums whitespace-nowrap shrink-0">
                    {metrics.incompleteCircles.length}{' '}
                    <small className="text-[12px] font-medium text-muted">/ {metrics.eligibleCircles}</small>
                  </span>
                  <ChevronDown
                    className={`w-4.5 h-4.5 text-primary-dark transition-transform shrink-0 ${showIncomplete ? 'rotate-180' : ''}`}
                  />
                </button>
                {showIncomplete && (
                  <div className="border-t border-accent-light px-3.5 divide-y divide-bg-alt">
                    {metrics.incompleteCircles.length === 0 ? (
                      <p className="py-3 text-[12.5px] text-muted">
                        لا توجد حلقات بتسجيل غير مكتمل لهذا التاريخ.
                      </p>
                    ) : (
                      metrics.incompleteCircles.map((r) => (
                        <button
                          key={r.circle.id}
                          type="button"
                          onClick={() => openCircleForDate(r.circle)}
                          className="w-full py-2.5 flex items-center justify-between gap-2 text-right hover:text-primary-deep cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="block text-[13.5px] font-bold text-ink truncate">
                              {r.circle.name}
                            </span>
                            <span className="block text-[11.5px] text-muted tabular-nums">
                              {r.recorded} من {r.students} طالب
                              {r.teacherMissing ? ' · سجل الأستاذ غير موجود' : ''}
                            </span>
                          </span>
                          <ChevronLeft className="w-4.5 h-4.5 text-primary-dark shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                )}
              </AppCard>

              {/* Waiting / withdrawn students link */}
              {waitingCount !== null && (
                <AppCard
                  className="p-3.5"
                  onClick={onNavigateTab && can('students.read') ? () => onNavigateTab('students') : undefined}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-9.5 h-9.5 rounded-xl bg-bg-alt text-primary-dark flex items-center justify-center shrink-0">
                      <Hourglass className="w-5 h-5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[14.5px] font-bold text-ink">قائمة الانتظار / المنسحبون</div>
                      <div className="text-[11.5px] text-muted">طلاب خارج الحلقات الحالية</div>
                    </div>
                    <strong className="text-[20px] font-bold text-ink tabular-nums shrink-0">{waitingCount}</strong>
                    <ChevronLeft className="w-4.5 h-4.5 text-primary-dark shrink-0" />
                  </div>
                </AppCard>
              )}

              {/* All circles status list */}
              <AppCard className="p-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAllCircles((v) => !v)}
                  className="w-full p-3.5 flex items-center justify-between gap-2 text-right hover:bg-bg-alt/40 transition-colors cursor-pointer"
                >
                  <span className="text-[14.5px] font-bold text-ink">عرض حالة جميع الحلقات</span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-muted font-medium tabular-nums">
                    <span>
                      مكتمل {metrics.completedCount} من {circles.length}
                    </span>
                    <ChevronDown
                      className={`w-4.5 h-4.5 text-primary-dark transition-transform ${showAllCircles ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>
                {showAllCircles && (
                  <div className="border-t border-accent-light px-3.5 divide-y divide-bg-alt">
                    {metrics.circleRows.length === 0 ? (
                      <div className="py-4">
                        <EmptyState message="لا توجد حلقات متاحة لحسابك." icon={<Users className="w-10 h-10" />} />
                      </div>
                    ) : (
                      metrics.circleRows.map((r) => {
                        const badge =
                          r.state === 'ok'
                            ? { text: 'مكتمل', cls: 'bg-success-bg text-success' }
                            : r.state === 'review'
                              ? { text: 'للمراجعة', cls: 'bg-warning-bg text-warning' }
                              : r.state === 'empty'
                                ? { text: 'بلا طلاب', cls: 'bg-bg-alt text-muted' }
                                : { text: 'جارٍ التحميل', cls: 'bg-bg-alt text-muted' };

                        return (
                          <button
                            key={r.circle.id}
                            type="button"
                            onClick={() => openCircleForDate(r.circle)}
                            className="w-full py-2.5 flex items-center justify-between gap-3 text-right hover:bg-bg-alt/30 rounded-lg px-1 -mx-1 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] font-bold text-ink truncate">{r.circle.name}</div>
                              <div className="text-[11.5px] text-muted tabular-nums">
                                {r.state === 'empty'
                                  ? 'لا يوجد طلاب منتظمون'
                                  : r.state === 'loading'
                                    ? '…'
                                    : `${r.recorded} / ${r.students} طالب`}
                              </div>
                            </div>
                            <span className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 ${badge.cls}`}>
                              {badge.text}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </AppCard>
            </section>

            {/* Side column: Today's breakdown, General 30-day stats, Quick actions */}
            <aside className="space-y-3">
              {/* Breakdown panel */}
              <AppCard className="p-4">
                <div className="text-[11.5px] font-bold text-primary-dark">ملخص اليوم المختار</div>
                <h2 className="text-[17px] font-bold text-ink mb-3">حالة الطلاب</h2>
                <div className="space-y-2.5">
                  {breakdown.map((item) => (
                    <div key={item.key} className="flex items-center gap-2.5 text-[13.5px]">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="flex-1 text-ink">{item.label}</span>
                      <b className="text-ink font-bold tabular-nums">{item.value}</b>
                    </div>
                  ))}
                </div>
                {onNavigateTab && can('absentees.read') && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('absentees')}
                    className="mt-3.5 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-primary-dark hover:text-primary-deep cursor-pointer"
                  >
                    <span>تفاصيل الغياب والإذن</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
              </AppCard>

              {/* 30-day General Statistics summary panel */}
              {general && (
                <AppCard className="p-4">
                  <div className="text-[11.5px] font-bold text-primary-dark">آخر 30 يوماً</div>
                  <h2 className="text-[17px] font-bold text-ink mb-3">الإحصاءات العامة</h2>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-bg-alt p-2.5">
                      <div className="text-[18px] font-bold text-primary-deep tabular-nums">
                        {general.students?.rate != null ? `${general.students.rate}%` : '—'}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">حضور الطلاب</div>
                    </div>
                    <div className="rounded-xl bg-bg-alt p-2.5">
                      <div className="text-[18px] font-bold text-primary-deep tabular-nums">
                        {general.staff?.rate != null ? `${general.staff.rate}%` : '—'}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">حضور الأساتذة</div>
                    </div>
                    <div className="rounded-xl bg-bg-alt p-2.5">
                      <div className="text-[18px] font-bold text-primary-deep tabular-nums">
                        {general.sabr ? general.sabr.count : '—'}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">عمليات السبر</div>
                    </div>
                  </div>
                  {general.sabr && general.sabr.students > 0 && (
                    <p className="text-[11.5px] text-muted mt-2.5 tabular-nums">
                      تم سبر {general.sabr.done} من {general.sabr.students} طالب ({general.sabr.pct}%).
                    </p>
                  )}
                  {onNavigateTab && can('stats.read') && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('stats')}
                      className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-primary-dark hover:text-primary-deep cursor-pointer"
                    >
                      <span>فتح الإحصاءات الكاملة</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                </AppCard>
              )}

              {/* Quick actions */}
              <AppCard className="p-4">
                <div className="text-[11.5px] font-bold text-primary-dark">اختصارات</div>
                <h2 className="text-[17px] font-bold text-ink mb-3">إجراءات سريعة</h2>
                <div className="space-y-1.5">
                  {firstActionable && (
                    <button
                      type="button"
                      onClick={() => openCircleForDate(firstActionable)}
                      className="w-full px-3 py-2.5 rounded-xl bg-bg-alt hover:brightness-95 text-ink text-[13px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-primary-dark" />
                        <span>تسجيل الحضور ({firstActionable.name})</span>
                      </span>
                      <ChevronLeft className="w-4 h-4 text-primary-dark shrink-0" />
                    </button>
                  )}
                  {onNavigateTab && can('students.read') && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('students')}
                      className="w-full px-3 py-2.5 rounded-xl bg-bg-alt hover:brightness-95 text-ink text-[13px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Users className="w-4 h-4 text-primary-dark" />
                        <span>{teacherScoped ? 'دليل طلابي' : 'دليل الطلاب'}</span>
                      </span>
                      <ChevronLeft className="w-4 h-4 text-primary-dark shrink-0" />
                    </button>
                  )}
                  {onNavigateTab && can('absentees.read') && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('absentees')}
                      className="w-full px-3 py-2.5 rounded-xl bg-bg-alt hover:brightness-95 text-ink text-[13px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <CalendarX className="w-4 h-4 text-primary-dark" />
                        <span>الغائبون والإذن</span>
                      </span>
                      <ChevronLeft className="w-4 h-4 text-primary-dark shrink-0" />
                    </button>
                  )}
                  {onNavigateTab && can('stats.read') && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('stats')}
                      className="w-full px-3 py-2.5 rounded-xl bg-bg-alt hover:brightness-95 text-ink text-[13px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-primary-dark" />
                        <span>{labels.stats} والتقارير</span>
                      </span>
                      <ChevronLeft className="w-4 h-4 text-primary-dark shrink-0" />
                    </button>
                  )}
                </div>
              </AppCard>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
