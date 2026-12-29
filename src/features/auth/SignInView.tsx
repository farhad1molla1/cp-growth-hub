import { useState, type FormEvent } from 'react';
import { BrandMark } from '../../components/layout/BrandMark';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from './AuthContext';

export function SignInView() {
  const { signIn, errorMessage } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);

    if (!email.trim() || !password) {
      setLocalError('Enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      setPassword('');
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : 'Unable to sign in.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = localError ?? errorMessage;

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-12 text-content-primary">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2">
          <BrandMark subtitle="Private team workspace" />
        </div>

        <div className="rounded-panel border border-line-subtle bg-surface-1 p-6">
          <div className="mb-5">
            <h1 className="text-base font-semibold tracking-tight text-content-primary">
              Sign in
            </h1>
            <p className="mt-1 text-sm text-content-secondary">
              Continue with your individual team account.
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              placeholder="name@example.com"
            />

            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />

            {displayedError ? (
              <p
                role="alert"
                className="rounded-control border border-danger/30 bg-danger-subtle px-3 py-2 text-sm text-danger"
              >
                {displayedError}
              </p>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={submitting}
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-5 border-t border-line-subtle pt-4 text-xs leading-5 text-content-muted">
            Access is by Admin-issued invitation only. Public registration is not enabled.
          </p>
        </div>
      </div>
    </div>
  );
}
