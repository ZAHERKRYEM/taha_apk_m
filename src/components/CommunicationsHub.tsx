import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, FileText, Info, MessageCircle, Search, Send, Users } from 'lucide-react';
import type { AdminApi } from '../core/api';
import { CircleSummary, StudentItem } from '../core/appModels';
import {
  DEFAULT_REPORT_SECTIONS,
  REPORT_PERIOD_LABELS,
  ReportPeriod,
  ReportSections,
  computeReportRange,
  fetchPeriodReport,
  formatDailyReportText,
  renderDailyReportPng,
} from '../core/dailyReport';
import { sharePngToParentWhatsapp } from '../core/nativeFiles';
import { errText, isoDate, today } from '../core/util';
import { useFeedback } from './Feedback';
import { AppCard, EmptyState, SectionTitle, Spinner, inputClass } from './ui';
import { DailyReportModal } from './DailyReportModal';
import { BatchReportsModal } from './BatchReportsModal';
import { ReportSectionsCheckboxes } from './ReportSectionsCheckboxes';
import { WhatsappAbsentModal } from './WhatsappAbsentModal';

interface CommunicationsHubProps {
  api: AdminApi;
  circles: CircleSummary[];
  students: StudentItem[];
  canSendAbsent: boolean;
  onSentAbsent?: (queued: number) => void;
}

const DEFAULT_CUSTOM_MESSAGE =
  'السلام عليكم ورحمة الله وبركاته\n' +
  'تحية طيبة لولي أمر الطالب {student_name} (حلقة {circle_name}).\n' +
  '\n' +
  'إدارة مسجد طه';

