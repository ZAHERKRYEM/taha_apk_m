import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Copy, Download, Image as ImageIcon, Share2 } from 'lucide-react';
import type { AdminApi } from '../core/api';
import { DailyReportData, canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import { formatDailyReportText, renderDailyReportPng } from '../core/dailyReport';
import { savePngReport, sharePngReport } from '../core/nativeFiles';
import { errText, isoDate, today } from '../core/util';
import { useFeedback } from './Feedback';
import { ErrorRetry, Modal, Spinner, inputClass } from './ui';

interface DailyReportModalProps {
  api: AdminApi;
  studentId: number;
  studentName: string;
  initialDate?: string;
  onClose: () => void;
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({
  api,
  studentId,
  studentName,
  initialDate,
  onClose,
}) => {
  const { user } = useAuth();
  const { toast } = useFeedback();
  const allowDownload = canExportFiles(user);

  const [date, setDate] = useState(initialDate || isoDate(today()));
  const [report, setReport] = useState<DailyReportData | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setBlob(null);
    try {
      const data = await api.studentDailyReport(studentId, date);
      setReport(data);
      setRendering(true);
      const pngBlob = await renderDailyReportPng(data);
      setBlob(pngBlob);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
      setRendering(false);
    }
  }, [api, studentId, date]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!blob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  const filename = `report-${studentId}-${date}.png`;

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
        `تقرير ${studentName} — ${date}`,
        formatDailyReportText(report),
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

  const handleCopyText = async () => {
    if (!report) return;
    try {
      await navigator.clipboard?.writeText(formatDailyReportText(report));
      toast('تم نسخ نص التقرير اليومي.');
    } catch {
      toast('تعذّر النسخ.');
    }
  };

  return (
    <Modal
      title={`التقرير اليومي — ${studentName}`}
      wide
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-1.5 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg text-xs sm:text-sm text-muted hover:bg-bg-alt whitespace-nowrap shrink-0 cursor-pointer"
          >
            إغلاق
          </button>
          {report && (
            <button
              type="button"
              onClick={handleCopyText}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-bold border border-accent-light text-primary-deep hover:bg-bg-alt inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>نسخ</span>
            </button>
          )}
          {blob && (
            <button
              type="button"
              disabled={sharing}
              onClick={handleShare}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-bold bg-success text-white hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {sharing ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Share2 className="w-4 h-4 shrink-0" />}
              <span>مشاركة</span>
            </button>
          )}
          {blob && allowDownload && (
            <button
              type="button"
              disabled={saving}
              onClick={handleDownload}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm font-bold bg-primary text-white hover:bg-primary-dark disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {saving ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Download className="w-4 h-4 shrink-0" />}
              <span>حفظ PNG</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <label htmlFor="daily-report-date" className="text-xs font-bold text-primary-dark inline-flex items-center gap-1.5 shrink-0">
            <Calendar className="w-4 h-4" />
            <span>التاريخ</span>
          </label>
          <input
            id="daily-report-date"
            type="date"
            max={isoDate(today())}
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
            className={`${inputClass} max-w-[200px]`}
          />
        </div>

        {loading || rendering ? (
          <div className="py-10 flex flex-col items-center gap-2 text-muted">
            <Spinner className="w-7 h-7" />
            <span className="text-xs">جارٍ إعداد صورة التقرير اليومي…</span>
          </div>
        ) : error ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : previewUrl ? (
          <div className="space-y-2">
            <div className="rounded-xl border border-accent-light bg-bg-alt p-2 flex justify-center">
              <img
                src={previewUrl}
                alt={`تقرير الإنجاز اليومي للطالب ${studentName}`}
                className="w-full max-w-[460px] h-auto rounded-lg shadow-sm"
              />
            </div>
            {!allowDownload && (
              <p className="text-xs text-muted text-center">
                حساب الأستاذ مقيّد من تصدير الملفات للتنزيل المباشر — يمكنك معاينة الصورة ومشاركتها أو نسخ النص.
              </p>
            )}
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
