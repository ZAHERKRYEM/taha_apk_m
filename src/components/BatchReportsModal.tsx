import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, MessageCircle, Play, RefreshCw } from 'lucide-react';
import type { AdminApi } from '../core/api';
import type { StudentItem } from '../core/appModels';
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
import { sharePngToParentWhatsapp } from '../core/nativeFiles';
import { errText } from '../core/util';
import { useFeedback } from './Feedback';
import { ReportSectionsCheckboxes } from './ReportSectionsCheckboxes';
import { Modal, Spinner } from './ui';

interface BatchReportsModalProps {
  api: AdminApi;
  students: StudentItem[];
  date: string;
  period: ReportPeriod;
  sections?: ReportSections;
  onSectionsChange?: (s: ReportSections) => void;
  onPeriodChange: (p: ReportPeriod) => void;
  onClose: () => void;
}

export const BatchReportsModal: React.FC<BatchReportsModalProps> = ({
  api,
  students,
  date,
  period,
  sections: propSections,
  onSectionsChange,
  onPeriodChange,
  onClose,
}) => {
  const { toast } = useFeedback();
  const [localSections, setLocalSections] = useState<ReportSections>(propSections ?? DEFAULT_REPORT_SECTIONS);
  const sections = propSections ?? localSections;
  const setSections = onSectionsChange ?? setLocalSections;
  const hasAnySection = sections.attendance || sections.recitations || sections.sabr;
  const [cache, setCache] = useState<Record<string, PeriodReportData>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sentKeys, setSentKeys] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [preparingAll, setPreparingAll] = useState(false);
  const [prepDone, setPrepDone] = useState(0);
  const cancelRef = useRef(false);

  const range = computeReportRange(date, period);
  const cacheKey = (id: number) => `${period}:${date}:${id}`;

  const withPhone = useMemo(() => students.filter((s) => s.phones.length > 0), [students]);
  const withoutPhoneCount = students.length - withPhone.length;

  const sentCount = withPhone.filter((s) => sentKeys.includes(cacheKey(s.id))).length;
  const remaining = withPhone.filter((s) => !sentKeys.includes(cacheKey(s.id)));

  const ensureReport = async (s: StudentItem): Promise<PeriodReportData> => {
    const key = cacheKey(s.id);
    if (cache[key]) return cache[key];
    const data = await fetchPeriodReport(api, s.id, date, period);
    setCache((prev) => ({ ...prev, [key]: data }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    return data;
  };

  const prepareAll = async () => {
    if (preparingAll || withPhone.length === 0) return;
    cancelRef.current = false;
    setPreparingAll(true);
    setPrepDone(0);
    let done = 0;
    for (const s of withPhone) {
      if (cancelRef.current) break;
      const key = cacheKey(s.id);
      if (!cache[key]) {
        try {
          await ensureReport(s);
        } catch (e) {
          setErrors((prev) => ({ ...prev, [key]: errText(e) }));
        }
      }
      done++;
      setPrepDone(done);
    }
    setPreparingAll(false);
  };

  const sendStudent = async (s: StudentItem) => {
    const phone = s.phones[0]?.number;
    if (!phone || busyId != null) return;
    if (!hasAnySection) {
      toast('اختر قسماً واحداً على الأقل لإنتاج التقرير.');
      return;
    }
    const key = cacheKey(s.id);
    setBusyId(s.id);
    try {
      const data = await ensureReport(s);
      const blob = await renderDailyReportPng(data, sections);
      const text = formatDailyReportText(data, sections);
      const filename = `report-${period}-${s.id}-${date}.png`;
      const outcome = await sharePngToParentWhatsapp(blob, filename, phone, text);
      if (outcome.ok) {
        setSentKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
        if (outcome.message) toast(outcome.message);
      } else {
        toast(outcome.message);
      }
    } catch (e) {
      const msg = errText(e);
      setErrors((prev) => ({ ...prev, [key]: msg }));
      toast(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = () => {
    cancelRef.current = true;
    onClose();
  };

  const summaryBadge = (data: PeriodReportData) => {
    const attText =
      period === 'daily'
        ? data.attendance?.statusDisplay || 'بلا حضور'
        : data.attendanceCounts && data.attendanceCounts.total > 0
          ? `حضور ${data.attendanceCounts.rate ?? 0}%`
          : 'بلا سجل حضور';
    return `${attText} • تسميع: ${data.recitations.length} • سبر: ${data.sabr.length}`;
  };

  return (
    <Modal
      title={`إرسال تقارير الطلاب (${REPORT_PERIOD_LABELS[period]})`}
      wide
      onClose={handleClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <span className="text-xs font-bold text-primary-deep tabular-nums">
            أُرسل {sentCount} من {withPhone.length}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleClose}
              className="px-3 py-2 rounded-lg text-xs sm:text-sm text-muted hover:bg-bg-alt cursor-pointer"
            >
              إغلاق
            </button>
            {remaining.length > 0 && (
              <button
                type="button"
                disabled={busyId != null || !hasAnySection}
                onClick={() => sendStudent(remaining[0])}
                className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-success text-white hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {busyId === remaining[0].id ? (
                  <Spinner className="w-4 h-4 border-white/40 border-t-white" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>إرسال التالي ({remaining.length})</span>
              </button>
            )}
          </div>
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
              disabled={preparingAll || busyId != null}
              onClick={() => onPeriodChange(p)}
              className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                period === p ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {REPORT_PERIOD_LABELS[p]}
            </button>
          ))}
        </div>

        <ReportSectionsCheckboxes
          value={sections}
          onChange={setSections}
          disabled={preparingAll || busyId != null}
        />

        <div className="rounded-xl bg-bg-alt border border-accent-light px-3 py-2.5 flex items-start gap-2 text-xs text-muted leading-relaxed">
          <Info className="w-4 h-4 text-primary-dark shrink-0 mt-0.5" />
          <span>
            الفترة: <strong className="text-ink">{range.badgeText}</strong>.
            بسبب عدم وجود إرسال خلفي للتقارير في الخادم، يفتح كل زر محادثة ولي الأمر في واتساب مباشرة مع التقرير
            ويحفظ تقدّمك هنا.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={preparingAll || withPhone.length === 0}
            onClick={prepareAll}
            className="h-9 px-3 rounded-lg border border-accent-light bg-white hover:bg-bg-alt text-xs font-bold text-primary-deep inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {preparingAll ? <Spinner className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>
              {preparingAll ? `جارٍ التجهيز (${prepDone}/${withPhone.length})…` : 'تجهيز ملخصات جميع الطلاب'}
            </span>
          </button>
          {withoutPhoneCount > 0 && (
            <span className="text-[11px] text-muted">{withoutPhoneCount} طالب بلا رقم (تم تجاوزهم)</span>
          )}
        </div>

        {withPhone.length === 0 ? (
          <p className="text-sm text-muted text-center py-6">لا يوجد طلاب بأرقام هواتف ضمن القائمة الحالية.</p>
        ) : (
          <div className="divide-y divide-accent-light/70 max-h-[50vh] overflow-y-auto rounded-xl border border-accent-light bg-white px-3">
            {withPhone.map((s) => {
              const key = cacheKey(s.id);
              const data = cache[key];
              const err = errors[key];
              const sent = sentKeys.includes(key);
              const isBusy = busyId === s.id;
              return (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink truncate">{s.name}</div>
                    <div className="text-[11px] text-muted truncate">
                      {s.circleName || 'بلا حلقة'} •{' '}
                      <span dir="ltr" className="inline-block">
                        {s.phones[0].display || s.phones[0].number}
                      </span>
                    </div>
                    {data && (
                      <div className="text-[11px] text-primary-dark font-medium mt-0.5 truncate">
                        {summaryBadge(data)}
                      </div>
                    )}
                    {err && <div className="text-[11px] text-error mt-0.5 truncate">{err}</div>}
                  </div>
                  <button
                    type="button"
                    disabled={busyId != null || !hasAnySection}
                    onClick={() => sendStudent(s)}
                    className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60 ${
                      sent ? 'bg-success-bg text-success' : 'bg-success text-white hover:opacity-90'
                    }`}
                  >
                    {isBusy ? (
                      <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />
                    ) : sent ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5" />
                    )}
                    <span>{sent ? 'فُتح' : 'إرسال'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
