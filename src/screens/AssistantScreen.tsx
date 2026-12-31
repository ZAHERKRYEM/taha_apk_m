import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Code2, Download, Mic, Play, Plus, SlidersHorizontal, Sparkles, Square, Trash2 } from 'lucide-react';
import { useAuth } from '../core/auth';
import {
  TinyAsrStatus,
  describeMicrophoneError,
  isTinyAsrLoaded,
  isTinyAsrPreviouslyDownloaded,
  isVoiceRecordingSupported,
  loadTinyAsr,
  pickSupportedAudioMimeType,
  transcribeArabicBlob,
} from '../core/tinyAsr';
import { errText } from '../core/util';
import {
  AppCard,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  SlowServerBanner,
  Spinner,
  inputClass,
  primaryBtnClass,
} from '../components/ui';

type JsonMap = Record<string, unknown>;

const EXAMPLES = [
  'من هم الطلاب الأكثر غياباً هذا الشهر؟',
  'رتّب الحلقات حسب نسبة الحضور في آخر 3 أشهر',
  'من غاب أكثر من 3 مرات في الشهر الماضي؟',
  'كم آية سمّع كل طالب هذا الشهر؟',
  'نسبة حضور الأساتذة شهرياً',
];

interface OptionItem {
  key: string;
  label: string;
}

interface FilterRow {
  field: string;
  op: string;
  value: string;
}

function toOptions(raw: unknown): OptionItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return { key: item, label: item };
        if (item && typeof item === 'object') {
          const m = item as JsonMap;
          const key = String(m.key ?? m.id ?? m.value ?? m.name ?? '');
          const label = String(m.label ?? m.title ?? m.ar ?? m.name ?? key);
          return key ? { key, label } : null;
        }
        return null;
      })
      .filter((x): x is OptionItem => x !== null);
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as JsonMap).map(([key, v]) => {
      if (typeof v === 'string') return { key, label: v };
      if (v && typeof v === 'object') {
        const m = v as JsonMap;
        return { key, label: String(m.label ?? m.title ?? m.ar ?? m.name ?? key) };
      }
      return { key, label: key };
    });
  }
  return [];
}

function fmtCell(v: unknown, kind: string | undefined): string {
  if (v == null) return '—';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
    return kind === 'pct' ? `${s}%` : s;
  }
  return String(v);
}

