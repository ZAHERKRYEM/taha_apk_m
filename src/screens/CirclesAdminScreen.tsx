import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import type { TeacherRef } from '../core/api';
import { CircleSummary } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText, isoDate, today } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, EmptyState, ErrorRetry, LoadingView, Modal, PageHeader, inputClass } from '../components/ui';

export const CirclesAdminScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast, confirm } = useFeedback();
  const [circles, setCircles] = useState<CircleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [menuCircle, setMenuCircle] = useState<CircleSummary | null>(null);
  const [formState, setFormState] = useState<{
    circle: CircleSummary | null;
    name: string;
    desc: string;
    wa: string;
    teacherId: number | null;
    newTeacher: string;
    teachers: TeacherRef[];
  } | null>(null);
  const [teacherSheet, setTeacherSheet] = useState<CircleSummary | null>(null);
  const [assignTeacher, setAssignTeacher] = useState<{
    circle: CircleSummary;
    mode: 'permanent' | 'temporary';
    teachers: TeacherRef[];
    pickedId: number | null;
    newName: string;
  } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const list = await api.circles();
      setCircles(list);
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (op: () => Promise<unknown>, success?: string): Promise<boolean> => {
    setBusy(true);
    try {
      await op();
      if (success) toast(success);
      await load();
      return true;
    } catch (e) {
      toast(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const reorder = async (fromIdx: number, toIdx: number) => {
    if (!circles || !api || fromIdx === toIdx || toIdx < 0 || toIdx >= circles.length) return;
    const next = [...circles];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setCircles(next);
    const ok = await run(() => api.reorderCircles(next.map((c) => c.id)));
    if (!ok) await load();
  };

  const openForm = async (circle: CircleSummary | null) => {
    setMenuCircle(null);
    let teachers: TeacherRef[] = [];
    if (!circle && api) {
      try {
        teachers = await api.teachers();
      } catch {
        // optional
      }
    }
    setFormState({
      circle,
      name: circle?.name ?? '',
      desc: circle?.description ?? '',
      wa: '',
      teacherId: circle?.teacher?.id ?? null,
      newTeacher: '',
      teachers,
    });
  };

  const saveForm = async () => {
    if (!formState || !api || !formState.name.trim()) return;
    const fs = formState;
    setFormState(null);
    if (!fs.circle) {
      await run(
        () =>
          api.createCircle({
            name: fs.name,
            displayOrder: (circles?.length ?? 0) + 1,
            description: fs.desc,
            teacherId: fs.newTeacher.trim() ? null : fs.teacherId,
            newTeacherName: fs.newTeacher,
            whatsappInvite: fs.wa,
          }),
        'أُضيفت الحلقة',
      );
    } else {
      await run(
        () => api.updateCircle(fs.circle!.id, fs.name, fs.desc, fs.wa),
        'حُفظ التعديل',
      );
    }
  };

  const handleTeacherChoice = async (circle: CircleSummary, choice: 'permanent' | 'temporary' | 'cancel_sub' | 'clear') => {
    setTeacherSheet(null);
    if (!api) return;
    if (choice === 'clear') {
      const ok = await confirm({
        title: 'إزالة الأستاذ',
        message: `إزالة أستاذ «${circle.name}»؟`,
        action: 'إزالة',
        danger: true,
      });
      if (!ok) return;
      await run(() => api.setCircleTeacher(circle.id, { mode: 'clear' }), 'أُزيل الأستاذ');
      return;
    }
    if (choice === 'cancel_sub') {
      await run(() => api.setCircleTeacher(circle.id, { mode: 'temporary' }), 'أُلغي البديل');
      return;
    }
    try {
      const teachers = await api.teachers();
      setAssignTeacher({ circle, mode: choice, teachers, pickedId: null, newName: '' });
    } catch (e) {
      toast(errText(e));
    }
  };

  const saveAssignedTeacher = async () => {
    if (!assignTeacher || !api) return;
    const at = assignTeacher;
    if (at.pickedId == null && !at.newName.trim()) return;
    setAssignTeacher(null);
    await run(
      () =>
        api.setCircleTeacher(at.circle.id, {
          mode: at.mode,
          teacherId: at.newName.trim() ? null : at.pickedId,
          newTeacherName: at.newName,
          date: at.mode === 'temporary' ? isoDate(today()) : undefined,
        }),
      'حُفظ الربط',
    );
  };

  const handleDelete = async (c: CircleSummary) => {
    setMenuCircle(null);
    if (!api) return;
    const msg =
      c.studentCount > 0
        ? `ستُحذف «${c.name}» ويبقى طلابها (${c.studentCount}) بلا حلقة، وسجلاتهم محفوظة. متابعة؟`
        : `حذف «${c.name}»؟`;
    const ok = await confirm({ title: 'حذف الحلقة', message: msg, action: 'حذف', danger: true });
    if (!ok) return;
    let moved = 0;
    const success = await run(async () => {
      moved = await api.deleteCircle(c.id);
    });
    if (success) toast(moved > 0 ? `حُذفت الحلقة وبقي ${moved} طالب بلا حلقة` : 'حُذفت الحلقة');
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title="إدارة الحلقات"
        onBack={onBack}
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={() => openForm(null)}
            className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>حلقة جديدة</span>
          </button>
        }
      />

      {busy && <div className="h-[3px] bg-primary/20 overflow-hidden"><div className="h-full w-1/3 bg-primary animate-pulse" /></div>}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-14">
        {error && !circles ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !circles ? (
          <LoadingView />
        ) : circles.length === 0 ? (
          <EmptyState message="لا توجد حلقات بعد." />
        ) : (
          <div className="space-y-2">
            {circles.map((c, idx) => {
              const teacher = c.substitute
                ? `${c.teacher?.name ?? 'بلا أستاذ'} • بديل مؤقت: ${c.substitute.name}`
                : (c.teacher?.name ?? 'بلا أستاذ');
              return (
                <div
                  key={c.id}
                  draggable={!busy}
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx != null) reorder(dragIdx, idx);
                    setDragIdx(null);
                  }}
                >
                  <AppCard onClick={() => setMenuCircle(c)} className="py-3 px-3.5">
                    <div className="flex items-center gap-2">
                      <GripVertical className="w-4.5 h-4.5 text-muted/70 shrink-0 cursor-grab hidden sm:block" />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-bold text-primary-deep truncate">{c.name}</div>
                        <div className="text-[12.5px] text-muted truncate tabular-nums">
                          {teacher} • {c.studentCount} طالب
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={busy || idx === 0}
                          onClick={() => reorder(idx, idx - 1)}
                          aria-label="تحريك لأعلى"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:bg-bg-alt disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || idx === circles.length - 1}
                          onClick={() => reorder(idx, idx + 1)}
                          aria-label="تحريك لأسفل"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:bg-bg-alt disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </AppCard>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Menu modal */}
      {menuCircle && (
        <Modal title={menuCircle.name} onClose={() => setMenuCircle(null)}>
          <div className="divide-y divide-accent-light/60">
            <button
              type="button"
              onClick={() => openForm(menuCircle)}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <Pencil className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">تعديل الاسم والوصف</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const c = menuCircle;
                setMenuCircle(null);
                setTeacherSheet(c);
              }}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <UserCheck className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">الأستاذ</span>
            </button>
            <button
              type="button"
              onClick={() => handleDelete(menuCircle)}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-error-bg rounded-lg cursor-pointer"
            >
              <Trash2 className="w-5 h-5 text-error" />
              <span className="text-sm font-medium text-error">حذف الحلقة</span>
            </button>
          </div>
        </Modal>
      )}

      {/* Teacher options */}
      {teacherSheet && (
        <Modal title={`أستاذ «${teacherSheet.name}»`} onClose={() => setTeacherSheet(null)}>
          <div className="divide-y divide-accent-light/60">
            <button
              type="button"
              onClick={() => handleTeacherChoice(teacherSheet, 'permanent')}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <UserCheck className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">تعيين الأستاذ المسؤول</span>
            </button>
            <button
              type="button"
              onClick={() => handleTeacherChoice(teacherSheet, 'temporary')}
              className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
            >
              <ArrowLeftRight className="w-5 h-5 text-primary-dark" />
              <span className="text-sm font-medium text-ink">أستاذ بديل لهذا اليوم</span>
            </button>
            {teacherSheet.substitute && (
              <button
                type="button"
                onClick={() => handleTeacherChoice(teacherSheet, 'cancel_sub')}
                className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-bg-alt rounded-lg cursor-pointer"
              >
                <Undo2 className="w-5 h-5 text-primary-dark" />
                <span className="text-sm font-medium text-ink">إلغاء البديل</span>
              </button>
            )}
            {teacherSheet.teacher && (
              <button
                type="button"
                onClick={() => handleTeacherChoice(teacherSheet, 'clear')}
                className="w-full py-3 px-2 flex items-center gap-3 text-right hover:bg-error-bg rounded-lg cursor-pointer"
              >
                <UserMinus className="w-5 h-5 text-error" />
                <span className="text-sm font-medium text-error">إزالة الأستاذ</span>
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* Circle Add/Edit Modal */}
      {formState && (
        <Modal
          title={formState.circle ? 'تعديل الحلقة' : 'إضافة حلقة'}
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
              <label className="block text-xs text-muted mb-1">اسم الحلقة</label>
              <input
                type="text"
                value={formState.name}
                onChange={(e) => setFormState((f) => (f ? { ...f, name: e.target.value } : f))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">وصف مختصر (اختياري)</label>
              <input
                type="text"
                value={formState.desc}
                onChange={(e) => setFormState((f) => (f ? { ...f, desc: e.target.value } : f))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">رابط مجموعة واتساب</label>
              <input
                type="url"
                dir="ltr"
                placeholder={formState.circle ? 'اتركه فارغاً لعدم التغيير' : 'اختياري'}
                value={formState.wa}
                onChange={(e) => setFormState((f) => (f ? { ...f, wa: e.target.value } : f))}
                className={`${inputClass} text-left`}
              />
            </div>
            {!formState.circle && (
              <>
                <div>
                  <label className="block text-xs text-muted mb-1">الأستاذ المسؤول</label>
                  <select
                    value={formState.teacherId ?? ''}
                    onChange={(e) =>
                      setFormState((f) => (f ? { ...f, teacherId: e.target.value ? Number(e.target.value) : null } : f))
                    }
                    className={inputClass}
                  >
                    <option value="">بدون أستاذ</option>
                    {formState.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-muted mb-1">أو أستاذ جديد (يُنشأ باسمه)</label>
                  <input
                    type="text"
                    value={formState.newTeacher}
                    onChange={(e) => setFormState((f) => (f ? { ...f, newTeacher: e.target.value } : f))}
                    className={inputClass}
                  />
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Assign Teacher Modal */}
      {assignTeacher && (
        <Modal
          title={assignTeacher.mode === 'permanent' ? 'الأستاذ المسؤول' : 'بديل اليوم'}
          onClose={() => setAssignTeacher(null)}
          footer={
            <>
              <button type="button" onClick={() => setAssignTeacher(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                disabled={assignTeacher.pickedId == null && !assignTeacher.newName.trim()}
                onClick={saveAssignedTeacher}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                حفظ
              </button>
            </>
          }
        >
          <div className="space-y-3">
            {assignTeacher.mode === 'temporary' && (
              <div className="rounded-xl bg-bg-alt border border-accent-light px-3 py-2 text-xs text-muted leading-relaxed">
                يُربط حساب الأستاذ البديل بهذه الحلقة مؤقتاً لليوم فقط دون استبدال الأستاذ الأساسي
                {assignTeacher.circle.teacher ? ` (${assignTeacher.circle.teacher.name})` : ''}، وتظهر الحلقة بالتوازي مع حلقة البديل.
              </div>
            )}
            <div>
              <label className="block text-xs text-muted mb-1">اختر أستاذاً</label>
              <select
                value={assignTeacher.pickedId ?? ''}
                onChange={(e) =>
                  setAssignTeacher((a) => (a ? { ...a, pickedId: e.target.value ? Number(e.target.value) : null } : a))
                }
                className={inputClass}
              >
                <option value="">— اختر أستاذاً —</option>
                {assignTeacher.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">أو أستاذ جديد (يُنشأ باسمه)</label>
              <input
                type="text"
                value={assignTeacher.newName}
                onChange={(e) => setAssignTeacher((a) => (a ? { ...a, newName: e.target.value } : a))}
                className={inputClass}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
