import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarCheck, CalendarX, Home, MoreHorizontal } from 'lucide-react';
import { CircleSummary, StudentItem, roleScopedLabels } from '../core/appModels';
import { useAuth } from '../core/auth';
import { RESUME_SYNC_MIN_GAP_MS, SYNC_INTERVAL_MS, getSyncStatus, runPeriodicSync, setSyncOfflineFlag, shouldRunAutoSync } from '../core/sync';
import { useFeedback } from '../components/Feedback';
import { OfflineCacheBanner, SlowServerBanner } from '../components/ui';
import { ThemeModeButton } from '../components/ThemeControls';
import { HomeScreen } from './HomeScreen';
import { DailyScreen } from './DailyScreen';
import { CircleDayScreen } from './CircleDayScreen';
import { StudentsScreen } from './StudentsScreen';
import { StudentProfileScreen } from './StudentProfileScreen';
import { StudentFormScreen } from './StudentFormScreen';
import { AbsenteesScreen } from './AbsenteesScreen';
import { StatsHub } from './StatsHub';
import { MoreDestination, MoreScreen } from './MoreScreen';
import { ReadOnlyListScreen } from './ReadOnlyListScreen';
import { CirclesAdminScreen } from './CirclesAdminScreen';
import { TeachersAdminScreen } from './TeachersAdminScreen';
import { CoursesAdminScreen } from './CoursesAdminScreen';
import { AssistantScreen } from './AssistantScreen';
import { PhonesScreen } from './PhonesScreen';
import { TeacherAccountsScreen } from './TeacherAccountsScreen';
import { TeachersDailyScreen } from './TeachersDailyScreen';
import { ViewersScreen } from './ViewersScreen';
import { DeveloperScreen } from './DeveloperScreen';

type TabKey = 'home' | 'daily' | 'absentees' | 'stats' | 'more';

interface TabDef {
  key: TabKey;
  label: string;
  icon: React.FC<{ className?: string }>;
}

type Route =
  | { type: 'circleDay'; circle: CircleSummary; circles: CircleSummary[]; initialDate?: string }
  | { type: 'students' }
  | { type: 'studentProfile'; studentId: number; studentName: string }
  | { type: 'studentForm'; student: StudentItem | null; circles: CircleSummary[]; fromProfile: boolean }
  | { type: 'more'; dest: MoreDestination };

