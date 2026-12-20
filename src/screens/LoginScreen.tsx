import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Server, Settings, User } from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { AppCard, SlowServerBanner, Spinner, inputClass, primaryBtnClass } from '../components/ui';
import { ThemeModeButton } from '../components/ThemeControls';

export const LoginScreen: React.FC = () => {
  const { serverUrl, login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(serverUrl);
  const [obscure, setObscure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('أدخل اسم المستخدم وكلمة المرور.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(server, username, password);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 py-10">
      <div className="absolute top-4 left-4">
        <ThemeModeButton />
      </div>
      <div className="w-full max-w-[420px]">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/assets/images/logo.svg"
            alt="شعار مسجد طه"
            className="h-24 w-auto mb-3 select-none"
          />
          <h1 className="text-2xl font-bold text-primary-deep">مسجد طه</h1>
          <p className="text-sm text-muted mt-0.5">إدارة الحلقات القرآنية</p>
        </div>

        <SlowServerBanner />

        <AppCard className="p-5">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-muted mb-1.5">اسم المستخدم</label>
              <div className="relative">
                <User className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className={`${inputClass} pr-10`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-muted mb-1.5">كلمة المرور</label>
              <div className="relative">
                <Lock className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={obscure ? 'password' : 'text'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-10 pl-11`}
                />
                <button
                  type="button"
                  onClick={() => setObscure((v) => !v)}
                  aria-label={obscure ? 'إظهار كلمة المرور' : 'إخفاء كلمة المرور'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink cursor-pointer"
                >
                  {obscure ? <Eye className="w-4.5 h-4.5" /> : <EyeOff className="w-4.5 h-4.5" />}
                </button>
              </div>
            </div>

            {showServer && (
              <div>
                <label htmlFor="login-server" className="block text-xs font-medium text-muted mb-1.5">عنوان الخادم</label>
                <div className="relative">
                  <Server className="w-4.5 h-4.5 text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-server"
                    type="url"
                    dir="ltr"
                    value={server}
                    onChange={(e) => setServer(e.target.value)}
                    className={`${inputClass} pr-10 text-left`}
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-[10px] bg-error-bg px-3 py-2.5 text-[13px] text-error leading-relaxed">
                {error}
              </div>
            )}

            <div className="pt-1">
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                {busy ? <Spinner className="w-5 h-5 border-white/40 border-t-white" /> : 'دخول'}
              </button>
            </div>
          </form>
        </AppCard>

        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => setShowServer((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-primary-dark hover:bg-bg-alt transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>{showServer ? 'إخفاء إعدادات الخادم' : 'إعدادات الخادم'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
