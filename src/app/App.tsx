import { useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { BrandMark } from '../components/layout/BrandMark';
import { Button } from '../components/ui/Button';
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
      <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
        <div className="w-full max-w-md space-y-5">
          <BrandMark subtitle="Private team workspace" />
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
      <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
        <div className="w-full max-w-lg space-y-5">
          <BrandMark subtitle="Private team workspace" />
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
      <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
        <div className="w-full max-w-lg space-y-5">
          <BrandMark subtitle="Private team workspace" />
          <StatePanel
            kind="error"
            title="Unable to verify access"
            description={
              errorMessage ?? 'An unexpected error occurred while checking access.'
            }
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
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
        return access.role === 'admin' ? (
          <TeamAdminView />
        ) : (
          <PulseView onNavigate={setActiveRoute} />
        );
      case 'account':
        return <AccountView />;
    }
  };

  return (
    <AppShell
      activeRoute={activeRoute === 'admin' && access.role !== 'admin' ? 'pulse' : activeRoute}
      onSelectRoute={setActiveRoute}
      userRole={access.role}
    >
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
