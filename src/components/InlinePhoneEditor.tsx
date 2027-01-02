import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminApi } from '../core/api';
import {
  PHONE_RELATIONS,
  PhoneEntry,
  PhonePreviewResult,
  StudentItem,
  computeMovePriority,
  isUnsupportedPhoneActionError,
} from '../core/appModels';
import { errText } from '../core/util';
import { useFeedback } from './Feedback';
import { Modal, Spinner } from './ui';

interface InlinePhoneEditorProps {
  api: AdminApi;
  student: StudentItem;
  allStudents?: StudentItem[];
  relations: string[];
  canEdit: boolean;
  onUpdated: (studentId: number, phones: PhoneEntry[]) => void;
}

type DraftState =
  | { mode: 'add'; number: string; label: string; priority: string }
  | { mode: 'edit'; key: string; number: string; label: string; priority: string }
  | { mode: 'delete'; key: string; display: string }
  | { mode: 'move'; key: string; direction: 'up' | 'down'; priority: string };

export const InlinePhoneEditor: React.FC<InlinePhoneEditorProps> = ({
  api,
  student,
  allStudents,
  relations,
  canEdit,
  onUpdated,
}) => {
  const { toast } = useFeedback();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [preview, setPreview] = useState<PhonePreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Copy from another student modal state
  const [copyOpen, setCopyOpen] = useState(false);
  const [copySearch, setCopySearch] = useState('');
  const [sourceStudentId, setSourceStudentId] = useState<number | null>(null);
  const [selectedPhoneKeys, setSelectedPhoneKeys] = useState<string[]>([]);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const relOptions = useMemo(() => {
    const base = relations.length > 0 ? [...relations] : [...PHONE_RELATIONS];
    if (!base.includes('الطالب نفسه')) base.push('الطالب نفسه');
    return base;
  }, [relations]);

  const copyCandidates = useMemo(() => {
    if (!allStudents) return [];
    const q = copySearch.trim();
    return allStudents.filter((s) => {
      if (s.id === student.id || s.phones.length === 0) return false;
      if (q && !`${s.name} ${s.circleName}`.includes(q)) return false;
      return true;
    });
  }, [allStudents, student.id, copySearch]);

  const hasAnyCopySource = useMemo(
    () => !!allStudents && allStudents.some((s) => s.id !== student.id && s.phones.length > 0),
    [allStudents, student.id],
  );

  const sourceStudent = useMemo(
    () => (sourceStudentId != null ? allStudents?.find((s) => s.id === sourceStudentId) ?? null : null),
    [allStudents, sourceStudentId],
  );

  const waNumber = (raw: string) => raw.replace(/[^0-9]/g, '');
  const telNumber = (raw: string) => raw.replace(/[^\d+]/g, '');
  const nextPriority = String(student.phones.length + 1);

  const cancelAll = () => {
    setDraft(null);
    setPreview(null);
    setError(null);
  };

  const openCopyModal = () => {
    setCopyOpen(true);
    setCopySearch('');
    setSourceStudentId(null);
    setSelectedPhoneKeys([]);
    setCopyError(null);
  };

  const selectSourceStudent = (s: StudentItem) => {
    setSourceStudentId(s.id);
    setCopyError(null);
    // Pre-select parent/family numbers and leave "الطالب نفسه" unchecked by default
    const preselected = s.phones
      .filter((p) => p.label !== 'الطالب نفسه')
      .map((p) => p.key);
    setSelectedPhoneKeys(preselected.length > 0 ? preselected : s.phones.map((p) => p.key));
  };

  const toggleCopyPhoneKey = (key: string) => {
    setSelectedPhoneKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleCopySelected = async () => {
    if (!sourceStudent || selectedPhoneKeys.length === 0 || copyBusy) return;
    const toCopy = sourceStudent.phones.filter((p) => selectedPhoneKeys.includes(p.key));
    if (toCopy.length === 0) return;

    setCopyBusy(true);
    setCopyError(null);
    let currentPhones = [...student.phones];
    let copiedCount = 0;

    try {
      for (const ph of toCopy) {
        const priority = String(currentPhones.length + 1);
        const prev = await api.previewStudentPhone(student.id, {
          action: 'add',
          number: ph.number || ph.display,
          label: ph.label || 'والد',
          priority,
        });
        currentPhones = await api.confirmStudentPhone(student.id, prev.token);
        copiedCount++;
      }
      onUpdated(student.id, currentPhones);
      toast(`تم نسخ ${copiedCount} رقم بنجاح من ${sourceStudent.name}.`);
      setCopyOpen(false);
    } catch (e) {
      if (copiedCount > 0) {
        onUpdated(student.id, currentPhones);
        setCopyError(`تم نسخ ${copiedCount} رقم ثم حدث خطأ: ${errText(e)}`);
      } else {
        setCopyError(errText(e));
      }
    } finally {
      setCopyBusy(false);
    }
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
          priority: d.priority || nextPriority,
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
          priority: d.priority,
        });
      } else if (d.mode === 'move') {
        try {
          res = await api.previewStudentPhone(student.id, {
            action: 'move',
            key: d.key,
            direction: d.direction,
            priority: d.priority,
          });
        } catch (moveErr) {
          const phone = student.phones.find((p) => p.key === d.key);
          if (!phone || !isUnsupportedPhoneActionError(errText(moveErr))) {
            throw moveErr;
          }
          res = await api.previewStudentPhone(student.id, {
            action: 'edit',
            key: d.key,
            number: phone.number || phone.display,
            label: phone.label || 'والد',
            priority: d.priority,
          });
        }
      } else {
        res = await api.previewStudentPhone(student.id, {
          action: 'delete',
          key: d.key,
        });
      }
      setPreview(res);
    } catch (e) {
      setError(errText(e));
      if (d.mode === 'move' || d.mode === 'delete') {
        setDraft(null);
      }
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
      if (draft?.mode === 'move' || draft?.mode === 'delete') {
        setDraft(null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {/* Existing phone rows */}
      {student.phones.length > 0 && (
        <div className="divide-y divide-accent-light/60 border-t border-accent-light/60 pt-1">
          {student.phones.map((ph, idx) => {
            const isEditingThis = draft?.mode === 'edit' && draft.key === ph.key;
            const canMoveUp = idx > 0;
            const canMoveDown = idx < student.phones.length - 1;
            return (
              <div key={`${ph.key}-${ph.number}`} className="py-1.5 space-y-2">
                <div className="flex items-center gap-1">
                  {canEdit && student.phones.length > 1 && (
                    <div className="flex flex-col gap-0.5 shrink-0 ml-0.5">
                      <button
                        type="button"
                        disabled={!canMoveUp || busy}
                        onClick={() => {
                          const d: DraftState = {
                            mode: 'move',
                            key: ph.key,
                            direction: 'up',
                            priority: computeMovePriority(idx, 'up', student.phones.length),
                          };
                          setDraft(d);
                          void requestPreview(d);
                        }}
                        title="رفع الأولوية"
                        aria-label={`رفع أولوية رقم ${student.name}`}
                        className="w-6 h-5 rounded flex items-center justify-center text-primary-dark hover:bg-bg-alt disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveDown || busy}
                        onClick={() => {
                          const d: DraftState = {
                            mode: 'move',
                            key: ph.key,
                            direction: 'down',
                            priority: computeMovePriority(idx, 'down', student.phones.length),
                          };
                          setDraft(d);
                          void requestPreview(d);
                        }}
                        title="خفض الأولوية"
                        aria-label={`خفض أولوية رقم ${student.name}`}
                        className="w-6 h-5 rounded flex items-center justify-center text-primary-dark hover:bg-bg-alt disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {student.phones.length > 1 && (
                        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded bg-bg-alt text-[10px] font-bold text-primary-dark tabular-nums">
                          {idx + 1}
                        </span>
                      )}
                      {ph.label && <span className="text-[11px] text-muted truncate">{ph.label}</span>}
                    </div>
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
                          setDraft({
                            mode: 'edit',
                            key: ph.key,
                            number: ph.number,
                            label: ph.label || '',
                            priority: String(idx + 1),
                          });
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

      {/* Action buttons */}
      {canEdit && !draft && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              setError(null);
              setDraft({ mode: 'add', number: '', label: 'والد', priority: nextPriority });
            }}
            className="flex-1 min-w-[120px] h-9 rounded-lg border border-dashed border-primary/50 text-primary-dark hover:bg-bg-alt text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة رقم</span>
          </button>
          {hasAnyCopySource && (
            <button
              type="button"
              onClick={openCopyModal}
              className="h-9 px-3 rounded-lg border border-accent-light bg-bg-alt hover:brightness-95 text-primary-deep text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>نسخ من طالب آخر</span>
            </button>
          )}
        </div>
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted tabular-nums">الأولوية: {draft.priority}</span>
            <div className="flex items-center gap-1.5">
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

      {/* Copy phones from another student modal */}
      {copyOpen && (
        <Modal
          title={`نسخ أرقام إلى: ${student.name}`}
          onClose={() => !copyBusy && setCopyOpen(false)}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                disabled={copyBusy}
                onClick={() => setCopyOpen(false)}
                className="px-3 py-2 rounded-lg text-xs text-muted hover:bg-bg-alt cursor-pointer"
              >
                إلغاء
              </button>
              {sourceStudent && (
                <button
                  type="button"
                  disabled={copyBusy || selectedPhoneKeys.length === 0}
                  onClick={handleCopySelected}
                  className="px-3.5 py-2 rounded-lg text-xs font-bold bg-primary text-white hover:bg-primary-dark disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copyBusy ? (
                    <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>نسخ المحدد ({selectedPhoneKeys.length})</span>
                </button>
              )}
            </div>
          }
        >
          <div className="space-y-3">
            {!sourceStudent ? (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={copySearch}
                    onChange={(e) => setCopySearch(e.target.value)}
                    placeholder="ابحث باسم الطالب المصدر…"
                    className="w-full h-10 rounded-xl border border-accent-light bg-white pr-9 pl-3 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="max-h-[45vh] overflow-y-auto divide-y divide-accent-light/70 rounded-xl border border-accent-light bg-white">
                  {copyCandidates.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted">لا يوجد طلاب مطابقون لديهم أرقام.</div>
                  ) : (
                    copyCandidates.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => selectSourceStudent(cand)}
                        className="w-full p-2.5 text-right hover:bg-bg-alt/60 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-primary-deep truncate">{cand.name}</div>
                          <div className="text-[11px] text-muted truncate">{cand.circleName || 'بلا حلقة'}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-bg-alt text-[11px] font-bold text-primary-dark shrink-0 tabular-nums">
                          {cand.phones.length} رقم
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 bg-bg-alt rounded-xl px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted">نسخ من الطالب:</div>
                    <div className="text-sm font-bold text-primary-deep truncate">{sourceStudent.name}</div>
                  </div>
                  <button
                    type="button"
                    disabled={copyBusy}
                    onClick={() => setSourceStudentId(null)}
                    className="text-xs font-bold text-primary-dark hover:underline cursor-pointer shrink-0"
                  >
                    تغيير
                  </button>
                </div>
                <p className="text-xs text-muted">اختر الأرقام التي تريد نسخها إلى {student.name}:</p>
                <div className="space-y-1.5">
                  {sourceStudent.phones.map((ph) => {
                    const checked = selectedPhoneKeys.includes(ph.key);
                    return (
                      <label
                        key={ph.key}
                        className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                          checked ? 'bg-accent-light/40 border-primary/50' : 'bg-white border-accent-light'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={copyBusy}
                          onChange={() => toggleCopyPhoneKey(ph.key)}
                          className="w-4 h-4 accent-primary shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-primary-dark">
                            {ph.label || 'رقم هاتف'}
                          </div>
                          <div dir="ltr" className="text-sm font-semibold text-ink text-right tabular-nums">
                            {ph.display || ph.number}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                {copyError && (
                  <div className="rounded-lg bg-error-bg border border-error/40 px-2.5 py-1.5 text-[11.5px] text-error">
                    {copyError}
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
