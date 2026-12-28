import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import {
  readFirebaseClientConfig,
  shouldConnectEmulators,
  type FirebaseClientConfig,
} from './config';

export interface FirebaseClient {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  cacheMode: 'memory';
  usingEmulators: boolean;
}

let cachedClient: FirebaseClient | null = null;
let emulatorsConnected = false;

/**
 * Initializes the singleton Firebase client with:
 * - Explicit memory-only Firestore cache (no IndexedDB / offline persistence).
 * - Explicit opt-in Emulator connection guarded to loopback hosts only.
 */
export function getFirebaseClient(
  overrideConfig?: FirebaseClientConfig,
): FirebaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const config = overrideConfig ?? readFirebaseClientConfig();

  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          apiKey: config.apiKey,
          authDomain: config.authDomain,
          projectId: config.projectId,
          appId: config.appId,
        });

  const auth = getAuth(app);

  // Offline persistence is explicitly disabled in v0.1 (H4 §5).
  const db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });

  const usingEmulators = shouldConnectEmulators(config);

  if (usingEmulators && !emulatorsConnected) {
    connectAuthEmulator(auth, config.authEmulatorUrl, {
      disableWarnings: true,
    });
    connectFirestoreEmulator(
      db,
      config.firestoreEmulatorHost,
      config.firestoreEmulatorPort,
    );
    emulatorsConnected = true;
  }

  cachedClient = {
    app,
    auth,
    db,
    cacheMode: 'memory',
    usingEmulators,
  };

  return cachedClient;
}
