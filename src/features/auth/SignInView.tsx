import { useState, type FormEvent } from 'react';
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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6">
        <div className="mb-6">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            CP Growth Hub
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Private team workspace. Sign in with your individual account.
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
            <p role="alert" className="text-sm text-red-700">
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

        <p className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-500">
          Access is by Admin-issued invitation only. Public registration is not enabled.
        </p>
      </div>
    </div>
  );
}
