import React, { useState } from 'react';
import { Globe, Users } from 'lucide-react';
import { isTeacherRole } from '../core/appModels';
import { useAuth } from '../core/auth';
import { GeneralStatsScreen } from './GeneralStatsScreen';
import { StatsScreen } from './StatsScreen';

interface StatsHubProps {
  onOpenStudent: (id: number, name: string) => void;
}

export const StatsHub: React.FC<StatsHubProps> = ({ onOpenStudent }) => {
  const { user } = useAuth();
  const teacherScoped = isTeacherRole(user);
  const [mode, setMode] = useState<'general' | 'circle'>('general');

  return (
    <div className="max-w-5xl mx-auto px-4 pt-3 pb-10">
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-bg-alt border border-accent-light mb-3 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => setMode('general')}
          className={`min-h-[40px] rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === 'general' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>عام</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('circle')}
          className={`min-h-[40px] rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === 'circle' ? 'bg-white text-primary-deep shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{teacherScoped ? 'حلقتي' : 'حلقة'}</span>
        </button>
      </div>

      {mode === 'general' ? (
        <GeneralStatsScreen onOpenStudent={onOpenStudent} />
      ) : (
        <StatsScreen onOpenStudent={onOpenStudent} />
      )}
    </div>
  );
};
