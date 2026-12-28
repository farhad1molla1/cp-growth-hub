import { Button } from '../../components/ui/Button';
import { StatePanel } from '../../components/ui/StatePanel';
import { useAuth } from './AuthContext';

export interface AccessRestrictedViewProps {
  reason: 'non-member' | 'removed';
  email: string | null;
}

export function AccessRestrictedView({
  reason,
  email,
}: AccessRestrictedViewProps) {
  const { signOut } = useAuth();

  const isRemoved = reason === 'removed';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg">
        <StatePanel
          kind="denied"
          title={isRemoved ? 'Team membership revoked' : 'Team invitation required'}
          description={
            isRemoved
              ? `Access for${email ? ` ${email}` : ' this account'} has been removed from the team. Team resources are unavailable. Personal data remains owned by your account and is never transferred to the team.`
              : `Your account${email ? ` (${email})` : ''} is verified, but does not have an active team membership. Creating an authentication account does not grant access. Contact your Team Admin for an invitation.`
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          }
        />
      </div>
    </div>
  );
}
