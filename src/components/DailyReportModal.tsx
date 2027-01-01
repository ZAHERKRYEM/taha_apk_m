import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Copy, Download, Image as ImageIcon, MessageCircle, Share2 } from 'lucide-react';
import type { AdminApi } from '../core/api';
import { PhoneEntry, canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import {
  DEFAULT_REPORT_SECTIONS,
  PeriodReportData,
  REPORT_PERIOD_LABELS,
  ReportPeriod,
  ReportSections,
  computeReportRange,
  fetchPeriodReport,
  formatDailyReportText,
  renderDailyReportPng,
} from '../core/dailyReport';
import { savePngReport, sharePngReport, sharePngToParentWhatsapp } from '../core/nativeFiles';
import { errText, isoDate, today } from '../core/util';
import { useFeedback } from './Feedback';
import { ReportSectionsCheckboxes } from './ReportSectionsCheckboxes';
import { ErrorRetry, Modal, Spinner, inputClass } from './ui';

interface DailyReportModalProps {
  api: AdminApi;
  studentId: number;
  studentName: string;
  studentPhones?: PhoneEntry[];
  initialDate?: string;
  initialPeriod?: ReportPeriod;
  initialSections?: ReportSections;
  onClose: () => void;
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({
  api,
  studentId,
  studentName,
  studentPhones,
  initialDate,
  initialPeriod = 'daily',
  initialSections,
  onClose,
}) => {
  const { user } = useAuth();
  const { toast } = useFeedback();
  const allowDownload = canExportFiles(user);

  const [period, setPeriod] = useState<ReportPeriod>(initialPeriod);
  const [sections, setSections] = useState<ReportSections>(initialSections ?? DEFAULT_REPORT_SECTIONS);
  const [date, setDate] = useState(initialDate || isoDate(today()));
  const [phones, setPhones] = useState<PhoneEntry[]>(studentPhones ?? []);
  const [selectedPhoneIdx, setSelectedPhoneIdx] = useState(0);

  const [report, setReport] = useState<PeriodReportData | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sendingParent, setSendingParent] = useState(false);

  // Sync or fetch student phones if not passed in
  useEffect(() => {
    if (studentPhones && studentPhones.length > 0) {
      setPhones(studentPhones);
      return;
    }
    let alive = true;
    api
      .studentPhones(studentId)
      .then((list) => {
        if (alive && list.length > 0) setPhones(list);
      })
      .catch(() => {
        // optional enhancement
      });
    return () => {
      alive = false;
    };
  }, [api, studentId, studentPhones]);

  const hasAnySection = sections.attendance || sections.recitations || sections.sabr;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setBlob(null);
    try {
      const data = await fetchPeriodReport(api, studentId, date, period);
      setReport(data);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, studentId, date, period]);

  useEffect(() => {
    void load();
  }, [load]);

  // Re-render PNG whenever report data or section checkboxes change
  useEffect(() => {
    if (!report || !hasAnySection) {
      setBlob(null);
      setRendering(false);
      return;
    }
    let alive = true;
    setRendering(true);
    renderDailyReportPng(report, sections)
      .then((pngBlob) => {
        if (alive) setBlob(pngBlob);
      })
      .catch(() => {
        if (alive) setBlob(null);
      })
      .finally(() => {
        if (alive) setRendering(false);
      });
    return () => {
      alive = false;
    };
  }, [report, sections, hasAnySection]);

  useEffect(() => {
    if (!blob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  const range = computeReportRange(date, period);
  const filename = `report-${period}-${studentId}-${date}.png`;
  const activePhone = phones[selectedPhoneIdx] ?? phones[0] ?? null;

  const handleDownload = async () => {
    if (!blob || !allowDownload || saving) return;
    setSaving(true);
    try {
      const outcome = await savePngReport(blob, filename);
      toast(outcome.message);
    } finally {
      setSaving(false);
    }
  };

  const handleShare = async () => {
    if (!blob || !report || sharing) return;
    setSharing(true);
    try {
      const outcome = await sharePngReport(
        blob,
        filename,
        `${range.shortHeader} — ${studentName}`,
        formatDailyReportText(report, sections),
      );
      if (outcome.ok && outcome.message) {
        toast(outcome.message);
      } else if (!outcome.ok && !outcome.cancelled && outcome.message) {
        toast(outcome.message);
      }
    } finally {
      setSharing(false);
    }
  };

  const handleSendToParent = async () => {
    if (!blob || !report || !activePhone?.number || sendingParent) return;
    setSendingParent(true);
    try {
      const outcome = await sharePngToParentWhatsapp(
        blob,
        filename,
        activePhone.number,
        formatDailyReportText(report, sections),
      );
      if (outcome.ok && outcome.message) {
        toast(outcome.message);
      } else if (!outcome.ok && outcome.message) {
        toast(outcome.message);
      }
    } finally {
      setSendingParent(false);
    }
  };

  const handleCopyText = async () => {
    if (!report || !hasAnySection) return;
    try {
      await navigator.clipboard?.writeText(formatDailyReportText(report, sections));
      toast('تم نسخ نص التقرير.');
    } catch {
      toast('تعذّر النسخ.');
    }
  };

  return (
    <Modal
      title={`${range.shortHeader} — ${studentName}`}
      wide
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-1.5 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-2 rounded-lg text-xs sm:text-sm text-muted hover:bg-bg-alt whitespace-nowrap shrink-0 cursor-pointer"
          >
            إغلاق
          </button>
          {report && (
            <button
              type="button"
              onClick={handleCopyText}
              className="px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold border border-accent-light text-primary-deep hover:bg-bg-alt inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>نسخ</span>
            </button>
          )}
          {blob && (
            <button
              type="button"
              disabled={sharing}
              onClick={handleShare}
              className="px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold border border-accent-light bg-white text-primary-deep hover:bg-bg-alt disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sharing ? <Spinner className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5 shrink-0" />}
              <span>مشاركة</span>
            </button>
          )}
          {blob && activePhone?.number && (
            <button
              type="button"
              disabled={sendingParent}
              onClick={handleSendToParent}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-bold bg-success text-white hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sendingParent ? (
                <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />
              ) : (
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>لأهله واتساب</span>
            </button>
          )}
          {blob && allowDownload && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDownload}
              className="px-2.5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-primary text-white hover:bg-primary-dark disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? (
                <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>حفظ PNG</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        {/* Period switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light">
          {(['daily', 'weekly', 'monthly'] as ReportPeriod[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                period === p ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {REPORT_PERIOD_LABELS[p]}
            </button>
          ))}
        </div>

        {/* Section checkboxes */}
        <ReportSectionsCheckboxes value={sections} onChange={setSections} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="daily-report-date"
              className="text-xs font-bold text-primary-dark inline-flex items-center gap-1.5 shrink-0"
            >
              <Calendar className="w-4 h-4" />
              <span>{period === 'daily' ? 'التاريخ' : period === 'weekly' ? 'نهاية الأسبوع' : 'الشهر'}</span>
            </label>
            <input
              id="daily-report-date"
              type="date"
              max={isoDate(today())}
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
              className={`${inputClass} max-w-[165px] py-1.5 h-9 text-xs`}
            />
          </div>
          {period !== 'daily' && (
            <span className="text-[11px] font-bold text-primary-dark bg-bg-alt border border-accent-light rounded-full px-2.5 py-1">
              {range.badgeText}
            </span>
          )}
        </div>

        {phones.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor="report-parent-phone" className="text-xs text-muted shrink-0">
              رقم الإرسال:
            </label>
            <select
              id="report-parent-phone"
              value={selectedPhoneIdx}
              onChange={(e) => setSelectedPhoneIdx(Number(e.target.value))}
              className="flex-1 h-9 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink focus:outline-none focus:border-primary"
            >
              {phones.map((p, idx) => (
                <option key={p.key || idx} value={idx}>
                  {p.label ? `${p.label} — ` : ''}
                  {p.display || p.number}
                </option>
              ))}
            </select>
          </div>
        )}

        {loading || rendering ? (
          <div className="py-10 flex flex-col items-center gap-2 text-muted">
            <Spinner className="w-7 h-7" />
            <span className="text-xs">جارٍ إعداد صورة {range.shortHeader}…</span>
          </div>
        ) : error ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : previewUrl ? (
          <div className="space-y-2">
            <div className="rounded-xl border border-accent-light bg-bg-alt p-2 flex justify-center">
              <img
                src={previewUrl}
                alt={`${range.shortHeader} للطالب ${studentName}`}
                className="w-full max-w-[460px] h-auto rounded-lg shadow-sm"
              />
            </div>
            {phones.length === 0 && (
              <p className="text-xs text-warning text-center">
                لا يوجد رقم هاتف مسجّل لأهل هذا الطالب لإرسال التقرير مباشرة.
              </p>
            )}
            {!allowDownload && (
              <p className="text-xs text-muted text-center">
                حساب الأستاذ مقيّد من تصدير الملفات للتنزيل المباشر — يمكنك معاينة الصورة ومشاركتها أو إرسالها للأهل.
              </p>
            )}
          </div>
        ) : !hasAnySection ? (
          <div className="py-8 text-center text-muted text-sm flex flex-col items-center gap-2">
            <ImageIcon className="w-8 h-8" />
            <span>اختر قسماً واحداً على الأقل لإظهار معاينة التقرير.</span>
          </div>
        ) : (
          <div className="py-8 text-center text-muted text-sm flex flex-col items-center gap-2">
            <ImageIcon className="w-8 h-8" />
            <span>تعذّر عرض الصورة.</span>
          </div>
        )}
      </div>
    </Modal>
  );
};
