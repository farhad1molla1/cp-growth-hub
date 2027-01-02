# CP Growth Hub — System Architecture v1.2 Proposal

> **STATUS: PROPOSED — NOT APPROVED**  
> This document is a **proposal only**. It does **NOT** supersede, replace, or modify the currently approved canonical baseline: **[CP_Growth_Hub_System_Architecture_v1.1.md](./CP_Growth_Hub_System_Architecture_v1.1.md) (28 December 2026)**.  
> No architectural change, Firestore Rules update, or new feature implementation is authorized until the Product Owner explicitly approves this proposal.

**Version:** 1.2-proposal  
**Date:** 31 December 2026  
**Repository:** `D:\CP Growth Hub` (`https://github.com/farhad1molla1/cp-growth-hub`)  
**Companion Documents:**
- [CP-Academia-Blueprint-v1.0.md](./CP-Academia-Blueprint-v1.0.md)
- [CP-Academia-v0.2-Implementation-Specification.md](./CP-Academia-v0.2-Implementation-Specification.md)

---

## 1. Summary of Currently Approved Architecture (v1.1)

The canonical v1.1 baseline (28 December 2026) established:
- **Product:** Private, small-team CP workspace (`Pulse`, `Arena`, `Connect`, `Growth`).
- **Stack:** React 19 + Vite + TypeScript + Tailwind CSS + Lucide + Firebase Auth (Email/Password) + Cloud Firestore + Firebase Hosting (**Spark / free tier only**).
- **No trusted backend:** Browser is untrusted; Firestore Security Rules are authoritative; no Cloud Functions assumed.
- **Privacy & roles:** `Admin` (team-owned operations only) and `Member` (personal data owner-only + team participation). Personal data is strictly owner-only (`PERSONAL` vs `TEAM` vs `CONSENTED_COPY` vs `SYSTEM`), offline IndexedDB persistence disabled (`memoryLocalCache()`).
- **Onboarding:** Operator-bootstrapped initial Admin; Admin-issued, single-use, email-bound, verified-email invitations only.
- **Roadmap (v1.1):**
  - `v0.1` — Private Team Core
  - `v0.2` — Judge-aware Practice (Codeforces public API)
  - `v0.3` — Connect (Lounge, discussions, session chat)
  - `v0.4` — Growth (Upsolve, Mistake Log, Revision Queue, Contest Debrief)
  - `v1.0` — Complete & Hardened Hub

---

## 2. Actual Current Implementation Status (Evidence-Based Snapshot)

Before proposing v1.2, this table records what is **already implemented** versus **proposed**:

| Capability | Current Status | Evidence (Repo Path) |
| --- | :---: | --- |
| Auth, invite-only signup, email verification, password reset | **Implemented** *(stale-token fix deployed live, uncommitted locally)* | `src/features/auth/AuthContext.tsx`, `SignInView.tsx`, `VerificationRequiredView.tsx`, `AccessRestrictedView.tsx`, `authHelpers.ts` |
| Invitations (issue/list/revoke/accept + shareable `?invite=` link) | **Implemented** | `src/features/invitations/service.ts`, `validation.ts`, `src/features/admin/TeamAdminView.tsx` |
| Team Member list & safe removal + `member_removed` audit log | **Implemented** | `src/features/admin/membersService.ts`, `src/features/admin/TeamAdminView.tsx` |
| Individual Practice (private owner-only sessions & problems) | **Implemented** | `src/features/practice/IndividualPracticeView.tsx`, `individualService.ts`, `individualValidation.ts` |
| Team Practice (shared sessions, problems, participant status) | **Implemented** | `src/features/practice/TeamPracticeView.tsx`, `teamService.ts`, `teamValidation.ts` |
| Team Challenges & 3-panel Solution Workspace (`CodeEditor`) | **Implemented (v0.1.5)** | `src/features/challenges/*` (`TeamChallengesView.tsx`, `ChallengeWorkspaceView.tsx`, `CodeEditor.tsx`) |
| Pulse (active count, team/own summary, max 2 active challenges) | **Implemented** | `src/features/pulse/PulseView.tsx`, `pulseService.ts` |
| Account & Light/Dark theme switcher | **Implemented** *(supersedes v1.1 "no theme switcher")* | `src/features/account/AccountView.tsx`, `src/lib/theme.ts`, `src/components/theme/*` |
| Firebase Hosting (`https://cp-growth-hub.web.app/`) | **Deployed live** *(`firebase.json` uncommitted locally)* | `firebase.json`, `dist/` |
| Editable `users/{uid}` `displayName` UI | **Partial** *(Rules exist, no UI)* | `firestore.rules:669-690` |
| Admin `auditLogs` viewer & invite reissue UI | **Partial** *(Rules exist, no UI)* | `firestore.rules:1036-1052` |
| Codeforces public API integration | **Not implemented** | `src/` scan: 0 hits |
| Connect (Lounge / chat) | **Not implemented** | `src/` scan: 0 hits |
| CP Academia (M0–M7, mastery, assessments, revision, mistakes) | **Proposed — not implemented** | This proposal |
| Official 3-member Team Contest workflow | **Proposed — not implemented** | `src/` scan: 0 hits |

