import React from 'react';
import { AuthProvider, useAuth } from './core/auth';
import { ThemeProvider } from './core/theme';
import { FeedbackProvider } from './components/Feedback';
import { Spinner } from './components/ui';
import { LoginScreen } from './screens/LoginScreen';
import { AdminShell } from './screens/AdminShell';

const AppRoot: React.FC = () => {
  const { ready, isLoggedIn, user } = useAuth();

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg">
        <Spinner className="w-8 h-8" />
      </div>
    );
  }

  return isLoggedIn ? <AdminShell key={user?.id} /> : <LoginScreen />;
};

export const App: React.FC = () => (
  <ThemeProvider>
    <FeedbackProvider>
      <AuthProvider>
        <AppRoot />
      </AuthProvider>
    </FeedbackProvider>
  </ThemeProvider>
);

export default App;
