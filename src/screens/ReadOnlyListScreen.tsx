import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { AppCard, EmptyState, ErrorRetry, LoadingView, PageHeader } from '../components/ui';

interface ListRow {
  title: string;
  subtitle: string;
}

interface ReadOnlyListScreenProps {
  kind: 'teachers' | 'courses';
  onBack: () => void;
}

export const ReadOnlyListScreen: React.FC<ReadOnlyListScreenProps> = ({ kind, onBack }) => {
  const { api } = useAuth();
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      if (kind === 'teachers') {
        const body = await api.get('teachers/');
        const list = (Array.isArray(body.teachers) ? body.teachers : []) as Record<string, unknown>[];
        setRows(
          list.map((t) => ({
            title: String(t.name ?? ''),
            subtitle: [`${Number(t.circle_count ?? 0)} حلقة`, t.phone ? String(t.phone) : ''].filter(Boolean).join(' • '),
          })),
        );
      } else {
        const body = await api.get('courses/');
        const list = (Array.isArray(body.courses) ? body.courses : []) as Record<string, unknown>[];
        setRows(
          list.map((c) => {
            const teachers = (Array.isArray(c.teachers) ? c.teachers : []) as Record<string, unknown>[];
            return {
              title: String(c.name ?? ''),
              subtitle: [`${Number(c.student_count ?? 0)} طالب`, ...teachers.map((t) => String(t.name ?? ''))]
                .filter(Boolean)
                .join(' • '),
            };
          }),
        );
      }
    } catch (e) {
      setError(errText(e));
    }
  }, [api, kind]);

  useEffect(() => {
    load();
  }, [load]);

  const title = kind === 'teachers' ? 'الأساتذة' : 'الدورات';
  const emptyText = kind === 'teachers' ? 'لا يوجد أساتذة.' : 'لا توجد دورات.';

  return (
    <div className="min-h-full">
      <PageHeader title={title} onBack={onBack} />
      <div className="max-w-3xl mx-auto px-4 pt-3 pb-10">
        {error && !rows ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !rows ? (
          <LoadingView />
        ) : rows.length === 0 ? (
          <EmptyState message={emptyText} />
        ) : (
          <div className="space-y-2">
            {rows.map((r, i) => (
              <AppCard key={`${r.title}-${i}`} className="py-3 px-3.5">
                <div className="text-[15px] font-bold text-primary-deep">{r.title}</div>
                {r.subtitle && <div className="text-[12.5px] text-muted mt-0.5">{r.subtitle}</div>}
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