---

## 3. Why Proposed v1.2 Changes Are Needed

Four real-world drivers have emerged since v1.1 was drafted:
1. **Completed additive v0.1.5 & UX evolutions:** Team Challenges, CodeMirror 6 Solution Workspace, Light/Dark theme, self-service invite-gated onboarding, Batch 2 Admin UX, and Firebase Hosting are already built and should be formally reflected in the architecture record.
2. **Structured learning gap:** Ad-hoc Individual/Team Practice works well, but beginners need a guided **M0–M7 curriculum**, dependency hints, curated problem bank, honest mastery levels, mistake journal, and revision schedule.
3. **Scaling past 3 learners:** Learning cohorts must support **any number of members**, while **official ICPC/IUPC team contests** remain a separate concept configured **per event** according to applicable official contest regulations (three contestants per team is typical, never hard-coded globally; multiple official teams allowed).
4. **Pulling core Growth concepts forward (without duplicating Arena):** v1.1 placed Upsolve, Mistake Log, and Revision Queue in `v0.4`. Under **CP Academia Foundation (`v0.2`)**, lightweight private versions integrate naturally *before* external judge-aware integrations or team chat (`Connect`).

---

## 4. Proposed Revised Roadmap *(PROPOSED — NOT APPROVED)*

| Stage | Proposed Scope | Change vs v1.1 |
| --- | --- | --- |
| **v0.1** *(Done)* | Private Team Core + self-service invite onboarding + Admin UX + Hosting + Light/Dark theme | Reflects actual shipped state |
| **v0.1.5** *(Done)* | Team Challenges + CodeMirror 6 Solution Workspace + Pulse active challenges | Formally recorded |
| **v0.2 (Proposed)** | **CP Academia Foundation:** M0–M7 curriculum, topic DAG, curated Problem Bank & resources, private progress (5 statuses + separate `needsUpsolve`), 4-dimension mastery, basic owner-only topic/milestone assessment records, mistake journal, lightweight revision schedule, Arena integration, lazy-loaded route | *Re-sequences private learning core ahead of judge-aware sync; excludes secure unseen assessment delivery* |
| **v0.3 (Proposed)** | **Independently Scoped Tracks (not required simultaneously):** *(a)* Judge-aware External Integrations (Codeforces public API adapter, manual refresh/caching/throttling); *(b)* Official Team Contest tracker (event-configured team sizes); *(c)* Secure unseen assessment delivery (if separately designed and approved) | *Keeps external APIs, official contests & secure assessment delivery cleanly separated from v0.2* |
| **v0.4 (Proposed)** | **Connect** (Team Lounge, discussions, session chat, contextual help) | *Moved from v0.3* |
| **v1.0 (Proposed)** | **Complete & Hardened Hub** (self-service export/deletion, audit-log viewer, profile `displayName`, full regression & recovery rehearsal) | Unchanged goal |

---

## 5. Integration Model (Zero Duplication)

```text
┌─────────────────────────────────────────────────────────────────┐
│                    CP Growth Hub AppShell                       │
│  Pulse   │   Arena (existing)   │   Academia (proposed, lazy)   │
│          │   - Individual       │   - Curriculum (M0–M7)        │
│          │   - Team Practice    │   - Problem Bank & Resources  │
│          │   - Challenges       │   - Private Mastery & Review  │
│          │   - Solution Editor  │   - Mistake Journal           │
└──────────┴──────────────────────┴───────────────────────────────┘
                         │ Reuses directly │
                         ▼                 ▼
       Auth / Invitations / Members   CodeEditor / UI Primitives
       (single source of truth)       (zero duplicate editors)
```

- **Shared services reused unchanged:** `AuthContext.tsx`, `access.ts`, `invitations/service.ts`, `admin/membersService.ts`, `lib/firebase/client.ts` (`memoryLocalCache()`), `lib/theme.ts`.
- **Shared components reused unchanged:** `AppShell` (`wide?: boolean`), `CodeEditor.tsx`, `StatePanel`, `StatusBadge`, `Button`, `Input`, `Select`, `Textarea`, `extractProblemHostname`.
- **Cross-module links (no duplicated CRUD):**
  - Academia topic → launches existing **Individual Practice** or **Team Practice** / **Team Challenges**.
  - Academia upsolving → opens existing **`CodeEditor`** / Solution Workspace pattern.
  - Pulse → may later show at most one compact **owner-only** private "Due for review" count (never team-visible).

