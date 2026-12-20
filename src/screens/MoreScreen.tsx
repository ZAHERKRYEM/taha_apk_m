import React from 'react';
import {
  ChevronLeft,
  ClipboardCheck,
  Eye,
  GraduationCap,
  LogOut,
  Phone,
  Server,
  Sparkles,
  User,
  UserCheck,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../core/auth';
import { useFeedback } from '../components/Feedback';
import { AppCard, SectionTitle } from '../components/ui';
import { ThemeSettingsPanel } from '../components/ThemeControls';

export type MoreDestination =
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
  const { user, can, serverUrl, logout } = useAuth();
  const { confirm } = useFeedback();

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
        {can('circles.manage') && tile(<Users className="w-5 h-5" />, 'إدارة الحلقات', () => onNavigate('circles'))}
        {can('teachers.read') &&
          tile(
            <UserCheck className="w-5 h-5" />,
            can('teachers.manage') ? 'إدارة الأساتذة' : 'الأساتذة',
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
        {can('phones.manage') &&
          tile(<Phone className="w-5 h-5" />, 'أرقام الطلاب وواتساب', () => onNavigate('phones'))}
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
