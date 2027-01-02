export interface IsolatedE2eEmulatorConfig {
  projectId: string;
  authEmulatorUrl: string;
  firestoreEmulatorUrl: string;
}

const EXPECTED_E2E_PROJECT_ID = 'demo-cp-growth-hub-e2e';
const FORBIDDEN_PROJECT_IDS = new Set([
  'cp-growth-hub',
  'demo-cp-growth-hub',
  'demo-cp-growth-hub-rules',
  'demo-cp-growth-hub-auth-test',
]);

/**
 * Strictly validates that Playwright E2E tests run ONLY against the dedicated
 * isolated E2E emulator environment (`demo-cp-growth-hub-e2e`, Firestore 8090,
 * Auth 9101).
 */
export function resolveIsolatedE2eEmulatorConfig(
  env: Record<string, string | undefined> = process.env,
): IsolatedE2eEmulatorConfig {
  const rawFs = env['FIRESTORE_EMULATOR_HOST'];
  if (!rawFs || !rawFs.trim()) {
    throw new Error(
      'Refused E2E test run: FIRESTORE_EMULATOR_HOST is not set. ' +
        'Run via `npm run test:e2e` (project demo-cp-growth-hub-e2e, Firestore 8090, Auth 9101).',
    );
  }
  const rawAuth = env['FIREBASE_AUTH_EMULATOR_HOST'];
  if (!rawAuth || !rawAuth.trim()) {
    throw new Error(
      'Refused E2E test run: FIREBASE_AUTH_EMULATOR_HOST is not set. ' +
        'Run via `npm run test:e2e` (project demo-cp-growth-hub-e2e, Firestore 8090, Auth 9101).',
    );
  }

  const parsedFs = new URL(`http://${rawFs.trim()}`);
  const fsHost = parsedFs.hostname.replace(/^\[|\]$/g, '');
  const fsPort = Number(parsedFs.port);
  if (!['127.0.0.1', 'localhost', '::1'].includes(fsHost)) {
    throw new Error(`Refused E2E test run: non-loopback FIRESTORE_EMULATOR_HOST="${rawFs}".`);
  }
  if (!Number.isInteger(fsPort) || fsPort <= 0 || fsPort === 8080) {
    throw new Error(
      `Refused E2E test run: invalid or forbidden Firestore port ${fsPort} (port 8080 is reserved for local dev).`,
    );
  }

  const parsedAuth = new URL(`http://${rawAuth.trim()}`);
  const authHost = parsedAuth.hostname.replace(/^\[|\]$/g, '');
  const authPort = Number(parsedAuth.port);
  if (!['127.0.0.1', 'localhost', '::1'].includes(authHost)) {
    throw new Error(`Refused E2E test run: non-loopback FIREBASE_AUTH_EMULATOR_HOST="${rawAuth}".`);
  }
  if (!Number.isInteger(authPort) || authPort <= 0 || authPort === 9099) {
    throw new Error(
      `Refused E2E test run: invalid or forbidden Auth port ${authPort} (port 9099 is reserved for local dev).`,
    );
  }

  const projectId = (env['GCLOUD_PROJECT'] ?? '').trim();
  if (FORBIDDEN_PROJECT_IDS.has(projectId) || projectId !== EXPECTED_E2E_PROJECT_ID) {
    throw new Error(
      `Refused E2E test run for project "${projectId || '<unset>'}". ` +
        `Must be exactly "${EXPECTED_E2E_PROJECT_ID}".`,
    );
  }

  return {
    projectId,
    authEmulatorUrl: `http://${rawAuth.trim()}`,
    firestoreEmulatorUrl: `http://${rawFs.trim()}`,
  };
}
