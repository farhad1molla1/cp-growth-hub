# Firebase Client Integration (Reserved)

This directory is reserved for the upcoming v0.1 Firebase Authentication and Cloud Firestore integration milestone.

Required constraints from the approved baseline (H3, H4, H5, H7):
- Read public web config values from environment variables (`VITE_FIREBASE_*`); never commit `.env` or secrets.
- Disable Firestore web persistent offline cache in v0.1 (use in-memory cache only).
- Never store personal notes, progress, or invitation tokens in `localStorage` or `sessionStorage`.
- Cancel all active listeners and clear in-memory private state on sign-out and account switch.
- Treat Firestore Security Rules as authoritative; UI checks are never the security boundary.
