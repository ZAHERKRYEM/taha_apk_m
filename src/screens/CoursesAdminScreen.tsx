import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type { TeacherRef } from '../core/api';
import { canExportFiles } from '../core/appModels';
import { useAuth } from '../core/auth';
import {
  addDays,
  errText,
  isoDate,
  openDatePicker,
  parseIsoDate,
  prettyDate,
  sameDay,
  today,
} from '../core/util';
import { ATT_STATUS_LABEL, ATT_STATUS_ORDER, AttStatus, STATUS_COLORS, statusFromValue } from '../models';
import { useFeedback } from '../components/Feedback';
import { StatusPills } from '../components/StatusPills';
import {
  AppCard,
  CountChip,
  EmptyState,
  ErrorRetry,
  LoadingView,
  PageHeader,
  SectionTitle,
  Spinner,
  inputClass,
  primaryBtnClass,
} from '../components/ui';

type JsonMap = Record<string, unknown>;

interface CourseRow {
  id: number;
  name: string;
  description: string;
  students: number;
  teachers: { id: number; name: string }[];
  todayRate: number | null;
  recorded: number | null;
}

interface CoursePersonRow {
  id: number;
  name: string;
  status: AttStatus | null;
  circleName?: string;
}

interface CourseDetailData {
  id: number;
  name: string;
  description: string;
  date: string;
  teachers: CoursePersonRow[];
  students: CoursePersonRow[];
}

function parseCourseRow(c: JsonMap): CourseRow {
  const ts = Array.isArray(c.teachers) ? (c.teachers as JsonMap[]) : [];
  const rate =
    typeof c.today_rate === 'number'
      ? c.today_rate
      : typeof c.attendance_rate === 'number'
        ? c.attendance_rate
        : typeof c.rate === 'number'
          ? c.rate
          : null;
  const recorded =
    typeof c.recorded_today === 'number'
      ? c.recorded_today
      : typeof c.today_recorded === 'number'
        ? c.today_recorded
        : typeof c.recorded === 'number'
          ? c.recorded
          : null;
  return {
    id: Number(c.id ?? 0),
    name: String(c.name ?? ''),
    description: String(c.description ?? ''),
    students: Number(c.student_count ?? (Array.isArray(c.students) ? c.students.length : 0)),
    teachers: ts.map((t) => ({ id: Number(t.id ?? 0), name: String(t.name ?? '') })),
    todayRate: rate,
    recorded,
  };
}

function parsePersonList(raw: unknown): CoursePersonRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is JsonMap => x !== null && typeof x === 'object')
    .map((p) => {
      const circle = p.circle as JsonMap | null | undefined;
      return {
        id: Number(p.id ?? p.student_id ?? p.teacher_id ?? 0),
        name: String(p.name ?? ''),
        status: statusFromValue(typeof p.status === 'string' ? p.status : null),
        circleName: circle ? String(circle.name ?? '') : typeof p.circle_name === 'string' ? p.circle_name : '',
      };
    });
}