export const CommunicationsHub: React.FC<CommunicationsHubProps> = ({
  api,
  circles,
  students,
  canSendAbsent,
  onSentAbsent,
}) => {
  const { toast } = useFeedback();
  const [date, setDate] = useState(() => isoDate(today()));
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('daily');
  const [reportSections, setReportSections] = useState<ReportSections>(DEFAULT_REPORT_SECTIONS);
  const [circleFilter, setCircleFilter] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'absentees' | 'custom' | 'reports'>(canSendAbsent ? 'absentees' : 'reports');

  // Absent modal state
  const [absentOpen, setAbsentOpen] = useState(false);

  // Custom group state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [message, setMessage] = useState(DEFAULT_CUSTOM_MESSAGE);
  const [sentIds, setSentIds] = useState<number[]>([]);

  // Reports state
  const [reportStudent, setReportStudent] = useState<StudentItem | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [quickSendingId, setQuickSendingId] = useState<number | null>(null);

  const filteredStudents = useMemo(() => {
    const q = search.trim();
    return students.filter((s) => {
      if (circleFilter != null && s.circleId !== circleFilter) return false;
      if (q && !`${s.name} ${s.circleName}`.includes(q)) return false;
      return true;
    });
  }, [students, circleFilter, search]);

  const studentsWithPhoneCount = useMemo(
    () => filteredStudents.filter((s) => s.phones.length > 0).length,
    [filteredStudents],
  );

  const toggleStudent = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllVisible = () => {
    const visibleWithPhone = filteredStudents.filter((s) => s.phones.length > 0).map((s) => s.id);
    setSelectedIds(visibleWithPhone);
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setSentIds([]);
  };

  const formatForStudent = (s: StudentItem) =>
    message
      .replace(/\{student_name\}/g, s.name)
      .replace(/\{circle_name\}/g, s.circleName || 'الحلقة')
      .replace(/\{date\}/g, date);

  const waHrefFor = (s: StudentItem) => {
    const num = (s.phones[0]?.number || '').replace(/[^0-9]/g, '');
    if (!num) return null;
    return `https://wa.me/${num}?text=${encodeURIComponent(formatForStudent(s))}`;
  };

  const hasAnySection = reportSections.attendance || reportSections.recitations || reportSections.sabr;

  const handleQuickSendToParent = async (s: StudentItem) => {
    const phone = s.phones[0]?.number;
    if (!phone || quickSendingId != null) return;
    if (!hasAnySection) {
      toast('اختر قسماً واحداً على الأقل لإنتاج التقرير.');
      return;
    }
    setQuickSendingId(s.id);
    try {
      const data = await fetchPeriodReport(api, s.id, date, reportPeriod);
      const blob = await renderDailyReportPng(data, reportSections);
      const text = formatDailyReportText(data, reportSections);
      const filename = `report-${reportPeriod}-${s.id}-${date}.png`;
      const outcome = await sharePngToParentWhatsapp(blob, filename, phone, text);
      if (outcome.ok && outcome.message) toast(outcome.message);
      else if (!outcome.ok && outcome.message) toast(outcome.message);
    } catch (e) {
      toast(errText(e));
    } finally {
      setQuickSendingId(null);
    }
  };

  const selectedCircle = circleFilter != null ? circles.find((c) => c.id === circleFilter) ?? null : null;
  const selectedStudents = students.filter((s) => selectedIds.includes(s.id));
  const reportRange = computeReportRange(date, reportPeriod);

  return (
    <div className="space-y-3">
      {/* Sub-mode switcher */}
      <div className={`grid ${canSendAbsent ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light`}>
        {canSendAbsent && (
          <button
            type="button"
            onClick={() => setMode('absentees')}
            className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'absentees' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            رسائل الغائبين
          </button>
        )}
        <button
          type="button"
          onClick={() => setMode('custom')}
          className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'custom' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          قسم محدد
        </button>
        <button
          type="button"
          onClick={() => setMode('reports')}
          className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'reports' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          التقارير
        </button>
      </div>

      {/* Shared date & circle filter */}
      <AppCard className="p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="flex items-center gap-1.5 text-xs text-muted mb-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>{mode === 'reports' && reportPeriod === 'weekly' ? 'نهاية الأسبوع' : mode === 'reports' && reportPeriod === 'monthly' ? 'الشهر' : 'التاريخ'}</span>
            </label>
            <input
              type="date"
              max={isoDate(today())}
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
              className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-xs text-muted mb-1">
              <Users className="w-3.5 h-3.5" />
              <span>الحلقة</span>
            </label>
            <select
              value={circleFilter ?? ''}
              onChange={(e) => setCircleFilter(e.target.value ? Number(e.target.value) : null)}
              className="w-full h-10 rounded-xl border border-accent-light bg-white px-3 text-xs text-ink focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            >
              <option value="">كل الحلقات</option>
              {circles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </AppCard>

      {mode === 'absentees' && canSendAbsent && (
        <AppCard className="space-y-3">
          <div className="flex items-start gap-2.5">
            <MessageCircle className="w-5 h-5 text-success shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-ink">إرسال رسائل الغائبين عبر واتساب</div>
              <p className="text-xs text-muted mt-0.5 leading-relaxed">
                يستخدم خدمة الإرسال الخلفية الرسمية في الخادم مع معاينة قائمة المستلمين ونص الرسالة قبل التأكيد.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAbsentOpen(true)}
            className="w-full min-h-[44px] rounded-xl bg-success hover:opacity-90 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer"
          >
            <MessageCircle className="w-4.5 h-4.5" />
            <span>فتح معاينة وإرسال الغائبين ({date})</span>
          </button>
        </AppCard>
      )}

      {mode === 'custom' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-bg-alt border border-accent-light px-3 py-2.5 flex items-start gap-2 text-xs text-muted leading-relaxed">
            <Info className="w-4 h-4 text-primary-dark shrink-0 mt-0.5" />
            <span>
              واجهة الخادم تدعم الإرسال الخلفي التلقائي لرسائل الغياب فقط حالياً؛ لإرسال رسالة مخصّصة لقسم محدد من الطلاب،
              اختر الطلاب أدناه واكتب النص ليُفتح لك رابط واتساب جاهز ومخصّص لكل طالب مع تتبّع من أُرسل إليه.
            </span>
          </div>

          <AppCard className="space-y-2.5">
            <label className="block text-xs font-bold text-primary-dark">نص الرسالة</label>
            <textarea
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputClass}
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { token: '{student_name}', label: 'اسم الطالب' },
                { token: '{circle_name}', label: 'الحلقة' },
                { token: '{date}', label: 'التاريخ' },
              ].map((chip) => (
                <button
                  key={chip.token}
                  type="button"
                  onClick={() => setMessage((m) => `${m} ${chip.token}`)}
                  className="px-2.5 py-1 rounded-full border border-accent-light bg-bg-alt text-[11px] font-bold text-primary-deep hover:border-primary/50 cursor-pointer"
                >
                  + {chip.label}
                </button>
              ))}
            </div>
          </AppCard>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم الطالب…"
                className="w-full h-9 rounded-xl border border-accent-light bg-white pr-9 pl-3 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button
                type="button"
                onClick={selectAllVisible}
                className="h-9 px-3 rounded-lg border border-accent-light bg-white text-xs font-bold text-primary-deep hover:bg-bg-alt cursor-pointer"
              >
                تحديد من لديهم رقم
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="h-9 px-3 rounded-lg text-xs text-muted hover:bg-bg-alt cursor-pointer"
                >
                  مسح ({selectedIds.length})
                </button>
              )}
            </div>
          </div>

          {selectedStudents.length > 0 && (
            <AppCard className="space-y-2 border-success/40">
              <div className="text-xs font-bold text-success">
                جاهز للإرسال عبر واتساب ({sentIds.filter((id) => selectedIds.includes(id)).length} من {selectedStudents.length})
              </div>
              <div className="divide-y divide-accent-light/60 max-h-60 overflow-y-auto">
                {selectedStudents.map((s) => {
                  const href = waHrefFor(s);
                  const sent = sentIds.includes(s.id);
                  return (
                    <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink truncate">{s.name}</div>
                        <div className="text-[11px] text-muted truncate">
                          {s.circleName || 'بلا حلقة'}
                          {s.phones[0] ? ` • ${s.phones[0].display}` : ' • بلا رقم'}
                        </div>
                      </div>
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => setSentIds((prev) => (prev.includes(s.id) ? prev : [...prev, s.id]))}
                          className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                            sent ? 'bg-success-bg text-success' : 'bg-success text-white hover:opacity-90'
                          }`}
                        >
                          {sent ? <CheckCircle2 className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
                          <span>{sent ? 'فُتح' : 'إرسال'}</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-muted shrink-0">بلا رقم</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </AppCard>
          )}

          <SectionTitle text={`اختيار الطلاب (${filteredStudents.length})`} />
          {filteredStudents.length === 0 ? (
            <EmptyState message="لا يوجد طلاب مطابقون." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-80 overflow-y-auto">
              {filteredStudents.map((s) => {
                const checked = selectedIds.includes(s.id);
                const hasPhone = s.phones.length > 0;
                return (
                  <label
                    key={s.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      checked ? 'bg-accent-light/40 border-primary/50' : 'bg-white border-accent-light'
                    } ${!hasPhone ? 'opacity-60' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!hasPhone}
                      onChange={() => toggleStudent(s.id)}
                      className="w-4 h-4 accent-primary shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-ink truncate">{s.name}</div>
                      <div className="text-[11px] text-muted truncate">
                        {s.circleName || 'بلا حلقة'}
                        {hasPhone ? ` • ${s.phones[0].display}` : ' • بلا رقم'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mode === 'reports' && (
        <div className="space-y-2.5">
          {/* Period selector */}
          <AppCard className="p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-primary-dark">نوع التقرير</span>
              <span className="text-[11px] text-muted">{reportRange.badgeText}</span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light">
              {(['daily', 'weekly', 'monthly'] as ReportPeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReportPeriod(p)}
                  className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    reportPeriod === p ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
                  }`}
                >
                  {REPORT_PERIOD_LABELS[p]}
                </button>
              ))}
            </div>
            <ReportSectionsCheckboxes value={reportSections} onChange={setReportSections} />
            <button
              type="button"
              disabled={studentsWithPhoneCount === 0 || !hasAnySection}
              onClick={() => setBatchOpen(true)}
              className="w-full min-h-[42px] rounded-xl bg-success hover:opacity-90 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>
                إرسال التقارير لجميع الطلاب ({studentsWithPhoneCount})
              </span>
            </button>
          </AppCard>

          <div className="relative">
            <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`ابحث باسم الطالب لإنشاء تقريره ال${REPORT_PERIOD_LABELS[reportPeriod]}…`}
              className="w-full h-10 rounded-xl border border-accent-light bg-white pr-9 pl-3 text-xs text-ink placeholder:text-muted/80 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          {filteredStudents.length === 0 ? (
            <EmptyState message="لا يوجد طلاب مطابقون." icon={<FileText className="w-10 h-10" />} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {filteredStudents.map((s) => {
                const hasPhone = s.phones.length > 0;
                const isSending = quickSendingId === s.id;
                return (
                  <AppCard key={s.id} className="py-2.5 px-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-primary-deep truncate">{s.name}</div>
                        <div className="text-xs text-muted truncate">
                          {s.circleName || 'بلا حلقة'}
                          {hasPhone ? (
                            <>
                              {' • '}
                              <span dir="ltr" className="inline-block">
                                {s.phones[0].display || s.phones[0].number}
                              </span>
                            </>
                          ) : (
                            ' • بلا رقم'
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasPhone && (
                          <button
                            type="button"
                            disabled={quickSendingId != null}
                            onClick={() => handleQuickSendToParent(s)}
                            title="مشاركة التقرير مع رقم أهله مباشرة"
                            className="h-9 px-2.5 rounded-lg bg-success text-white hover:opacity-90 disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isSending ? (
                              <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5" />
                            )}
                            <span>للأهل</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReportStudent(s)}
                          className="h-9 px-3 rounded-lg bg-primary text-white hover:bg-primary-dark text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>التقرير</span>
                        </button>
                      </div>
                    </div>
                  </AppCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {absentOpen && (
        <WhatsappAbsentModal
          api={api}
          dateIso={date}
          circle={selectedCircle ? { id: selectedCircle.id, name: selectedCircle.name } : null}
          availableCircles={circles.map((c) => ({ id: c.id, name: c.name }))}
          onClose={() => setAbsentOpen(false)}
          onSent={(res) => onSentAbsent?.(res.queued)}
        />
      )}

      {reportStudent && (
        <DailyReportModal
          api={api}
          studentId={reportStudent.id}
          studentName={reportStudent.name}
          studentPhones={reportStudent.phones}
          initialDate={date}
          initialPeriod={reportPeriod}
          initialSections={reportSections}
          onClose={() => setReportStudent(null)}
        />
      )}

      {batchOpen && (
        <BatchReportsModal
          api={api}
          students={filteredStudents}
          date={date}
          period={reportPeriod}
          sections={reportSections}
          onSectionsChange={setReportSections}
          onPeriodChange={setReportPeriod}
          onClose={() => setBatchOpen(false)}
        />
      )}
    </div>
  );
};
