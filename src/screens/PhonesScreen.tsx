import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { CircleSummary, StudentItem } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText, isoDate, today } from '../core/util';
import { useFeedback } from '../components/Feedback';
import {
  AppCard,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  Spinner,
  inputClass,
} from '../components/ui';

type JsonMap = Record<string, unknown>;

function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

function safeHttpsHref(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export const PhonesScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const { toast } = useFeedback();
  const [tab, setTab] = useState<'phones' | 'whatsapp'>('phones');

  // Phones tab state
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [circleId, setCircleId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const genRef = useRef(0);

  // WhatsApp tab state
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waGeneral, setWaGeneral] = useState('');
  const [waGroups, setWaGroups] = useState<JsonMap[]>([]);
  const [waStatus, setWaStatus] = useState<JsonMap[]>([]);
  const [waLastCheck, setWaLastCheck] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [waMissingOnly, setWaMissingOnly] = useState(false);
  const [waSearch, setWaSearch] = useState('');
  const [waCheckResult, setWaCheckResult] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!api) return;
    api.circles().then(setCircles).catch(() => {});
  }, [api]);

  const loadAll = useCallback(async () => {
    if (!api) return;
    const gen = ++genRef.current;
    setLoading(true);
    setError(null);
    try {
      const collected: StudentItem[] = [];
      let offset = 0;
      const limit = 200;
      let total = Infinity;
      while (collected.length < total) {
        const page = await api.students({ q: debouncedQuery, circleId, status: 'active', limit, offset });
        if (gen !== genRef.current) return;
        collected.push(...page.students);
        total = page.total;
        if (page.students.length === 0) break;
        offset += page.students.length;
      }
      setStudents(collected);
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, debouncedQuery, circleId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadWhatsapp = useCallback(async () => {
    if (!api) return;
    setWaLoading(true);
    setWaError(null);
    try {
      const [gRes, sRes] = await Promise.all([
        api.whatsappGroups(),
        api.whatsappGroupsStatus().catch(() => ({} as JsonMap)),
      ]);
      const generalObj = gRes.general;
      const generalUrl =
        typeof generalObj === 'string'
          ? generalObj
          : generalObj && typeof generalObj === 'object'
            ? String((generalObj as JsonMap).url ?? (generalObj as JsonMap).invite ?? (generalObj as JsonMap).invite_url ?? '')
            : String(gRes.general_url ?? gRes.general_invite ?? '');
      setWaGeneral(generalUrl);
      const circleGroups = gRes.circles ?? gRes.groups ?? [];
      setWaGroups(Array.isArray(circleGroups) ? (circleGroups as JsonMap[]) : []);
      const statusRows = sRes.students ?? sRes.items ?? sRes.rows ?? [];
      setWaStatus(Array.isArray(statusRows) ? (statusRows as JsonMap[]) : []);
      const checkedAt = sRes.checked_at ?? sRes.last_check ?? gRes.checked_at ?? gRes.last_check;
      setWaLastCheck(typeof checkedAt === 'string' && checkedAt ? checkedAt : null);
    } catch (e) {
      setWaError(errText(e));
    } finally {
      setWaLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (tab === 'whatsapp') loadWhatsapp();
  }, [tab, loadWhatsapp]);

  const saveGeneralLink = async () => {
    if (!api) return;
    setWaBusy(true);
    try {
      const body = await api.saveWhatsappGeneral(waGeneral);
      toast(String(body.msg ?? 'حُفظ رابط المجموعة العامة.'));
      await loadWhatsapp();
    } catch (e) {
      toast(errText(e));
    } finally {
      setWaBusy(false);
    }
  };

  const runCheck = async (targetCircleId?: number | 'general') => {
    if (!api) return;
    setWaBusy(true);
    setWaCheckResult(null);
    try {
      const payload: JsonMap =
        targetCircleId === 'general'
          ? { scope: 'general', group: 'general' }
          : typeof targetCircleId === 'number'
            ? { circle_id: targetCircleId, scope: 'circle' }
            : { scope: 'all' };
      const body = await api.checkWhatsappGroups(payload);
      const results = Array.isArray(body.results) ? (body.results as JsonMap[]) : [];
      const msg =
        results.length > 0
          ? results
              .map((r) => {
                const label = String(r.group ?? 'مجموعة');
                if (r.ok === true) {
                  const count = typeof r.members_known === 'number' ? r.members_known : null;
                  const complete = r.complete === true;
                  const suffix = count != null ? ` (${count} عضو${complete ? '' : ' — بعض الأعضاء مخفيون'})` : complete ? '' : ' (فحص غير مكتمل)';
                  return `${complete ? '✅' : '⚠️'} ${label}${suffix}`;
                }
                return `❌ ${label}: ${String(r.error ?? 'تعذّر الفحص.')}`;
              })
              .join('\n')
          : typeof body.msg === 'string'
            ? body.msg
            : typeof body.message === 'string'
              ? body.message
              : 'تم فحص المجموعات بنجاح.';
      setWaCheckResult(msg);
      toast(results.length > 0 ? `اكتمل فحص ${results.length} مجموعة.` : msg);
      await loadWhatsapp();
    } catch (e) {
      const msg = errText(e);
      setWaCheckResult(msg);
      toast(msg);
    } finally {
      setWaBusy(false);
    }
  };

  const exportCsv = () => {
    if (students.length === 0) {
      toast('لا توجد بيانات للتصدير.');
      return;
    }
    setExporting(true);
    try {
      const header = ['الاسم', 'الحلقة', 'العمر', 'الرقم الأساسي', 'صفة الأساسي', 'احتياطي 1', 'صفة احتياطي 1', 'احتياطي 2', 'صفة احتياطي 2'];
      const rows = students.map((s) => {
        const byKey = (k: string) => s.phones.find((p) => p.key === k);
        const p0 = byKey('primary');
        const p1 = byKey('alt1');
        const p2 = byKey('alt2');
        return [
          s.name,
          s.circleName || 'بلا حلقة',
          s.age != null ? String(s.age) : '',
          p0?.display || p0?.number || '',
          p0?.label || '',
          p1?.display || p1?.number || '',
          p1?.label || '',
          p2?.display || p2?.number || '',
          p2?.label || '',
        ]
          .map(csvCell)
          .join(',');
      });
      const csv = '\uFEFF' + [header.map(csvCell).join(','), ...rows].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `taha-phones-${isoDate(today())}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast(`تم تصدير ${students.length} طالب إلى ملف CSV.`);
    } finally {
      setExporting(false);
    }
  };

  const withPhonesCount = students.filter((s) => s.phones.length > 0).length;
  const waNumber = (raw: string) => raw.replace(/[^0-9]/g, '');
  const telNumber = (raw: string) => raw.replace(/[^\d+]/g, '');

  const extractMembership = (raw: unknown): 'joined' | 'missing' | 'no_phone' | 'unknown' => {
    if (raw === 'joined' || raw === true) return 'joined';
    if (raw === 'missing' || raw === false) return 'missing';
    if (raw === 'no_phone') return 'no_phone';
    if (raw && typeof raw === 'object') {
      const s = (raw as JsonMap).status;
      if (s === 'joined' || s === true) return 'joined';
      if (s === 'missing' || s === false) return 'missing';
      if (s === 'no_phone') return 'no_phone';
    }
    return 'unknown';
  };

  const parseStatusRow = (row: JsonMap, idx: number) => {
    const studentObj = row.student && typeof row.student === 'object' ? (row.student as JsonMap) : null;
    return {
      key: Number(studentObj?.id ?? row.id ?? row.student_id ?? idx),
      name: String(studentObj?.name ?? row.name ?? row.student_name ?? '—'),
      circle: String(studentObj?.circle ?? studentObj?.circle_name ?? row.circle_name ?? (typeof row.circle === 'string' ? row.circle : '')),
      inCircle: extractMembership(row.circle_group ?? row.circle_status ?? row.in_circle ?? row.circle_member ?? row.circle_ok),
      inGeneral: extractMembership(row.general ?? row.in_general ?? row.general_member ?? row.general_ok),
    };
  };

  const parsedWaStatus = waStatus.map(parseStatusRow);

  const filteredWaStatus = parsedWaStatus.filter((row) => {
    if (waMissingOnly && row.inCircle !== 'missing' && row.inGeneral !== 'missing') return false;
    const needle = waSearch.trim();
    if (!needle) return true;
    const hay = `${row.name} ${row.circle}`;
    return hay.includes(needle);
  });

  const memberBadge = (val: 'joined' | 'missing' | 'no_phone' | 'unknown', label: string) => {
    if (val === 'joined') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-bg text-success text-[11px] font-bold">
          <CheckCircle2 className="w-3 h-3" />
          <span>{label}: منضم</span>
        </span>
      );
    }
    if (val === 'missing') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-bg text-error text-[11px] font-bold">
          <XCircle className="w-3 h-3" />
          <span>{label}: غير منضم</span>
        </span>
      );
    }
    if (val === 'no_phone') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-warning-bg text-warning text-[11px] font-bold">
          {label}: بلا رقم
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-bg-alt text-muted text-[11px]">
        {label}: غير معروف
      </span>
    );
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title="أرقام الطلاب وواتساب"
        subtitle={tab === 'phones' && !loading && !error ? `${withPhonesCount} من ${students.length} لديهم رقم` : undefined}
        onBack={onBack}
        actions={
          tab === 'phones' ? (
            <button
              type="button"
              disabled={loading || exporting || students.length === 0}
              onClick={exportCsv}
              className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Download className="w-4 h-4" />}
              <span>تصدير CSV</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={waBusy}
              onClick={() => runCheck()}
              className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {waBusy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <RefreshCw className="w-4 h-4" />}
              <span>فحص الكل</span>
            </button>
          )
        }
      />

      <div className="max-w-4xl mx-auto px-4 pt-3 pb-12 space-y-3">
        {/* Segmented tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light">
          <button
            type="button"
            onClick={() => setTab('phones')}
            className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              tab === 'phones' ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            أرقام الطلاب
          </button>
          <button
            type="button"
            onClick={() => setTab('whatsapp')}
            className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              tab === 'whatsapp' ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            مجموعات واتساب
          </button>
        </div>

        {tab === 'phones' ? (
          <>
            <div className="relative">
              <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث باسم الطالب…"
                className={`${inputClass} pr-10 pl-10`}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setDebouncedQuery('');
                  }}
                  aria-label="مسح البحث"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {circles.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                <button
                  type="button"
                  onClick={() => setCircleId(null)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    circleId == null
                      ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                      : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
                  }`}
                >
                  كل الحلقات
                </button>
                {circles.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCircleId(c.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      circleId === c.id
                        ? 'bg-accent-light border-primary/50 text-primary-deep font-bold'
                        : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            {loading ? (
              <LoadingView />
            ) : error ? (
              <ErrorRetry message={error} onRetry={loadAll} />
            ) : students.length === 0 ? (
              <EmptyState message="لا توجد نتائج." icon={<Phone className="w-11 h-11" />} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {students.map((s) => (
                  <AppCard key={s.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold text-primary-deep truncate">{s.name}</div>
                        <div className="text-xs text-muted truncate">{s.circleName || 'بلا حلقة'}</div>
                      </div>
                      {s.phones.length === 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-bg-alt text-[11px] text-muted shrink-0">بلا رقم</span>
                      )}
                    </div>
                    {s.phones.length > 0 && (
                      <div className="divide-y divide-accent-light/60 border-t border-accent-light/60 pt-1">
                        {s.phones.map((ph) => (
                          <div key={`${ph.key}-${ph.number}`} className="flex items-center gap-2 py-1.5">
                            <div className="flex-1 min-w-0">
                              {ph.label && <div className="text-[11px] text-muted">{ph.label}</div>}
                              <div dir="ltr" className="text-sm font-semibold text-ink text-right tabular-nums">
                                {ph.display}
                              </div>
                            </div>
                            <a
                              href={`tel:${telNumber(ph.number)}`}
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                              title="اتصال"
                              aria-label={`اتصال بـ ${s.name}`}
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                            <a
                              href={`https://wa.me/${waNumber(ph.number)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                              title="واتساب"
                              aria-label={`واتساب ${s.name}`}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </AppCard>
                ))}
              </div>
            )}
          </>
        ) : waLoading && waGroups.length === 0 && waStatus.length === 0 ? (
          <LoadingView />
        ) : waError ? (
          <ErrorRetry message={waError} onRetry={loadWhatsapp} />
        ) : (
          <div className="space-y-3">
            {waCheckResult && (
              <div className="rounded-xl bg-bg-alt border border-accent-light px-3.5 py-2.5 text-sm text-ink whitespace-pre-wrap">
                {waCheckResult}
              </div>
            )}

            <SectionTitle text="المجموعة العامة" />
            <AppCard className="space-y-2.5">
              <label htmlFor="wa-general-url" className="block text-xs text-muted">
                رابط دعوة المجموعة العامة (chat.whatsapp.com)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="wa-general-url"
                  type="url"
                  dir="ltr"
                  value={waGeneral}
                  onChange={(e) => setWaGeneral(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className={`${inputClass} flex-1 text-left`}
                />
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={saveGeneralLink}
                    className="h-10 px-3.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>حفظ</span>
                  </button>
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={() => runCheck('general')}
                    className="h-10 px-3.5 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>فحص</span>
                  </button>
                </div>
              </div>
            </AppCard>

            <SectionTitle text={`مجموعات الحلقات (${waGroups.length})`} />
            {waGroups.length === 0 ? (
              <EmptyState message="لا توجد مجموعات حلقات مسجّلة." icon={<MessageCircle className="w-10 h-10" />} />
            ) : (
              <div className="space-y-2">
                {waGroups.map((g, idx) => {
                  const cid = Number(g.id ?? g.circle_id ?? 0);
                  const name = String(g.name ?? g.circle_name ?? `حلقة ${idx + 1}`);
                  const rawUrl = String(g.url ?? g.invite ?? g.invite_url ?? g.whatsapp_group_invite ?? '');
                  const href = rawUrl ? safeHttpsHref(rawUrl) : null;
                  return (
                    <AppCard key={cid || idx} className="py-3 px-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-primary-deep truncate">{name}</div>
                          {rawUrl ? (
                            <div dir="ltr" className="text-xs text-muted truncate text-right mt-0.5">
                              {rawUrl}
                            </div>
                          ) : (
                            <div className="text-xs text-muted mt-0.5">بلا رابط</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {href && (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-primary-dark hover:bg-bg-alt"
                              title="فتح الرابط"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          {cid > 0 && (
                            <button
                              type="button"
                              disabled={waBusy}
                              onClick={() => runCheck(cid)}
                              className="h-9 px-2.5 rounded-lg border border-accent-light bg-white hover:bg-bg-alt text-xs font-bold text-primary-deep cursor-pointer disabled:opacity-50"
                            >
                              فحص
                            </button>
                          )}
                        </div>
                      </div>
                    </AppCard>
                  );
                })}
              </div>
            )}

            <SectionTitle
              text={`حالة عضوية الطلاب (${filteredWaStatus.length})`}
              trailing={waLastCheck ? <span className="text-[11px] text-muted">{waLastCheck}</span> : undefined}
            />
            {waStatus.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={waSearch}
                    onChange={(e) => setWaSearch(e.target.value)}
                    placeholder="بحث بالاسم أو الحلقة…"
                    className={`${inputClass} pr-9`}
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink px-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={waMissingOnly}
                    onChange={(e) => setWaMissingOnly(e.target.checked)}
                    className="w-4 h-4 accent-primary"
                  />
                  <span>غير المنضمّين فقط</span>
                </label>
              </div>
            )}

            {filteredWaStatus.length === 0 ? (
              <EmptyState message="لا توجد نتائج فحص بعد." icon={<MessageCircle className="w-10 h-10" />} />
            ) : (
              <div className="space-y-2">
                {filteredWaStatus.map((row) => (
                  <AppCard key={row.key} className="py-2.5 px-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink truncate">{row.name}</div>
                        {row.circle && <div className="text-xs text-muted truncate">{row.circle}</div>}
                      </div>
                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        {memberBadge(row.inCircle, 'الحلقة')}
                        {memberBadge(row.inGeneral, 'العامة')}
                      </div>
                    </div>
                  </AppCard>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
