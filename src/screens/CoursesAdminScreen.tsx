import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import type { TeacherRef } from '../core/api';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import {
  AppCard,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  Spinner,
  inputClass,
  primaryBtnClass,
} from '../components/ui';

interface CourseRow {
  name: string;
  students: number;
  teachers: string[];
}

export const CoursesAdminScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast } = useFeedback();
  const [rows, setRows] = useState<CourseRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const body = await api.get('courses/');
      const list = (Array.isArray(body.courses) ? body.courses : []) as Record<string, unknown>[];
      setRows(
        list.map((c) => {
          const ts = (Array.isArray(c.teachers) ? c.teachers : []) as Record<string, unknown>[];
          return {
            name: String(c.name ?? ''),
            students: Number(c.student_count ?? 0),
            teachers: ts.map((t) => String(t.name ?? '')),
          };
        }),
      );
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  if (adding) {
    return (
      <CourseFormView
        onClose={(saved) => {
          setAdding(false);
          if (saved) {
            toast('أُضيفت الدورة');
            load();
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-full">
      <PageHeader
        title="إدارة الدورات"
        onBack={onBack}
        actions={
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>دورة جديدة</span>
          </button>
        }
      />

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-14">
        {error && !rows ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !rows ? (
          <LoadingView />
        ) : rows.length === 0 ? (
          <EmptyState message="لا توجد دورات بعد." />
        ) : (
          <div className="space-y-2">
            {rows.map((r, i) => (
              <AppCard key={`${r.name}-${i}`} className="py-3 px-3.5">
                <div className="text-[15px] font-bold text-primary-deep">{r.name}</div>
                <div className="text-[12.5px] text-muted mt-0.5 tabular-nums">
                  {[`${r.students} طالب`, r.teachers.length > 0 ? r.teachers.join('، ') : ''].filter(Boolean).join(' • ')}
                </div>
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const CourseFormView: React.FC<{ onClose: (saved: boolean) => void }> = ({ onClose }) => {
  const { api } = useAuth();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [newTeacher, setNewTeacher] = useState('');
  const [teachers, setTeachers] = useState<TeacherRef[]>([]);
  const [pickedTeachers, setPickedTeachers] = useState<number[]>([]);
  const [students, setStudents] = useState<Record<number, string>>({});
  const [pickingStudents, setPickingStudents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      ?.teachers()
      .then(setTeachers)
      .catch(() => {});
  }, [api]);

  const toggleTeacher = (id: number) => {
    setPickedTeachers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api) return;
    if (!name.trim()) {
      setError('اكتب اسم الدورة.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createCourse({
        name,
        description: desc,
        teacherIds: pickedTeachers,
        newTeacherName: newTeacher,
        studentIds: Object.keys(students).map(Number),
      });
      onClose(true);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  if (pickingStudents) {
    return (
      <StudentPickerView
        initial={students}
        onDone={(selected) => {
          setStudents(selected);
          setPickingStudents(false);
        }}
      />
    );
  }

  const selectedCount = Object.keys(students).length;

  return (
    <div className="min-h-full">
      <PageHeader title="دورة جديدة" onBack={() => onClose(false)} />
      <form onSubmit={handleSave} className="max-w-xl mx-auto px-4 pt-4 pb-12 space-y-3">
        <div>
          <label className="block text-xs font-medium text-muted mb-1">اسم الدورة / الدرس</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">وصف مختصر (اختياري)</label>
          <input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} className={inputClass} />
        </div>

        <SectionTitle text="الأساتذة / المحاضرون" />
        {teachers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {teachers.map((t) => {
              const selected = pickedTeachers.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTeacher(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-primary border-primary text-white font-bold'
                      : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">أو أستاذ جديد (يُنشأ باسمه)</label>
          <input type="text" value={newTeacher} onChange={(e) => setNewTeacher(e.target.value)} className={inputClass} />
        </div>

        <SectionTitle text="الطلاب المشاركون" />
        <button
          type="button"
          onClick={() => setPickingStudents(true)}
          className="w-full min-h-[44px] rounded-xl border border-primary text-primary-dark text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-bg-alt transition-colors cursor-pointer"
        >
          <Users className="w-4.5 h-4.5" />
          <span>{selectedCount === 0 ? 'اختيار الطلاب' : `تم اختيار ${selectedCount} — تعديل`}</span>
        </button>

        {error && (
          <div className="rounded-[10px] bg-error-bg px-3 py-2 text-[12.5px] text-error">{error}</div>
        )}

        <div className="pt-2">
          <button type="submit" disabled={busy} className={primaryBtnClass}>
            {busy ? <Spinner className="w-5 h-5 border-white/40 border-t-white" /> : 'حفظ الدورة'}
          </button>
        </div>
      </form>
    </div>
  );
};

const StudentPickerView: React.FC<{
  initial: Record<number, string>;
  onDone: (selected: Record<number, string>) => void;
}> = ({ initial, onDone }) => {
  const { api } = useAuth();
  const [selected, setSelected] = useState<Record<number, string>>({ ...initial });
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [items, setItems] = useState<{ id: number; name: string; circle: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const search = useCallback(async () => {
    if (!api) return;
    setLoading(true);
    setError(null);
    try {
      const page = await api.students({ q: debouncedQ, limit: 100 });
      setItems(page.students.map((s) => ({ id: s.id, name: s.name, circle: s.circleName })));
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, debouncedQ]);

  useEffect(() => {
    search();
  }, [search]);

  const toggle = (id: number, name: string) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (id in next) delete next[id];
      else next[id] = name;
      return next;
    });
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title={`الطلاب (${Object.keys(selected).length})`}
        onBack={() => onDone(selected)}
        actions={
          <button
            type="button"
            onClick={() => onDone(selected)}
            className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer"
          >
            تم
          </button>
        }
      />
      <div className="max-w-3xl mx-auto px-4 pt-3 pb-10">
        <div className="relative mb-3">
          <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث باسم الطالب"
            className={`${inputClass} pr-10`}
          />
        </div>

        {error ? (
          <ErrorRetry message={error} onRetry={search} />
        ) : loading ? (
          <LoadingView />
        ) : items.length === 0 ? (
          <EmptyState message="لا نتائج." />
        ) : (
          <AppCard className="p-0 divide-y divide-accent-light/60 overflow-hidden">
            {items.map((s) => {
              const checked = s.id in selected;
              return (
                <label
                  key={s.id}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-bg/70 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(s.id, s.name)}
                    className="w-4.5 h-4.5 accent-[#B17F4A]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{s.name}</div>
                    {s.circle && <div className="text-xs text-muted truncate">{s.circle}</div>}
                  </div>
                </label>
              );
            })}
          </AppCard>
        )}
      </div>
    </div>
  );
};
