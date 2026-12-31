import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Mic, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { AdminApi, CircleMate } from '../core/api';
import { ApiException } from '../core/api';
import { errText } from '../core/util';
import {
  REC_GRADE_LABEL,
  REC_GRADE_ORDER,
  REC_KIND_LABEL,
  REC_KIND_ORDER,
  RecGrade,
  RecKind,
  RecMode,
  RecitationEntry,
} from '../models';
import {
  formatRange,
  kLastPage,
  kSurahModeFirst,
  ordinalAr,
  pageEnd,
  pageStart,
  surahFirstPage,
  surahName,
  surahPageOrdinal,
  surahPages,
  surahPagesCount,
} from '../quran';
import { useFeedback } from './Feedback';
import { ErrorRetry, LoadingView, Spinner, inputClass, primaryBtnClass } from './ui';

const FRACTION_LABELS: Record<number, string> = {
  1: 'ربع صفحة',
  2: 'نصف صفحة',
  3: 'ثلاثة أرباع صفحة',
};

const FRACTION_SHORT: Record<number, string> = {
  1: '¼',
  2: '½',
  3: '¾',
};

interface RecitationSheetProps {
  api: AdminApi;
  studentId: number;
  studentName: string;
  today: string;
  onClose: (changed: boolean) => void;
}

