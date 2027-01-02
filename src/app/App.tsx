import { Suspense, lazy, useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { BrandMark } from '../components/layout/BrandMark';
import { Button } from '../components/ui/Button';
import { StatePanel } from '../components/ui/StatePanel';
import { AccountView } from '../features/account/AccountView';
import { TeamAdminView } from '../features/admin/TeamAdminView';
import { ArenaView, type ArenaTab } from '../features/arena/ArenaView';
import { AccessRestrictedView } from '../features/auth/AccessRestrictedView';
import { AuthProvider, useAuth } from '../features/auth/AuthContext';
import { SignInView } from '../features/auth/SignInView';
import { VerificationRequiredView } from '../features/auth/VerificationRequiredView';
import { PulseView } from '../features/pulse/PulseView';
import type { AppRoute } from './navigation';
import { formatRouteHash, parseRouteFromHash } from './routePersistence';

const AcademiaView = lazy(() =>
  import('../features/academia/AcademiaView').then((mod) => ({
    default: mod.AcademiaView,
  })),
);

interface ArenaTarget {
  tab: ArenaTab;
  challengeId?: string;
}

function AuthenticatedWorkspace() {
  const { status, access, errorMessage, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined'
      ? parseRouteFromHash(window.location.hash)
      : 'pulse',
  );
  const [arenaTarget, setArenaTarget] = useState<ArenaTarget | null>(null);
  const [workspaceWide, setWorkspaceWide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      setActiveRoute(parseRouteFromHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const syncHash = (route: AppRoute) => {
    if (typeof window === 'undefined') return;
    const targetHash = formatRouteHash(route);
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  };

  const handleOpenChallenge = (challengeId: string) => {
    setArenaTarget({ tab: 'challenges', challengeId });
    setActiveRoute('arena');
    syncHash('arena');
  };

  const handleOpenArena = (tab: ArenaTab) => {
    setArenaTarget({ tab });
    setActiveRoute('arena');
    syncHash('arena');
  };

  const handleSelectRoute = (route: AppRoute) => {
    if (route !== 'arena') {
      setArenaTarget(null);
      setWorkspaceWide(false);
    }
    setActiveRoute(route);
    syncHash(route);
  };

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
        return (
          <PulseView
            onNavigate={handleSelectRoute}
            onOpenChallenge={handleOpenChallenge}
          />
        );
      case 'arena':
        return (
          <ArenaView
            initialTab={arenaTarget?.tab}
            initialChallengeId={arenaTarget?.challengeId}
            onTargetConsumed={() => setArenaTarget(null)}
            onWorkspaceOpenChange={setWorkspaceWide}
          />
        );
      case 'academia':
        return (
          <Suspense
            fallback={
              <StatePanel
                kind="loading"
                title="Loading Academia"
                description="Preparing your private learning workspace."
              />
            }
          >
            <AcademiaView onOpenArena={handleOpenArena} />
          </Suspense>
        );
      case 'admin':
        return access.role === 'admin' ? (
          <TeamAdminView />
        ) : (
          <PulseView
            onNavigate={handleSelectRoute}
            onOpenChallenge={handleOpenChallenge}
          />
        );
      case 'account':
        return <AccountView />;
    }
  };

  return (
    <AppShell
      activeRoute={activeRoute === 'admin' && access.role !== 'admin' ? 'pulse' : activeRoute}
      onSelectRoute={handleSelectRoute}
      userRole={access.role}
      wide={activeRoute === 'arena' && workspaceWide}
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
