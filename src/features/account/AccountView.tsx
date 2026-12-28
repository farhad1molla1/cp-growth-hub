import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from '../auth/AuthContext';

export function AccountView() {
  const { access, signOut } = useAuth();

  if (access.state !== 'active-member') {
    return (
      <StatePanel
        kind="denied"
        title="No active team session"
        description="Sign in with a verified team member account to view account details."
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-slate-900">Session details</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {access.email ?? 'Not available'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Verification</dt>
            <dd className="mt-0.5 font-medium text-teal-800">Verified</dd>
          </div>
          <div>
            <dt className="text-slate-500">Role (read-only)</dt>
            <dd className="mt-0.5 font-medium capitalize text-slate-900">
              {access.role}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Team</dt>
            <dd className="mt-0.5 font-mono text-xs text-slate-800">
              {access.teamId}
            </dd>
          </div>
        </dl>

        <div className="mt-6 border-t border-slate-200 pt-4">
          <Button variant="secondary" size="sm" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}
