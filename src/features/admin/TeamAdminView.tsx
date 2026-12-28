import { StatePanel } from '../../components/ui/StatePanel';

export function TeamAdminView() {
  return (
    <div className="space-y-6">
      <StatePanel
        kind="denied"
        title="Admin authorization required"
        description="Team settings, membership management, and member-only invitations require an operator-bootstrapped Admin session verified by Firestore Security Rules. Admin actions apply to team-owned records only and never grant access to member-private data."
      />
    </div>
  );
}
