import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { AbsenteeGroup, AbsenteesDay } from '../core/appModels';
import { useAuth } from '../core/auth';
import { subscribeSyncCompleted } from '../core/sync';
import { addDays, errText, isoDate, isOfflineError, openDatePicker, parseIsoDate, prettyDate, sameDay, today } from '../core/util';
import { ATT_STATUS_LABEL, ATT_STATUS_ORDER, AttStatus, STATUS_COLORS } from '../models';
import { PendingQueue } from '../core/pendingQueue';
import { useFeedback } from '../components/Feedback';
import { WhatsappAbsentModal } from '../components/WhatsappAbsentModal';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  SectionTitle,
  SlowServerBanner,
} from '../components/ui';

interface AbsenteesScreenProps {
  onOpenStudent: (id: number, name: string) => void;
}

export const AbsenteesScreen: React.FC<AbsenteesScreenProps> = ({ onOpenStudent }) => {
  const { api, can } = useAuth();
  const { toast } = useFeedback();
  const canSendWhatsapp = can('phones.manage');
  const canEditAttendance = can('attendance.write');
  const [date, setDate] = useState<Date>(() => today());
  const [data, setData] = useState<AbsenteesDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [waModalTarget, setWaModalTarget] = useState<{ open: true; circle: { id: number; name: string } | null } | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);
  const hasDataRef = useRef(false);
  const dateIso = isoDate(date);

  const absentCircles = useMemo(
    () => (data ? data.absent.map((g) => ({ id: g.circleId, name: g.circleName })) : []),
    [data],
  );

  const load = useCallback(async () => {
    if (!api) return;
    const gen = ++genRef.current;
    if (!hasDataRef.current) setLoading(true);
    setError(null);
    try {
      const d = await api.absentees(dateIso);
      if (gen === genRef.current) {
        hasDataRef.current = true;
        setData(d);
      }
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, dateIso]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(
    () =>
      subscribeSyncCompleted(() => {
        void load();
      }),
    [load],
  );

  const shift = (days: number) => {
    const next = addDays(date, days);
    if (isoDate(next) > isoDate(today())) return;
    setDate(next);
  };

  const applyLocalStatusChange = (
    prev: AbsenteesDay,
    circleId: number,
    circleName: string,
    student: { id: number; name: string; weekAbsences: number; monthAbsences: number },
    fromStatus: AttStatus,
    toStatus: AttStatus,
  ): AbsenteesDay => {
    const removeFrom = (groups: AbsenteeGroup[]) =>
      groups
        .map((g) =>
          g.circleId === circleId ? { ...g, students: g.students.filter((s) => s.id !== student.id) } : g,
        )
        .filter((g) => g.students.length > 0);

    const addTo = (groups: AbsenteeGroup[]) => {
      const found = groups.find((g) => g.circleId === circleId);
      if (found) {
        return groups.map((g) =>
          g.circleId === circleId ? { ...g, students: [...g.students, student] } : g,
        );
      }
      return [...groups, { circleId, circleName, students: [student] }];
    };

    let absent = fromStatus === AttStatus.absent ? removeFrom(prev.absent) : prev.absent;
    let excused = fromStatus === AttStatus.excused ? removeFrom(prev.excused) : prev.excused;
    let late = fromStatus === AttStatus.late ? removeFrom(prev.late) : prev.late;

    if (toStatus === AttStatus.absent) absent = addTo(absent);
    else if (toStatus === AttStatus.excused) excused = addTo(excused);
    else if (toStatus === AttStatus.late) late = addTo(late);

    const countAll = (gs: AbsenteeGroup[]) => gs.reduce((acc, g) => acc + g.students.length, 0);
    return {
      ...prev,
      absent,
      excused,
      late,
      totalAbsent: countAll(absent),
      totalExcused: countAll(excused),
      totalLate: countAll(late),
    };
  };

  const changeStudentStatus = async (
    g: AbsenteeGroup,
    s: { id: number; name: string; weekAbsences: number; monthAbsences: number },
    fromStatus: AttStatus,
    toStatus: AttStatus,
  ) => {
    if (!api || fromStatus === toStatus || savingId != null) return;
    const prev = data;
    setSavingId(s.id);
    if (prev) {
      setData(applyLocalStatusChange(prev, g.circleId, g.circleName, s, fromStatus, toStatus));
    }
    try {
      await api.saveAttendance(g.circleId, dateIso, [{ studentId: s.id, status: toStatus }]);
      toast(`تم تغيير حالة ${s.name} إلى «${ATT_STATUS_LABEL[toStatus]}».`);
    } catch (e) {
      if (isOfflineError(e)) {
        PendingQueue.push(g.circleId, dateIso, s.id, toStatus);
        toast('لا اتصال — حُفظ التعديل محلياً وسيُرسل تلقائياً.');
      } else {
        if (prev) setData(prev);
        toast(errText(e));
      }
    } finally {
      setSavingId(null);
    }
  };

  const renderSection = (title: string, status: AttStatus, groups: AbsenteeGroup[]) => {
    if (groups.length === 0) return null;
    const c = STATUS_COLORS[status];
    const showCircleSend = status === AttStatus.absent && canSendWhatsapp;
    return (
      <div>
        <SectionTitle text={title} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {groups.map((g) => (
            <AppCard
              key={`${status}-${g.circleId}`}
              style={{ borderColor: `color-mix(in srgb, ${c.main} 35%, transparent)` }}
              className="py-2.5 px-3.5"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="font-bold text-sm truncate" style={{ color: c.main }}>
                  {g.circleName}
                </div>
                {showCircleSend && (
                  <button
                    type="button"
                    onClick={() => setWaModalTarget({ open: true, circle: { id: g.circleId, name: g.circleName } })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-success-bg text-success text-[11.5px] font-bold hover:opacity-85 transition-opacity shrink-0 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>إرسال</span>
                  </button>
                )}
              </div>
              <div className="divide-y divide-accent-light/50">
                {g.students.map((s) => (
                  <div key={s.id} className="py-2 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenStudent(s.id, s.name)}
                      className="w-full flex items-center justify-between gap-2 text-right hover:bg-bg/70 rounded px-1 -mx-1 transition-colors cursor-pointer"
                    >
                      <span className="text-[14.5px] font-medium text-ink truncate">{s.name}</span>
                      <span className="text-[11.5px] text-muted tabular-nums whitespace-nowrap shrink-0">
                        أسبوع {s.weekAbsences} • شهر {s.monthAbsences}
                      </span>
                    </button>
                    {canEditAttendance && (
                      <div className="grid grid-cols-4 gap-1">
                        {ATT_STATUS_ORDER.map((st) => {
                          const selected = st === status;
                          const sc = STATUS_COLORS[st];
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={savingId === s.id}
                              onClick={() => changeStudentStatus(g, s, status, st)}
                              aria-label={`تغيير حالة ${s.name} إلى ${ATT_STATUS_LABEL[st]}`}
                              style={
                                selected
                                  ? { backgroundColor: sc.main, borderColor: sc.main, color: '#fff' }
                                  : { backgroundColor: sc.bg, borderColor: `color-mix(in srgb, ${sc.main} 35%, transparent)`, color: sc.main }
                              }
                              className="h-8 rounded-lg border text-[11.5px] font-bold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              {ATT_STATUS_LABEL[st]}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </AppCard>
          ))}
        </div>
      </div>
    );
  };

  const isToday = sameDay(date, today());

  return (
    <div className="max-w-5xl mx-auto px-4 pt-3 pb-10">
      {/* Date bar */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={() => shift(-1)}
          aria-label="اليوم السابق"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <div className="relative flex-1 text-center">
          <button
            type="button"
            onClick={() => openDatePicker(dateInputRef.current)}
            className="text-base font-bold text-primary-deep hover:bg-bg-alt px-4 py-2 rounded-xl transition-colors cursor-pointer"
          >
            {prettyDate(date)}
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
          aria-label="اليوم التالي"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>

      <SlowServerBanner />

      {loading && !data ? (
        <LoadingView />
      ) : error && !data ? (
        <ErrorRetry message={error} onRetry={load} />
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <div className="flex flex-wrap gap-2">
              <CountChip label="غائب" value={data.totalAbsent} color={STATUS_COLORS[AttStatus.absent].main} bg={STATUS_COLORS[AttStatus.absent].bg} />
              <CountChip label="متأخر" value={data.totalLate} color={STATUS_COLORS[AttStatus.late].main} bg={STATUS_COLORS[AttStatus.late].bg} />
              <CountChip label="إذن" value={data.totalExcused} color={STATUS_COLORS[AttStatus.excused].main} bg={STATUS_COLORS[AttStatus.excused].bg} />
            </div>

            {canSendWhatsapp && data.totalAbsent > 0 && (
              <button
                type="button"
                onClick={() => setWaModalTarget({ open: true, circle: null })}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-success hover:opacity-90 text-white text-xs sm:text-sm font-bold transition-opacity cursor-pointer shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                <span>إرسال للغائبين (واتساب)</span>
              </button>
            )}
          </div>

          {data.totalAbsent + data.totalLate + data.totalExcused === 0 ? (
            <EmptyState
              message="لا غائبين ولا متأخرين ولا مستأذنين في هذا اليوم."
              icon={<CheckCircle2 className="w-11 h-11" />}
            />
          ) : (
            <>
              {renderSection('الغائبون', AttStatus.absent, data.absent)}
              {renderSection('المتأخرون', AttStatus.late, data.late)}
              {renderSection('المستأذنون', AttStatus.excused, data.excused)}
            </>
          )}
        </>
      ) : null}

      {waModalTarget && api && (
        <WhatsappAbsentModal
          api={api}
          dateIso={dateIso}
          circle={waModalTarget.circle}
          availableCircles={absentCircles}
          onClose={() => setWaModalTarget(null)}
          onSent={(res) => {
            toast(`بدأ إرسال رسائل الغياب (${res.queued} مستلم).`);
          }}
        />
      )}
    </div>
  );
};

