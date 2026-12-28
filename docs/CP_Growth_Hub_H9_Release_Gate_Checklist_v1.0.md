# CP Growth Hub — H9 v0.1 Release Gate Checklist
**Document ID:** H9  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline checklist (gate **NOT YET PASSED**)  
**Parent baseline:** System Architecture v1.1 §17–18, H1–H8 v1.0

---

## 1. Hard prerequisites before starting v0.1 frontend implementation

- [x] Git initialized locally on `main` with strict `.gitignore`
- [x] Baseline docs (`System Architecture v1.1`, `H1 v1.0`) preserved verbatim in `/docs`
- [x] H2–H6 documentation drafted and cross-checked against baseline
- [x] H7–H9 documentation drafted and cross-checked against baseline
- [x] `firestore.rules`, `firebase.json`, `firestore.indexes.json`, and H5 test suite authored
- [x] **P0 Gate:** `npm run typecheck:tests` passes *(exit code 0, 0 TypeScript errors)*
- [x] **P0 Gate:** `npm run test:rules` runs against local Firestore Emulator (`demo-cp-growth-hub`) with **100% pass rate** *(1 test file, 21 passed, 0 failed)*
- [x] Product Owner reviews and approves H1–H9 baseline before frontend scaffolding *(approved 28 Dec 2026)*

---

## 2. v0.1 feature & E2E release criteria (prior to any v0.1 release acceptance)

### Security & privacy gates (any failure blocks release)
- [ ] Unauthenticated visitor sees auth entry only; zero team data accessible
- [ ] Authenticated non-member has zero access to team data, `invitations` list, `auditLogs`, and `individualSessions`
- [ ] Operator-run Admin bootstrap documented and rehearsed; zero client-side `admin` creation/promotion paths
- [ ] Mandatory `email_verified == true` enforced on non-admin invitation `get` and acceptance
- [ ] v0.1 invitations enforce `role: 'member'` only
- [ ] Atomic acceptance prevents replay, expiry bypass, wrong email, role/team tampering, and concurrent double-use
- [ ] Admin cannot read, modify, export, or delete members' `PERSONAL` data (`individualSessions`)
- [ ] Team Practice shared problem list editable only by session creator (active member) or Team Admin
- [ ] Participant can modify only their own shared status
- [ ] Removed member immediately loses access to all team data
- [ ] Firestore web persistent offline cache confirmed **disabled**
- [ ] No personal notes/progress/tokens stored in `localStorage`/`sessionStorage`
- [ ] Sign-out and account switch cancel listeners and clear all in-memory private state
- [ ] `auditLogs` contain metadata only (no emails, tokens, passwords, or private notes)

### Functional, UX & reliability gates
- [ ] All H1 v0.1 journeys (J-01 through J-09) verified end-to-end
- [ ] TypeScript typecheck, lint, unit/component tests, Rules Emulator tests, and production build all pass
- [ ] Loading, empty, error, and permission-denied states verified
- [ ] Desktop and narrow mobile layouts verified (keyboard focus, semantic labels, adequate contrast, destructive confirmations)
- [ ] No unapproved scope creep (no Codeforces API, chat/Lounge, Growth workflows, PWA, leaderboards, or paid services)

---

## 3. Known v0.1 limitations (documented honestly)

1. Free-tier Firebase Spark has no uptime SLA and no automated managed backups/PITR.
2. Public Firebase Auth signup endpoint cannot be blocked with server triggers on Spark (contained because non-members have zero Firestore team access).
3. Client-side `auditLogs` writes are best-effort on Spark (append-only, immutable once written, but no server trigger enforces mandatory logging).
4. Re-joining after member removal (`status: 'removed'`) requires operator intervention or a future v0.2+ schema update.
5. No self-service account export/deletion yet (scheduled for v1.0).

---

## 4. Rollback expectations

- **Frontend Hosting rollback:** Redeploy previous known-good release via Firebase Hosting release history or tagged Git commit.
- **Firestore Rules rollback:** Revert `firestore.rules` to previous passing Git commit, verify `npm run test:rules`, and redeploy rules only.
- **Data rollback:** Manual operator intervention only (no automatic PITR on Spark); avoid destructive schema migrations in v0.1.

---

## 5. Approval sign-off

| Gate | Approver | Date | Status |
|---|---|---|---|
| H5 Emulator proof passed | Engineering / Test output | 28 Dec 2026 | **PASSED** (1 test file, 21 passed, 0 failed) |
| H1–H9 baseline review | Product Owner | 28 Dec 2026 | **APPROVED** |
| v0.1 production deploy authorization | Product Owner | Pending | Open |
