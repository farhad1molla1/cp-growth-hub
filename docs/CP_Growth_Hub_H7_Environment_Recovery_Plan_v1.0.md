# CP Growth Hub — H7 Environment Separation & Recovery Plan
**Document ID:** H7  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 hardening  
**Parent baseline:** System Architecture v1.1 §13, H1–H6 v1.0

---

## 1. Environment separation

| Environment | Firebase Project ID | Purpose | Data allowed | Billing / Plan |
|---|---|---|---|---|
| **Local / Emulator** | `demo-cp-growth-hub` | Automated Security Rules & dev testing (100% offline) | Synthetic test fixtures only | None (local) |
| **Test / Staging** *(optional before prod)* | Separate non-prod project (e.g. `cp-growth-hub-dev`) | Manual E2E verification, mobile/desktop QA | Synthetic / test accounts only | Spark (free tier) |
| **Production** *(requires explicit approval)* | Separate prod project (e.g. `cp-growth-hub-prod`) | Live small-team workspace | Real team accounts & data | Spark (free tier) |

Rules:
1. Automated tests **always** target `demo-cp-growth-hub` on localhost. Never point CI or Vitest at a hosted Firebase project.
2. Production deployment requires explicit Product Owner approval and verified H1–H9 gates.
3. No service account keys, `.env.local`, or private configs are committed to Git. Public web app config values use environment variables (`.env.example` holds safe placeholders only).
4. Re-verify Firebase Spark plan quotas, Auth email verification limits, and Firestore read/write/storage limits immediately prior to any hosted setup.

---

## 2. Outage, quota exhaustion & failure handling

Because Firebase Spark has **no uptime SLA** and strict daily quotas:
- **Firestore unavailable / quota exceeded:** Display a clear service-unavailable or retry-later state. Never silently simulate successful writes or fall back to broad reads.
- **Auth email verification quota hit:** Show a safe message instructing the user to wait before requesting another verification email.
- **Persistent client cache disabled:** In v0.1, offline mode is intentionally disabled; users see a connectivity message rather than stale cached private data.
- **Codeforces outage (v0.2+):** Out of scope for v0.1; later versions use stale-cache fallback and manual refresh throttling.

---

## 3. Backup, export & recovery expectations

> **Important limitation:** Firebase Spark does **not** include automated managed Firestore backups or Point-in-Time Recovery (PITR). Do not claim automatic backups exist.

| Scenario | v0.1 Expectation | Operator / Owner action |
|---|---|---|
| Accidental deletion of `PERSONAL` session | Not automatically recoverable | Confirm before delete in UI; v1.0 adds member self-export |
| Accidental deletion of `TEAM` session | Not automatically recoverable | Confirm before delete in UI; only Admin can delete team sessions |
| Corrupted/bad `firestore.rules` deploy | Roll back to previous Git commit & redeploy rules | Keep rules versioned and tested in CI before deploy |
| Lost/compromised Admin account | Recovery via Firebase Auth password reset or operator intervention | Operator manages `teamMembers/{uid}` out-of-band if strictly required |
| Secret committed to Git | Immediate stop | Revoke/rotate credential, scrub history; later commit alone is insufficient |

### Pre-production restore rehearsal (prior to v1.0 / live team use)
1. Re-run H5 operator bootstrap against a clean `demo-cp-growth-hub` or staging project.
2. Verify `firestore.rules` and `firestore.indexes.json` deploy cleanly from a tagged Git commit.
3. Document which operator(s) hold recovery access to the hosted Firebase Console.
4. Keep any future manual JSON exports strictly **outside** the Git repository (blocked by `.gitignore`: `exports/`, `dumps/`, `*.dump`).

---

## 4. Cross-check against Architecture v1.1 & H1–H6

- Preserves free-tier-only rule (no billing enablement).
- Preserves offline persistence disabled in v0.1 (H4 §5).
- Preserves operator-run Admin bootstrap (H5 §2).
- Does not invent automated backup guarantees.
