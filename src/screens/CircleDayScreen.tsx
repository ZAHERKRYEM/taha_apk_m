import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Mic,
  StickyNote,
  UserCheck,
  Users,
} from 'lucide-react';
import { CircleSummary, STUDENT_NOTE_MAX_LENGTH, StudentNoteItem, canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import { PendingQueue } from '../core/pendingQueue';
import { subscribeSyncCompleted } from '../core/sync';
import { addDays, errText, isoDate, isOfflineError, openDatePicker, parseIsoDate, prettyDate, sameDay, today } from '../core/util';
import {
  ATT_STATUS_LABEL,
  ATT_STATUS_ORDER,
  AttStatus,
  STATUS_COLORS,
  StudentRow,
  StudentsSheet,
  countSheetStatus,
} from '../models';
import { useFeedback } from '../components/Feedback';
import { RecitationSheet } from '../components/RecitationSheet';
import { StatusPills } from '../components/StatusPills';
import { StudentNotesList } from '../components/StudentNotesList';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  Modal,
  PageHeader,
  SectionTitle,
  SlowServerBanner,
  Spinner,
  inputClass,
} from '../components/ui';
import { WeekStrip } from '../components/WeekStrip';

interface CircleDayScreenProps {
  circle: CircleSummary;
  circles?: CircleSummary[];
  initialDate?: string;
  onSelectCircle?: (next: CircleSummary, allCircles: CircleSummary[]) => void;
  onBack: () => void;
  onOpenStudent: (id: number, name: string) => void;
}

