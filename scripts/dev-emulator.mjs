/**
 * Starts Firebase Auth + Firestore emulators (demo-cp-growth-hub),
 * idempotently seeds M0–M2 lessons into `team-local-dev`, and launches Vite
 * configured strictly for the local emulators without modifying `.env.local`.
 */

import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const AUTH_READY_URL = 'http://127.0.0.1:9099/';
const FIRESTORE_READY_URL = 'http://127.0.0.1:8080/';

async function waitForUrl(url, label, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(url);
      return;
    } catch {
      await delay(500);
    }
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

const isWin = process.platform === 'win32';
const emu = spawn(
  isWin ? 'firebase.cmd' : 'firebase',
  ['emulators:start', '--only', 'auth,firestore', '--project', 'demo-cp-growth-hub'],
  { stdio: 'inherit', shell: isWin },
);

let vite = null;
const shutdown = () => {
  if (vite && !vite.killed) vite.kill();
  if (!emu.killed) emu.kill();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await Promise.all([
    waitForUrl(AUTH_READY_URL, 'Auth emulator'),
    waitForUrl(FIRESTORE_READY_URL, 'Firestore emulator'),
  ]);

  const seeder = spawn('node', ['scripts/seed-local-emulator.mjs'], {
    stdio: 'inherit',
  });
  const seedCode = await new Promise((resolve) => seeder.on('exit', resolve));
  if (seedCode !== 0) {
    throw new Error(`seed-local-emulator.mjs exited with code ${seedCode}`);
  }

  vite = spawn(
    isWin ? 'npx.cmd' : 'npx',
    ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
    {
      stdio: 'inherit',
      shell: isWin,
      env: {
        ...process.env,
        VITE_USE_FIREBASE_EMULATORS: 'true',
        VITE_FIREBASE_API_KEY: 'demo-api-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'demo-cp-growth-hub.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'demo-cp-growth-hub',
        VITE_FIREBASE_APP_ID: '1:000000000000:web:demo',
        VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
        VITE_FIREBASE_FIRESTORE_EMULATOR_HOST: '127.0.0.1',
        VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: '8080',
      },
    },
  );
  vite.on('exit', (code) => {
    if (!emu.killed) emu.kill();
    process.exit(code ?? 0);
  });
} catch (err) {
  console.error('[dev:emulator] FAILED:', err);
  shutdown();
}