export const RecitationSheet: React.FC<RecitationSheetProps> = ({
  api,
  studentId,
  studentName,
  today,
  onClose,
}) => {
  const { confirm } = useFeedback();
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const dirtyRef = useRef(false);
  const loadedOnceRef = useRef(false);
  const matesLoadedRef = useRef(false);

  const handleClose = useCallback(() => {
    onClose(dirtyRef.current);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  const [kind, setKind] = useState<RecKind>(RecKind.newMemorization);
  const [mode, setMode] = useState<RecMode>(RecMode.pages);
  const [fromPage, setFromPage] = useState(1);
  const [toPage, setToPage] = useState(1);
  const [surah, setSurah] = useState<number | null>(null);
  const [surahOrdinal, setSurahOrdinal] = useState<number | null>(null);
  const [grade, setGrade] = useState<RecGrade | null>(null);
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<RecitationEntry | null>(null);
  const [lastPage, setLastPage] = useState<number | null>(null);
  const [fraction, setFraction] = useState<number | null>(null);
  const [partnerId, setPartnerId] = useState<number | null>(null);
  const [partnerTouched, setPartnerTouched] = useState(false);
  const [naqarat, setNaqarat] = useState(0);
  const [raddat, setRaddat] = useState(0);
  const [mates, setMates] = useState<CircleMate[]>([]);
  const [records, setRecords] = useState<RecitationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const computePartial = useCallback((recs: RecitationEntry[]): { page: number; remaining: number } | null => {
    const done = new Map<number, number>();
    for (const r of recs) {
      if (r.kind !== RecKind.newMemorization || r.mode !== RecMode.pages || r.partnerRole === 'listener' || r.fromPage == null) {
        continue;
      }
      const fp = r.fromPage;
      const tp = r.toPage ?? fp;
      if (r.fraction != null && FRACTION_LABELS[r.fraction] && fp === tp) {
        const v = Math.min(4, (done.get(fp) ?? 0) + r.fraction);
        done.set(fp, v);
      } else {
        for (let pg = fp; pg <= tp; pg++) done.set(pg, 4);
      }
    }
    if (done.size === 0) return null;
    const last = Math.max(...Array.from(done.keys()));
    const d = done.get(last) ?? 0;
    return d >= 4 ? null : { page: last, remaining: 4 - d };
  }, []);

  const applySuggestion = useCallback(
    (recs: RecitationEntry[], lp: number | null, isEditing: boolean, k: RecKind, m: RecMode) => {
      if (isEditing || k !== RecKind.newMemorization || m !== RecMode.pages) return;
      const partial = computePartial(recs);
      if (partial) {
        setFromPage(partial.page);
        setToPage(partial.page);
        setFraction(partial.remaining);
      } else if (lp != null && lp < kLastPage) {
        const next = lp + 1;
        setFromPage(next);
        setToPage(next);
        setFraction(null);
      }
    },
    [computePartial],
  );

  const load = useCallback(
    async (forceSuggest = true) => {
      try {
        const o = await api.recitationsOverview(studentId);
        loadedOnceRef.current = true;
        setRecords(o.records);
        setLastPage(o.lastPage);
        setLoading(false);
        setError(null);
        if (forceSuggest) {
          applySuggestion(o.records, o.lastPage, false, RecKind.newMemorization, RecMode.pages);
        }
        if (o.circleId != null && !matesLoadedRef.current) {
          matesLoadedRef.current = true;
          try {
            const m = await api.circleMates(o.circleId, studentId);
            setMates(m);
          } catch {
            matesLoadedRef.current = false;
          }
        }
      } catch (e) {
        setError(errText(e));
        setLoading(false);
      }
    },
    [api, studentId, applySuggestion],
  );

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const handleSetFromPage = (page: number) => {
    const p = Math.max(1, Math.min(kLastPage, page));
    setFromPage(p);
    if (toPage < p) setToPage(p);
    if (toPage !== p) setFraction(null);
    if (mode === RecMode.surah) {
      setSurahOrdinal(surahPageOrdinal(surah ?? 67, p));
    }
  };

  const handleSetSurah = (s: number) => {
    const [first, last] = surahPages(s);
    const fp = Math.max(first, Math.min(last, fromPage));
    const tp = Math.max(fp, Math.min(last, toPage));
    setSurah(s);
    setFromPage(fp);
    setToPage(tp);
    setSurahOrdinal(surahPageOrdinal(s, fp));
  };

  const handleSetSurahOrdinal = (ord: number) => {
    if (surah == null) return;
    const page = surahFirstPage(surah) + ord - 1;
    setSurahOrdinal(ord);
    setFromPage(page);
    if (toPage < page) setToPage(page);
  };

  const pageLabel = (pg: number) => {
    const [s] = pageStart(pg);
    return `صفحة ${pg} — ${surahName(s)}`;
  };

  const rangePreview = (): string => {
    if (mode === RecMode.surah && surah != null) {
      const ordTxt = surahOrdinal != null ? ordinalAr(surahOrdinal) : '';
      const ord2 = surahPageOrdinal(surah, toPage);
      if (fromPage === toPage) return `سورة ${surahName(surah)} — ${ordTxt}`;
      return `سورة ${surahName(surah)} — ${ordTxt}${ord2 != null ? ` و${ordinalAr(ord2)}` : ''}`;
    }
    const [fs, fa] = pageStart(fromPage);
    const [ts, ta] = pageEnd(toPage);
    const frac = fraction != null && fromPage === toPage ? ` — ${FRACTION_LABELS[fraction] ?? ''}` : '';
    return `${formatRange(fs, fa, ts, ta)}${frac}`;
  };

  const resetForm = (recs = records, lp = lastPage) => {
    setEditing(null);
    setGrade(null);
    setNotes('');
    setSurahOrdinal(null);
    setMode(RecMode.pages);
    setKind(RecKind.newMemorization);
    setFraction(null);
    setPartnerId(null);
    setPartnerTouched(false);
    setNaqarat(0);
    setRaddat(0);
    setToPage(fromPage);
    applySuggestion(recs, lp, false, RecKind.newMemorization, RecMode.pages);
  };

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const safePartnerId = kind === RecKind.review ? partnerId : null;
      if (!editing) {
        await api.addRecitation({
          studentId,
          date: today,
          kind,
          mode,
          fromPage,
          toPage,
          surah: mode === RecMode.surah ? surah : null,
          grade,
          notes,
          fraction,
          partnerId: safePartnerId,
          naqarat,
          raddat,
        });
      } else {
        await api.updateRecitation({
          id: editing.id,
          date: editing.date,
          kind,
          mode,
          fromPage,
          toPage,
          surah: mode === RecMode.surah ? surah : null,
          grade,
          notes,
          fraction,
          partnerId: safePartnerId,
          partnerTouched: partnerTouched || (editing.partnerRole === 'reciter' && kind !== RecKind.review),
          naqarat,
          raddat,
        });
      }
      dirtyRef.current = true;
      setEditing(null);
      setGrade(null);
      setNotes('');
      setSurahOrdinal(null);
      setMode(RecMode.pages);
      setKind(RecKind.newMemorization);
      setFraction(null);
      setPartnerId(null);
      setPartnerTouched(false);
      setNaqarat(0);
      setRaddat(0);
      await load(true);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'تعذّر الحفظ، حاول مجدداً.');
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = (rec: RecitationEntry) => {
    const fp = rec.fromPage ?? 1;
    setEditing(rec);
    setKind(rec.kind);
    setMode(rec.mode);
    setFromPage(fp);
    setToPage(rec.toPage ?? fp);
    setSurah(rec.surah);
    setSurahOrdinal(rec.surah != null ? surahPageOrdinal(rec.surah, fp) : null);
    setGrade(rec.grade);
    setNotes(rec.notes);
    setFraction(rec.fraction);
    setPartnerId(rec.partnerRole === 'reciter' && rec.kind === RecKind.review ? rec.partnerId : null);
    setPartnerTouched(false);
    setNaqarat(rec.naqarat ?? 0);
    setRaddat(rec.raddat ?? 0);
    bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (rec: RecitationEntry) => {
    const ok = await confirm({
      title: 'حذف التسميع',
      message: `حذف «${rec.rangeDisplay}» بتاريخ ${rec.date}؟`,
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteRecitation(rec.id);
      dirtyRef.current = true;
      if (editing?.id === rec.id) resetForm();
      await load(false);
    } catch (e) {
      setError(errText(e));
    }
  };

  const chipCls = (selected: boolean, small = false) =>
    `rounded-[9px] border text-center transition-colors cursor-pointer whitespace-nowrap ${
      small ? 'py-1.5 px-2.5 text-[11.5px]' : 'py-2 px-2.5 text-[12.5px] min-h-[38px]'
    } ${
      selected
        ? 'bg-primary border-primary text-white font-bold'
        : 'bg-bg-alt border-accent-light text-ink font-medium hover:border-primary/50'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-[2px]"
      onClick={handleClose}
    >
      <div
        className="w-full md:max-w-2xl max-h-[92vh] flex flex-col rounded-t-[20px] md:rounded-2xl bg-bg overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {/* Drag handle (mobile) */}
        <div className="pt-2 md:hidden flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-accent-light" />
        </div>

        {/* Header */}
        <div className="px-4 py-2.5 border-b border-accent-light flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-bold text-ink truncate flex items-center gap-1.5">
              <Mic className="w-4 h-4 text-primary shrink-0" />
              <span className="truncate">التسميع — {studentName}</span>
            </h2>
            {lastPage != null && lastPage !== 0 && (
              <p className="text-[11px] text-muted tabular-nums">وصل للصفحة {lastPage}</p>
            )}
          </div>
          {editing && (
            <button
              type="button"
              onClick={() => resetForm()}
              className="text-xs font-medium text-primary-dark hover:underline px-2 py-1 cursor-pointer shrink-0"
            >
              إلغاء التعديل
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-muted hover:bg-bg-alt hover:text-ink transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div ref={bodyRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {loading ? (
            <LoadingView />
          ) : error && !loadedOnceRef.current ? (
            <ErrorRetry message={error} onRetry={() => { setLoading(true); setError(null); load(true); }} />
          ) : (
            <>
              {/* Form card */}
              <div className="rounded-[14px] bg-white border border-accent-light p-3.5 space-y-3">
                {/* Kind */}
                <div>
                  <label className="block text-xs font-bold text-primary-dark mb-1.5">النوع</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {REC_KIND_ORDER.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          setKind(k);
                          if (k !== RecKind.review && partnerId != null) {
                            setPartnerId(null);
                            setPartnerTouched(true);
                          }
                        }}
                        className={chipCls(kind === k)}
                      >
                        {REC_KIND_LABEL[k]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mode */}
                <div>
                  <label className="block text-xs font-bold text-primary-dark mb-1.5">الطريقة</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => setMode(RecMode.pages)} className={chipCls(mode === RecMode.pages)}>
                      بالصفحات
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode(RecMode.surah);
                        setFraction(null);
                        const s = surah ?? 67;
                        setSurah(s);
                        handleSetSurah(s);
                      }}
                      className={chipCls(mode === RecMode.surah)}
                    >
                      بأسماء السور (الملك ← الناس)
                    </button>
                  </div>
                </div>

                {/* Surah mode */}
                {mode === RecMode.surah && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-primary-dark mb-1.5">السورة</label>
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                        {Array.from({ length: 114 - kSurahModeFirst + 1 }, (_, i) => kSurahModeFirst + i).map((s) => (
                          <button key={s} type="button" onClick={() => handleSetSurah(s)} className={`${chipCls(surah === s, true)} shrink-0`}>
                            {surahName(s)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-primary-dark mb-1.5">صفحات السورة</label>
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                        {Array.from({ length: surahPagesCount(surah ?? 67) }, (_, i) => i + 1).map((o) => (
                          <button key={o} type="button" onClick={() => handleSetSurahOrdinal(o)} className={`${chipCls(surahOrdinal === o, true)} shrink-0`}>
                            {ordinalAr(o)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Pages mode */}
                {mode === RecMode.pages && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-xs font-bold text-primary-dark mb-1.5">من صفحة</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSetFromPage(fromPage - 1)}
                          aria-label="إنقاص صفحة البداية"
                          className="w-11 h-11 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Minus className="w-5 h-5" />
                        </button>
                        <div className="flex-1 rounded-[10px] bg-bg-alt py-2 text-center">
                          <div dir="ltr" className="text-[19px] font-bold text-primary-deep tabular-nums leading-tight">
                            {fromPage}
                          </div>
                          <div className="text-[10.5px] text-muted">{pageLabel(fromPage)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSetFromPage(fromPage + 1)}
                          aria-label="زيادة صفحة البداية"
                          className="w-11 h-11 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-primary-dark mb-1.5">إلى صفحة</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(fromPage, Math.min(kLastPage, toPage - 1));
                            setToPage(next);
                            if (next !== fromPage) setFraction(null);
                          }}
                          aria-label="إنقاص صفحة النهاية"
                          className="w-11 h-11 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Minus className="w-5 h-5" />
                        </button>
                        <div className="flex-1 rounded-[10px] bg-bg-alt py-2 text-center">
                          <div dir="ltr" className="text-[19px] font-bold text-primary-deep tabular-nums leading-tight">
                            {toPage}
                          </div>
                          <div className="text-[10.5px] text-muted">{pageLabel(toPage)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(fromPage, Math.min(kLastPage, toPage + 1));
                            setToPage(next);
                            if (next !== fromPage) setFraction(null);
                          }}
                          aria-label="زيادة صفحة النهاية"
                          className="w-11 h-11 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </div>
                    </div>

                    {fromPage === toPage && (
                      <div>
                        <label className="block text-xs font-bold text-primary-dark mb-1.5">جزء الصفحة</label>
                        <div className="grid grid-cols-4 gap-1.5">
                          <button type="button" onClick={() => setFraction(null)} className={chipCls(fraction == null, true)}>
                            كاملة
                          </button>
                          {[1, 2, 3].map((f) => (
                            <button key={f} type="button" onClick={() => setFraction(f)} className={chipCls(fraction === f, true)}>
                              {FRACTION_SHORT[f]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Range preview */}
                <div className="rounded-[10px] bg-accent-light/35 px-3 py-2.5 text-center text-sm font-bold text-primary-deep">
                  {rangePreview()}
                </div>

                {/* Grade */}
                <div>
                  <label className="block text-xs font-bold text-primary-dark mb-1.5">التقدير</label>
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {REC_GRADE_ORDER.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGrade(grade === g ? null : g)}
                        className={`${chipCls(grade === g, true)} shrink-0`}
                      >
                        {REC_GRADE_LABEL[g]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Naqarat & Raddat counters */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="rec-naqarat" className="block text-xs font-bold text-primary-dark mb-1.5">
                      النقرات
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNaqarat((v) => Math.max(0, v - 1))}
                        aria-label="إنقاص النقرات"
                        className="w-10 h-10 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        id="rec-naqarat"
                        type="number"
                        min={0}
                        max={999}
                        dir="ltr"
                        value={naqarat}
                        onChange={(e) => {
                          const n = Number.parseInt(e.target.value, 10);
                          setNaqarat(Number.isNaN(n) ? 0 : Math.max(0, Math.min(999, n)));
                        }}
                        className={`${inputClass} text-center font-bold tabular-nums h-10 py-1`}
                      />
                      <button
                        type="button"
                        onClick={() => setNaqarat((v) => Math.min(999, v + 1))}
                        aria-label="زيادة النقرات"
                        className="w-10 h-10 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rec-raddat" className="block text-xs font-bold text-primary-dark mb-1.5">
                      الردّات
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRaddat((v) => Math.max(0, v - 1))}
                        aria-label="إنقاص الردات"
                        className="w-10 h-10 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        id="rec-raddat"
                        type="number"
                        min={0}
                        max={999}
                        dir="ltr"
                        value={raddat}
                        onChange={(e) => {
                          const n = Number.parseInt(e.target.value, 10);
                          setRaddat(Number.isNaN(n) ? 0 : Math.max(0, Math.min(999, n)));
                        }}
                        className={`${inputClass} text-center font-bold tabular-nums h-10 py-1`}
                      />
                      <button
                        type="button"
                        onClick={() => setRaddat((v) => Math.min(999, v + 1))}
                        aria-label="زيادة الردات"
                        className="w-10 h-10 rounded-[10px] bg-accent-light hover:bg-primary/25 text-primary-deep flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Partner (review mode only) */}
                {kind === RecKind.review && (!editing || editing.partnerRole !== 'listener') && (
                  <div>
                    <label className="block text-xs font-bold text-primary-dark mb-1.5">يسرد مع (اختياري — للمراجعة فقط)</label>
                    <select
                      value={partnerId ?? ''}
                      onChange={(e) => {
                        setPartnerId(e.target.value ? Number(e.target.value) : null);
                        setPartnerTouched(true);
                      }}
                      className={inputClass}
                    >
                      <option value="">بدون زميل</option>
                      {mates.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                      {partnerId != null && !mates.some((m) => m.id === partnerId) && (
                        <option value={partnerId}>{editing?.partnerName || 'الزميل الحالي'}</option>
                      )}
                    </select>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="block text-xs font-bold text-primary-dark mb-1.5">ملاحظات</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ملاحظة مختصرة (اختياري)"
                    className={inputClass}
                  />
                </div>

                {error && (
                  <div className="rounded-[10px] bg-error-bg border border-error/40 px-3 py-2 text-[12.5px] text-error">
                    {error}
                  </div>
                )}

                <button type="button" disabled={busy} onClick={handleSave} className={primaryBtnClass}>
                  {busy ? <Spinner className="w-5 h-5 border-white/40 border-t-white" /> : editing ? 'حفظ التعديل' : 'حفظ التسميع'}
                </button>
              </div>

              {/* History card */}
              <div className="rounded-[14px] bg-white border border-accent-light p-3.5">
                <h3 className="text-xs font-bold text-primary-dark mb-2.5">سجل التسميع ({records.length})</h3>
                {records.length === 0 ? (
                  <p className="text-[13px] text-muted py-3">لا سجلات بعد.</p>
                ) : (
                  <div className="space-y-2">
                    {records.map((r) => (
                      <div key={r.id} className="rounded-[10px] bg-bg-alt/60 p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-[13.5px] text-ink">{r.rangeDisplay}</span>
                          {r.grade && (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-success-bg text-success shrink-0">
                              {REC_GRADE_LABEL[r.grade]}
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-muted mt-1 leading-relaxed">
                          {[
                            REC_KIND_LABEL[r.kind],
                            r.date,
                            r.partnerName ? (r.partnerRole === 'listener' ? `سُرد له: ${r.partnerName}` : `سرد مع ${r.partnerName}`) : '',
                            (r.naqarat ?? 0) > 0 ? `نقرات: ${r.naqarat}` : '',
                            (r.raddat ?? 0) > 0 ? `ردّات: ${r.raddat}` : '',
                            r.notes,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                        <div className="flex items-center justify-end gap-2 mt-1.5">
                          <button
                            type="button"
                            onClick={() => handleEdit(r)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-primary-dark hover:bg-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium text-error hover:bg-error-bg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
