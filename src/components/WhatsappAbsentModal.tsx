import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, Eye, MessageCircle, Send } from 'lucide-react';
import {
  DEFAULT_WHATSAPP_ABSENT_MESSAGE,
  WHATSAPP_MESSAGE_PLACEHOLDERS,
  WhatsappAbsentConfirmResult,
  WhatsappAbsentPreview,
  validateWhatsappTemplate,
} from '../core/appModels';
import { AdminApi, ApiException } from '../core/api';
import { errText, prettyDate, parseIsoDate } from '../core/util';
import { Modal, Spinner, inputClass, secondaryBtnClass } from './ui';

interface WhatsappAbsentModalProps {
  api: AdminApi;
  dateIso: string;
  circle: { id: number; name: string } | null;
  availableCircles: { id: number; name: string }[];
  onClose: () => void;
  onSent: (result: WhatsappAbsentConfirmResult) => void;
}

type Step = 'compose' | 'preview' | 'done';

export const WhatsappAbsentModal: React.FC<WhatsappAbsentModalProps> = ({
  api,
  dateIso,
  circle,
  availableCircles,
  onClose,
  onSent,
}) => {
  const [step, setStep] = useState<Step>('compose');
  const [selectedCircleId, setSelectedCircleId] = useState<number | null>(circle?.id ?? null);
  const [message, setMessage] = useState(DEFAULT_WHATSAPP_ABSENT_MESSAGE);
  const [preview, setPreview] = useState<WhatsappAbsentPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<WhatsappAbsentConfirmResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stalePreview, setStalePreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const sendableIds = useMemo(
    () => (preview ? preview.people.filter((p) => p.canSend).map((p) => p.id) : []),
    [preview],
  );

  const selectedCount = useMemo(
    () => sendableIds.filter((id) => selectedIds.has(id)).length,
    [sendableIds, selectedIds],
  );

  const allSelected = sendableIds.length > 0 && selectedCount === sendableIds.length;

  const insertPlaceholder = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setMessage((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const next = `${message.slice(0, start)}${token}${message.slice(end)}`;
    setMessage(next);
    setError(null);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handlePreview = async () => {
    const validationErr = validateWhatsappTemplate(message);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setBusy(true);
    setError(null);
    setStalePreview(false);
    try {
      const data = await api.previewWhatsappAbsent({
        date: dateIso,
        circleId: selectedCircleId,
        message: message.trim(),
      });
      setPreview(data);
      setSelectedIds(new Set(data.people.filter((p) => p.canSend).map((p) => p.id)));
      setStep('preview');
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const togglePerson = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sendableIds));
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    const recipients = sendableIds.filter((id) => selectedIds.has(id));
    if (recipients.length === 0) {
      setError('اختر طالباً واحداً على الأقل يحوي رقماً صالحاً للإرسال.');
      return;
    }
    setBusy(true);
    setError(null);
    setStalePreview(false);
    try {
      const res = await api.confirmWhatsappAbsent({
        token: preview.token,
        recipients,
      });
      setResult(res);
      setStep('done');
      onSent(res);
    } catch (e) {
      const status = e instanceof ApiException ? e.statusCode : null;
      if (status === 409) setStalePreview(true);
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const scopeLabel =
    selectedCircleId != null
      ? availableCircles.find((c) => c.id === selectedCircleId)?.name || circle?.name || 'حلقة محددة'
      : 'كل الحلقات';

  const modalTitle =
    step === 'compose'
      ? 'إرسال رسائل الغياب (واتساب)'
      : step === 'preview'
        ? 'تأكيد مستلمي رسائل الغياب'
        : 'تم بدء الإرسال';

  const footer =
    step === 'compose' ? (
      <>
        <button type="button" onClick={onClose} disabled={busy} className={secondaryBtnClass}>
          إلغاء
        </button>
        <button
          type="button"
          onClick={handlePreview}
          disabled={busy}
          className="min-h-[40px] rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold px-4 py-2 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {busy ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Eye className="w-4 h-4" />}
          <span>معاينة المستلمين</span>
        </button>
      </>
    ) : step === 'preview' ? (
      <div className="w-full flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setStep('compose');
            setError(null);
            setStalePreview(false);
          }}
          disabled={busy}
          className={secondaryBtnClass}
        >
          <Edit3 className="w-4 h-4" />
          <span>تعديل النص</span>
        </button>
        <div className="flex items-center gap-2">
          {stalePreview && (
            <button
              type="button"
              onClick={handlePreview}
              disabled={busy}
              className={secondaryBtnClass}
            >
              إعادة المعاينة
            </button>
          )}
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || selectedCount === 0}
            className="min-h-[40px] rounded-xl bg-success hover:opacity-90 text-white text-sm font-bold px-4 py-2 inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {busy ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Send className="w-4 h-4" />}
            <span>تأكيد وإرسال ({selectedCount})</span>
          </button>
        </div>
      </div>
    ) : (
      <button
        type="button"
        onClick={onClose}
        className="min-h-[40px] rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold px-5 py-2 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        إغلاق
      </button>
    );

  return (
    <Modal title={modalTitle} onClose={onClose} wide footer={footer}>
      <div className="space-y-4">
        {error && (
          <div className="rounded-xl border border-error bg-error-bg px-3.5 py-2.5 flex items-start gap-2 text-sm text-ink">
            <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        {step === 'compose' && (
          <>
            <div className="rounded-xl bg-bg-alt/70 border border-accent-light px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink">
              <div className="flex items-center gap-2 font-medium">
                <MessageCircle className="w-4 h-4 text-success shrink-0" />
                <span>{prettyDate(parseIsoDate(dateIso))}</span>
              </div>
              <span className="text-muted">المستهدفون: {scopeLabel}</span>
            </div>

            {availableCircles.length > 0 && (
              <div>
                <label htmlFor="wa-absent-circle" className="block text-xs font-bold text-primary-deep mb-1.5">
                  النطاق (اختياري)
                </label>
                <select
                  id="wa-absent-circle"
                  value={selectedCircleId ?? ''}
                  onChange={(e) => setSelectedCircleId(e.target.value ? Number(e.target.value) : null)}
                  className={inputClass}
                >
                  <option value="">كل الحلقات</option>
                  {availableCircles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="wa-absent-message" className="text-xs font-bold text-primary-deep">
                  نص الرسالة
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMessage(DEFAULT_WHATSAPP_ABSENT_MESSAGE);
                    setError(null);
                  }}
                  className="text-xs text-primary-dark hover:underline cursor-pointer"
                >
                  استعادة النص الافتراضي
                </button>
              </div>
              <textarea
                ref={textareaRef}
                id="wa-absent-message"
                rows={7}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (error) setError(null);
                }}
                className={`${inputClass} leading-relaxed resize-y`}
                placeholder="اكتب رسالة الغياب..."
              />
              <div className="mt-2">
                <p className="text-[11.5px] text-muted mb-1.5">اضغط لإدراج متغيّر داخل النص:</p>
                <div className="flex flex-wrap gap-1.5">
                  {WHATSAPP_MESSAGE_PLACEHOLDERS.map((p) => (
                    <button
                      key={p.token}
                      type="button"
                      onClick={() => insertPlaceholder(p.token)}
                      className="text-[11.5px] px-2.5 py-1 rounded-lg border border-accent-light bg-bg hover:bg-bg-alt text-primary-deep transition-colors cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              لن يُرسل شيء الآن. في الخطوة التالية ستعاين قائمة الغائبين وأرقامهم لتختار من تريد مراسلته قبل التأكيد.
            </p>
          </>
        )}

        {step === 'preview' && preview && (
          <>
            <div className="rounded-xl bg-bg-alt/70 border border-accent-light px-3.5 py-2.5 text-xs text-ink flex flex-wrap items-center justify-between gap-2">
              <span>
                التاريخ: <strong dir="ltr" className="tabular-nums">{preview.date}</strong>
                {preview.circle ? ` · الحلقة: ${preview.circle.name}` : ' · كل الحلقات'}
              </span>
              <span className="text-muted">المعاينة صالحة 30 دقيقة</span>
            </div>

            <div className="rounded-xl border border-accent-light bg-bg/60 px-3.5 py-3">
              <div className="text-[11.5px] font-bold text-primary-deep mb-1.5">نص الرسالة:</div>
              <p className="text-xs text-ink whitespace-pre-wrap leading-relaxed">{preview.message}</p>
            </div>

            {preview.people.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted">
                لا يوجد طلاب غائبون في الاختيار الحالي.
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-bold text-primary-deep">
                    المستلمون ({selectedCount} من {sendableIds.length} قابل للإرسال)
                  </div>
                  {sendableIds.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAll}
                      className="text-xs font-medium text-primary-dark hover:underline cursor-pointer"
                    >
                      {allSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                    </button>
                  )}
                </div>

                <p className="text-[11.5px] text-muted mb-2.5">
                  أزل علامة الاختيار عن أي طالب لا تريد مراسلته. سيُجرَّب الرقم الأول ثم الأرقام الاحتياطية عند الحاجة.
                </p>

                <div className="rounded-xl border border-accent-light divide-y divide-accent-light/70 overflow-hidden">
                  {preview.people.map((person) => {
                    const checked = person.canSend && selectedIds.has(person.id);
                    return (
                      <label
                        key={person.id}
                        className={`flex items-start gap-3 px-3.5 py-2.5 transition-colors ${
                          person.canSend
                            ? 'bg-white hover:bg-bg/70 cursor-pointer'
                            : 'bg-bg-alt/60 opacity-85 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!person.canSend || busy}
                          onChange={() => togglePerson(person.id)}
                          className="mt-1 w-4 h-4 accent-primary shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span className="text-sm font-bold text-ink">{person.name}</span>
                            <span className="text-xs text-muted">— {person.circle}</span>
                          </div>
                          {person.canSend ? (
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {person.phones.map((num, idx) => (
                                <span
                                  key={`${person.id}-${idx}`}
                                  dir="ltr"
                                  className="inline-block text-[11.5px] tabular-nums px-2 py-0.5 rounded-md bg-bg-alt text-ink"
                                >
                                  {num}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="mt-0.5 text-xs text-error">لا يوجد رقم صالح للإرسال</div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {step === 'done' && result && (
          <div className="py-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-success-bg text-success mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="text-base font-bold text-primary-deep">
              {result.queued === 1
                ? 'تمت جدولة الإرسال لطالب واحد'
                : result.queued === 2
                  ? 'تمت جدولة الإرسال لطالبين'
                  : result.queued <= 10
                    ? `تمت جدولة الإرسال لـ ${result.queued} طلاب`
                    : `تمت جدولة الإرسال لـ ${result.queued} طالباً`}
            </div>
            <p className="text-sm text-muted max-w-sm mx-auto leading-relaxed">{result.note}</p>
          </div>
        )}
      </div>
    </Modal>
  );
};
