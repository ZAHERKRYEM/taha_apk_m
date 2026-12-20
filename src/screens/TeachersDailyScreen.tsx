import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, UserCheck } from 'lucide-react';
import { useAuth } from '../core/auth';
import {
  addDays,
  errText,
  isoDate,
  openDatePicker,
  parseIsoDate,
  prettyDate,
  sameDay,
  today,
} from '../core/util';
import { AttStatus, statusFromValue } from '../models';
import { useFeedback } from '../components/Feedback';
import { StatusPills } from '../components/StatusPills';
import { AppCard, EmptyState, ErrorRetry, LoadingView, PageHeader } from '../components/ui';

type JsonMap = Record<string, unknown>;

interface DailyTeacherRow {
  id: number;
  name: string;
  phone: string;
  note: string;
  status: AttStatus | null;
}

export const TeachersDailyScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast } = useFeedback();

  const [date, setDate] = useState<Date>(() => today());
  const [rows, setRows] = useState<DailyTeacherRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);

  const dateIso = isoDate(date);
  const isToday = sameDay(date, today());

  const load = useCallback(async () => {
    if (!api) return;
    const gen = ++genRef.current;
    setLoading(true);
    setError(null);
    try {
      const body = await api.teachersDaily(dateIso);
      if (gen !== genRef.current) return;
      const list = (Array.isArray(body.teachers ?? body.items ?? body.rows)
        ? (body.teachers ?? body.items ?? body.rows)
        : []) as JsonMap[];
      setRows(
        list
          .filter((x) => x !== null && typeof x === 'object')
          .map((t) => ({
            id: Number(t.id ?? t.teacher_id ?? 0),
            name: String(t.name ?? ''),
            phone: String(t.phone ?? ''),
            note: String(t.source ?? t.note ?? t.label ?? ''),
            status: statusFromValue(typeof t.status === 'string' ? t.status : null),
          })),
      );
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, dateIso]);

  useEffect(() => {
    load();
  }, [load]);

  const shift = (days: number) => {
    const next = addDays(date, days);
    if (isoDate(next) > isoDate(today())) return;
    setDate(next);
  };

  const setStatus = async (row: DailyTeacherRow, status: AttStatus) => {
    if (!api) return;
    const before = row.status;
    setRows((prev) => (prev ? prev.map((r) => (r.id === row.id ? { ...r, status } : r)) : prev));
    try {
      await api.saveTeacherDaily({
        teacher_id: row.id,
        date: dateIso,
        status,
      });
    } catch (e) {
      setRows((prev) => (prev ? prev.map((r) => (r.id === row.id ? { ...r, status: before } : r)) : prev));
      toast(errText(e));
    }
  };

  return (
    <div className="min-h-full">
      <PageHeader title="التفقد العام للأساتذة" subtitle={prettyDate(date)} onBack={onBack} />

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="w-9 h-9 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
            title="اليوم السابق"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => openDatePicker(dateInputRef.current)}
            className="h-9 px-3.5 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-sm font-semibold text-primary-deep inline-flex items-center gap-2 cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-primary-dark" />
            <span>{prettyDate(date)}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            max={isoDate(today())}
            value={dateIso}
            onChange={(e) => {
              if (e.target.value) setDate(parseIsoDate(e.target.value));
            }}
            className="sr-only"
            tabIndex={-1}
          />
          <button
            type="button"
            disabled={isToday}
            onClick={() => shift(1)}
            className="w-9 h-9 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            title="اليوم التالي"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {loading && !rows ? (
          <LoadingView />
        ) : error && !rows ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !rows || rows.length === 0 ? (
          <EmptyState
            message="لا يوجد أساتذة غير مرتبطين بحلقة أو دورة."
            icon={<UserCheck className="w-11 h-11" />}
          />
        ) : (
          <div className="space-y-2.5">
            {rows.map((r) => (
              <AppCard key={r.id || r.name} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-primary-dark shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold text-primary-deep truncate">{r.name}</div>
                    {(r.note || r.phone) && (
                      <div className="text-xs text-muted truncate">
                        {[r.note, r.phone].filter(Boolean).join(' • ')}
                      </div>
                    )}
                  </div>
                </div>
                <StatusPills current={r.status} onSelect={(st) => setStatus(r, st)} />
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
