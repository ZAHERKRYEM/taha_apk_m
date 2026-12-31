import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cake,
  Calendar,
  FileText,
  GraduationCap,
  MessageCircle,
  Mic,
  MoreVertical,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { CircleSummary, SabrItem, StudentItem, StudentProfile } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText, isoDate, prettyIso, today } from '../core/util';
import { ATT_STATUS_LABEL, AttStatus, REC_KIND_LABEL, STATUS_COLORS } from '../models';
import { useFeedback } from '../components/Feedback';
import { RecitationSheet } from '../components/RecitationSheet';
import { DailyReportModal } from '../components/DailyReportModal';
import {
  AppCard,
  CountChip,
  ErrorRetry,
  LoadingView,
  Modal,
  PageHeader,
  SectionTitle,
  inputClass,
  primaryBtnClass,
} from '../components/ui';

interface StudentProfileScreenProps {
  studentId: number;
  studentName: string;
  onBack: (changed: boolean) => void;
  onEdit: (student: StudentItem, circles: CircleSummary[]) => void;
  reloadKey: number;
}

export const StudentProfileScreen: React.FC<StudentProfileScreenProps> = ({
  studentId,
  studentName,
  onBack,
  onEdit,
  reloadKey,
}) => {
  const { api, can } = useAuth();
  const { toast, confirm } = useFeedback();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [reciting, setReciting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [moveCircles, setMoveCircles] = useState<CircleSummary[] | null>(null);
  const [sabrModal, setSabrModal] = useState<{ item?: SabrItem; date: string; notes: string } | null>(null);
  const [fullSabr, setFullSabr] = useState<{ items: SabrItem[]; count: number } | null>(null);
  const [fullSabrLoading, setFullSabrLoading] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const hasProfileRef = useRef(false);

  const load = useCallback(async () => {
    if (!api) return;
    if (!hasProfileRef.current) setLoading(true);
    setError(null);
    try {
      const p = await api.studentProfile(studentId);
      hasProfileRef.current = true;
      setProfile(p);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, studentId]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const handleEdit = async () => {
    if (!api || !profile) return;
    try {
      const circles = await api.circles();
      onEdit(profile.student, circles);
    } catch (e) {
      toast(errText(e));
    }
  };

  const openMove = async () => {
    setMenuOpen(false);
    if (!api) return;
    try {
      const circles = await api.circles();
      setMoveCircles(circles);
    } catch (e) {
      toast(errText(e));
    }
  };

  const doMove = async (circleId: number) => {
    if (!api) return;
    setMoveCircles(null);
    try {
      await api.post('students/move/', { student_id: studentId, circle_id: circleId });
      setChanged(true);
      toast('تم النقل.');
      load();
    } catch (e) {
      toast(errText(e));
    }
  };

  const doWithdraw = async () => {
    setMenuOpen(false);
    if (!api) return;
    const ok = await confirm({
      title: 'فصل الطالب',
      message: `سيُفصل «${studentName}» وتبقى سجلاته محفوظة، ويمكن إعادته لاحقاً.`,
      action: 'فصل',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`students/${studentId}/withdraw/`);
      onBack(true);
    } catch (e) {
      toast(errText(e));
    }
  };

  const openFullSabr = async () => {
    if (!api) return;
    setFullSabrLoading(true);
    setFullSabr({ items: [], count: 0 });
    try {
      const res = await api.studentSabr(studentId);
      setFullSabr({ items: res.items, count: res.count });
    } catch (e) {
      setFullSabr(null);
      toast(errText(e));
    } finally {
      setFullSabrLoading(false);
    }
  };

  const saveSabr = async () => {
    if (!api || !sabrModal) return;
    try {
      const body = { date: sabrModal.date, notes: sabrModal.notes.trim() };
      if (sabrModal.item) {
        await api.post(`sabr/${sabrModal.item.id}/update/`, body);
      } else {
        await api.post(`students/${studentId}/sabr/add/`, body);
      }
      setSabrModal(null);
      load();
      if (fullSabr) {
        const res = await api.studentSabr(studentId).catch(() => null);
        if (res) setFullSabr({ items: res.items, count: res.count });
      }
    } catch (e) {
      toast(errText(e));
    }
  };

  const deleteSabr = async (item: SabrItem) => {
    if (!api) return;
    const ok = await confirm({
      title: 'حذف السبر',
      message: `سيُحذف سبر ${prettyIso(item.date)} نهائياً.`,
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`sabr/${item.id}/delete/`);
      load();
      if (fullSabr) {
        setFullSabr((prev) =>
          prev ? { items: prev.items.filter((x) => x.id !== item.id), count: Math.max(0, prev.count - 1) } : prev,
        );
      }
    } catch (e) {
      toast(errText(e));
    }
  };

  const waNumber = (raw: string) => raw.replace(/[^0-9]/g, '');
  const telNumber = (raw: string) => raw.replace(/[^\d+]/g, '');

  const kvRow = (icon: React.ReactNode, label: string, value: string) => (
    <div className="flex items-start gap-2 py-1 text-[13.5px]">
      <span className="text-primary-dark mt-0.5 shrink-0">{icon}</span>
      <span className="text-muted shrink-0">{label}:</span>
      <span className="font-semibold text-ink">{value}</span>
    </div>
  );

  return (
    <div className="min-h-full">
      <PageHeader
        title={profile?.student.name || studentName}
        onBack={() => onBack(changed)}
        actions={
          profile && (
            <div ref={menuRef} className="flex items-center gap-1 relative">
              {can('students.edit') && (
                <button
                  type="button"
                  onClick={handleEdit}
                  title="تعديل"
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
                >
                  <Pencil className="w-4.5 h-4.5" />
                </button>
              )}
              {can('students.manage') && (
                <>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    aria-label="المزيد"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  {menuOpen && (
                    <div className="absolute left-0 top-11 z-40 w-44 rounded-xl bg-white border border-accent-light shadow-lg py-1">
                      <button
                        type="button"
                        onClick={openMove}
                        className="w-full px-4 py-2.5 text-right text-sm text-ink hover:bg-bg-alt cursor-pointer"
                      >
                        نقل إلى حلقة
                      </button>
                      <button
                        type="button"
                        onClick={doWithdraw}
                        className="w-full px-4 py-2.5 text-right text-sm text-error hover:bg-error-bg cursor-pointer"
                      >
                        فصل الطالب
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )
        }
      />

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12 space-y-2">
        {loading && !profile ? (
          <LoadingView />
        ) : error && !profile ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : profile ? (
          <>
            <AppCard>
              {kvRow(<Users className="w-4.5 h-4.5" />, 'الحلقة', profile.student.circleName || 'بلا حلقة')}
              {profile.student.age != null && kvRow(<Cake className="w-4.5 h-4.5" />, 'العمر', `${profile.student.age} سنة`)}
              {profile.student.notes && kvRow(<FileText className="w-4.5 h-4.5" />, 'ملاحظات', profile.student.notes)}
              {profile.courses.length > 0 && kvRow(<GraduationCap className="w-4.5 h-4.5" />, 'الدورات', profile.courses.join('، '))}
            </AppCard>

            <div className="pt-1 flex gap-2">
              {can('recitation.write') && (
                <button type="button" onClick={() => setReciting(true)} className={`${primaryBtnClass} flex-1`}>
                  <Mic className="w-5 h-5" />
                  <span>تسميع</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="min-h-[48px] px-4 rounded-xl border border-primary text-primary-deep bg-white hover:bg-bg-alt text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                <FileText className="w-4.5 h-4.5" />
                <span>التقرير اليومي</span>
              </button>
            </div>

            {can('students.contacts') && profile.student.phones.length > 0 && (
              <>
                <SectionTitle text="أرقام التواصل" />
                <div className="space-y-2">
                  {profile.student.phones.map((ph) => (
                    <AppCard key={`${ph.key}-${ph.number}`} className="py-2 px-3.5">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          {ph.label && <div className="text-xs text-muted">{ph.label}</div>}
                          <div dir="ltr" className="text-sm font-bold text-ink text-right tabular-nums">
                            {ph.display}
                          </div>
                        </div>
                        <a
                          href={`tel:${telNumber(ph.number)}`}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                          title="اتصال"
                        >
                          <Phone className="w-5 h-5" />
                        </a>
                        <a
                          href={`https://wa.me/${waNumber(ph.number)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-success hover:bg-success-bg transition-colors"
                          title="واتساب"
                        >
                          <MessageCircle className="w-5 h-5" />
                        </a>
                      </div>
                    </AppCard>
                  ))}
                </div>
              </>
            )}

            <SectionTitle text="الحضور" />
            <AppCard className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <CountChip label="حاضر" value={profile.present} color={STATUS_COLORS[AttStatus.present].main} bg={STATUS_COLORS[AttStatus.present].bg} />
                <CountChip label="متأخر" value={profile.late} color={STATUS_COLORS[AttStatus.late].main} bg={STATUS_COLORS[AttStatus.late].bg} />
                <CountChip label="إذن" value={profile.excused} color={STATUS_COLORS[AttStatus.excused].main} bg={STATUS_COLORS[AttStatus.excused].bg} />
                <CountChip label="غائب" value={profile.absent} color={STATUS_COLORS[AttStatus.absent].main} bg={STATUS_COLORS[AttStatus.absent].bg} />
              </div>
              <p className="text-[13px] text-muted tabular-nums">
                آخر 30 يوماً: {profile.rate30 == null ? '—' : `${profile.rate30}٪`} &nbsp;•&nbsp; آخر 90 يوماً:{' '}
                {profile.rate90 == null ? '—' : `${profile.rate90}٪`}
              </p>
              {profile.recentAttendance.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {profile.recentAttendance.slice(0, 30).map((a, idx) => (
                    <span
                      key={`${a.date}-${idx}`}
                      title={`${prettyIso(a.date)} — ${a.status ? ATT_STATUS_LABEL[a.status] : ''}`}
                      className="w-3.5 h-3.5 rounded-full"
                      style={{
                        backgroundColor: a.status ? `color-mix(in srgb, ${STATUS_COLORS[a.status].main} 88%, transparent)` : 'var(--color-bg-alt)',
                      }}
                    />
                  ))}
                </div>
              )}
            </AppCard>

            <SectionTitle text="التسميع" />
            <AppCard className="space-y-1">
              <p className="text-[13.5px] text-ink tabular-nums">
                {profile.recitationCount} تسميعة • {profile.recitationCount30} في آخر 30 يوماً • {profile.recitationPages} صفحة
              </p>
              {profile.lastPage != null && (
                <p className="text-[13px] text-muted tabular-nums">آخر صفحة: {profile.lastPage}</p>
              )}
              {profile.daysSinceLastRecitation != null && (
                <p className="text-[13px] text-muted tabular-nums">منذ {profile.daysSinceLastRecitation} يوم آخر تسميع</p>
              )}
              {profile.recentRecitations.slice(0, 5).map((r) => (
                <div key={r.id} className="pt-2.5 mt-2 border-t border-accent-light/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-ink truncate">{r.rangeDisplay || '—'}</div>
                    {((r.naqarat ?? 0) > 0 || (r.raddat ?? 0) > 0) && (
                      <div className="text-[11px] text-muted tabular-nums mt-0.5">
                        {(r.naqarat ?? 0) > 0 ? `نقرات: ${r.naqarat}` : ''}
                        {(r.naqarat ?? 0) > 0 && (r.raddat ?? 0) > 0 ? ' • ' : ''}
                        {(r.raddat ?? 0) > 0 ? `ردّات: ${r.raddat}` : ''}
                      </div>
                    )}
                  </div>
                  <span className="text-[11.5px] text-muted shrink-0">
                    {REC_KIND_LABEL[r.kind]} • {prettyIso(r.date)}
                  </span>
                </div>
              ))}
            </AppCard>

            {can('sabr.read') && profile.hasSabr && (
              <>
                <SectionTitle
                  text={`السبر (${profile.sabrCount})`}
                  trailing={
                    <div className="flex items-center gap-1">
                      {profile.sabrCount > profile.recentSabr.length && (
                        <button
                          type="button"
                          onClick={openFullSabr}
                          className="text-xs font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          عرض الكل
                        </button>
                      )}
                      {can('sabr.add') && (
                        <button
                          type="button"
                          onClick={() => setSabrModal({ date: isoDate(today()), notes: '' })}
                          className="inline-flex items-center gap-1 text-sm font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1 rounded-lg cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>إضافة</span>
                        </button>
                      )}
                    </div>
                  }
                />
                {profile.recentSabr.length === 0 ? (
                  <AppCard>
                    <p className="text-sm text-muted">لا يوجد سبر مسجّل.</p>
                  </AppCard>
                ) : (
                  <div className="space-y-2">
                    {profile.recentSabr.map((it) => (
                      <AppCard key={it.id}>
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="text-[13px] font-bold text-ink">
                              {prettyIso(it.date)}
                              {it.daysAgo != null ? `  (منذ ${it.daysAgo} يوم)` : ''}
                            </div>
                            {it.notes && <p className="text-[13px] text-ink/90 mt-1 whitespace-pre-wrap">{it.notes}</p>}
                          </div>
                          {can('sabr.update') && (
                            <button
                              type="button"
                              onClick={() => setSabrModal({ item: it, date: it.date, notes: it.notes })}
                              className="p-2 rounded-lg text-primary-dark hover:bg-bg-alt cursor-pointer"
                              title="تعديل"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {can('sabr.delete') && (
                            <button
                              type="button"
                              onClick={() => deleteSabr(it)}
                              className="p-2 rounded-lg text-error hover:bg-error-bg cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </AppCard>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        ) : null}
      </div>

      {reciting && api && (
        <RecitationSheet
          api={api}
          studentId={studentId}
          studentName={studentName}
          today={isoDate(today())}
          onClose={(didChange) => {
            setReciting(false);
            if (didChange) {
              setChanged(true);
              load();
            }
          }}
        />
      )}

      {reportOpen && api && (
        <DailyReportModal
          api={api}
          studentId={studentId}
          studentName={profile?.student.name || studentName}
          studentPhones={profile?.student.phones}
          onClose={() => setReportOpen(false)}
        />
      )}

      {moveCircles && (
        <Modal title="نقل إلى حلقة" onClose={() => setMoveCircles(null)}>
          <div className="divide-y divide-accent-light/60">
            {moveCircles.map((c) => {
              const disabled = c.id === profile?.student.circleId;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => doMove(c.id)}
                  className="w-full py-3 px-2 text-right text-sm font-medium text-ink hover:bg-bg-alt rounded-lg disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {fullSabr && (
        <Modal
          title={`سجل السبر الكامل (${fullSabr.count})`}
          wide
          onClose={() => {
            if (!sabrModal) setFullSabr(null);
          }}
          footer={
            <button
              type="button"
              onClick={() => setFullSabr(null)}
              className="px-4 py-2 rounded-lg text-sm font-bold bg-primary text-white hover:bg-primary-dark cursor-pointer"
            >
              إغلاق
            </button>
          }
        >
          {fullSabrLoading ? (
            <LoadingView />
          ) : fullSabr.items.length === 0 ? (
            <p className="text-sm text-muted py-4 text-center">لا يوجد سبر مسجّل.</p>
          ) : (
            <div className="divide-y divide-accent-light/60">
              {fullSabr.items.map((it) => (
                <div key={it.id} className="py-2.5 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-bold text-ink">
                      {prettyIso(it.date)}
                      {it.daysAgo != null ? `  (منذ ${it.daysAgo} يوم)` : ''}
                    </div>
                    {it.notes && <p className="text-[13px] text-ink/90 mt-1 whitespace-pre-wrap">{it.notes}</p>}
                  </div>
                  {can('sabr.update') && (
                    <button
                      type="button"
                      onClick={() => setSabrModal({ item: it, date: it.date, notes: it.notes })}
                      className="p-2 rounded-lg text-primary-dark hover:bg-bg-alt cursor-pointer"
                      title="تعديل"
                      aria-label="تعديل السبر"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                  {can('sabr.delete') && (
                    <button
                      type="button"
                      onClick={() => deleteSabr(it)}
                      className="p-2 rounded-lg text-error hover:bg-error-bg cursor-pointer"
                      title="حذف"
                      aria-label="حذف السبر"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {sabrModal && (
        <Modal
          title={sabrModal.item ? 'تعديل السبر' : 'إضافة سبر'}
          onClose={() => setSabrModal(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setSabrModal(null)}
                className="px-4 py-2 rounded-lg text-sm text-muted hover:bg-bg-alt cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={saveSabr}
                className="px-4 py-2 rounded-lg text-sm font-bold bg-primary text-white hover:bg-primary-dark cursor-pointer"
              >
                حفظ
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-muted mb-1">
                <Calendar className="w-4 h-4" />
                <span>التاريخ</span>
              </label>
              <input
                type="date"
                max={isoDate(today())}
                value={sabrModal.date}
                onChange={(e) => setSabrModal((prev) => (prev ? { ...prev, date: e.target.value } : prev))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1">تفاصيل السبر والملاحظات</label>
              <textarea
                rows={4}
                value={sabrModal.notes}
                onChange={(e) => setSabrModal((prev) => (prev ? { ...prev, notes: e.target.value } : prev))}
                className={inputClass}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
