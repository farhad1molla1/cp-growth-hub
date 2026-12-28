import { useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { AccountView } from '../features/account/AccountView';
import { TeamAdminView } from '../features/admin/TeamAdminView';
import { ArenaView } from '../features/arena/ArenaView';
import { PulseView } from '../features/pulse/PulseView';
import type { AppRoute } from './navigation';

export function App() {
  const [activeRoute, setActiveRoute] = useState<AppRoute>('pulse');

  const renderView = () => {
    switch (activeRoute) {
      case 'pulse':
        return <PulseView />;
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
