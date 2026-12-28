# Firebase Client Integration

Centralized v0.1 Firebase Authentication and Cloud Firestore client foundation.

## Configuration

1. Copy `.env.example` to `.env.local` (never commit `.env` or `.env.local`).
2. Provide the public web configuration variables (`VITE_FIREBASE_*`).
3. For local development against the Firebase Emulator Suite, keep:
   - `VITE_USE_FIREBASE_EMULATORS=true`
   - `VITE_FIREBASE_PROJECT_ID=demo-cp-growth-hub`
   - Auth Emulator: `http://127.0.0.1:9099`
   - Firestore Emulator: `127.0.0.1:8080`

`readFirebaseClientConfig()` refuses to connect emulators to any non-loopback host, preventing accidental redirection of production traffic.

## Firestore Cache Policy (v0.1)

**Offline persistence is explicitly disabled.**

- Firestore is initialized with `initializeFirestore(app, { localCache: memoryLocalCache() })`.
- `persistentLocalCache` / IndexedDB persistence is **not** enabled.
- No service worker or offline caching is introduced.
- There is no accidental persistence fallback.

Per H4 §5, personal notes, progress, and invitation tokens must never be stored in `localStorage` or `sessionStorage`. On sign-out or account switch, active listeners are cancelled and in-memory state is cleared immediately.

## Security Boundary

- Firebase Auth account creation does **not** grant team membership.
- Email verification (`email_verified == true`) is mandatory before member access.
- Authoritative roles (`admin` | `member`) and membership status (`active` | `removed`) live in `teamMembers/{uid}` and are enforced by `firestore.rules`. Client checks are UX gates only.
