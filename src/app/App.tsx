import { useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { StatePanel } from '../components/ui/StatePanel';
import { AccountView } from '../features/account/AccountView';
import { TeamAdminView } from '../features/admin/TeamAdminView';
import { ArenaView } from '../features/arena/ArenaView';
import { AccessRestrictedView } from '../features/auth/AccessRestrictedView';
import { AuthProvider, useAuth } from '../features/auth/AuthContext';
import { SignInView } from '../features/auth/SignInView';
import { VerificationRequiredView } from '../features/auth/VerificationRequiredView';
import { PulseView } from '../features/pulse/PulseView';
import type { AppRoute } from './navigation';

function AuthenticatedWorkspace() {
  const { status, access, errorMessage, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('pulse');

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md">
          <StatePanel
            kind="loading"
            title="Checking session"
            description="Verifying authentication and team membership status."
          />
        </div>
      </div>
    );
  }

  if (status === 'config-error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg">
          <StatePanel
            kind="error"
            title="Firebase client not configured"
            description={
              errorMessage ??
              'Copy .env.example to .env.local and configure the Firebase environment variables.'
            }
          />
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg">
          <StatePanel
            kind="error"
            title="Unable to verify access"
            description={
              errorMessage ?? 'An unexpected error occurred while checking access.'
            }
            action={
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-sm font-medium text-teal-800 underline"
              >
                Sign out
              </button>
            }
          />
        </div>
      </div>
    );
  }

  if (access.state === 'unauthenticated') {
    return <SignInView />;
  }

  if (access.state === 'unverified') {
    return <VerificationRequiredView email={access.email} />;
  }

  if (access.state === 'non-member' || access.state === 'removed') {
    return (
      <AccessRestrictedView reason={access.state} email={access.email} />
    );
  }

  const renderView = () => {
    switch (activeRoute) {
      case 'pulse':
        return <PulseView onNavigate={setActiveRoute} />;
      case 'arena':
        return <ArenaView />;
      case 'admin':
        return <TeamAdminView />;
      case 'account':
        return <AccountView />;
    }
  };

  return (
    <AppShell activeRoute={activeRoute} onSelectRoute={setActiveRoute}>
      {renderView()}
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthenticatedWorkspace />
    </AuthProvider>
  );
}
