import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from '../auth/AuthContext';

export function TeamAdminView() {
  const { access } = useAuth();
  const isAdmin = access.state === 'active-member' && access.role === 'admin';

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <StatePanel
          kind="denied"
          title="Admin authorization required"
          description="Team settings, membership management, and member-only invitations are restricted to authorized Team Admins and enforced by Firestore Security Rules."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <StatePanel
        kind="empty"
        title="Team administration ready for next milestone"
        description="Your active Admin membership is verified. Team settings, membership removal, and member-only invitation UI will be implemented in a subsequent milestone. Admin authority applies to team-owned records only and never grants access to member-private data."
      />
    </div>
  );
}
