import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, EmptyState, ErrorRetry, LoadingView, Modal, PageHeader, inputClass } from '../components/ui';

type AccountRow = Record<string, unknown>;

export const TeacherAccountsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast, confirm } = useFeedback();
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pwTarget, setPwTarget] = useState<{ row: AccountRow; value: string } | null>(null);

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

  return (
    <div className="min-h-full">
      <PageHeader title="حسابات الأساتذة" onBack={onBack} />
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

                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPwTarget({ row: a, value: '' })}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>تغيير كلمة المرور</span>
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
    </div>
  );
};
