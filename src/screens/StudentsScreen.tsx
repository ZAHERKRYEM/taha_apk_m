import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, ChevronLeft, Search, UserPlus, UserSearch, Users, X } from 'lucide-react';
import { CircleSummary, StudentItem } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import {
  AppCard,
  EmptyState,
  ErrorRetry,
  LoadingView,
  Modal,
  Spinner,
  inputClass,
} from '../components/ui';

const STATUSES: [string, string][] = [
  ['active', 'النشطون'],
  ['waiting', 'الانتظار'],
  ['withdrawn', 'المفصولون'],
  ['parked', 'الحاوية'],
];

const PAGE_SIZE = 50;

interface StudentsScreenProps {
  refreshKey: number;
  onOpenStudent: (id: number, name: string) => void;
  onAddStudent: (circles: CircleSummary[]) => void;
}

export const StudentsScreen: React.FC<StudentsScreenProps> = ({
  refreshKey,
  onOpenStudent,
  onAddStudent,
}) => {
  const { api, can } = useAuth();
  const { toast } = useFeedback();
  const manage = can('students.manage');

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [status, setStatus] = useState('active');
  const [circleId, setCircleId] = useState<number | null>(null);
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [items, setItems] = useState<StudentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<StudentItem | null>(null);
  const genRef = useRef(0);
  const itemsLenRef = useRef(0);

  useEffect(() => {
    itemsLenRef.current = items.length;
  }, [items.length]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 350);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!api || !can('circles.read')) return;
    api
      .circles()
      .then(setCircles)
      .catch(() => {});
  }, [api, can, refreshKey]);

  const load = useCallback(
    async (reset = false) => {
      if (!api) return;
      const gen = ++genRef.current;
      const offset = reset ? 0 : itemsLenRef.current;
      if (reset) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }
      try {
        const page = await api.students({
          q: debouncedQuery,
          circleId,
          status,
          limit: PAGE_SIZE,
          offset,
        });
        if (gen !== genRef.current) return;
        setItems((prev) => {
          const next = reset ? page.students : [...prev, ...page.students];
          itemsLenRef.current = next.length;
          return next;
        });
        setTotal(page.total);
      } catch (e) {
        if (gen !== genRef.current) return;
        if (reset) setError(errText(e));
        else toast(errText(e));
      } finally {
        if (gen === genRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [api, debouncedQuery, circleId, status, toast],
  );

  useEffect(() => {
    load(true);
  }, [load, refreshKey]);

  const handleAssign = async (student: StudentItem, picked: string) => {
    if (!api) return;
    setAssignTarget(null);
    try {
      if (status === 'withdrawn') {
        await api.post('students/reinstate/', { student_id: student.id, circle_id: picked });
      } else {
        await api.post('students/waiting/move/', { student_id: student.id, circle_id: Number(picked) });
      }
      toast('تم.');
      load(true);
    } catch (e) {
      toast(errText(e));
    }
  };

  const hasMore = items.length < total;

  return (
    <div className="max-w-5xl mx-auto px-4 pt-3.5 pb-24">
      {/* Search + Desktop Add Button */}
      <div className="flex items-center gap-2.5 mb-2.5">
        <div className="relative flex-1">
          <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم…"
            className={`${inputClass} pr-10 pl-10`}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDebouncedQuery('');
              }}
              aria-label="مسح البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {manage && (
          <button
            type="button"
            onClick={() => onAddStudent(circles)}
            className="hidden md:inline-flex items-center gap-2 h-[44px] px-4 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <UserPlus className="w-4.5 h-4.5" />
            <span>طالب جديد</span>
          </button>
        )}
      </div>

      {/* Status filter */}
      {manage && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-1 mb-1">
          {STATUSES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                status === key
                  ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                  : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Circle filter */}
      {circles.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-1 mb-2.5">
          <button
            type="button"
            onClick={() => setCircleId(null)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              circleId == null
                ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
            }`}
          >
            كل الحلقات
          </button>
          {circles.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCircleId(c.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                circleId === c.id
                  ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                  : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* List */}
      {loading ? (
        <LoadingView />
      ) : error ? (
        <ErrorRetry message={error} onRetry={() => load(true)} />
      ) : items.length === 0 ? (
        <EmptyState message="لا توجد نتائج." icon={<UserSearch className="w-11 h-11" />} />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {items.map((s) => {
              const subtitle = [s.circleName, s.age != null ? `${s.age} سنة` : ''].filter(Boolean).join(' • ');
              return (
                <AppCard
                  key={s.id}
                  onClick={() => onOpenStudent(s.id, s.name)}
                  className="py-2.5 px-3.5"
                >
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-bold text-primary-deep truncate">{s.name}</div>
                      {subtitle && <div className="text-[12.5px] text-muted truncate">{subtitle}</div>}
                    </div>
                    {manage && (status === 'withdrawn' || status === 'waiting') ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAssignTarget(s);
                        }}
                        className="px-3 py-1.5 rounded-lg text-sm font-bold text-primary-dark hover:bg-bg-alt transition-colors cursor-pointer shrink-0"
                      >
                        {status === 'withdrawn' ? 'إعادة' : 'إسناد'}
                      </button>
                    ) : (
                      <ChevronLeft className="w-5 h-5 text-muted shrink-0" />
                    )}
                  </div>
                </AppCard>
              );
            })}
          </div>

          <div className="mt-4 text-center">
            {hasMore ? (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => load(false)}
                className="min-h-[42px] px-5 py-2 rounded-xl border border-primary text-primary-dark text-sm font-medium hover:bg-bg-alt transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                {loadingMore ? <Spinner className="w-4 h-4" /> : 'تحميل المزيد'}
              </button>
            ) : (
              <p className="text-[12.5px] text-muted tabular-nums">{total} طالب</p>
            )}
          </div>
        </>
      )}

      {/* Mobile Floating Action Button */}
      {manage && (
        <button
          type="button"
          onClick={() => onAddStudent(circles)}
          className="md:hidden fixed left-4 bottom-20 z-30 h-13 px-4 rounded-2xl bg-primary hover:bg-primary-dark text-white font-bold text-sm shadow-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-5 h-5" />
          <span>طالب</span>
        </button>
      )}

      {/* Assign / Reinstate Modal */}
      {assignTarget && (
        <Modal
          title={status === 'withdrawn' ? `إعادة «${assignTarget.name}» إلى` : `إسناد «${assignTarget.name}» إلى`}
          onClose={() => setAssignTarget(null)}
        >
          <div className="divide-y divide-accent-light/60">
            {status === 'withdrawn' && (
              <button
                type="button"
                onClick={() => handleAssign(assignTarget, 'park')}
                className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg transition-colors cursor-pointer"
              >
                <Archive className="w-5 h-5 text-primary-dark shrink-0" />
                <span className="text-sm font-medium text-ink">الحاوية المؤقتة</span>
              </button>
            )}
            {circles.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleAssign(assignTarget, String(c.id))}
                className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg transition-colors cursor-pointer"
              >
                <Users className="w-5 h-5 text-primary-dark shrink-0" />
                <span className="text-sm font-medium text-ink">{c.name}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
};