---

## 6. Architectural Changes & Implications

1. **Additive Firestore collections (no breaking changes to v0.1/v0.1.5 paths):**
   - **Shared curriculum (`TEAM`, read: active members; write: Admin only):**
     - `teams/{teamId}/curriculumTopics/{topicId}`
     - `teams/{teamId}/problemBank/{problemId}`
     - `teams/{teamId}/learningResources/{resourceId}`
   - **Private learning state (`PERSONAL`, strictly owner-only — every user, including an Admin, accesses their own records; Admin role grants zero access to another member's data):**
     - `users/{uid}/academiaProgress/{topicId}`
     - `users/{uid}/academiaProblemStates/{problemId}`
     - `users/{uid}/mistakeLogs/{entryId}`
     - `users/{uid}/revisionItems/{itemId}`
     - `users/{uid}/academiaAssessments/{assessmentId}`
     - `users/{uid}/academiaSettings/preferences` *(learner-configurable revision intervals)*
2. **Code-splitting requirement:**
   - Current `index` bundle is `1,025.05 kB` (Vite >500 kB warning) because CodeMirror 6 is eagerly imported.
   - Proposed rule: **lazy-load `AcademiaView`** via `React.lazy` as a mandatory v0.2 requirement so Academia never inflates the initial bundle. Lazy-loading existing `ChallengeWorkspaceView` is a **separate future performance improvement** (not a mandatory Academia dependency).
3. **Flexible groups vs. Official team contests (event-configured):**
   - Team membership (`teamMembers`) and learning groups remain **unbounded**.
   - Future official contest records (`teams/{teamId}/officialContests/{contestId}`) store an event-specific team-size configuration (e.g., `maxTeamSize` / `requiredTeamSize`, with `3` as the typical ICPC/IUPC default — **not** hard-coded as a universal rule) and allow multiple official teams per contest.

---

## 7. Privacy, Security, Scalability & Firebase Spark Compatibility

| Area | Constraint / Guarantee |
| --- | --- |
| **Private learning data** | Lives strictly under `users/{uid}/...` with `allow read, write: if isAnyActiveMember() && request.auth.uid == uid;`. Every user (including an Admin) accesses **their own** personal data as owner; **Admin role grants zero access to another member's personal data**. |
| **Pulse & team docs** | Never store personal scores, weak topics, mistake counts, or mastery levels in `teams/{teamId}/...`. |
| **Unseen assessments** | Under Spark (no Cloud Functions), any client-readable problem text can be inspected in DevTools. No client-side answer keys, hidden tests, automated judging, or anti-cheat are claimed. Secure unseen assessment delivery is **outside v0.2** and requires a separately scoped future capability. |
| **Offline cache** | Preserve `memoryLocalCache()` — zero IndexedDB persistence of private learning records. |
| **Browser storage** | Keep only `cp-growth-hub:theme` (`localStorage`) and `cp-growth-hub:pending-invite` (`sessionStorage`). |
| **Spark quotas** | Bounded `limit()` queries on curriculum/logs; cache static curriculum metadata in React memory per session; avoid polling or real-time listeners on large lists. |
| **Member departure** | Removing a member sets `teamMembers/{uid}.status = 'removed'` and never deletes `users/{uid}/academia*`. |
| **Secrets** | Zero privileged keys or Admin SDK in frontend code. |

---

## 8. Unresolved Decisions & Risks

| ID | Decision / Risk | Status |
| --- | --- | :---: |
| **U1** | Unseen assessment delivery strategy under Spark (off-platform link vs. operator-timed release doc) | Unresolved |
| **U2** | Whether `removed` members should gain read-only self-service export of `users/{uid}/*` in v1.0 | Unresolved |
| **U3** | Curriculum editor permissions: Admin-only vs. optional `curator` capability | Unresolved (recommend Admin-only first) |
| **U4** | Exact `displayName` editing on `users/{uid}` (to stop `email.split('@')[0]` on shared solutions) | Unresolved |
| **U5** | Working-tree reconciliation: inspect and reconcile the 4 uncommitted live-deployed files (`firebase.json` + stale-token fix) safely without destroying user changes before starting v0.2 *(no Git operation is automatically authorized)* | Operator review needed |
| **R1** | Scope creep if Official Contests, Judge API, and Academia Core are built simultaneously | Mitigated by phased roadmap above |
| **R2** | Firestore Spark read-quota growth as member count scales beyond 10–20 | Mitigated by in-memory session caching & bounded queries |

---

*Reminder: This document is **PROPOSED — NOT APPROVED**. System Architecture v1.1 remains the authoritative approved baseline until the Product Owner signs off.*
