import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Link2, Plus, Unlink } from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, EmptyState, ErrorRetry, LoadingView, Modal, PageHeader, inputClass } from '../components/ui';

type AccountRow = Record<string, unknown>;
type OptionItem = { id: number; label: string };

function parseOptions(raw: unknown, labelKeys: string[]): OptionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => x !== null && typeof x === 'object')
    .map((o) => {
      let label = '';
      for (const k of labelKeys) {
        if (typeof o[k] === 'string' && o[k]) {
          label = o[k] as string;
          break;
        }
      }
      return { id: Number(o.id ?? o.user_id ?? o.teacher_id ?? 0), label: label || `#${String(o.id ?? '')}` };
    })
    .filter((o) => o.id > 0);
}

export const TeacherAccountsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast, confirm } = useFeedback();
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwTarget, setPwTarget] = useState<{ row: AccountRow; value: string } | null>(null);

  const [freeAccounts, setFreeAccounts] = useState<OptionItem[]>([]);
  const [unlinkedTeachers, setUnlinkedTeachers] = useState<OptionItem[]>([]);
  const [createModal, setCreateModal] = useState<{
    teacherId: string;
    username: string;
    password: string;
    canSabr: boolean;
  } | null>(null);
  const [linkModal, setLinkModal] = useState<{ accountId: string; teacherId: string } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const body = await api.get('accounts/teachers/');
      setAccounts((Array.isArray(body.accounts) ? body.accounts : []) as AccountRow[]);
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const loadOptions = async (): Promise<boolean> => {
    if (!api) return false;
    setBusy(true);
    try {
      const opt = await api.teacherAccountOptions();
      const users = parseOptions(opt.accounts ?? opt.free_accounts ?? opt.users ?? opt.free_users, ['username', 'name']);
      const teachers = parseOptions(opt.teachers ?? opt.unlinked_teachers ?? opt.free_teachers, ['name']);
      setFreeAccounts(users);
      setUnlinkedTeachers(teachers);
      return true;
    } catch (e) {
      toast(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openCreate = async () => {
    const ok = await loadOptions();
    if (!ok) return;
    setCreateModal({ teacherId: '', username: '', password: '', canSabr: false });
  };

  const openLink = async () => {
    const ok = await loadOptions();
    if (!ok) return;
    setLinkModal({ accountId: '', teacherId: '' });
  };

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

  const getId = (a: AccountRow) => Number(a.id);

  const setSabr = (a: AccountRow, enabled: boolean) => {
    if (!api) return;
    run(
      async () => {
        await api.post(`accounts/teachers/${getId(a)}/sabr/`, { enabled });
      },
      enabled ? 'مُنحت صلاحية السبر' : 'سُحبت صلاحية السبر',
    );
  };

  const setActive = async (a: AccountRow, enabled: boolean) => {
    if (!api) return;
    if (!enabled) {
      const teacher = (a.teacher as Record<string, unknown>) ?? {};
      const ok = await confirm({
        title: 'تعطيل الحساب',
        message: `تعطيل حساب «${String(teacher.name ?? '')}»؟ سيفقد الدخول فوراً.`,
        action: 'تعطيل',
        danger: true,
      });
      if (!ok) return;
    }
    await run(
      async () => {
        await api.post(`accounts/teachers/${getId(a)}/active/`, { enabled });
      },
      enabled ? 'فُعّل الحساب' : 'عُطّل الحساب',
    );
  };

  const savePassword = async () => {
    if (!pwTarget || !api || pwTarget.value.length < 6) return;
    const { row, value } = pwTarget;
    setPwTarget(null);
    await run(
      async () => {
        await api.post(`accounts/teachers/${getId(row)}/password/`, { password: value });
      },
      'تغيّرت كلمة المرور',
    );
  };

  const handleUnlink = async (a: AccountRow) => {
    if (!api) return;
    const teacher = (a.teacher as Record<string, unknown>) ?? {};
    const ok = await confirm({
      title: 'فكّ ربط الحساب',
      message: `فكّ ربط حساب «${String(a.username ?? '')}» عن الأستاذ «${String(teacher.name ?? '')}»؟ سيبقى الحساب بلا وصول حتى يُربط من جديد.`,
      action: 'فكّ الربط',
      danger: true,
    });
    if (!ok) return;
    await run(
      async () => {
        await api.unlinkTeacherAccount(getId(a));
      },
      'تم فكّ ربط الحساب',
    );
  };

  const submitCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!api || !createModal) return;
    const tid = Number(createModal.teacherId);
    const username = createModal.username.trim();
    const password = createModal.password;
    if (!tid || !username || password.length < 6) {
      toast('اختر الأستاذ وأدخل اسم مستخدم وكلمة مرور (6 أحرف على الأقل).');
      return;
    }
    await run(async () => {
      await api.createTeacherAccount({
        teacher_id: tid,
        username,
        password,
        can_add_sabr: createModal.canSabr,
      });
      setCreateModal(null);
    }, 'أُنشئ حساب الأستاذ ورُبط به');
  };

  const submitLink = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!api || !linkModal) return;
    const aid = Number(linkModal.accountId);
    const tid = Number(linkModal.teacherId);
    if (!aid || !tid) {
      toast('اختر الحساب والأستاذ.');
      return;
    }
    await run(async () => {
      await api.linkTeacherAccount({
        account_id: aid,
        user_id: aid,
        teacher_id: tid,
      });
      setLinkModal(null);
    }, 'رُبط الحساب بالأستاذ');
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title="حسابات الأساتذة"
        onBack={onBack}
        actions={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={openLink}
              className="h-9 px-2.5 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              title="ربط حساب موجود"
            >
              <Link2 className="w-4 h-4" />
              <span className="hidden sm:inline">ربط حساب</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={openCreate}
              className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>حساب جديد</span>
            </button>
          </div>
        }
      />
      {busy && <div className="h-[3px] bg-primary/20 overflow-hidden"><div className="h-full w-1/3 bg-primary animate-pulse" /></div>}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12">
        {error && !accounts ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !accounts ? (
          <LoadingView />
        ) : accounts.length === 0 ? (
          <EmptyState message="لا توجد حسابات أساتذة." />
        ) : (
          <div className="space-y-2.5">
            {accounts.map((a) => {
              const teacher = (a.teacher as Record<string, unknown>) ?? {};
              const circles = Array.isArray(a.circles) ? a.circles.map(String) : [];
              const active = a.active === true;
              const canSabr = a.can_add_sabr === true;

              return (
                <AppCard key={getId(a)} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-bold text-primary-deep truncate">
                      {String(teacher.name ?? '')}
                    </span>
                    {!active && (
                      <span className="px-2.5 py-0.5 rounded-full bg-error-bg text-error text-xs font-bold shrink-0">
                        معطّل
                      </span>
                    )}
                  </div>
                  <div dir="ltr" className="text-[12.5px] text-muted text-right">
                    {String(a.username ?? '')}
                  </div>
                  <div className="text-[12.5px] text-muted">
                    {circles.length === 0 ? 'بلا حلقة' : circles.join('، ')}
                  </div>

                  <div className="pt-2 border-t border-accent-light/60 space-y-2">
                    <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                      <span className="text-sm text-ink">صلاحية إضافة السبر</span>
                      <input
                        type="checkbox"
                        checked={canSabr}
                        disabled={busy}
                        onChange={(e) => setSabr(a, e.target.checked)}
                        className="w-5 h-5 accent-[#B17F4A]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                      <span className="text-sm text-ink">الحساب مفعّل</span>
                      <input
                        type="checkbox"
                        checked={active}
                        disabled={busy}
                        onChange={(e) => setActive(a, e.target.checked)}
                        className="w-5 h-5 accent-[#B17F4A]"
                      />
                    </label>
                  </div>

                  <div className="pt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPwTarget({ row: a, value: '' })}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>تغيير كلمة المرور</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUnlink(a)}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-error hover:bg-error-bg px-2.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Unlink className="w-4 h-4" />
                      <span>فكّ الربط</span>
                    </button>
                  </div>
                </AppCard>
              );
            })}
          </div>
        )}
      </div>

      {pwTarget && (
        <Modal
          title="تغيير كلمة المرور"
          onClose={() => setPwTarget(null)}
          footer={
            <>
              <button type="button" onClick={() => setPwTarget(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                disabled={pwTarget.value.length < 6}
                onClick={savePassword}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50"
              >
                حفظ
              </button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePassword();
            }}
          >
            <label className="block text-xs text-muted mb-1">كلمة المرور الجديدة (6 أحرف على الأقل)</label>
            <input
              type="password"
              dir="ltr"
              autoFocus
              value={pwTarget.value}
              onChange={(e) => setPwTarget((p) => (p ? { ...p, value: e.target.value } : p))}
              className={`${inputClass} text-left`}
            />
          </form>
        </Modal>
      )}

      {createModal && (
        <Modal
          title="إنشاء حساب أستاذ"
          onClose={() => setCreateModal(null)}
          footer={
            <>
              <button type="button" onClick={() => setCreateModal(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !createModal.teacherId || !createModal.username.trim() || createModal.password.length < 6}
                onClick={() => submitCreate()}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50"
              >
                إنشاء وربط
              </button>
            </>
          }
        >
          <form onSubmit={submitCreate} className="space-y-3">
            <div>
              <label className="block text-xs text-muted mb-1">الأستاذ</label>
              <select
                value={createModal.teacherId}
                onChange={(e) => setCreateModal((m) => (m ? { ...m, teacherId: e.target.value } : m))}
                className={inputClass}
              >
                <option value="">— اختر أستاذاً —</option>
                {unlinkedTeachers.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">اسم المستخدم</label>
              <input
                type="text"
                dir="ltr"
                value={createModal.username}
                onChange={(e) => setCreateModal((m) => (m ? { ...m, username: e.target.value } : m))}
                className={`${inputClass} text-left`}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">كلمة المرور (6 أحرف على الأقل)</label>
              <input
                type="password"
                dir="ltr"
                value={createModal.password}
                onChange={(e) => setCreateModal((m) => (m ? { ...m, password: e.target.value } : m))}
                className={`${inputClass} text-left`}
              />
            </div>
            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span className="text-sm text-ink">صلاحية إضافة السبر</span>
              <input
                type="checkbox"
                checked={createModal.canSabr}
                onChange={(e) => setCreateModal((m) => (m ? { ...m, canSabr: e.target.checked } : m))}
                className="w-5 h-5 accent-[#B17F4A]"
              />
            </label>
          </form>
        </Modal>
      )}

      {linkModal && (
        <Modal
          title="ربط حساب موجود بأستاذ"
          onClose={() => setLinkModal(null)}
          footer={
            <>
              <button type="button" onClick={() => setLinkModal(null)} className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !linkModal.accountId || !linkModal.teacherId}
                onClick={() => submitLink()}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50"
              >
                ربط
              </button>
            </>
          }
        >
          <form onSubmit={submitLink} className="space-y-3">
            <div>
              <label className="block text-xs text-muted mb-1">الحساب الحر</label>
              <select
                value={linkModal.accountId}
                onChange={(e) => setLinkModal((m) => (m ? { ...m, accountId: e.target.value } : m))}
                className={inputClass}
              >
                <option value="">— اختر حساباً —</option>
                {freeAccounts.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">الأستاذ</label>
              <select
                value={linkModal.teacherId}
                onChange={(e) => setLinkModal((m) => (m ? { ...m, teacherId: e.target.value } : m))}
                className={inputClass}
              >
                <option value="">— اختر أستاذاً —</option>
                {unlinkedTeachers.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