export const AssistantScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api } = useAuth();
  const [tab, setTab] = useState<'ask' | 'manual'>('ask');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<JsonMap | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  // TinyASR local voice-to-text state
  const [asrStatus, setAsrStatus] = useState<TinyAsrStatus>(() =>
    isTinyAsrLoaded() ? 'ready' : 'idle',
  );
  const [asrPreviouslySaved, setAsrPreviouslySaved] = useState(() => isTinyAsrPreviouslyDownloaded());
  const [asrProgress, setAsrProgress] = useState(0);
  const [asrError, setAsrError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleDownloadAsr = async () => {
    if (asrStatus === 'downloading') return;
    setAsrStatus('downloading');
    setAsrProgress(0);
    setAsrError(null);
    try {
      await loadTinyAsr((p) => setAsrProgress(p.progress));
      setAsrPreviouslySaved(true);
      setAsrStatus('ready');
    } catch (e) {
      setAsrError(errText(e) || 'تعذّر تحميل مودل TinyASR — تحقق من الاتصال بالإنترنت.');
      setAsrStatus('error');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const toggleVoiceRecord = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (!isVoiceRecordingSupported()) {
      setAsrError('جهازك أو متصفحك لا يدعم التسجيل الصوتي.');
      return;
    }
    setAsrError(null);
    try {
      if (!isTinyAsrLoaded()) {
        await handleDownloadAsr();
        if (!isTinyAsrLoaded()) return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = pickSupportedAudioMimeType();
      const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const resolvedType = mr.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedType });
        if (blob.size === 0) return;
        setAsrStatus('transcribing');
        try {
          const text = await transcribeArabicBlob(blob);
          if (text) {
            setQuestion((prev) => `${prev.trim() ? `${prev.trim()} ` : ''}${text}`.slice(0, 500));
          } else {
            setAsrError('لم يُلتقط كلام واضح — حاول التسجيل مجدداً.');
          }
          setAsrStatus('ready');
        } catch (e) {
          setAsrError(errText(e) || 'تعذّر تحويل الصوت إلى نص.');
          setAsrStatus('ready');
        }
      };
      mr.start();
      setRecording(true);
    } catch (e) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setAsrError(describeMicrophoneError(e));
      setRecording(false);
    }
  };

  // Manual builder state (populated from GET /assistant/meta/)
  const [meta, setMeta] = useState<JsonMap | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [entity, setEntity] = useState('');
  const [metric, setMetric] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const [sortBy, setSortBy] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [limit, setLimit] = useState('50');
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [jsonMode, setJsonMode] = useState(false);
  const [jsonText, setJsonText] = useState('{\n  \n}');

  const loadMeta = useCallback(async () => {
    if (!api) return;
    setMetaLoading(true);
    setMetaError(null);
    try {
      const body = await api.assistantMeta();
      const m = (body.meta && typeof body.meta === 'object' ? body.meta : body) as JsonMap;
      setMeta(m);

      const entities = toOptions(m.entities ?? m.datasets ?? m.sources ?? m.tables);
      const metrics = toOptions(m.metrics ?? m.measures ?? m.aggregations);
      const groups = toOptions(m.group_by ?? m.groups ?? m.dimensions);
      if (entities.length > 0) setEntity((prev) => prev || entities[0].key);
      if (metrics.length > 0) setMetric((prev) => prev || metrics[0].key);
      if (groups.length > 0) setGroupBy((prev) => prev || groups[0].key);
    } catch (e) {
      setMetaError(errText(e));
    } finally {
      setMetaLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (tab === 'manual' && !meta && !metaLoading && !metaError) {
      loadMeta();
    }
  }, [tab, meta, metaLoading, metaError, loadMeta]);

  const handleResponse = (body: JsonMap) => {
    const res = body.result && typeof body.result === 'object' ? (body.result as JsonMap) : null;
    if (!res) {
      setResult(null);
      setError('لم يُعِد الخادم نتيجة لهذا الطلب.');
    } else {
      setResult(res);
    }
    setWarnings(Array.isArray(body.warnings) ? body.warnings.map(String) : []);
  };

  const ask = async (preset?: string) => {
    if (!api || busy) return;
    const text = (preset ?? question).trim();
    if (preset) setQuestion(preset);
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api.assistantAsk(text);
      handleResponse(body);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const buildSpecFromForm = (): JsonMap => {
    const spec: JsonMap = {};
    if (entity) spec.entity = entity;
    if (metric) spec.metrics = [metric];
    if (groupBy) spec.group_by = [groupBy];
    if (dateFrom || dateTo) {
      const range: JsonMap = {};
      if (dateFrom) range.from = dateFrom;
      if (dateTo) range.to = dateTo;
      spec.date_range = range;
    }
    const cleanFilters = filters
      .filter((f) => f.field && f.op && f.value.trim() !== '')
      .map((f) => ({
        field: f.field,
        op: f.op,
        value: /^-?\d+(\.\d+)?$/.test(f.value.trim()) ? Number(f.value.trim()) : f.value.trim(),
      }));
    if (cleanFilters.length > 0) spec.filters = cleanFilters;
    if (sortBy) spec.order_by = { field: sortBy, dir: sortDir };
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isNaN(parsedLimit) && parsedLimit > 0) spec.limit = Math.min(500, parsedLimit);
    return spec;
  };

  const runManual = async () => {
    if (!api || busy) return;
    let spec: JsonMap;
    if (jsonMode) {
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setError('المواصفة يجب أن تكون كائن JSON صالحاً.');
          return;
        }
        spec = parsed as JsonMap;
      } catch {
        setError('صيغة JSON غير صالحة — تحقق من الأقواس والفواصل.');
        return;
      }
    } else {
      spec = buildSpecFromForm();
    }

    setBusy(true);
    setError(null);
    try {
      const body = await api.assistantRun(spec);
      handleResponse(body);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const entities = toOptions(meta?.entities ?? meta?.datasets ?? meta?.sources ?? meta?.tables);
  const metrics = toOptions(meta?.metrics ?? meta?.measures ?? meta?.aggregations);
  const groups = toOptions(meta?.group_by ?? meta?.groups ?? meta?.dimensions);
  const fields = toOptions(meta?.fields ?? meta?.filter_fields ?? meta?.filters);
  const ops = toOptions(meta?.ops ?? meta?.operators);
  const sorts = toOptions(meta?.sorts ?? meta?.order_by).length > 0
    ? toOptions(meta?.sorts ?? meta?.order_by)
    : [...metrics, ...groups];

  const renderResult = (r: JsonMap) => {
    const cols = (Array.isArray(r.columns) ? r.columns : []).filter(
      (c): c is JsonMap => c !== null && typeof c === 'object',
    );
    const rows = (Array.isArray(r.rows) ? r.rows : []).filter((row): row is unknown[] => Array.isArray(row));
    const summary = Array.isArray(r.summary) ? r.summary : null;
    const notes = [...(Array.isArray(r.notes) ? r.notes.map(String) : []), ...warnings];
    const understood = String(r.understood ?? '');
    const title = String(r.title ?? 'النتيجة');
    const count = typeof r.row_count === 'number' ? r.row_count : rows.length;

    return (
      <div className="pt-2">
        <SectionTitle text={title} />
        {understood && (
          <AppCard className="mb-2.5 bg-bg-alt py-2.5 px-3">
            <p className="text-[12.5px] text-ink">كيف فهمتُ سؤالك: {understood}</p>
          </AppCard>
        )}
        {cols.length === 0 || rows.length === 0 ? (
          <EmptyState message="لا نتائج مطابقة." />
        ) : (
          <AppCard className="p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right border-collapse">
                <thead>
                  <tr className="border-b border-accent-light bg-bg/60">
                    {cols.map((c, idx) => (
                      <th key={idx} className="px-4 py-2.5 font-bold text-primary-deep whitespace-nowrap">
                        {String(c.label ?? '')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-accent-light/50">
                  {rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-bg/40">
                      {cols.map((c, ci) => (
                        <td key={ci} className="px-4 py-2.5 text-ink whitespace-nowrap tabular-nums">
                          {fmtCell(ci < row.length ? row[ci] : null, c.kind as string | undefined)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {summary && (
                    <tr className="bg-bg-alt/60 font-bold border-t border-accent-light">
                      {cols.map((c, ci) => (
                        <td key={ci} className="px-4 py-2.5 text-primary-deep whitespace-nowrap tabular-nums">
                          {fmtCell(ci < summary.length ? summary[ci] : null, c.kind as string | undefined)}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </AppCard>
        )}
        <p className="text-xs text-muted mt-2 px-1 tabular-nums">عدد الصفوف: {count}</p>
        {notes.map((n, idx) => (
          <p key={idx} className="text-xs text-muted mt-1 px-1">
            • {n}
          </p>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-full">
      <PageHeader title="المساعد الإحصائي" onBack={onBack} />
      <div className="max-w-4xl mx-auto px-4 pt-3 pb-12 space-y-3">
        <SlowServerBanner />

        {/* Mode switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              setTab('ask');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              tab === 'ask' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>سؤال بالعربية</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('manual');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              tab === 'manual' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>بناء يدوي</span>
          </button>
        </div>

        {tab === 'ask' ? (
          <>
            <div>
              <textarea
                rows={3}
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    ask();
                  }
                }}
                placeholder="اكتب سؤالك عن الحضور أو السبر أو التسميع…"
                className={inputClass}
              />
              <div className="flex items-center justify-between gap-2 mt-1.5 flex-wrap">
                {/* TinyASR Voice Input */}
                <div className="flex items-center gap-2 flex-wrap">
                  {asrStatus === 'ready' || asrStatus === 'transcribing' ? (
                    <button
                      type="button"
                      disabled={asrStatus === 'transcribing'}
                      onClick={toggleVoiceRecord}
                      className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                        recording
                          ? 'bg-error text-white animate-pulse'
                          : 'bg-accent-light text-primary-deep hover:brightness-95'
                      }`}
                    >
                      {asrStatus === 'transcribing' ? (
                        <>
                          <Spinner className="w-3.5 h-3.5" />
                          <span>جارٍ التحويل إلى نص…</span>
                        </>
                      ) : recording ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          <span>إيقاف التسجيل</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          <span>تسجيل صوتي (TinyASR)</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={asrStatus === 'downloading'}
                      onClick={handleDownloadAsr}
                      className="h-9 px-3 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-primary-deep text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {asrStatus === 'downloading' ? (
                        <>
                          <Spinner className="w-3.5 h-3.5" />
                          <span className="tabular-nums">جارٍ تحميل TinyASR… {asrProgress}%</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          <span>{asrPreviouslySaved ? 'تفعيل TinyASR' : 'تحميل مودل TinyASR'}</span>
                        </>
                      )}
                    </button>
                  )}
                  {asrStatus === 'downloading' && (
                    <div className="w-24 h-1.5 rounded-full bg-bg-alt overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${asrProgress}%` }}
                      />
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-muted text-left tabular-nums">{question.length}/500</div>
              </div>
              {asrError && (
                <p className="text-[11.5px] text-error mt-1">{asrError}</p>
              )}
            </div>

            <button type="button" disabled={busy} onClick={() => ask()} className={primaryBtnClass}>
              {busy ? (
                <>
                  <Spinner className="w-4 h-4 border-white/40 border-t-white" />
                  <span>جارٍ التحليل…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4.5 h-4.5" />
                  <span>اسأل</span>
                </>
              )}
            </button>

            <SectionTitle text="أمثلة" />
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  disabled={busy}
                  onClick={() => ask(ex)}
                  className="px-3 py-2 rounded-full border border-accent-light bg-white hover:bg-bg-alt text-[12.5px] text-ink transition-colors cursor-pointer disabled:opacity-50"
                >
                  {ex}
                </button>
              ))}
            </div>
          </>
        ) : (
          <AppCard className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-primary-deep">البناء اليدوي للاستعلام</div>
              <button
                type="button"
                onClick={() => {
                  if (!jsonMode) setJsonText(JSON.stringify(buildSpecFromForm(), null, 2));
                  setJsonMode((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-dark hover:bg-bg-alt px-2.5 py-1.5 rounded-lg cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{jsonMode ? 'العودة للنموذج' : 'تحرير JSON'}</span>
              </button>
            </div>

            {metaLoading ? (
              <LoadingView />
            ) : metaError ? (
              <ErrorRetry message={metaError} onRetry={loadMeta} />
            ) : jsonMode ? (
              <div className="space-y-2">
                <label htmlFor="assistant-json-spec" className="block text-xs text-muted">
                  مواصفة الاستعلام (JSON) — تُرسل إلى <code>assistant/run/</code>
                </label>
                <textarea
                  id="assistant-json-spec"
                  dir="ltr"
                  rows={8}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  className={`${inputClass} font-mono text-xs text-left`}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {entities.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">البيانات</label>
                      <select value={entity} onChange={(e) => setEntity(e.target.value)} className={inputClass}>
                        {entities.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {metrics.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">المقياس</label>
                      <select value={metric} onChange={(e) => setMetric(e.target.value)} className={inputClass}>
                        {metrics.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {groups.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">التجميع حسب</label>
                      <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} className={inputClass}>
                        <option value="">بدون تجميع</option>
                        {groups.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {sorts.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-muted mb-1">الترتيب</label>
                      <div className="flex gap-1.5">
                        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`${inputClass} flex-1`}>
                          <option value="">تلقائي</option>
                          {sorts.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={sortDir}
                          onChange={(e) => setSortDir(e.target.value as 'asc' | 'desc')}
                          className={`${inputClass} w-28`}
                        >
                          <option value="desc">تنازلي</option>
                          <option value="asc">تصاعدي</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">من تاريخ</label>
                    <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">إلى تاريخ</label>
                    <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted mb-1">الحد الأقصى للصفوف</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      dir="ltr"
                      value={limit}
                      onChange={(e) => setLimit(e.target.value)}
                      className={`${inputClass} text-left`}
                    />
                  </div>
                </div>

                {fields.length > 0 && ops.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary-dark">الفلاتر</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFilters((prev) => [...prev, { field: fields[0].key, op: ops[0].key, value: '' }])
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-primary-dark hover:bg-bg-alt px-2 py-1 rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة فلتر</span>
                      </button>
                    </div>
                    {filters.map((f, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <select
                          value={f.field}
                          onChange={(e) =>
                            setFilters((prev) => prev.map((it, i) => (i === idx ? { ...it, field: e.target.value } : it)))
                          }
                          className={`${inputClass} col-span-4`}
                        >
                          {fields.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={f.op}
                          onChange={(e) =>
                            setFilters((prev) => prev.map((it, i) => (i === idx ? { ...it, op: e.target.value } : it)))
                          }
                          className={`${inputClass} col-span-3`}
                        >
                          {ops.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={f.value}
                          placeholder="القيمة"
                          onChange={(e) =>
                            setFilters((prev) => prev.map((it, i) => (i === idx ? { ...it, value: e.target.value } : it)))
                          }
                          className={`${inputClass} col-span-4`}
                        />
                        <button
                          type="button"
                          aria-label="حذف الفلتر"
                          onClick={() => setFilters((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 h-10 flex items-center justify-center rounded-lg text-error hover:bg-error-bg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {entities.length === 0 && metrics.length === 0 && groups.length === 0 && (
                  <p className="text-xs text-muted">
                    يمكنك التبديل إلى «تحرير JSON» لتحديد المواصفة مباشرةً حسب الحقول التي أعادها الخادم.
                  </p>
                )}
              </div>
            )}

            <button type="button" disabled={busy} onClick={runManual} className={primaryBtnClass}>
              {busy ? (
                <>
                  <Spinner className="w-4 h-4 border-white/40 border-t-white" />
                  <span>جارٍ التنفيذ…</span>
                </>
              ) : (
                <>
                  <Play className="w-4.5 h-4.5" />
                  <span>تنفيذ الاستعلام</span>
                </>
              )}
            </button>
          </AppCard>
        )}

        {error && (
          <AppCard className="bg-error-bg border-error">
            <p className="text-sm text-ink">{error}</p>
          </AppCard>
        )}

        {result && renderResult(result)}
      </div>
    </div>
  );
};
