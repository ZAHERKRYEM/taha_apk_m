import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, EmptyState, ErrorRetry, LoadingView, Modal, PageHeader, inputClass } from '../components/ui';

type JsonMap = Record<string, unknown>;

export const ViewersScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast, confirm } = useFeedback();

  const [viewers, setViewers] = useState<JsonMap[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createModal, setCreateModal] = useState<{ username: string; name: string; password: string } | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const list = await api.viewers();
      setViewers(list);
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!api || !createModal) return;
    const username = createModal.username.trim();
    const name = createModal.name.trim();
    const password = createModal.password;
    if (!username || password.length < 6) {
      toast('أدخل اسم مستخدم وكلمة مرور (6 أحرف على الأقل).');
      return;
    }
    setBusy(true);
    try {
      const payload: JsonMap = { username, password };
      if (name) {
        payload.name = name;
        payload.first_name = name;
      }
      await api.createViewer(payload);
      setCreateModal(null);
      toast('أُنشئ حساب المشاهد');
      await load();
    } catch (err) {
      toast(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (v: JsonMap) => {
    if (!api) return;
    const id = Number(v.id ?? v.user_id ?? 0);
    if (!id) return;
    const label = String(v.name ?? v.username ?? '');
    const ok = await confirm({
      title: 'حذف حساب مشاهد',
      message: `حذف حساب «${label}»؟ سيفقد الوصول فوراً.`,
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteViewer(id);
      toast('حُذف حساب المشاهد');
      await load();
    } catch (err) {
      toast(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title="حسابات المشاهدين"
        onBack={onBack}
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={() => setCreateModal({ username: '', name: '', password: '' })}
            className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>مشاهد جديد</span>
          </button>
        }
      />

      {busy && (
        <div className="h-[3px] bg-primary/20 overflow-hidden">
          <div className="h-full w-1/3 bg-primary animate-pulse" />
        </div>
      )}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12 space-y-2.5">
        <p className="text-xs text-muted px-0.5">
          حساب المشاهد يطّلع على الإحصاءات ويضيف ويعدّل السبر لجميع الطلاب.
        </p>

        {error && !viewers ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !viewers ? (
          <LoadingView />
        ) : viewers.length === 0 ? (
          <EmptyState message="لا توجد حسابات مشاهدين بعد." icon={<Eye className="w-11 h-11" />} />
        ) : (
          <div className="space-y-2">
            {viewers.map((v, idx) => {
              const id = Number(v.id ?? v.user_id ?? idx);
              const name = String(v.name ?? v.display_name ?? v.username ?? '');
              const username = String(v.username ?? '');
              return (
                <AppCard key={id} className="py-3 px-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-bold text-primary-deep truncate">{name}</div>
                      {username && (
                        <div dir="ltr" className="text-xs text-muted text-right truncate">
                          {username}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(v)}
                      title="حذف الحساب"
                      aria-label={`حذف حساب ${name}`}
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-error hover:bg-error-bg cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </AppCard>
              );
            })}
          </div>
        )}
      </div>

      {createModal && (
        <Modal
          title="إنشاء حساب مشاهد"
          onClose={() => setCreateModal(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setCreateModal(null)}
                className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !createModal.username.trim() || createModal.password.length < 6}
                onClick={() => handleCreate()}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50"
              >
                إنشاء
              </button>
            </>
          }
        >
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs text-muted mb-1">اسم العرض (اختياري)</label>
              <input
                type="text"
                value={createModal.name}
                onChange={(e) => setCreateModal((m) => (m ? { ...m, name: e.target.value } : m))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">اسم المستخدم</label>
              <input
                type="text"
                dir="ltr"
                autoFocus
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
          </form>
        </Modal>
      )}
    </div>
  );
};
