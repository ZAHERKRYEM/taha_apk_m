import React, { useState } from 'react';
import { Check, MessageCircle, Pencil, Phone, Plus, Trash2, X } from 'lucide-react';
import type { AdminApi } from '../core/api';
import { PHONE_RELATIONS, PhoneEntry, PhonePreviewResult, StudentItem } from '../core/appModels';
import { errText } from '../core/util';
import { useFeedback } from './Feedback';
import { Spinner } from './ui';

interface InlinePhoneEditorProps {
  api: AdminApi;
  student: StudentItem;
  relations: string[];
  canEdit: boolean;
  onUpdated: (studentId: number, phones: PhoneEntry[]) => void;
}

type DraftState =
  | { mode: 'add'; number: string; label: string; priority: string }
  | { mode: 'edit'; key: string; number: string; label: string }
  | { mode: 'delete'; key: string; display: string };

export const InlinePhoneEditor: React.FC<InlinePhoneEditorProps> = ({
  api,
  student,
  relations,
  canEdit,
  onUpdated,
}) => {
  const { toast } = useFeedback();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [preview, setPreview] = useState<PhonePreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const relOptions = relations.length > 0 ? relations : [...PHONE_RELATIONS];
  const waNumber = (raw: string) => raw.replace(/[^0-9]/g, '');
  const telNumber = (raw: string) => raw.replace(/[^\d+]/g, '');

  const cancelAll = () => {
    setDraft(null);
    setPreview(null);
    setError(null);
  };

  const requestPreview = async (d: DraftState) => {
    setBusy(true);
    setError(null);
    try {
      let res: PhonePreviewResult;
      if (d.mode === 'add') {
        if (!d.number.trim()) {
          setError('أدخل رقم الهاتف أولاً.');
          setBusy(false);
          return;
        }
        res = await api.previewStudentPhone(student.id, {
          action: 'add',
          number: d.number.trim(),
          label: d.label,
          priority: d.priority || 'auto',
        });
      } else if (d.mode === 'edit') {
        if (!d.number.trim()) {
          setError('أدخل رقم الهاتف أولاً.');
          setBusy(false);
          return;
        }
        res = await api.previewStudentPhone(student.id, {
          action: 'edit',
          key: d.key,
          number: d.number.trim(),
          label: d.label,
        });
      } else {
        res = await api.previewStudentPhone(student.id, {
          action: 'delete',
          key: d.key,
        });
      }
      setPreview(res);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmChange = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.confirmStudentPhone(student.id, preview.token);
      onUpdated(student.id, updated);
      toast('تم حفظ تعديل الرقم بنجاح.');
      cancelAll();
    } catch (e) {
      const msg = errText(e);
      setError(msg);
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {/* Existing phone rows */}
      {student.phones.length > 0 && (
        <div className="divide-y divide-accent-light/60 border-t border-accent-light/60 pt-1">
          {student.phones.map((ph) => {
            const isEditingThis = draft?.mode === 'edit' && draft.key === ph.key;
            return (
              <div key={`${ph.key}-${ph.number}`} className="py-1.5 space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    {ph.label && <div className="text-[11px] text-muted">{ph.label}</div>}
                    <div dir="ltr" className="text-sm font-semibold text-ink text-right tabular-nums">
                      {ph.display}
                    </div>
                  </div>
                  <a
                    href={`tel:${telNumber(ph.number)}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                    title="اتصال"
                    aria-label={`اتصال بـ ${student.name}`}
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                  <a
                    href={`https://wa.me/${waNumber(ph.number)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                    title="واتساب"
                    aria-label={`واتساب ${student.name}`}
                  >
                    <MessageCircle className="w-4 h-4" />
                  </a>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setPreview(null);
                          setError(null);
                          setDraft({ mode: 'edit', key: ph.key, number: ph.number, label: ph.label || '' });
                        }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-primary-dark hover:bg-bg-alt cursor-pointer"
                        title="تعديل الرقم"
                        aria-label={`تعديل رقم ${student.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const d: DraftState = { mode: 'delete', key: ph.key, display: ph.display };
                          setDraft(d);
                          void requestPreview(d);
                        }}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-error hover:bg-error-bg cursor-pointer"
                        title="حذف الرقم"
                        aria-label={`حذف رقم ${student.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>

                {isEditingThis && !preview && (
                  <div className="rounded-xl bg-bg-alt p-2.5 space-y-2 border border-accent-light">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="tel"
                        dir="ltr"
                        value={draft.number}
                        onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                        placeholder="+9639..."
                        className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 text-left"
                      />
                      <select
                        value={draft.label}
                        onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                        className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      >
                        <option value="">— صلة القرابة —</option>
                        {draft.label && !relOptions.includes(draft.label) && (
                          <option value={draft.label}>{draft.label} (حالي)</option>
                        )}
                        {relOptions.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={cancelAll}
                        className="h-8 px-2.5 rounded-lg text-xs text-muted hover:bg-white cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => requestPreview(draft)}
                        className="h-8 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {busy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Check className="w-3.5 h-3.5" />}
                        <span>معاينة التعديل</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add new phone button / inline form */}
      {canEdit && !draft && (
        <button
          type="button"
          onClick={() => {
            setPreview(null);
            setError(null);
            setDraft({ mode: 'add', number: '', label: 'والد', priority: 'auto' });
          }}
          className="w-full h-9 rounded-lg border border-dashed border-primary/50 text-primary-dark hover:bg-bg-alt text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة رقم</span>
        </button>
      )}

      {draft?.mode === 'add' && !preview && (
        <div className="rounded-xl bg-bg-alt p-2.5 space-y-2 border border-accent-light">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="tel"
              dir="ltr"
              value={draft.number}
              onChange={(e) => setDraft({ ...draft, number: e.target.value })}
              placeholder="مثال: 0912345678"
              className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 text-left"
            />
            <select
              value={draft.label}
              onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            >
              <option value="">— صلة القرابة —</option>
              {relOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={cancelAll}
              className="h-8 px-2.5 rounded-lg text-xs text-muted hover:bg-white cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => requestPreview(draft)}
              className="h-8 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Check className="w-3.5 h-3.5" />}
              <span>معاينة الإضافة</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmation preview banner */}
      {preview && (
        <div className="rounded-xl bg-warning-bg border border-warning/50 p-2.5 space-y-2">
          <div className="text-xs font-bold text-ink leading-relaxed">{preview.description || 'تأكيد تغيير الرقم؟'}</div>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={cancelAll}
              className="h-8 px-2.5 rounded-lg text-xs text-muted bg-white/80 hover:bg-white inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={confirmChange}
              className="h-8 px-3 rounded-lg bg-success text-white text-xs font-bold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {busy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Check className="w-3.5 h-3.5" />}
              <span>تأكيد وحفظ</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-error-bg border border-error/40 px-2.5 py-1.5 text-[11.5px] text-error">
          {error}
        </div>
      )}
    </div>
  );
};