export const AdminShell: React.FC = () => {
  const { user, api, can, refreshMe } = useAuth();
  const { toast } = useFeedback();
  const labels = useMemo(() => roleScopedLabels(user), [user]);

  const tabTitles = useMemo<Record<TabKey, string>>(
    () => ({
      home: 'مسجد طه',
      daily: labels.daily,
      absentees: labels.absentees,
      stats: labels.stats,
      more: labels.more,
    }),
    [labels],
  );

  const tabs = useMemo<TabDef[]>(() => {
    const list: TabDef[] = [];
    if (can('circles.read')) list.push({ key: 'home', label: labels.home, icon: Home });
    if (can('circles.read')) list.push({ key: 'daily', label: labels.daily, icon: CalendarCheck });
    if (can('absentees.read')) list.push({ key: 'absentees', label: labels.absentees, icon: CalendarX });
    if (can('stats.read')) list.push({ key: 'stats', label: labels.stats, icon: BarChart3 });
    list.push({ key: 'more', label: labels.more, icon: MoreHorizontal });
    return list;
  }, [can, labels]);

  const [activeTab, setActiveTab] = useState<TabKey>(() => tabs[0]?.key ?? 'more');
  const [stack, setStack] = useState<Route[]>([]);
  const [studentsRefreshKey, setStudentsRefreshKey] = useState(0);
  const [profileReloadKey, setProfileReloadKey] = useState(0);

  // Keep active tab valid if user capabilities change after /me/ refresh.
  useEffect(() => {
    if (!tabs.some((t) => t.key === activeTab)) {
      setActiveTab(tabs[0]?.key ?? 'more');
    }
  }, [tabs, activeTab]);

  const triggerManualSync = useCallback(() => {
    if (!api || !user) return;
    void runPeriodicSync(api, user, { force: true, onRefreshMe: refreshMe });
  }, [api, user, refreshMe]);

  // Periodic background sync + resume/online sync without blocking initial cached render.
  useEffect(() => {
    if (!api || !user) return;

    const initialTimer = window.setTimeout(() => {
      void runPeriodicSync(api, user, { force: false, onRefreshMe: refreshMe });
    }, 1500);

    const intervalId = window.setInterval(() => {
      if (navigator.onLine !== false) {
        void runPeriodicSync(api, user, { force: true, onRefreshMe: refreshMe });
      }
    }, SYNC_INTERVAL_MS);

    const maybeSync = () => {
      if (navigator.onLine === false) return;
      if (shouldRunAutoSync(getSyncStatus().lastSyncAt, Date.now(), RESUME_SYNC_MIN_GAP_MS)) {
        void runPeriodicSync(api, user, { force: false, onRefreshMe: refreshMe });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') maybeSync();
    };
    const onOnline = () => {
      setSyncOfflineFlag(false);
      void runPeriodicSync(api, user, { force: true, onRefreshMe: refreshMe });
    };
    const onOffline = () => {
      setSyncOfflineFlag(true);
    };

    window.addEventListener('focus', maybeSync);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', maybeSync);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [api, user, refreshMe]);

  const pushRoute = useCallback((route: Route) => {
    setStack((prev) => [...prev, route]);
  }, []);

  const popRoute = useCallback(() => {
    setStack((prev) => prev.slice(0, -1));
  }, []);

  const openStudent = useCallback(
    (studentId: number, studentName: string) => {
      pushRoute({ type: 'studentProfile', studentId, studentName });
    },
    [pushRoute],
  );

  const openAddStudent = useCallback(
    (circles: CircleSummary[]) => {
      pushRoute({ type: 'studentForm', student: null, circles, fromProfile: false });
    },
    [pushRoute],
  );

  const openEditStudent = useCallback(
    (student: StudentItem, circles: CircleSummary[]) => {
      pushRoute({ type: 'studentForm', student, circles, fromProfile: true });
    },
    [pushRoute],
  );

  const openCircle = useCallback(
    (circle: CircleSummary, circles: CircleSummary[], initialDate?: string) => {
      pushRoute({ type: 'circleDay', circle, circles, initialDate });
    },
    [pushRoute],
  );

  const switchCircle = useCallback((next: CircleSummary, circles: CircleSummary[]) => {
    setStack((prev) => {
      if (prev.length === 0) return [{ type: 'circleDay', circle: next, circles }];
      const copy = prev.slice();
      const prevRoute = copy[copy.length - 1];
      const keepDate = prevRoute.type === 'circleDay' ? prevRoute.initialDate : undefined;
      copy[copy.length - 1] = { type: 'circleDay', circle: next, circles, initialDate: keepDate };
      return copy;
    });
  }, []);

  const openMoreDest = useCallback(
    (dest: MoreDestination) => {
      pushRoute({ type: 'more', dest });
    },
    [pushRoute],
  );

  const selectTab = (key: TabKey | 'students') => {
    if (key === 'students') {
      pushRoute({ type: 'students' });
      return;
    }
    setActiveTab(key);
    setStack([]);
  };

  const currentRoute = stack.length > 0 ? stack[stack.length - 1] : null;

  const renderPushed = (route: Route) => {
    switch (route.type) {
      case 'circleDay':
        return (
          <CircleDayScreen
            circle={route.circle}
            circles={route.circles}
            initialDate={route.initialDate}
            onSelectCircle={switchCircle}
            onBack={popRoute}
            onOpenStudent={openStudent}
          />
        );
      case 'students':
        return (
          <div className="min-h-full">
            <header className="sticky top-0 z-30 h-14 bg-bg/95 backdrop-blur border-b border-accent-light/70 flex items-center gap-2 px-3">
              <button
                type="button"
                onClick={popRoute}
                aria-label="رجوع"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
              >
                <span className="text-lg font-bold">→</span>
              </button>
              <h1 className="text-[19px] font-bold text-primary-deep truncate">{labels.students}</h1>
            </header>
            <StudentsScreen
              refreshKey={studentsRefreshKey}
              onOpenStudent={openStudent}
              onAddStudent={openAddStudent}
            />
          </div>
        );
      case 'studentProfile':
        return (
          <StudentProfileScreen
            studentId={route.studentId}
            studentName={route.studentName}
            reloadKey={profileReloadKey}
            onEdit={openEditStudent}
            onBack={(changed) => {
              if (changed) setStudentsRefreshKey((k) => k + 1);
              popRoute();
            }}
          />
        );
      case 'studentForm':
        return (
          <StudentFormScreen
            student={route.student}
            circles={route.circles}
            onClose={(saved) => {
              if (saved) {
                if (route.fromProfile) {
                  setProfileReloadKey((k) => k + 1);
                  setStudentsRefreshKey((k) => k + 1);
                } else {
                  setStudentsRefreshKey((k) => k + 1);
                  toast('تمت إضافة الطالب.');
                }
              }
              popRoute();
            }}
          />
        );
      case 'more':
        switch (route.dest) {
          case 'circles':
            return <CirclesAdminScreen onBack={popRoute} />;
          case 'teachers':
            return <TeachersAdminScreen onBack={popRoute} />;
          case 'teachers_readonly':
            return <ReadOnlyListScreen kind="teachers" onBack={popRoute} />;
          case 'teachers_daily':
            return <TeachersDailyScreen onBack={popRoute} />;
          case 'courses':
          case 'courses_readonly':
            return <CoursesAdminScreen onBack={popRoute} />;
          case 'phones':
            return <PhonesScreen onBack={popRoute} />;
          case 'assistant':
            return <AssistantScreen onBack={popRoute} />;
          case 'viewers':
            return <ViewersScreen onBack={popRoute} />;
          case 'accounts':
            return <TeacherAccountsScreen onBack={popRoute} />;
          case 'students':
            return (
              <div className="min-h-full">
                <header className="sticky top-0 z-30 h-14 bg-bg/95 backdrop-blur border-b border-accent-light/70 flex items-center gap-2 px-3">
                  <button
                    type="button"
                    onClick={popRoute}
                    aria-label="رجوع"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-primary-deep hover:bg-bg-alt cursor-pointer"
                  >
                    <span className="text-lg font-bold">→</span>
                  </button>
                  <h1 className="text-[19px] font-bold text-primary-deep truncate">{labels.students}</h1>
                </header>
                <StudentsScreen
                  refreshKey={studentsRefreshKey}
                  onOpenStudent={openStudent}
                  onAddStudent={openAddStudent}
                />
              </div>
            );
          case 'developer':
            return <DeveloperScreen onBack={popRoute} />;
        }
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'home':
        return <HomeScreen onOpenCircle={openCircle} onNavigateTab={selectTab} />;
      case 'daily':
        return <DailyScreen onOpenCircle={openCircle} />;
      case 'absentees':
        return <AbsenteesScreen onOpenStudent={openStudent} />;
      case 'stats':
        return <StatsHub onOpenStudent={openStudent} />;
      case 'more':
        return <MoreScreen onNavigate={openMoreDest} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-bg text-ink">
      {/* Desktop RTL right-side navigation rail */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 border-l border-accent-light bg-white sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-accent-light/70 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-white border border-accent-light flex items-center justify-center p-1.5 shrink-0">
            <img src="/assets/images/logo.svg" alt="مسجد طه" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-primary-deep truncate">مسجد طه</div>
            <div className="text-xs text-muted truncate">{user?.name || 'الإدارة'}</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="التنقل الرئيسي">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.key && !currentRoute;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => selectTab(tab.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[15px] transition-colors cursor-pointer ${
                  selected
                    ? 'bg-accent-light text-primary-deep font-bold'
                    : active
                      ? 'bg-accent-light/45 text-primary-deep font-semibold'
                      : 'text-muted hover:bg-bg-alt hover:text-ink font-medium'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {user?.roleLabel && (
          <div className="px-5 py-3.5 border-t border-accent-light/70 text-xs text-muted truncate">
            {user.roleLabel}
          </div>
        )}
      </aside>

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="px-3 sm:px-5 pt-2.5 pb-1 space-y-2 empty:hidden">
          <SlowServerBanner className="" />
          <OfflineCacheBanner onRetry={triggerManualSync} />
        </div>

        {currentRoute ? (
          <main className="flex-1 min-w-0">{renderPushed(currentRoute)}</main>
        ) : (
          <>
            <header className="sticky top-0 z-30 h-14 bg-bg/95 backdrop-blur border-b border-accent-light/70 flex items-center justify-between px-4 md:px-6">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/images/logo.svg"
                  alt=""
                  className="w-7 h-7 object-contain md:hidden shrink-0"
                />
                <h1 className="text-[19px] font-bold text-primary-deep truncate">{tabTitles[activeTab]}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeTab === 'home' && user?.name && (
                  <span className="hidden sm:inline text-xs font-medium text-muted truncate max-w-[160px]">{user.name}</span>
                )}
                <ThemeModeButton />
              </div>
            </header>

            <main className="flex-1 min-w-0 pb-20 md:pb-8">{renderTabContent()}</main>

            {/* Mobile bottom navigation bar */}
            <nav
              aria-label="شريط التنقل"
              className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-accent-light pb-safe"
            >
              <div className="flex items-stretch justify-around h-16">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => selectTab(tab.key)}
                      className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors cursor-pointer ${
                        active ? 'text-primary-deep font-bold' : 'text-muted font-medium'
                      }`}
                    >
                      <span
                        className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                          active ? 'bg-accent-light' : ''
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="leading-none">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </>
        )}
      </div>
    </div>
  );
};
