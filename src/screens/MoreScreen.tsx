import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ClipboardCheck,
  Database,
  Eye,
  GraduationCap,
  LogOut,
  Phone,
  RefreshCw,
  Server,
  Sparkles,
  User,
  UserCheck,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import { isTeacherRole, roleScopedLabels } from '../core/appModels';
import { useAuth } from '../core/auth';
import { formatCacheAgeAr } from '../core/cache';
import { PendingQueue } from '../core/pendingQueue';
import { SyncStatus, runPeriodicSync, subscribeSyncStatus } from '../core/sync';
import { useFeedback } from '../components/Feedback';
import { AppCard, SectionTitle, Spinner } from '../components/ui';
import { ThemeSettingsPanel } from '../components/ThemeControls';

export type MoreDestination =
  | 'students'
  | 'circles'
  | 'teachers'
  | 'teachers_readonly'
  | 'teachers_daily'
  | 'courses'
  | 'courses_readonly'
  | 'assistant'
  | 'phones'
  | 'viewers'
  | 'accounts'
  | 'developer';

interface MoreScreenProps {
  onNavigate: (dest: MoreDestination) => void;
}

export const MoreScreen: React.FC<MoreScreenProps> = ({ onNavigate }) => {
  const { user, api, can, serverUrl, refreshMe, logout } = useAuth();
  const { confirm, toast } = useFeedback();
  const labels = roleScopedLabels(user);
  const teacherScoped = isTeacherRole(user);
  const [sync, setSync] = useState<SyncStatus>({ syncing: false, lastSyncAt: null, lastError: null, offline: false });
  const [pendingCount, setPendingCount] = useState(PendingQueue.getCount());

  useEffect(() => subscribeSyncStatus(setSync), []);
  useEffect(() => PendingQueue.subscribe(setPendingCount), []);

  const handleManualSync = async () => {
    if (!api || !user) return;
    const ok = await runPeriodicSync(api, user, { force: true, onRefreshMe: refreshMe });
    if (ok) toast('تمت مزامنة البيانات محلياً بنجاح.');
    else toast('لا يوجد اتصال حالياً — تستمر البيانات المحفوظة بالعمل.');
  };

  const tile = (
    icon: React.ReactNode,
    title: string,
    onClick?: () => void,
    opts?: { subtitle?: string; danger?: boolean },
  ) => (
    <AppCard onClick={onClick} className="py-3 px-3.5">
      <div className="flex items-center gap-3">
        <span className={`shrink-0 ${opts?.danger ? 'text-error' : 'text-primary-dark'}`}>{icon}</span>
        <div className="flex-1 min-w-0">
          <div className={`text-[15px] font-semibold ${opts?.danger ? 'text-error' : 'text-ink'}`}>{title}</div>
          {opts?.subtitle && (
            <div dir="ltr" className="text-xs text-muted truncate text-right">
              {opts.subtitle}
            </div>
          )}
        </div>
        {onClick && <ChevronLeft className="w-5 h-5 text-muted shrink-0" />}
      </div>
    </AppCard>
  );

  return (
    <div className="max-w-3xl mx-auto px-4 pt-4 pb-10">
      <AppCard>
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-accent-light flex items-center justify-center text-primary-deep shrink-0">
            <User className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-primary-deep truncate">{user?.name}</div>
            <div className="text-[13px] text-muted">{user?.roleLabel}</div>
          </div>
        </div>
      </AppCard>

      <SectionTitle text="الصفحات" />
      <div className="space-y-2">
        {can('students.read') &&
          tile(<Users className="w-5 h-5" />, labels.students, () => onNavigate('students'))}
        {can('circles.manage') && tile(<Users className="w-5 h-5" />, labels.circlesManage, () => onNavigate('circles'))}
        {can('teachers.read') &&
          tile(
            <UserCheck className="w-5 h-5" />,
            can('teachers.manage') ? 'إدارة الأساتذة' : labels.teachers,
            () => onNavigate(can('teachers.manage') ? 'teachers' : 'teachers_readonly'),
          )}
        {can('teachers.attendance') &&
          tile(<ClipboardCheck className="w-5 h-5" />, 'التفقد العام للأساتذة', () => onNavigate('teachers_daily'))}
        {can('courses.read') &&
          tile(
            <GraduationCap className="w-5 h-5" />,
            can('courses.manage') ? 'إدارة الدورات' : 'الدورات',
            () => onNavigate(can('courses.manage') ? 'courses' : 'courses_readonly'),
          )}
        {(can('phones.manage') || can('students.contacts')) &&
          tile(
            <Phone className="w-5 h-5" />,
            teacherScoped ? 'أرقام طلابي والتواصل' : 'أرقام الطلاب وواتساب',
            () => onNavigate('phones'),
          )}
        {can('assistant.use') &&
          tile(<Sparkles className="w-5 h-5" />, 'المساعد الإحصائي', () => onNavigate('assistant'))}
        {can('viewers.manage') &&
          tile(<Eye className="w-5 h-5" />, 'حسابات المشاهدين', () => onNavigate('viewers'))}
        {can('accounts.manage') &&
          tile(<UserCog className="w-5 h-5" />, 'حسابات الأساتذة', () => onNavigate('accounts'))}
        {(can('developer.tools') || can('backup.send')) &&
          tile(<Wrench className="w-5 h-5" />, 'أدوات المطوّر', () => onNavigate('developer'))}
      </div>

      <SectionTitle text="المظهر" />
      <AppCard>
        <ThemeSettingsPanel />
      </AppCard>

      <SectionTitle text="المزامنة والتخزين المحلي" />
      <AppCard className="space-y-3">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-primary-dark shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px] font-bold text-ink">
              {sync.syncing
                ? 'جارٍ تحديث الكاش المحلي…'
                : sync.lastSyncAt
                  ? `آخر مزامنة: ${formatCacheAgeAr(sync.lastSyncAt)}`
                  : 'لم تتم مزامنة كاملة بعد'}
            </div>
            <p className="text-xs text-muted mt-0.5 leading-relaxed">
              تُفتح الصفحات مباشرة من التخزين المحلي، وتتم المزامنة تلقائياً كل 15 دقيقة عند توفر الإنترنت.
            </p>
            {pendingCount > 0 && (
              <div className="mt-1.5 text-xs font-bold text-warning">
                تغييرات حضور محفوظة محلياً بانتظار الإرسال: {pendingCount}
              </div>
            )}
            {sync.lastError && !sync.syncing && (
              <div className="mt-1 text-xs text-muted">{sync.lastError}</div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleManualSync}
          disabled={sync.syncing}
          className="w-full min-h-[42px] rounded-xl border border-primary text-primary-dark hover:bg-bg-alt text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {sync.syncing ? <Spinner className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
          <span>{sync.syncing ? 'جارٍ المزامنة…' : 'مزامنة البيانات الآن'}</span>
        </button>
      </AppCard>

      <SectionTitle text="الحساب" />
      <div className="space-y-2">
        {tile(<Server className="w-5 h-5" />, 'الخادم', undefined, { subtitle: serverUrl })}
        {tile(
          <LogOut className="w-5 h-5" />,
          'تسجيل الخروج',
          async () => {
            const ok = await confirm({
              title: 'تسجيل الخروج',
              message: 'هل تريد الخروج من الحساب؟',
              action: 'خروج',
              danger: true,
            });
            if (ok) logout();
          },
          { danger: true },
        )}
      </div>
    </div>
  );
};
