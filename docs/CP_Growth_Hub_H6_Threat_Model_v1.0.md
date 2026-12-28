# CP Growth Hub — H6 Threat Model (v0.1 Scope)
**Document ID:** H6  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 hardening  
**Parent baseline:** System Architecture v1.1 §10, H2–H5 v1.0

---

## 1. Trust boundaries

1. Browser / client ↔ Firebase Authentication
2. Browser / client ↔ Cloud Firestore Security Rules
3. Admin UI ↔ Team-owned administrative operations
4. `PERSONAL` data ↔ `TEAM` data
5. Local dev / CI / Git repository ↔ Secrets and configuration

*(External judge API boundary begins in v0.2.)*

---

## 2. Threat analysis matrix

| ID | Threat | Asset | Attacker capability | Mitigation | Residual risk | Test evidence |
|---|---|---|---|---|---|---|
| T-01 | Unauthorized Admin bootstrap or self-promotion | Team authority | Authenticated client tampering with SDK writes | Operator-run out-of-band bootstrap only; zero client rules for `teams` create or `role: 'admin'` grant/update | Operator credential compromise (mitigated by keeping creds off-repo) | H5 tests: bootstrap/self-promote deny |
| T-02 | Open Firebase Auth signup gaining team access | Team data | Uninvited person using public web API key | Auth ≠ membership; every team rule requires active `teamMembers/{uid}` | Spam Auth account creation on Spark quota | H5 tests: non-member deny all |
| T-03 | Invitation hijacking via unverified email | Team membership | Attacker registers invited email without owning inbox | Mandatory `request.auth.token.email_verified == true` + normalized email match | Attacker who compromises victim's email inbox | H5 tests: unverified & wrong-email deny |
| T-04 | Invitation enumeration | Invited emails, tokens | Authenticated non-member querying `invitations` | `list` denied to non-admins; opaque random ID (≥24 chars) required for `get` | Out-of-band link leaked by sender/recipient | H5 tests: non-admin `list` deny |
| T-05 | Invitation replay or race condition | Team membership integrity | Reusing or racing acceptance requests | Atomic batch/transaction with `get()`/`getAfter()`/`existsAfter()`; `teamMembers/{uid}` keyed by `uid` | None for single-invite replay | H5 tests: replay & concurrent deny |
| T-06 | Invitation role/team tampering | Authorization boundary | Crafted batch setting `role: 'admin'` or wrong `teamId` | Rules lock `role == 'member'` and exact `teamId` match to invite | None | H5 tests: role/team tamper deny |
| T-07 | Client clock manipulation | Invitation expiry | Skewing browser clock | Rules compare `expiresAt > request.time` (server time) | Minor clock skew on UI countdowns only | H5 tests: expired invite deny |
| T-08 | Unauthorized read of personal data (incl. by Admin) | Private practice history | Member or Admin issuing direct Firestore reads | Database-level separation (`users/{uid}/individualSessions/**`); owner-only rule | Owner device compromise | H5 tests: cross-user & Admin deny |
| T-09 | Shared session / problem list tampering | Team Practice integrity | Non-creator member editing problem list or another participant's status | Rules restrict problem edits to creator/Admin; status updates to own `uid` | Creator/Admin accidental edit (UI confirm in v0.1) | H5 tests: creator/other/admin cases |
| T-10 | Removed member retaining access | Team confidentiality | Former member reusing cached session or direct SDK call | `status: 'removed'` immediately fails `isActiveMember()`; persistent cache disabled; sign-out clears memory | Prior screenshots/exports (out of app control) | H5 tests: removed member deny |
| T-11 | Audit log tampering or secret leakage | Accountability & privacy | Admin editing/deleting logs or logging tokens/emails | Strict field allowlist (no emails/tokens/content); `update`/`delete` denied | Admin omitting optional client log on Spark (no server triggers) | H5 tests: audit immutable & non-admin deny |
| T-12 | Secret commit to Git | Firebase / Admin SDK creds | Accidental `git add` | Strict `.gitignore` created before any config; secret-scan discipline before push | Human error if `.gitignore` bypassed | Repo hygiene check |

---

## 3. Residual risks explicitly accepted under Spark

1. **Client-side audit logging is best-effort on Spark** (without Cloud Functions/triggers, a malicious Admin client could theoretically skip writing the `auditLogs` doc in the batch, though it cannot tamper with existing logs). If strict mandatory audit logging is required later, move Admin mutations behind a trusted backend with Product Owner approval.
2. **Public Firebase Auth signup endpoint** cannot be closed with blocking functions on Spark. Risk is contained because non-members have zero Firestore team access.