export const CircleDayScreen: React.FC<CircleDayScreenProps> = ({
  circle,
  circles: propCircles,
  initialDate,
  onSelectCircle,
  onBack,
  onOpenStudent,
}) => {
  const { api, user, can } = useAuth();
  const allowExport = canExportFiles(user);
  const { toast, confirm } = useFeedback();
  const [date, setDate] = useState<Date>(() => (initialDate ? parseIsoDate(initialDate) : today()));
  const [sheet, setSheet] = useState<StudentsSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reciting, setReciting] = useState<StudentRow | null>(null);
  const [noteStudent, setNoteStudent] = useState<StudentRow | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteCounts, setNoteCounts] = useState<Record<number, number>>({});
  const [studentNotes, setStudentNotes] = useState<StudentNoteItem[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesPage, setNotesPage] = useState(1);
  const [notesPages, setNotesPages] = useState(1);
  const [notesTotal, setNotesTotal] = useState(0);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [loadedCircles, setLoadedCircles] = useState<CircleSummary[]>(propCircles ?? []);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);
  const hasSheetRef = useRef(false);

  const loadNoteCounts = useCallback(async () => {
    if (!api) return;
    try {
      const page = await api.studentNotes({ page: 1 });
      const counts: Record<number, number> = {};
      for (const n of page.notes) {
        counts[n.studentId] = (counts[n.studentId] ?? 0) + 1;
      }
      setNoteCounts(counts);
    } catch {
      // optional badge enhancement
    }
  }, [api]);

  const fetchStudentNotes = useCallback(
    async (studentId: number, page = 1, append = false) => {
      if (!api) return;
      setNotesLoading(true);
      setNotesError(null);
      try {
        const res = await api.studentNotes({ studentId, page });
        setStudentNotes((prev) => (append ? [...prev, ...res.notes] : res.notes));
        setNotesPage(res.page);
        setNotesPages(res.pages);
        setNotesTotal(res.total);
        setNoteCounts((prev) => ({ ...prev, [studentId]: res.total }));
      } catch (e) {
        setNotesError(errText(e));
      } finally {
        setNotesLoading(false);
      }
    },
    [api],
  );

  const openNotesModal = (row: StudentRow) => {
    setNoteStudent(row);
    setNoteDraft('');
    setStudentNotes([]);
    setNotesPage(1);
    setNotesPages(1);
    setNotesTotal(0);
    setNotesError(null);
    void fetchStudentNotes(row.id, 1, false);
  };

  const handleSaveInternalNote = async () => {
    if (!noteStudent || !api || notesSaving) return;
    const text = noteDraft.trim();
    if (!text) {
      toast('أدخل نص الملاحظة أولاً.');
      return;
    }
    if (text.length > STUDENT_NOTE_MAX_LENGTH) {
      toast(`الحد الأقصى للملاحظة هو ${STUDENT_NOTE_MAX_LENGTH} حرف.`);
      return;
    }
    setNotesSaving(true);
    try {
      const created = await api.addStudentNote(noteStudent.id, text);
      setStudentNotes((prev) => [created, ...prev]);
      setNotesTotal((t) => {
        const nextTotal = t + 1;
        setNoteCounts((prev) => ({ ...prev, [noteStudent.id]: nextTotal }));
        return nextTotal;
      });
      setNoteDraft('');
      toast('تم حفظ الملاحظة الداخلية (لا تظهر في التقارير).');
    } catch (e) {
      toast(errText(e));
    } finally {
      setNotesSaving(false);
    }
  };

  const handleUpdateNote = async (noteId: number, text: string) => {
    if (!api) return;
    const updated = await api.updateStudentNote(noteId, text);
    setStudentNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
  };

  const handleDeleteNote = async (noteId: number) => {
    if (!api || !noteStudent) return;
    await api.deleteStudentNote(noteId);
    setStudentNotes((prev) => prev.filter((n) => n.id !== noteId));
    setNotesTotal((t) => {
      const nextTotal = Math.max(0, t - 1);
      setNoteCounts((prev) => ({ ...prev, [noteStudent.id]: nextTotal }));
      return nextTotal;
    });
  };

  const allCircles = propCircles && propCircles.length > 0 ? propCircles : loadedCircles;
  const currentIdx = allCircles.findIndex((c) => c.id === circle.id);
  const prevCircle = currentIdx > 0 ? allCircles[currentIdx - 1] : null;
  const nextCircle = currentIdx >= 0 && currentIdx < allCircles.length - 1 ? allCircles[currentIdx + 1] : null;

  const canWrite = can('attendance.write');
  const canRecite = can('recitation.write');
  const isToday = sameDay(date, today());
  const dateIso = isoDate(date);

  useEffect(() => {
    if (!api || (propCircles && propCircles.length > 0)) return;
    let alive = true;
    api
      .circles()
      .then((list) => {
        if (alive) setLoadedCircles(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [api, propCircles]);

  const goToCircle = (target: CircleSummary) => {
    if (!onSelectCircle || target.id === circle.id) return;
    hasSheetRef.current = false;
    setSheet(null);
    setReciting(null);
    setError(null);
    setLoading(true);
    onSelectCircle(target, allCircles);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const load = useCallback(
    async (silent = false) => {
      if (!api) return;
      const gen = ++genRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          void PendingQueue.flush(api);
        }
        const raw = await api.circleDay(circle.id, dateIso);
        const s = PendingQueue.applyToSheet(raw, circle.id, dateIso);
        if (gen !== genRef.current) return;
        hasSheetRef.current = true;
        setSheet(s);
        setLoading(false);
        setError(null);
        void loadNoteCounts();
      } catch (e) {
        if (gen !== genRef.current) return;
        setLoading(false);
        if (!silent || !hasSheetRef.current) setError(errText(e));
      }
    },
    [api, circle.id, dateIso, loadNoteCounts],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(
    () =>
      subscribeSyncCompleted(() => {
        void load(true);
      }),
    [load],
  );

  const shift = (days: number) => {
    const next = addDays(date, days);
    if (isoDate(next) > isoDate(today())) return;
    setDate(next);
  };

  const setStudent = async (row: StudentRow, status: AttStatus) => {
    if (!sheet || !api || !canWrite) return;
    const before = row;
    setSheet((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) => (s.id === row.id ? { ...s, status } : s)),
          }
        : prev,
    );
    const iso = isoDate(date);
    try {
      await api.saveAttendance(circle.id, iso, [{ studentId: row.id, status }]);
    } catch (e) {
      if (isOfflineError(e)) {
        PendingQueue.push(circle.id, iso, row.id, status);
        toast('لا اتصال — حُفظت الحالة محلياً وستُرسل تلقائياً.');
      } else {
        setSheet((prev) =>
          prev
            ? {
                ...prev,
                students: prev.students.map((s) => (s.id === row.id ? before : s)),
              }
            : prev,
        );
        toast(errText(e));
      }
    }
  };

  const setTeacher = async (status: AttStatus) => {
    if (!sheet?.teacher || !api || !canWrite) return;
    const before = sheet.teacher;
    setSheet((prev) =>
      prev && prev.teacher ? { ...prev, teacher: { ...prev.teacher, status } } : prev,
    );
    const iso = isoDate(date);
    try {
      await api.saveTeacherAttendance(circle.id, iso, status);
    } catch (e) {
      if (isOfflineError(e)) {
        PendingQueue.push(circle.id, iso, null, status);
        toast('لا اتصال — حُفظت الحالة محلياً وستُرسل تلقائياً.');
      } else {
        setSheet((prev) => (prev ? { ...prev, teacher: before } : prev));
        toast(errText(e));
      }
    }
  };

  const markRestPresent = async () => {
    if (!sheet || !api || !canWrite) return;
    const pending = sheet.students.filter((s) => s.status == null);
    if (pending.length === 0) return;
    const ok = await confirm({
      title: 'تحديد الباقي حاضراً',
      message: `سيُسجَّل ${pending.length} طالباً بلا حالة على أنهم «حاضر».`,
    });
    if (!ok) return;
    const before = sheet.students;
    setSheet((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) => (s.status == null ? { ...s, status: AttStatus.present } : s)),
          }
        : prev,
    );
    const iso = isoDate(date);
    try {
      await api.saveAttendance(
        circle.id,
        iso,
        pending.map((s) => ({ studentId: s.id, status: AttStatus.present })),
      );
    } catch (e) {
      if (isOfflineError(e)) {
        for (const s of pending) {
          PendingQueue.push(circle.id, iso, s.id, AttStatus.present);
        }
        toast('لا اتصال — حُفظت محلياً وستُرسل تلقائياً.');
      } else {
        setSheet((prev) => (prev ? { ...prev, students: before } : prev));
        toast(errText(e));
      }
    }
  };

  const unrecorded = sheet ? sheet.students.filter((s) => s.status == null).length : 0;

  return (
    <div className="min-h-full">
      <PageHeader
        title={circle.name}
        subtitle={prettyDate(date)}
        onBack={onBack}
        actions={
          <>
            {allowExport && (
              <button
                type="button"
                disabled={exporting}
                onClick={async () => {
                  if (!api || exporting) return;
                  setExporting(true);
                  try {
                    const name = await api.exportAttendanceCsv({ date: dateIso, circleId: circle.id });
                    toast(`تم تنزيل ${name}`);
                  } catch (e) {
                    toast(errText(e));
                  } finally {
                    setExporting(false);
                  }
                }}
                title="تصدير CSV"
                aria-label="تصدير حضور الحلقة CSV"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer disabled:opacity-50"
              >
                <Download className={`w-4.5 h-4.5 ${exporting ? 'animate-pulse' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => shift(-1)}
              title="اليوم السابق"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => openDatePicker(dateInputRef.current)}
                title="اختيار تاريخ"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
              >
                <Calendar className="w-4.5 h-4.5" />
              </button>
              <input
                ref={dateInputRef}
                type="date"
                max={isoDate(today())}
                value={isoDate(date)}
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
              title="اليوم التالي"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </>
        }
      />

      <div className="max-w-5xl mx-auto px-4 pt-3 pb-10">
        <SlowServerBanner />

        {onSelectCircle && allCircles.length > 1 && (
          <div className="mb-3 flex items-center gap-1.5 rounded-xl border border-accent-light bg-white p-1.5">
            <button
              type="button"
              disabled={!prevCircle}
              onClick={() => prevCircle && goToCircle(prevCircle)}
              title={prevCircle ? `السابقة: ${prevCircle.name}` : 'لا توجد حلقة سابقة'}
              aria-label="الحلقة السابقة"
              className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-bold text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
              <span className="hidden sm:inline">السابقة</span>
            </button>

            <div className="flex-1 min-w-0">
              <select
                aria-label="الانتقال إلى حلقة أخرى"
                value={circle.id}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  const found = allCircles.find((c) => c.id === id);
                  if (found) goToCircle(found);
                }}
                className="w-full min-h-[38px] rounded-lg border border-accent-light bg-bg px-2.5 text-[13px] font-bold text-primary-deep focus:outline-none focus:border-primary cursor-pointer"
              >
                {allCircles.map((c, idx) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({idx + 1}/{allCircles.length})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!nextCircle}
              onClick={() => nextCircle && goToCircle(nextCircle)}
              title={nextCircle ? `التالية: ${nextCircle.name}` : 'لا توجد حلقة تالية'}
              aria-label="الحلقة التالية"
              className="min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1 text-xs font-bold bg-primary text-white hover:bg-primary-dark disabled:bg-bg-alt disabled:text-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            >
              <span>التالية</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}

        {!isToday && (
          <div className="mb-3 px-3 py-2 rounded-[10px] bg-warning-bg text-[12.5px] text-ink">
            {canWrite ? 'أنت تعدّل حضور يوم سابق.' : 'أنت تستعرض حضور يوم سابق.'}
          </div>
        )}

        {loading && !sheet ? (
          <LoadingView />
        ) : error && !sheet ? (
          <ErrorRetry message={error} onRetry={() => load(false)} />
        ) : sheet ? (
          <>
            {/* Summary counts */}
            <div className="flex flex-wrap gap-2">
              {ATT_STATUS_ORDER.map((s) => (
                <CountChip
                  key={s}
                  label={ATT_STATUS_LABEL[s]}
                  value={countSheetStatus(sheet, s)}
                  color={STATUS_COLORS[s].main}
                  bg={STATUS_COLORS[s].bg}
                />
              ))}
              {unrecorded > 0 && <CountChip label="بلا حالة" value={unrecorded} color="var(--color-muted)" bg="var(--color-bg-alt)" />}
            </div>

            {/* Teacher */}
            {sheet.teacher && (
              <>
                <SectionTitle text="الأستاذ" />
                <AppCard className="max-w-xl">
                  <div className="flex items-center gap-2 mb-2.5">
                    <UserCheck className="w-5 h-5 text-primary-dark shrink-0" />
                    <span className="text-[15px] font-bold text-ink truncate">{sheet.teacher.name}</span>
                  </div>
                  <StatusPills current={sheet.teacher.status} disabled={!canWrite} onSelect={setTeacher} />
                </AppCard>
              </>
            )}

            {/* Students */}
            <SectionTitle
              text={`الطلاب (${sheet.students.length})`}
              trailing={
                canWrite && unrecorded > 0 ? (
                  <button
                    type="button"
                    onClick={markRestPresent}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    <CheckCheck className="w-4.5 h-4.5" />
                    <span>الباقي حاضر</span>
                  </button>
                ) : undefined
              }
            />

            {sheet.students.length === 0 ? (
              <EmptyState message="لا يوجد طلاب في هذه الحلقة." icon={<Users className="w-11 h-11" />} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {sheet.students.map((row) => {
                  const borderColor = row.status
                    ? `color-mix(in srgb, ${STATUS_COLORS[row.status].main} 50%, transparent)`
                    : 'var(--color-accent-light)';
                  return (
                    <AppCard key={row.id} style={{ borderColor }}>
                      <div className="flex items-center gap-2 mb-2">
                        <button
                          type="button"
                          onClick={() => onOpenStudent(row.id, row.name)}
                          className="flex-1 text-right text-[15.5px] font-bold text-primary-deep hover:underline truncate cursor-pointer"
                        >
                          {row.name}
                        </button>
                        {row.lastPage != null && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-bg-alt text-[11.5px] text-primary-dark tabular-nums shrink-0">
                            <BookOpen className="w-3 h-3" />
                            <span>{row.lastPage}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openNotesModal(row)}
                          title="ملاحظة داخلية (لا تظهر في التقارير)"
                          aria-label={`ملاحظة داخلية للطالب ${row.name}`}
                          className={`h-8.5 px-2 rounded-lg border text-[12px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                            (noteCounts[row.id] ?? 0) > 0
                              ? 'border-warning/60 bg-warning-bg text-warning'
                              : 'border-accent-light text-muted hover:bg-bg-alt hover:text-primary-deep'
                          }`}
                        >
                          <StickyNote className="w-3.5 h-3.5" />
                          {(noteCounts[row.id] ?? 0) > 0 && (
                            <span className="tabular-nums">{noteCounts[row.id]}</span>
                          )}
                        </button>
                        {canRecite && (
                          <button
                            type="button"
                            onClick={() => setReciting(row)}
                            className="h-8.5 px-2.5 rounded-lg border border-primary text-primary-dark text-[12.5px] font-medium inline-flex items-center gap-1 hover:bg-bg-alt transition-colors cursor-pointer shrink-0"
                          >
                            <Mic className="w-3.5 h-3.5" />
                            <span>تسميع</span>
                          </button>
                        )}
                      </div>
                      <div className="mb-2.5">
                        <WeekStrip cells={row.history} rate={row.historyRate} />
                      </div>
                      <StatusPills current={row.status} disabled={!canWrite} onSelect={(s) => setStudent(row, s)} />
                    </AppCard>
                  );
                })}
              </div>
            )}

            {onSelectCircle && (prevCircle || nextCircle) && (
              <div className="mt-5 flex items-center gap-2">
                {prevCircle && (
                  <button
                    type="button"
                    onClick={() => goToCircle(prevCircle)}
                    title={prevCircle.name}
                    aria-label={`الحلقة السابقة: ${prevCircle.name}`}
                    className="min-h-[46px] flex-1 min-w-0 px-4 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4.5 h-4.5 shrink-0" />
                    <span>الحلقة السابقة</span>
                  </button>
                )}
                {nextCircle && (
                  <button
                    type="button"
                    onClick={() => goToCircle(nextCircle)}
                    title={nextCircle.name}
                    aria-label={`الحلقة التالية: ${nextCircle.name}`}
                    className="min-h-[46px] flex-1 min-w-0 px-4 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>الحلقة التالية</span>
                    <ChevronLeft className="w-4.5 h-4.5 shrink-0" />
                  </button>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>

      {reciting && api && (
        <RecitationSheet
          api={api}
          studentId={reciting.id}
          studentName={reciting.name}
          today={isoDate(date)}
          onClose={(changed) => {
            setReciting(null);
            if (changed) load(true);
          }}
        />
      )}

      {noteStudent && (
        <Modal
          title={`ملاحظات داخلية — ${noteStudent.name}`}
          onClose={() => !notesSaving && setNoteStudent(null)}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                disabled={notesSaving}
                onClick={() => setNoteStudent(null)}
                className="px-3 py-2 rounded-lg text-xs text-muted hover:bg-bg-alt cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                disabled={notesSaving || !noteDraft.trim()}
                onClick={handleSaveInternalNote}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-primary text-white hover:bg-primary-dark disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {notesSaving && <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />}
                <span>حفظ الملاحظة</span>
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="rounded-xl bg-warning-bg border border-warning/40 px-3 py-2 text-xs text-ink leading-relaxed">
              ملاحظة داخلية بين الأستاذ والإدارة فقط — تظهر في الصفحة الرئيسية ولا تظهر في تقارير الطلاب إطلاقاً.
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="internal-note-input" className="text-xs font-bold text-primary-dark">
                  إضافة ملاحظة جديدة
                </label>
                <span dir="ltr" className="text-[11px] text-muted tabular-nums">
                  {noteDraft.length}/{STUDENT_NOTE_MAX_LENGTH}
                </span>
              </div>
              <textarea
                id="internal-note-input"
                rows={3}
                maxLength={STUDENT_NOTE_MAX_LENGTH}
                disabled={notesSaving}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="مثال: يحتاج متابعة في الحفظ أو تواصل مع ولي الأمر…"
                className={inputClass}
              />
            </div>

            <div className="space-y-2 pt-1 border-t border-accent-light">
              <div className="text-xs font-bold text-muted">
                الملاحظات المسجّلة ({notesTotal})
              </div>
              {notesError ? (
                <ErrorRetry message={notesError} onRetry={() => fetchStudentNotes(noteStudent.id, 1, false)} />
              ) : notesLoading && studentNotes.length === 0 ? (
                <div className="py-4 flex justify-center">
                  <Spinner className="w-5 h-5" />
                </div>
              ) : studentNotes.length === 0 ? (
                <p className="text-xs text-muted py-2 text-center">لا توجد ملاحظات مسجّلة لهذا الطالب بعد.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto">
                  <StudentNotesList
                    notes={studentNotes}
                    hasMore={notesPage < notesPages}
                    loadingMore={notesLoading}
                    onLoadMore={() => fetchStudentNotes(noteStudent.id, notesPage + 1, true)}
                    onUpdate={handleUpdateNote}
                    onDelete={handleDeleteNote}
                  />
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
