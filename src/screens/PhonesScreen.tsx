import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Info,
  MessageCircle,
  Phone,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { CircleSummary, PHONE_RELATIONS, PhoneEntry, StudentItem, canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText, isoDate, today } from '../core/util';
import { saveVcfFile } from '../core/nativeFiles';
import { buildStudentVcards } from '../core/vcf';
import {
  JoinedPhoneInfo,
  MembershipState,
  computeStudentInvite,
  extractJoinedPhoneInfo,
  resolveGroupLinks,
  safeHttpsHref,
} from '../core/waInvites';
import { useFeedback } from '../components/Feedback';
import { InlinePhoneEditor } from '../components/InlinePhoneEditor';
import { CommunicationsHub } from '../components/CommunicationsHub';
import {
  AppCard,
  EmptyState,
  ErrorRetry,
  LoadingView,
  Modal,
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

export const PhonesScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api, user, can } = useAuth();
  const { toast } = useFeedback();
  const canManageWa = can('phones.manage');
  const canEditPhones = can('students.edit');
  const allowExport = canExportFiles(user);
  const [tab, setTab] = useState<'phones' | 'whatsapp' | 'comms'>('phones');
  const [relations, setRelations] = useState<string[]>([...PHONE_RELATIONS]);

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
  const [invitedIds, setInvitedIds] = useState<number[]>([]);
  const [batchInviteOpen, setBatchInviteOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!api) return;
    api.circles().then(setCircles).catch(() => {});
    api
      .phoneRelations()
      .then((rels) => {
        const merged = [...rels];
        if (!merged.includes('الطالب نفسه')) merged.push('الطالب نفسه');
        setRelations(merged);
      })
      .catch(() => {});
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

  const exportVcf = async () => {
    if (!allowExport) return;
    const vcf = buildStudentVcards(students);
    if (!vcf) {
      toast('لا توجد أرقام هواتف صالحة للتصدير إلى VCF.');
      return;
    }
    setExporting(true);
    try {
      const outcome = await saveVcfFile(vcf, `taha-contacts-${isoDate(today())}.vcf`);
      toast(outcome.message);
    } finally {
      setExporting(false);
    }
  };

  const handlePhonesUpdated = (studentId: number, phones: PhoneEntry[]) => {
    setStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, phones } : s)));
  };

  const withPhonesCount = students.filter((s) => s.phones.length > 0).length;

  const extractMembership = (raw: unknown): MembershipState => {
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

  const studentsById = useMemo(() => {
    const map = new Map<number, StudentItem>();
    for (const s of students) map.set(s.id, s);
    return map;
  }, [students]);

  const parseStatusRow = (row: JsonMap, idx: number) => {
    const studentObj = row.student && typeof row.student === 'object' ? (row.student as JsonMap) : null;
    const rawCircleId = studentObj?.circle_id ?? row.circle_id ?? (row.circle && typeof row.circle === 'object' ? (row.circle as JsonMap).id : null);
    const id = Number(studentObj?.id ?? row.id ?? row.student_id ?? idx);
    const student = studentsById.get(id) ?? null;
    const rawCircleField = row.circle_group ?? row.circle_status ?? row.in_circle ?? row.circle_member ?? row.circle_ok;
    const rawGeneralField = row.general ?? row.in_general ?? row.general_member ?? row.general_ok;
    const inCircle = extractMembership(rawCircleField);
    const inGeneral = extractMembership(rawGeneralField);
    return {
      key: id,
      name: String(studentObj?.name ?? row.name ?? row.student_name ?? '—'),
      circle: String(
        studentObj?.circle ??
          studentObj?.circle_name ??
          row.circle_name ??
          (typeof row.circle === 'string'
            ? row.circle
            : row.circle && typeof row.circle === 'object'
              ? (row.circle as JsonMap).name ?? ''
              : ''),
      ),
      circleId: typeof rawCircleId === 'number' && Number.isFinite(rawCircleId) ? rawCircleId : null,
      inCircle,
      inGeneral,
      circleJoined: inCircle === 'joined' ? extractJoinedPhoneInfo(rawCircleField, row, 'circle', student) : null,
      generalJoined: inGeneral === 'joined' ? extractJoinedPhoneInfo(rawGeneralField, row, 'general', student) : null,
    };
  };

  const groupLinks = useMemo(() => resolveGroupLinks(waGeneral, waGroups), [waGeneral, waGroups]);

  const parsedWaStatus = waStatus.map(parseStatusRow);

  const inviteActionsById = useMemo(() => {
    const map = new Map<number, ReturnType<typeof computeStudentInvite>>();
    for (const row of parsedWaStatus) {
      map.set(
        row.key,
        computeStudentInvite({
          row,
          student: studentsById.get(row.key) ?? null,
          links: groupLinks,
        }),
      );
    }
    return map;
  }, [parsedWaStatus, studentsById, groupLinks]);

  const allMissingInvitable = useMemo(
    () =>
      parsedWaStatus
        .map((row) => inviteActionsById.get(row.key)!)
        .filter((a) => a && (a.missingCircle || a.missingGeneral) && !!a.waHref),
    [parsedWaStatus, inviteActionsById],
  );

  const totalMissingCount = parsedWaStatus.filter((r) => r.inCircle === 'missing' || r.inGeneral === 'missing').length;
  const remainingInvites = allMissingInvitable.filter((a) => !invitedIds.includes(a.studentId));
  const markInvited = (id: number) =>
    setInvitedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

  const filteredWaStatus = parsedWaStatus.filter((row) => {
    if (waMissingOnly && row.inCircle !== 'missing' && row.inGeneral !== 'missing') return false;
    const needle = waSearch.trim();
    if (!needle) return true;
    const hay = `${row.name} ${row.circle}`;
    return hay.includes(needle);
  });

  const memberBadge = (
    val: 'joined' | 'missing' | 'no_phone' | 'unknown',
    label: string,
    joinedInfo?: JoinedPhoneInfo | null,
  ) => {
    if (val === 'joined') {
      const detail = joinedInfo
        ? [joinedInfo.label, joinedInfo.display || joinedInfo.phone].filter(Boolean).join(' • ')
        : '';
      return (
        <span className="inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-full bg-success-bg text-success text-[11px] font-bold max-w-full">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{label}: منضم</span>
          {detail && (
            <span className="font-medium opacity-90">
              (
              {joinedInfo?.label ? `${joinedInfo.label}${joinedInfo.display || joinedInfo.phone ? ' • ' : ''}` : ''}
              {joinedInfo?.display || joinedInfo?.phone ? (
                <span dir="ltr" className="inline-block tabular-nums">
                  {joinedInfo.display || joinedInfo.phone}
                </span>
              ) : null}
              )
            </span>
          )}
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
        title={canManageWa ? 'أرقام الطلاب وواتساب' : 'أرقام طلابي والتواصل'}
        subtitle={tab === 'phones' && !loading && !error ? `${withPhonesCount} من ${students.length} لديهم رقم` : undefined}
        onBack={onBack}
        actions={
          tab === 'phones' && allowExport ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loading || exporting || withPhonesCount === 0}
                onClick={exportVcf}
                className="h-9 px-2.5 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>VCF</span>
              </button>
              <button
                type="button"
                disabled={loading || exporting || students.length === 0}
                onClick={exportCsv}
                className="h-9 px-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {exporting ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Download className="w-3.5 h-3.5" />}
                <span>CSV</span>
              </button>
            </div>
          ) : tab === 'whatsapp' && canManageWa ? (
            <button
              type="button"
              disabled={waBusy}
              onClick={() => runCheck()}
              className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {waBusy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <RefreshCw className="w-4 h-4" />}
              <span>فحص الكل</span>
            </button>
          ) : undefined
        }
      />

      <div className="max-w-4xl mx-auto px-4 pt-3 pb-12 space-y-3">
        {/* Segmented tabs */}
        <div className={`grid ${canManageWa ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light`}>
          <button
            type="button"
            onClick={() => setTab('phones')}
            className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              tab === 'phones' ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            أرقام الطلاب
          </button>
          {canManageWa && (
            <button
              type="button"
              onClick={() => setTab('whatsapp')}
              className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                tab === 'whatsapp' ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              مجموعات واتساب
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('comms')}
            className={`min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              tab === 'comms' ? 'bg-white text-primary-deep font-bold shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            التواصل
          </button>
        </div>

        {tab === 'comms' && api ? (
          <CommunicationsHub
            api={api}
            circles={circles}
            students={students}
            canSendAbsent={canManageWa}
            onSentAbsent={(queued) => toast(`بدأ إرسال رسائل الغياب (${queued} مستلم).`)}
          />
        ) : tab === 'phones' ? (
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
                    {api && (
                      <InlinePhoneEditor
                        api={api}
                        student={s}
                        allStudents={students}
                        relations={relations}
                        canEdit={canEditPhones}
                        onUpdated={handlePhonesUpdated}
                      />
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
              <div className="space-y-2">
                {totalMissingCount > 0 && (
                  <button
                    type="button"
                    disabled={allMissingInvitable.length === 0}
                    onClick={() => setBatchInviteOpen(true)}
                    className="w-full min-h-[42px] rounded-xl bg-success hover:opacity-90 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      دعوة جميع غير المنضمّين ({allMissingInvitable.length}
                      {totalMissingCount > allMissingInvitable.length ? ` من ${totalMissingCount}` : ''})
                    </span>
                  </button>
                )}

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
              </div>
            )}

            {filteredWaStatus.length === 0 ? (
              <EmptyState message="لا توجد نتائج فحص بعد." icon={<MessageCircle className="w-10 h-10" />} />
            ) : (
              <div className="space-y-2">
                {filteredWaStatus.map((row) => {
                  const inv = inviteActionsById.get(row.key);
                  const isMissing = !!(inv && (inv.missingCircle || inv.missingGeneral));
                  const wasInvited = invitedIds.includes(row.key);
                  return (
                    <AppCard key={row.key} className="py-2.5 px-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-ink truncate">{row.name}</div>
                          {row.circle && <div className="text-xs text-muted truncate">{row.circle}</div>}
                        </div>
                        <div className="flex flex-wrap gap-1.5 min-w-0 max-w-full">
                          {memberBadge(row.inCircle, 'الحلقة', row.circleJoined)}
                          {memberBadge(row.inGeneral, 'العامة', row.generalJoined)}
                        </div>
                      </div>
                      {isMissing && inv && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-accent-light/60">
                          {inv.waHref ? (
                            <>
                              <span dir="ltr" className="text-[11px] text-muted truncate inline-block">
                                {inv.phoneDisplay || inv.phone}
                              </span>
                              <a
                                href={inv.waHref}
                                target="_blank"
                                rel="noreferrer"
                                onClick={() => markInvited(row.key)}
                                className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shrink-0 ${
                                  wasInvited ? 'bg-success-bg text-success' : 'bg-success text-white hover:opacity-90'
                                }`}
                              >
                                {wasInvited ? <CheckCircle2 className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                                <span>{wasInvited ? 'فُتحت الدعوة' : inv.buttonLabel}</span>
                              </a>
                            </>
                          ) : (
                            <span className="text-[11px] text-muted">{inv.reasonIfDisabled || 'غير متاح'}</span>
                          )}
                        </div>
                      )}
                    </AppCard>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {batchInviteOpen && (
        <Modal
          title="دعوة جميع غير المنضمّين"
          wide
          onClose={() => setBatchInviteOpen(false)}
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <span className="text-xs font-bold text-primary-deep tabular-nums">
                فُتحت {allMissingInvitable.length - remainingInvites.length} من {allMissingInvitable.length}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBatchInviteOpen(false)}
                  className="px-3 py-2 rounded-lg text-xs sm:text-sm text-muted hover:bg-bg-alt cursor-pointer"
                >
                  إغلاق
                </button>
                {remainingInvites.length > 0 && remainingInvites[0].waHref && (
                  <a
                    href={remainingInvites[0].waHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => markInvited(remainingInvites[0].studentId)}
                    className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold bg-success text-white hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>دعوة التالي ({remainingInvites.length})</span>
                  </a>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="rounded-xl bg-bg-alt border border-accent-light px-3 py-2.5 flex items-start gap-2 text-xs text-muted leading-relaxed">
              <Info className="w-4 h-4 text-primary-dark shrink-0 mt-0.5" />
              <span>
                واجهة الخادم لا تحتوي على إرسال خلفي لدعوات المجموعات حالياً؛ يفتح كل زر محادثة ولي الأمر مباشرة في
                واتساب مع رابط المجموعة غير المنضمّ إليها فقط.
              </span>
            </div>
            <div className="divide-y divide-accent-light/70 max-h-[50vh] overflow-y-auto rounded-xl border border-accent-light bg-white px-3">
              {allMissingInvitable.map((inv) => {
                const done = invitedIds.includes(inv.studentId);
                return (
                  <div key={inv.studentId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-ink truncate">{inv.name}</div>
                      <div className="text-[11px] text-muted truncate">
                        {inv.circle || 'بلا حلقة'} • {inv.phoneDisplay || inv.phone}
                      </div>
                    </div>
                    <a
                      href={inv.waHref!}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => markInvited(inv.studentId)}
                      className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                        done ? 'bg-success-bg text-success' : 'bg-success text-white hover:opacity-90'
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
                      <span>{done ? 'فُتحت' : inv.buttonLabel}</span>
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
