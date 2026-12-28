import { StatePanel } from '../../components/ui/StatePanel';

export function AccountView() {
  return (
    <div className="space-y-6">
      <StatePanel
        kind="empty"
        title="Authentication not yet connected"
        description="Email and password sign-in, verified-email invitation acceptance, and sign-out state cleanup will be wired in the authentication integration milestone. Public registration and self-service team creation are not part of v0.1."
      />
    </div>
  );
}
