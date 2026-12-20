import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, CalendarRange } from 'lucide-react';
import { CircleSummary } from '../core/appModels';
import { useAuth } from '../core/auth';
import { addDays, errText, isoDate, today } from '../core/util';
import { AttStatus, CircleStats, STATUS_COLORS, TrendPoint } from '../models';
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

interface StatsScreenProps {
  onOpenStudent: (id: number, name: string) => void;
}

const BarChart: React.FC<{ points: TrendPoint[]; formatLabel: (k: string) => string }> = ({
  points,
  formatLabel,
}) => (
  <AppCard>
    <div className="h-[140px] flex items-end gap-1.5 overflow-x-auto no-scrollbar pb-1">
      {points.map((p) => {
        const pct = Math.max(0, Math.min(100, p.rate ?? 0));
        return (
          <div key={p.key} className="flex-1 min-w-[26px] flex flex-col items-center justify-end h-full">
            <span className="text-[10.5px] text-muted tabular-nums mb-0.5">
              {p.rate == null ? '—' : p.rate}
            </span>
            <div
              className="w-full rounded-[4px]"
              style={{
                height: `${Math.max(2, (pct / 100) * 86)}px`,
                backgroundColor: p.rate == null ? 'var(--color-bg-alt)' : 'var(--color-primary)',
              }}
            />
            <span className="text-[9.5px] text-muted mt-1 truncate max-w-full tabular-nums">
              {formatLabel(p.key)}
            </span>
          </div>
        );
      })}
    </div>
  </AppCard>
);

export const StatsScreen: React.FC<StatsScreenProps> = ({ onOpenStudent }) => {
  const { api } = useAuth();
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [circleId, setCircleId] = useState<number | null>(null);
  const [from, setFrom] = useState(() => isoDate(addDays(today(), -29)));
  const [to, setTo] = useState(() => isoDate(today()));
  const [quick, setQuick] = useState(30);
  const [stats, setStats] = useState<CircleStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rangeModal, setRangeModal] = useState<{ from: string; to: string } | null>(null);
  const genRef = useRef(0);

  const loadCircles = useCallback(async () => {
    if (!api) return;
    setLoading(true);
    setError(null);
    try {
      const list = await api.circles();
      setCircles(list);
      if (list.length > 0) setCircleId((prev) => prev ?? list[0].id);
      else setLoading(false);
    } catch (e) {
      setError(errText(e));
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadCircles();
  }, [loadCircles]);

  const loadStats = useCallback(async () => {
    if (!api || circleId == null) return;
    const gen = ++genRef.current;
    setLoading(true);
    setError(null);
    try {
      const s = await api.circleStats(circleId, from, to);
      if (gen === genRef.current) setStats(s);
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, circleId, from, to]);

  useEffect(() => {
    if (circleId != null) loadStats();
  }, [circleId, loadStats]);

  const setQuickRange = (days: number) => {
    setQuick(days);
    setTo(isoDate(today()));
    setFrom(isoDate(addDays(today(), -(days - 1))));
    setStats(null);
  };

  if (loading && circles.length === 0) return <LoadingView />;
  if (circles.length === 0 && !error) {
    return <EmptyState message="لا توجد حلقات." icon={<BarChart3 className="w-11 h-11" />} />;
  }
  if (error && !stats && circles.length === 0) {
    return <ErrorRetry message={error} onRetry={loadCircles} />;
  }

  const ranked = stats ? [...stats.students].sort((a, b) => (a.rate ?? -1) - (b.rate ?? -1)) : [];

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-muted mb-1">الحلقة</label>
        <select
          value={circleId ?? ''}
          onChange={(e) => {
            setCircleId(Number(e.target.value));
            setStats(null);
          }}
          className={inputClass}
        >
          {circles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          [7, '7 أيام'],
          [30, '30 يوماً'],
          [90, '90 يوماً'],
        ].map(([days, label]) => (
          <button
            key={days}
            type="button"
            onClick={() => setQuickRange(days as number)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              quick === days
                ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setRangeModal({ from, to })}
          className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-accent-light bg-white hover:bg-bg-alt text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <CalendarRange className="w-3.5 h-3.5 text-primary-dark" />
          <span className="tabular-nums">{quick === 0 ? `${from} ← ${to}` : 'تخصيص'}</span>
        </button>
      </div>

      <SlowServerBanner />

      {loading ? (
        <LoadingView />
      ) : error && !stats ? (
        <ErrorRetry message={error} onRetry={loadStats} />
      ) : stats ? (
        <>
          <AppCard className="text-center space-y-2.5 py-5">
            <div className="text-[38px] font-bold text-primary-deep tabular-nums leading-none">
              {stats.rate == null ? '—' : `${stats.rate}٪`}
            </div>
            <div className="text-sm text-muted">نسبة الحضور</div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <CountChip label="حاضر" value={stats.present} color={STATUS_COLORS[AttStatus.present].main} bg={STATUS_COLORS[AttStatus.present].bg} />
              <CountChip label="متأخر" value={stats.late} color={STATUS_COLORS[AttStatus.late].main} bg={STATUS_COLORS[AttStatus.late].bg} />
              <CountChip label="إذن" value={stats.excused} color={STATUS_COLORS[AttStatus.excused].main} bg={STATUS_COLORS[AttStatus.excused].bg} />
              <CountChip label="غائب" value={stats.absent} color={STATUS_COLORS[AttStatus.absent].main} bg={STATUS_COLORS[AttStatus.absent].bg} />
            </div>
            <div className="text-[12.5px] text-muted tabular-nums">
              {stats.sessions} جلسة • {stats.unrecorded} بلا تسجيل
            </div>
          </AppCard>

          {stats.weekly.length > 0 && (
            <div>
              <SectionTitle text="الاتجاه الأسبوعي" />
              <BarChart points={stats.weekly} formatLabel={(k) => (k.length >= 10 ? k.slice(5) : k)} />
            </div>
          )}

          {stats.monthly.length > 0 && (
            <div>
              <SectionTitle text="الاتجاه الشهري" />
              <BarChart points={stats.monthly} formatLabel={(k) => k} />
            </div>
          )}

          <SectionTitle text={`الطلاب (${ranked.length}) — الأقل حضوراً أولاً`} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {ranked.map((st) => {
              const r = st.rate ?? 0;
              const barColor = r >= 75 ? '#5A9367' : r >= 50 ? '#D9A441' : '#B5544B';
              return (
                <AppCard
                  key={st.id}
                  onClick={() => onOpenStudent(st.id, st.name)}
                  className="py-2.5 px-3.5"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-bold text-primary-deep truncate">{st.name}</span>
                    <span className="font-bold text-ink tabular-nums shrink-0">
                      {st.rate == null ? '—' : `${st.rate}٪`}
                    </span>
                  </div>
                  <div className="w-full h-[7px] rounded-full bg-bg-alt overflow-hidden mb-1.5">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(0, Math.min(100, r))}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <div className="text-[11.5px] text-muted tabular-nums">
                    حاضر {st.present} • متأخر {st.late} • إذن {st.excused} • غائب {st.absent} • تسميع {st.recitations}
                  </div>
                </AppCard>
              );
            })}
          </div>
        </>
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
                  setQuick(0);
                  setFrom(rangeModal.from);
                  setTo(rangeModal.to);
                  setStats(null);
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
    </div>
  );
};
