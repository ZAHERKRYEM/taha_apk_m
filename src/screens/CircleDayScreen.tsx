import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Mic,
  UserCheck,
  Users,
} from 'lucide-react';
import { CircleSummary } from '../core/appModels';
import { useAuth } from '../core/auth';
import { PendingQueue } from '../core/pendingQueue';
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
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  SlowServerBanner,
} from '../components/ui';
import { WeekStrip } from '../components/WeekStrip';

interface CircleDayScreenProps {
  circle: CircleSummary;
  onBack: () => void;
  onOpenStudent: (id: number, name: string) => void;
}

export const CircleDayScreen: React.FC<CircleDayScreenProps> = ({
  circle,
  onBack,
  onOpenStudent,
}) => {
  const { api, can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [date, setDate] = useState<Date>(() => today());
  const [sheet, setSheet] = useState<StudentsSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reciting, setReciting] = useState<StudentRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);
  const hasSheetRef = useRef(false);

  const canWrite = can('attendance.write');
  const canRecite = can('recitation.write');
  const isToday = sameDay(date, today());
  const dateIso = isoDate(date);

  const load = useCallback(
    async (silent = false) => {
      if (!api) return;
      const gen = ++genRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        await PendingQueue.flush(api);
        const s = await api.circleDay(circle.id, dateIso);
        if (gen !== genRef.current) return;
        hasSheetRef.current = true;
        setSheet(s);
        setLoading(false);
        setError(null);
      } catch (e) {
        if (gen !== genRef.current) return;
        setLoading(false);
        if (!silent || !hasSheetRef.current) setError(errText(e));
      }
    },
    [api, circle.id, dateIso],
  );

  useEffect(() => {
    load(false);
  }, [load]);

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
              {unrecorded > 0 && <CountChip label="بلا حالة" value={unrecorded} color="#9C8A71" bg="#F1E9DD" />}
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
                  const borderColor = row.status ? `${STATUS_COLORS[row.status].main}80` : '#E8D5B7';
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
    </div>
  );
};
