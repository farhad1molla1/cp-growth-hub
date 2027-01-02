export interface IsolatedAuthEmulatorConfig {
  projectId: string;
  authEmulatorUrl: string;
  firestoreHost: string;
  firestorePort: number;
}

const FORBIDDEN_PROJECT_IDS = new Set([
  'cp-growth-hub',
  'demo-cp-growth-hub',
]);

export function resolveIsolatedAuthEmulatorConfig(): IsolatedAuthEmulatorConfig {
  const rawFs = process.env['FIRESTORE_EMULATOR_HOST'];
  if (!rawFs || !rawFs.trim()) {
    throw new Error(
      'Refused Auth Emulator test run: FIRESTORE_EMULATOR_HOST is not set. ' +
        'Run via `npm run test:auth-emulator` (isolated ports 8089/9100, project demo-cp-growth-hub-auth-test).',
    );
  }
  const rawAuth = process.env['FIREBASE_AUTH_EMULATOR_HOST'];
  if (!rawAuth || !rawAuth.trim()) {
    throw new Error(
      'Refused Auth Emulator test run: FIREBASE_AUTH_EMULATOR_HOST is not set. ' +
        'Run via `npm run test:auth-emulator` (isolated ports 8089/9100, project demo-cp-growth-hub-auth-test).',
    );
  }

  const parsedFs = new URL(`http://${rawFs.trim()}`);
  const firestoreHost = parsedFs.hostname.replace(/^\[|\]$/g, '');
  const firestorePort = Number(parsedFs.port);
  if (!['127.0.0.1', 'localhost', '::1'].includes(firestoreHost)) {
    throw new Error(`Refused non-loopback FIRESTORE_EMULATOR_HOST="${rawFs}".`);
  }
  if (!Number.isInteger(firestorePort) || firestorePort <= 0 || firestorePort === 8080) {
    throw new Error(
      `Refused FIRESTORE_EMULATOR_HOST port ${firestorePort} (port 8080 is reserved for local dev).`,
    );
  }

  const parsedAuth = new URL(`http://${rawAuth.trim()}`);
  const authHost = parsedAuth.hostname.replace(/^\[|\]$/g, '');
  const authPort = Number(parsedAuth.port);
  if (!['127.0.0.1', 'localhost', '::1'].includes(authHost)) {
    throw new Error(`Refused non-loopback FIREBASE_AUTH_EMULATOR_HOST="${rawAuth}".`);
  }
  if (!Number.isInteger(authPort) || authPort <= 0 || authPort === 9099) {
    throw new Error(
      `Refused FIREBASE_AUTH_EMULATOR_HOST port ${authPort} (port 9099 is reserved for local dev).`,
    );
  }

  const projectId = (
    process.env['GCLOUD_PROJECT'] ||
    'demo-cp-growth-hub-auth-test'
  ).trim();
  if (!projectId.startsWith('demo-') || FORBIDDEN_PROJECT_IDS.has(projectId)) {
    throw new Error(
      `Refused Auth Emulator test run for project "${projectId}". ` +
        'Must use an isolated demo-* project ID distinct from production and demo-cp-growth-hub.',
    );
  }

  return {
    projectId,
    authEmulatorUrl: `http://${rawAuth.trim()}`,
    firestoreHost,
    firestorePort,
  };
}
