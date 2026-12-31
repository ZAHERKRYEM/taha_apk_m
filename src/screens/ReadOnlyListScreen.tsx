import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { isTeacherRole } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { AppCard, EmptyState, ErrorRetry, LoadingView, PageHeader } from '../components/ui';
import { TeacherProfileScreen } from './TeacherProfileScreen';

interface ListRow {
  id: number;
  title: string;
  subtitle: string;
}

interface ReadOnlyListScreenProps {
  kind: 'teachers' | 'courses';
  onBack: () => void;
}

export const ReadOnlyListScreen: React.FC<ReadOnlyListScreenProps> = ({ kind, onBack }) => {
  const { api, user } = useAuth();
  const teacherScoped = isTeacherRole(user);
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<{ id: number; name: string } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      if (kind === 'teachers') {
        const list = await api.teachers();
        setRows(
          list.map((t) => ({
            id: t.id,
            title: t.name,
            subtitle: [`${t.circleCount} حلقة`, t.phone].filter(Boolean).join(' • '),
          })),
        );
      } else {
        const list = await api.courses();
        setRows(
          list.map((c) => {
            const teachers = (Array.isArray(c.teachers) ? c.teachers : []) as Record<string, unknown>[];
            return {
              id: Number(c.id ?? 0),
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

  if (selectedTeacher) {
    return (
      <TeacherProfileScreen
        teacherId={selectedTeacher.id}
        teacherName={selectedTeacher.name}
        onBack={() => setSelectedTeacher(null)}
      />
    );
  }

  const title = kind === 'teachers' ? (teacherScoped ? 'ملفي' : 'الأساتذة') : 'الدورات';
  const emptyText = kind === 'teachers' ? (teacherScoped ? 'لا توجد بيانات لملفك.' : 'لا يوجد أساتذة.') : 'لا توجد دورات.';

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
              <AppCard
                key={`${r.id || r.title}-${i}`}
                onClick={kind === 'teachers' && r.id > 0 ? () => setSelectedTeacher({ id: r.id, name: r.title }) : undefined}
                className="py-3 px-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold text-primary-deep truncate">{r.title}</div>
                    {r.subtitle && <div className="text-[12.5px] text-muted mt-0.5 truncate">{r.subtitle}</div>}
                  </div>
                  {kind === 'teachers' && r.id > 0 && <ChevronLeft className="w-5 h-5 text-muted shrink-0" />}
                </div>
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
