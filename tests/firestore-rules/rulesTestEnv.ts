import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';

export interface IsolatedRulesEmulatorConfig {
  projectId: string;
  host: string;
  port: number;
}

const FORBIDDEN_PROJECT_IDS = new Set([
  'cp-growth-hub',
  'demo-cp-growth-hub',
]);

const FORBIDDEN_LOCAL_DEV_PORT = 8080;

/**
 * Validates that Firestore Rules tests run strictly against an explicitly
 * configured, isolated loopback emulator endpoint and distinct demo project ID.
 *
 * Refuses to run when:
 * - `FIRESTORE_EMULATOR_HOST` is missing (never falls back to port 8080).
 * - Host is not loopback (`127.0.0.1`, `localhost`, `::1`).
 * - Port is `8080` (the normal local development emulator port).
 * - Project ID is not a `demo-*` project, or matches production / local dev.
 */
export function resolveIsolatedRulesEmulatorConfig(): IsolatedRulesEmulatorConfig {
  const rawHost = process.env['FIRESTORE_EMULATOR_HOST'];
  if (!rawHost || !rawHost.trim()) {
    throw new Error(
      'Refused Firestore Rules test run: FIRESTORE_EMULATOR_HOST is not set. ' +
        'Run via `npm run test:rules` (isolated port 8088, project demo-cp-growth-hub-rules).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(`http://${rawHost.trim()}`);
  } catch {
    throw new Error(
      `Refused Firestore Rules test run: invalid FIRESTORE_EMULATOR_HOST="${rawHost}".`,
    );
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(
      `Refused Firestore Rules test run: non-loopback FIRESTORE_EMULATOR_HOST="${rawHost}".`,
    );
  }

  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `Refused Firestore Rules test run: invalid port in FIRESTORE_EMULATOR_HOST="${rawHost}".`,
    );
  }

  if (port === FORBIDDEN_LOCAL_DEV_PORT) {
    throw new Error(
      `Refused Firestore Rules test run against port ${FORBIDDEN_LOCAL_DEV_PORT} ` +
        '(reserved for the local development emulator). Use an isolated alternate port such as 8088.',
    );
  }

  const projectId = (
    process.env['RULES_TEST_PROJECT_ID'] ||
    process.env['GCLOUD_PROJECT'] ||
    'demo-cp-growth-hub-rules'
  ).trim();

  if (!projectId.startsWith('demo-') || FORBIDDEN_PROJECT_IDS.has(projectId)) {
    throw new Error(
      `Refused Firestore Rules test run for project "${projectId}". ` +
        'Must use an isolated demo-* project ID distinct from production and demo-cp-growth-hub.',
    );
  }

  return { projectId, host, port };
}

export async function createIsolatedRulesTestEnv(
  rules: string,
): Promise<RulesTestEnvironment> {
  const { projectId, host, port } = resolveIsolatedRulesEmulatorConfig();
  return initializeTestEnvironment({
    projectId,
    firestore: { rules, host, port },
  });
}

export async function clearIsolatedFirestore(
  testEnv: RulesTestEnvironment,
): Promise<void> {
  // Re-verify endpoint isolation immediately before every destructive clear.
  resolveIsolatedRulesEmulatorConfig();
  await testEnv.clearFirestore();
}
