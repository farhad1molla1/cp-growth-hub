export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  useEmulators: boolean;
  authEmulatorUrl: string;
  firestoreEmulatorHost: string;
  firestoreEmulatorPort: number;
}

export type EnvRecord = Record<string, string | boolean | undefined>;

const DEFAULT_AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';
const DEFAULT_FIRESTORE_HOST = '127.0.0.1';
const DEFAULT_FIRESTORE_PORT = 8080;

function readString(env: EnvRecord, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function isLocalHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1'
  );
}

export function readFirebaseClientConfig(
  env: EnvRecord = import.meta.env as EnvRecord,
): FirebaseClientConfig {
  const useEmulators = readString(env, 'VITE_USE_FIREBASE_EMULATORS') === 'true';

  const apiKey = readString(env, 'VITE_FIREBASE_API_KEY');
  const authDomain = readString(env, 'VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = readString(env, 'VITE_FIREBASE_PROJECT_ID');
  const appId = readString(env, 'VITE_FIREBASE_APP_ID');

  const missing: string[] = [];
  if (!apiKey) missing.push('VITE_FIREBASE_API_KEY');
  if (!authDomain) missing.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!projectId) missing.push('VITE_FIREBASE_PROJECT_ID');
  if (!appId) missing.push('VITE_FIREBASE_APP_ID');

  if (missing.length > 0) {
    throw new Error(
      `Missing required Firebase configuration: ${missing.join(', ')}. Copy .env.example to .env.local and provide values.`,
    );
  }

  const authEmulatorUrl =
    readString(env, 'VITE_FIREBASE_AUTH_EMULATOR_URL') ||
    DEFAULT_AUTH_EMULATOR_URL;
  const firestoreEmulatorHost =
    readString(env, 'VITE_FIREBASE_FIRESTORE_EMULATOR_HOST') ||
    DEFAULT_FIRESTORE_HOST;
  const rawPort = readString(env, 'VITE_FIREBASE_FIRESTORE_EMULATOR_PORT');
  const firestoreEmulatorPort = rawPort
    ? Number.parseInt(rawPort, 10)
    : DEFAULT_FIRESTORE_PORT;

  if (useEmulators) {
    if (!isLocalHost(firestoreEmulatorHost)) {
      throw new Error(
        `Refusing to connect Firestore Emulator to non-local host: ${firestoreEmulatorHost}.`,
      );
    }
    if (
      !Number.isInteger(firestoreEmulatorPort) ||
      firestoreEmulatorPort <= 0 ||
      firestoreEmulatorPort > 65535
    ) {
      throw new Error(
        `Invalid Firestore Emulator port: ${rawPort || String(firestoreEmulatorPort)}.`,
      );
    }
    let parsedAuthUrl: URL;
    try {
      parsedAuthUrl = new URL(authEmulatorUrl);
    } catch {
      throw new Error(`Invalid Auth Emulator URL: ${authEmulatorUrl}.`);
    }
    if (!isLocalHost(parsedAuthUrl.hostname)) {
      throw new Error(
        `Refusing to connect Auth Emulator to non-local host: ${parsedAuthUrl.hostname}.`,
      );
    }
  }

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    useEmulators,
    authEmulatorUrl,
    firestoreEmulatorHost,
    firestoreEmulatorPort,
  };
}

export function shouldConnectEmulators(config: FirebaseClientConfig): boolean {
  return (
    config.useEmulators &&
    isLocalHost(config.firestoreEmulatorHost)
  );
}