export const CoursesAdminScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api, can } = useAuth();
  const { toast, confirm } = useFeedback();
  const canManage = can('courses.manage');

  const [rows, setRows] = useState<CourseRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<
    | { kind: 'list' }
    | { kind: 'create' }
    | { kind: 'edit'; course: CourseRow; initialStudents: Record<number, string> }
    | { kind: 'detail'; course: CourseRow }
  >({ kind: 'list' });
  const [loadingEdit, setLoadingEdit] = useState(false);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const list = await api.courses();
      setRows(list.map(parseCourseRow));
    } catch (e) {
      setError(errText(e));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = async (course: CourseRow) => {
    if (!api) return;
    setLoadingEdit(true);
    try {
      const d = await api.courseDetail(course.id);
      const stMap: Record<number, string> = {};
      for (const s of parsePersonList(d.students)) {
        if (s.id) stMap[s.id] = s.name;
      }
      setMode({ kind: 'edit', course, initialStudents: stMap });
    } catch (e) {
      toast(errText(e));
    } finally {
      setLoadingEdit(false);
    }
  };

  const handleDelete = async (course: CourseRow) => {
    if (!api) return;
    const ok = await confirm({
      title: 'حذف الدورة',
      message: `حذف دورة «${course.name}» مع جميع سجلات حضورها؟ لا يمكن التراجع عن ذلك.`,
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteCourse(course.id);
      toast('حُذفت الدورة');
      setMode({ kind: 'list' });
      load();
    } catch (e) {
      toast(errText(e));
    }
  };

  if (mode.kind === 'create') {
    return (
      <CourseFormView
        onClose={(saved) => {
          setMode({ kind: 'list' });
          if (saved) {
            toast('أُضيفت الدورة');
            load();
          }
        }}
      />
    );
  }

  if (mode.kind === 'edit') {
    return (
      <CourseFormView
        editing={mode.course}
        initialStudents={mode.initialStudents}
        onClose={(saved) => {
          setMode({ kind: 'list' });
          if (saved) {
            toast('حُفظت تعديلات الدورة');
            load();
          }
        }}
      />
    );
  }

  if (mode.kind === 'detail') {
    return (
      <CourseDetailView
        course={mode.course}
        onBack={() => {
          setMode({ kind: 'list' });
          load();
        }}
        onEdit={canManage ? () => startEdit(mode.course) : undefined}
        onDelete={canManage ? () => handleDelete(mode.course) : undefined}
      />
    );
  }

  return (
    <div className="min-h-full">
      <PageHeader
        title={canManage ? 'إدارة الدورات' : 'الدورات'}
        onBack={onBack}
        actions={
          canManage ? (
            <button
              type="button"
              onClick={() => setMode({ kind: 'create' })}
              className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>دورة جديدة</span>
            </button>
          ) : undefined
        }
      />

      {loadingEdit && (
        <div className="h-[3px] bg-primary/20 overflow-hidden">
          <div className="h-full w-1/3 bg-primary animate-pulse" />
        </div>
      )}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-14">
        {error && !rows ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : !rows ? (
          <LoadingView />
        ) : rows.length === 0 ? (
          <EmptyState message="لا توجد دورات بعد." />
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <AppCard
                key={r.id || r.name}
                onClick={() => setMode({ kind: 'detail', course: r })}
                className="py-3 px-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold text-primary-deep truncate">{r.name}</div>
                    <div className="text-[12.5px] text-muted mt-0.5 tabular-nums truncate">
                      {[
                        `${r.students} طالب`,
                        r.teachers.length > 0 ? r.teachers.map((t) => t.name).join('، ') : '',
                        r.todayRate != null ? `حضور اليوم ${r.todayRate}٪` : '',
                        r.recorded != null ? `مسجّل ${r.recorded}` : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  </div>
                  <ChevronLeft className="w-5 h-5 text-muted shrink-0" />
                </div>
              </AppCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const CourseDetailView: React.FC<{
  course: CourseRow;
  onBack: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}> = ({ course, onBack, onEdit, onDelete }) => {
  const { api, user, can } = useAuth();
  const allowExport = canExportFiles(user);
  const { toast, confirm } = useFeedback();
  const canWrite = can('courses.attendance');

  const [date, setDate] = useState<Date>(() => today());
  const [detail, setDetail] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const genRef = useRef(0);

  const dateIso = isoDate(date);
  const isToday = sameDay(date, today());

  const load = useCallback(async () => {
    if (!api) return;
    const gen = ++genRef.current;
    setLoading(true);
    setError(null);
    try {
      const body = await api.courseDetail(course.id, dateIso);
      if (gen !== genRef.current) return;
      const c = (body.course as JsonMap | undefined) ?? body;
      setDetail({
        id: Number(c.id ?? course.id),
        name: String(c.name ?? course.name),
        description: String(c.description ?? course.description ?? ''),
        date: String(body.date ?? dateIso),
        teachers: parsePersonList(body.teachers ?? c.teachers),
        students: parsePersonList(body.students ?? c.students),
      });
    } catch (e) {
      if (gen === genRef.current) setError(errText(e));
    } finally {
      if (gen === genRef.current) setLoading(false);
    }
  }, [api, course.id, course.name, course.description, dateIso]);

  useEffect(() => {
    load();
  }, [load]);

  const shift = (days: number) => {
    const next = addDays(date, days);
    if (isoDate(next) > isoDate(today())) return;
    setDate(next);
  };

  const setStudentStatus = async (row: CoursePersonRow, status: AttStatus) => {
    if (!api || !canWrite || !detail) return;
    const before = row.status;
    setDetail((prev) =>
      prev
        ? { ...prev, students: prev.students.map((s) => (s.id === row.id ? { ...s, status } : s)) }
        : prev,
    );
    try {
      await api.saveCourseAttendance(course.id, {
        date: dateIso,
        kind: 'student',
        student_id: row.id,
        status,
        records: [{ student_id: row.id, status }],
      });
    } catch (e) {
      setDetail((prev) =>
        prev
          ? { ...prev, students: prev.students.map((s) => (s.id === row.id ? { ...s, status: before } : s)) }
          : prev,
      );
      toast(errText(e));
    }
  };

  const setTeacherStatus = async (row: CoursePersonRow, status: AttStatus) => {
    if (!api || !canWrite || !detail) return;
    const before = row.status;
    setDetail((prev) =>
      prev
        ? { ...prev, teachers: prev.teachers.map((t) => (t.id === row.id ? { ...t, status } : t)) }
        : prev,
    );
    try {
      await api.saveCourseAttendance(course.id, {
        date: dateIso,
        kind: 'teacher',
        teacher_id: row.id,
        status,
      });
    } catch (e) {
      setDetail((prev) =>
        prev
          ? { ...prev, teachers: prev.teachers.map((t) => (t.id === row.id ? { ...t, status: before } : t)) }
          : prev,
      );
      toast(errText(e));
    }
  };

  const markRestPresent = async () => {
    if (!api || !canWrite || !detail) return;
    const pending = detail.students.filter((s) => s.status == null);
    if (pending.length === 0) return;
    const ok = await confirm({
      title: 'تحديد الباقي حاضراً',
      message: `سيُسجَّل ${pending.length} طالباً بلا حالة على أنهم «حاضر».`,
    });
    if (!ok) return;
    const before = detail.students;
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            students: prev.students.map((s) => (s.status == null ? { ...s, status: AttStatus.present } : s)),
          }
        : prev,
    );
    try {
      await api.saveCourseAttendance(course.id, {
        date: dateIso,
        kind: 'student',
        records: pending.map((s) => ({ student_id: s.id, status: AttStatus.present })),
      });
    } catch (e) {
      setDetail((prev) => (prev ? { ...prev, students: before } : prev));
      toast(errText(e));
    }
  };

  const handleExport = async () => {
    if (!api || exporting) return;
    setExporting(true);
    try {
      const name = await api.exportCourseAttendanceCsv({ courseId: course.id, date: dateIso });
      toast(`تم تنزيل ${name}`);
    } catch (e) {
      toast(errText(e));
    } finally {
      setExporting(false);
    }
  };

  const countStatus = (st: AttStatus) => detail?.students.filter((s) => s.status === st).length ?? 0;
  const unrecorded = detail?.students.filter((s) => s.status == null).length ?? 0;

  return (
    <div className="min-h-full">
      <PageHeader
        title={detail?.name || course.name}
        subtitle={prettyDate(date)}
        onBack={onBack}
        actions={
          <div className="flex items-center gap-0.5">
            {allowExport && (
              <button
                type="button"
                disabled={exporting}
                onClick={handleExport}
                title="تصدير CSV"
                aria-label="تصدير حضور الدورة CSV"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer disabled:opacity-50"
              >
                {exporting ? <Spinner className="w-4 h-4 border-primary/30 border-t-primary" /> : <Download className="w-4.5 h-4.5" />}
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                title="تعديل الدورة"
                aria-label="تعديل الدورة"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="حذف الدورة"
                aria-label="حذف الدورة"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-error hover:bg-error-bg cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        }
      />

      <div className="max-w-5xl mx-auto px-4 pt-3 pb-12">
        {/* Date navigation bar */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="w-9 h-9 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
            title="اليوم السابق"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => openDatePicker(dateInputRef.current)}
            className="h-9 px-3.5 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-sm font-semibold text-primary-deep inline-flex items-center gap-2 cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-primary-dark" />
            <span>{prettyDate(date)}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            max={isoDate(today())}
            value={dateIso}
            onChange={(e) => {
              if (e.target.value) setDate(parseIsoDate(e.target.value));
            }}
            className="sr-only"
            tabIndex={-1}
          />
          <button
            type="button"
            disabled={isToday}
            onClick={() => shift(1)}
            className="w-9 h-9 rounded-xl border border-accent-light bg-white flex items-center justify-center text-primary-deep hover:bg-bg-alt disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            title="اليوم التالي"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        </div>

        {loading && !detail ? (
          <LoadingView />
        ) : error && !detail ? (
          <ErrorRetry message={error} onRetry={load} />
        ) : detail ? (
          <>
            {detail.description && (
              <p className="text-sm text-muted mb-3">{detail.description}</p>
            )}

            <div className="flex flex-wrap gap-2 mb-1">
              {ATT_STATUS_ORDER.map((s) => (
                <CountChip
                  key={s}
                  label={ATT_STATUS_LABEL[s]}
                  value={countStatus(s)}
                  color={STATUS_COLORS[s].main}
                  bg={STATUS_COLORS[s].bg}
                />
              ))}
              {unrecorded > 0 && <CountChip label="بلا حالة" value={unrecorded} color="var(--color-muted)" bg="var(--color-bg-alt)" />}
            </div>

            {detail.teachers.length > 0 && (
              <>
                <SectionTitle text={`الأساتذة (${detail.teachers.length})`} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {detail.teachers.map((t) => (
                    <AppCard key={t.id || t.name}>
                      <div className="flex items-center gap-2 mb-2.5">
                        <UserCheck className="w-5 h-5 text-primary-dark shrink-0" />
                        <span className="text-[15px] font-bold text-ink truncate">{t.name}</span>
                      </div>
                      <StatusPills
                        current={t.status}
                        disabled={!canWrite}
                        onSelect={(st) => setTeacherStatus(t, st)}
                      />
                    </AppCard>
                  ))}
                </div>
              </>
            )}

            <SectionTitle
              text={`الطلاب (${detail.students.length})`}
              trailing={
                canWrite && unrecorded > 0 ? (
                  <button
                    type="button"
                    onClick={markRestPresent}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-dark hover:bg-bg-alt px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    <CheckCheck className="w-4.5 h-4.5" />
                    <span>الباقي حاضر</span>
                  </button>
                ) : undefined
              }
            />

            {detail.students.length === 0 ? (
              <EmptyState message="لا يوجد طلاب في هذه الدورة." icon={<Users className="w-11 h-11" />} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {detail.students.map((row) => (
                  <AppCard key={row.id || row.name} className="space-y-2.5">
                    <div>
                      <div className="text-[15px] font-bold text-ink truncate">{row.name}</div>
                      {row.circleName && <div className="text-xs text-muted truncate">{row.circleName}</div>}
                    </div>
                    <StatusPills
                      current={row.status}
                      disabled={!canWrite}
                      onSelect={(st) => setStudentStatus(row, st)}
                    />
                  </AppCard>
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};

const CourseFormView: React.FC<{
  editing?: CourseRow;
  initialStudents?: Record<number, string>;
  onClose: (saved: boolean) => void;
}> = ({ editing, initialStudents, onClose }) => {
  const { api } = useAuth();
  const [name, setName] = useState(editing?.name ?? '');
  const [desc, setDesc] = useState(editing?.description ?? '');
  const [newTeacher, setNewTeacher] = useState('');
  const [teachers, setTeachers] = useState<TeacherRef[]>([]);
  const [pickedTeachers, setPickedTeachers] = useState<number[]>(() =>
    editing ? editing.teachers.map((t) => t.id).filter(Boolean) : [],
  );
  const [students, setStudents] = useState<Record<number, string>>(() => initialStudents ?? {});
  const [pickingStudents, setPickingStudents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      ?.teachers()
      .then(setTeachers)
      .catch(() => {});
  }, [api]);

  const toggleTeacher = (id: number) => {
    setPickedTeachers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api) return;
    if (!name.trim()) {
      setError('اكتب اسم الدورة.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        const payload: JsonMap = {
          name: name.trim(),
          description: desc.trim(),
          teachers: pickedTeachers,
          students: Object.keys(students).map(Number),
        };
        if (newTeacher.trim()) payload.new_teacher_name = newTeacher.trim();
        await api.updateCourse(editing.id, payload);
      } else {
        await api.createCourse({
          name,
          description: desc,
          teacherIds: pickedTeachers,
          newTeacherName: newTeacher,
          studentIds: Object.keys(students).map(Number),
        });
      }
      onClose(true);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  if (pickingStudents) {
    return (
      <StudentPickerView
        initial={students}
        onDone={(selected) => {
          setStudents(selected);
          setPickingStudents(false);
        }}
      />
    );
  }

  const selectedCount = Object.keys(students).length;

  return (
    <div className="min-h-full">
      <PageHeader title={editing ? 'تعديل الدورة' : 'دورة جديدة'} onBack={() => onClose(false)} />
      <form onSubmit={handleSave} className="max-w-xl mx-auto px-4 pt-4 pb-12 space-y-3">
        <div>
          <label className="block text-xs font-medium text-muted mb-1">اسم الدورة / الدرس</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">وصف مختصر (اختياري)</label>
          <input type="text" value={desc} onChange={(e) => setDesc(e.target.value)} className={inputClass} />
        </div>

        <SectionTitle text="الأساتذة / المحاضرون" />
        {teachers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {teachers.map((t) => {
              const selected = pickedTeachers.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTeacher(t.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-primary border-primary text-white font-bold'
                      : 'bg-white border-accent-light text-ink hover:bg-bg-alt'
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">أو أستاذ جديد (يُنشأ باسمه)</label>
          <input type="text" value={newTeacher} onChange={(e) => setNewTeacher(e.target.value)} className={inputClass} />
        </div>

        <SectionTitle text="الطلاب المشاركون" />
        <button
          type="button"
          onClick={() => setPickingStudents(true)}
          className="w-full min-h-[44px] rounded-xl border border-primary text-primary-dark text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-bg-alt transition-colors cursor-pointer"
        >
          <Users className="w-4.5 h-4.5" />
          <span>{selectedCount === 0 ? 'اختيار الطلاب' : `تم اختيار ${selectedCount} — تعديل`}</span>
        </button>

        {error && (
          <div className="rounded-[10px] bg-error-bg px-3 py-2 text-[12.5px] text-error">{error}</div>
        )}

        <div className="pt-2">
          <button type="submit" disabled={busy} className={primaryBtnClass}>
            {busy ? <Spinner className="w-5 h-5 border-white/40 border-t-white" /> : editing ? 'حفظ التعديلات' : 'حفظ الدورة'}
          </button>
        </div>
      </form>
    </div>
  );
};

const StudentPickerView: React.FC<{
  initial: Record<number, string>;
  onDone: (selected: Record<number, string>) => void;
}> = ({ initial, onDone }) => {
  const { api } = useAuth();
  const [selected, setSelected] = useState<Record<number, string>>({ ...initial });
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [items, setItems] = useState<{ id: number; name: string; circle: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 350);
    return () => window.clearTimeout(t);
  }, [q]);

  const search = useCallback(async () => {
    if (!api) return;
    setLoading(true);
    setError(null);
    try {
      const page = await api.students({ q: debouncedQ, limit: 100 });
      setItems(page.students.map((s) => ({ id: s.id, name: s.name, circle: s.circleName })));
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [api, debouncedQ]);

  useEffect(() => {
    search();
  }, [search]);

  const toggle = (id: number, name: string) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (id in next) delete next[id];
      else next[id] = name;
      return next;
    });
  };

  return (
    <div className="min-h-full">
      <PageHeader
        title={`الطلاب (${Object.keys(selected).length})`}
        onBack={() => onDone(selected)}
        actions={
          <button
            type="button"
            onClick={() => onDone(selected)}
            className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-sm font-bold cursor-pointer"
          >
            تم
          </button>
        }
      />
      <div className="max-w-3xl mx-auto px-4 pt-3 pb-10">
        <div className="relative mb-3">
          <Search className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث باسم الطالب"
            className={`${inputClass} pr-10`}
          />
        </div>

        {error ? (
          <ErrorRetry message={error} onRetry={search} />
        ) : loading ? (
          <LoadingView />
        ) : items.length === 0 ? (
          <EmptyState message="لا نتائج." />
        ) : (
          <AppCard className="p-0 divide-y divide-accent-light/60 overflow-hidden">
            {items.map((s) => {
              const checked = s.id in selected;
              return (
                <label key={s.id} className="flex items-center gap-3 px-4 py-3 hover:bg-bg/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(s.id, s.name)}
                    className="w-4.5 h-4.5 accent-[#B17F4A]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{s.name}</div>
                    {s.circle && <div className="text-xs text-muted truncate">{s.circle}</div>}
                  </div>
                </label>
              );
            })}
          </AppCard>
        )}
      </div>
    </div>
  );
};
