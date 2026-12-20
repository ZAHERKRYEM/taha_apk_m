import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import type { TeacherRef } from '../core/api';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, EmptyState, ErrorRetry, LoadingView, Modal, PageHeader, inputClass } from '../components/ui';
import { TeacherProfileScreen } from './TeacherProfileScreen';

export const TeachersAdminScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast, confirm } = useFeedback();
  const [teachers, setTeachers] = useState<TeacherRef[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [menuTarget, setMenuTarget] = useState<TeacherRef | null>(null);
  const [profileTarget, setProfileTarget] = useState<TeacherRef | null>(null);
  const [formState, setFormState] = useState<{ teacher: TeacherRef | null; name: string; phone: string } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const list = await api.teachers();
      setTeachers(list);
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (op: () => Promise<void>, success: string) => {
    setBusy(true);
    try {
      await op();
      toast(success);
      await load();
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveForm = async () => {
    if (!formState || !api || !formState.name.trim()) return;
    const fs = formState;
    setFormState(null);
    if (!fs.teacher) {
      await run(() => api.createTeacher(fs.name, fs.phone), 'أُضيف الأستاذ');
    } else {
      await run(() => api.updateTeacher(fs.teacher!.id, fs.name, fs.phone), 'حُفظ التعديل');
    }
  };

  const handleDelete = async (t: TeacherRef) => {
    setMenuTarget(null);
    if (!api) return;
    if (t.circleCount > 0) {
      toast(`لا يمكن حذف «${t.name}» لأنه مرتبط بـ ${t.circleCount} حلقة — أزِل ربطه أولاً.`);
      return;
    }
    const ok = await confirm({
      title: 'حذف الأستاذ',
      message: `حذف «${t.name}»؟`,
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    await run(() => api.deleteTeacher(t.id), 'حُذف الأستاذ');
  };

  const trimmed = q.trim();
  const list = teachers ? (trimmed ? teachers.filter((t) => t.name.includes(trimmed)) : teachers) : null;

  if (profileTarget) {
    return (
      <TeacherProfileScreen
        teacherId={profileTarget.id}
        teacherName={profileTarget.name}
        onBack={() => setProfileTarget(null)}
      />
    );
  }

  return (
    <div className="min-h-full">
      <PageHeader
        title="إدارة الأساتذة"
        onBack={onBack}
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={() => setFormState({ teacher: null, name: '', phone: '' })}
            className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>أستاذ جديد</span>
          </button>
        }
      />

      {busy && <div className="h-[3px] bg-primary/20 overflow-hidden"><div className="h-full w-1/3 bg-primary animate-pulse" /></div>}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-14">
        {error && !teachers ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !list ? (
          <LoadingView />
        ) : (
          <>
            <div className="relative mb-3">
              <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="بحث بالاسم"
                className={`${inputClass} pr-10`}
              />
            </div>

            {list.length === 0 ? (
              <EmptyState message={teachers!.length === 0 ? 'لا يوجد أساتذة بعد.' : 'لا نتائج مطابقة.'} />
            ) : (
              <div className="space-y-2">
                {list.map((t) => (
                  <AppCard key={t.id} onClick={() => setMenuTarget(t)} className="py-3 px-3.5">
                    <div className="text-[15px] font-bold text-primary-deep">{t.name}</div>
                    <div className="text-[12.5px] text-muted mt-0.5 tabular-nums">
                      {[t.circleCount > 0 ? `${t.circleCount} حلقة` : 'بلا حلقة', t.phone].filter(Boolean).join(' • ')}
                    </div>
                  </AppCard>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {menuTarget && (
        <Modal title={menuTarget.name} onClose={() => setMenuTarget(null)}>
          <div className="divide-y divide-accent-light/60">
            <button
              type="button"
              onClick={() => {
                const t = menuTarget;
                setMenuTarget(null);
                setProfileTarget(t);
              }}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <UserCheck className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">ملف الأستاذ والحضور</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const t = menuTarget;
                setMenuTarget(null);
                setFormState({ teacher: t, name: t.name, phone: t.phone });
              }}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <Pencil className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">تعديل</span>
            </button>
            <button
              type="button"
              onClick={() => handleDelete(menuTarget)}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-error-bg rounded-lg cursor-pointer"
            >
              <Trash2 className="w-5 h-5 text-error" />
              <span className="text-sm font-medium text-error">حذف</span>
            </button>
          </div>
        </Modal>
      )}

      {formState && (
        <Modal
          title={formState.teacher ? 'تعديل الأستاذ' : 'إضافة أستاذ'}
          onClose={() => setFormState(null)}
          footer={
            <>
              <button type="button" onClick={() => setFormState(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                disabled={!formState.name.trim()}
                onClick={saveForm}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                حفظ
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-muted mb-1">اسم الأستاذ</label>
              <input
                type="text"
                value={formState.name}
                onChange={(e) => setFormState((f) => (f ? { ...f, name: e.target.value } : f))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">رقم الهاتف (اختياري)</label>
              <input
                type="tel"
                dir="ltr"
                value={formState.phone}
                onChange={(e) => setFormState((f) => (f ? { ...f, phone: e.target.value } : f))}
                className={`${inputClass} text-left`}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
