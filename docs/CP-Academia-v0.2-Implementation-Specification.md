# CP Academia — v0.2 Implementation Specification

**Status:** Draft specification — **implementation not authorized**  
**Version:** 0.2-draft  
**Date:** 31 December 2026  
**Parent Project:** CP Growth Hub (`D:\CP Growth Hub`)  
**Canonical Approved Architecture:** [CP_Growth_Hub_System_Architecture_v1.1.md](./CP_Growth_Hub_System_Architecture_v1.1.md)  
**Companion Docs:**
- [CP-Academia-Blueprint-v1.0.md](./CP-Academia-Blueprint-v1.0.md)
- [System-Architecture-v1.2-Proposal.md](./System-Architecture-v1.2-Proposal.md) *(PROPOSED — NOT APPROVED)*

---

## 1. Scope & Exclusions

### In Scope (CP Academia v0.2 Foundation)
1. **Curriculum browser (M0–M7)** with topic list, learning goals, and non-blocking prerequisite badges (DAG validation).
2. **Curated Problem Bank & Learning Resources** (M0: 8–10 custom C++ readiness exercises; M1–M7 compact CSES starting set; external URLs with safe `http(s)` validation).
3. **Owner-only Individual Progress & 4-Dimension Mastery** (Levels 0–4; 5 distinct problem statuses preserving hint vs. editorial + separate `needsUpsolve` flag).
4. **Owner-only Basic Topic & Milestone Assessment Records** (self-recorded evidence across the 4 mastery dimensions; **no** answer keys, hidden tests, automated judging, or anti-cheat).
5. **Owner-only Mistake Journal** (primary category + optional secondary categories, lesson, optional problem/solution link).
6. **Owner-only Lightweight Revision Schedule** (client-computed intervals, manual mark-reviewed/snooze).
7. **Clean Arena integration links** (launch existing Individual Practice / Team Practice / Team Challenges; reuse `CodeEditor` for upsolving notes/code).
8. **Admin-only curriculum seeding/editing UI** (minimal CRUD for topics, core problems, resources).

### Explicitly Out of Scope (v0.2)
- Official ICPC/IUPC team contest registration/standings (deferred to v0.3 proposal; must use event-specific team-size configuration, not a hard-coded universal `3`).
- Secure unseen assessment delivery, problem secrecy, client-side answer keys, hidden tests, anti-cheat, or automated grading (not guaranteed on Firebase Spark).
- Codeforces / CSES / AtCoder API syncing or code execution (separate proposed **v0.3** judge-aware track).
- Multi-attempt event history logs, automated stopwatches, or standalone transfer-task scoring engines (deferred; summary fields only in v0.2).
- Chat, Team Lounge, discussions, notifications (`Connect`).
- Leaderboards, points, XP, streaks, peer rankings, or Admin browsing of private learner data.
- PWA/offline mode or IndexedDB persistence.

---

## 2. Existing Components & Services to Reuse (No Duplication)

| Existing Path | Reused For | Changes Needed? |
| --- | --- | :---: |
| `src/features/auth/AuthContext.tsx` | Current `access` (`uid`, `teamId`, `role`, active check) | None |
| `src/features/auth/access.ts` | Membership types (`TeamRole`, `AccessState`) | None |
| `src/lib/firebase/client.ts` | `getFirebaseClient().db` (`memoryLocalCache()`) | None |
| `src/components/layout/AppShell.tsx` | Sidebar/mobile drawer + `wide` mode | None |
| `src/components/ui/Button.tsx`, `Input.tsx`, `Select.tsx`, `Textarea.tsx`, `StatePanel.tsx`, `StatusBadge.tsx` | All Academia UI states & forms | None |
| `src/features/challenges/CodeEditor.tsx` | Reusable CodeMirror 6 editor for upsolving/code snippets | None |
| `src/features/challenges/challengeValidation.ts` | `CHALLENGE_PLATFORMS`, URL & problem-statement length constants | Import directly (or extract later) |
| `src/features/practice/practiceHelpers.ts` | `extractProblemHostname(url)` safe hostname display | None |
| `src/app/navigation.ts` & `src/app/App.tsx` | Add `academia` route (lazy-loaded) | Minimal additive edit |

---

## 3. Proposed New Files & Minimal Module Structure

```text
src/features/academia/
  academiaValidation.ts     # Pure types, enums, DAG cycle check, field validators, mastery calc
  academiaService.ts        # Firestore CRUD for curriculum, bank, resources, private progress, assessments, mistakes & revision
  AcademiaView.tsx          # Top-level tabs: Curriculum | Problem Bank | Review & Mistakes | Progress
  TopicDetailPanel.tsx      # Resources, core problems, prerequisites, Arena links, private mastery control
  MistakeJournalPanel.tsx   # Owner-only mistake list & create/edit/delete form
  RevisionQueuePanel.tsx    # Owner-only due/upcoming revision items
tests/auth/
  academia-unit.test.ts     # Pure validation, DAG cycle check, mastery calculation, interval math
tests/auth-emulator/
  academia-flows.test.ts    # Full Auth + Firestore Emulator allow/deny & lifecycle tests
tests/firestore-rules/
  academia-rules.test.ts    # Positive & negative Rules tests (no cross-user Admin access!)
```

---

## 4. Proposed Firestore Data Model & Ownership

Every document includes `schemaVersion: 1`. Timestamp contracts are separated strictly:
- **Audit timestamps** (`createdAt`, `updatedAt`, assessment `recordedAt`): use Firestore **`serverTimestamp()`**.
- **Scheduling & event timestamps** (`reviewAt`, `dueAt`, `firstAttemptAt`): use a **concrete client-generated UTC Firestore `Timestamp`**. Never perform arithmetic on a `serverTimestamp()` sentinel. Client-computed timestamps depend on the client clock and are not trusted server-side scheduling/audit clocks under Firebase Spark.

### A. Shared Curriculum Collections (`TEAM` — Read: Active Members; Write: Admin Only)

1. **`teams/{teamId}/curriculumTopics/{topicId}`**
   - `teamId`: string (immutable, `== teamId`)
   - `milestoneId`: `'M0' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7'`
   - `title`: string (`1–120` chars, non-blank)
   - `summary`: string (`1–600` chars, non-blank)
   - `prerequisiteTopicIds`: string[] (`<= 10` items; DAG verified in validator)
   - `order`: int (`>= 0`)
   - `createdBy`: string (immutable)
   - `createdAt`, `updatedAt`: timestamp
   - `schemaVersion`: `1`

2. **`teams/{teamId}/problemBank/{problemId}`**
   - `teamId`: string (immutable)
   - `milestoneId`: `'M0'..'M7'`
   - `topicIds`: string[] (`1–6` items)
   - `prerequisiteTopicIds`: string[] (`0–10` items; optional topic-level prerequisites)
   - `title`: string (`1–160` chars, non-blank)
   - `platform`: `ChallengePlatform` (`'codeforces' | 'leetcode' | 'cses' | 'atcoder' | 'codechef' | 'other'`)
   - `externalId`: string (`0–40` chars, e.g. `'1068'`)
   - `url`: string (`0–500` chars, empty or `http(s)://`)
   - `difficultyBand`: `'foundational' | 'core' | 'stretch'`
   - `learningGoal`: string (`1–300` chars, non-blank)
   - **Custom exercise statement fields (used for M0 custom C++ exercises; empty strings for external URL-based CSES tasks):**
     - Rendering policy: **plain text or a strictly restricted safe-Markdown subset** (headings, paragraphs, bold/italic, inline code, fenced code blocks, ordered/unordered lists). **Raw HTML is strictly disabled**; unsafe URL schemes are rejected.
     - `statement`: string (`0–4000` chars)
     - `inputSpec`: string (`0–1000` chars)
     - `outputSpec`: string (`0–1000` chars)
     - `constraints`: string (`0–1000` chars)
     - `sampleInput`: string (`0–1000` chars)
     - `sampleOutput`: string (`0–1000` chars)
   - `order`: int (`>= 0`)
   - `createdBy`: string (immutable)
   - `createdAt`, `updatedAt`: timestamp
   - `schemaVersion`: `1`
   - **Invariant:** Unseen assessment problems **never** reside in this collection.

3. **`teams/{teamId}/learningResources/{resourceId}`**
   - `teamId`: string (immutable)
   - `topicId`: string (`1–128` chars)
   - `title`: string (`1–160` chars, non-blank)
   - `url`: string (`1–500` chars, valid `http(s)://`)
   - `kind`: `'article' | 'book_chapter' | 'reference' | 'video'`
   - `order`: int (`>= 0`)
   - `createdBy`: string (immutable)
   - `createdAt`, `updatedAt`: timestamp
   - `schemaVersion`: `1`

### B. Private Learning Collections (`PERSONAL` — Owner-Only; No Cross-User Admin Access)

4. **`users/{uid}/academiaProgress/{topicId}`**
   - `ownerUid`: string (immutable, `== uid`)
   - `topicId`: string (immutable, `== topicId`)
   - `dimensions`: map `{ conceptual: 0..4, implementation: 0..4, independent: 0..4, transfer: 0..4 }`
   - `overallLevel`: int (`0..4`, derived honestly — **never** inflated by assisted-only work)
   - `status`: `'not_started' | 'learning' | 'assisted' | 'practicing' | 'independent' | 'transfer_ready'`
   - `privateNote`: string (`0–1000` chars)
   - `updatedAt`: timestamp
   - `schemaVersion`: `1`
   - *Snapshot contract (v0.2):* `academiaProgress/{topicId}` stores the learner's **current** topic mastery snapshot. `academiaAssessments/{assessmentId}` stores **historical evidence records**. There is **no** automatic averaging, weighted scoring, or problem-count-based mastery formula. When a learner saves or reviews a topic assessment, the UI offers an explicit action to update/confirm the `academiaProgress` snapshot using those reviewed dimensions and recomputed `overallLevel` (all strictly private and owner-only).

5. **`users/{uid}/academiaProblemStates/{problemId}`**
   - `ownerUid`: string (immutable, `== uid`)
   - `problemId`: string (immutable, `== problemId`)
   - `status`: `'not_started' | 'attempted' | 'solved_independently' | 'solved_with_hint' | 'solved_after_editorial'`
   - `assistanceType`: `'none' | 'hint' | 'editorial' | 'teammate_walkthrough'`
   - **Status ↔ assistance validation invariants (reject conflicting pairs; keep 5 primary statuses):**
     - `solved_independently` **requires** `assistanceType: 'none'`.
     - `solved_with_hint` accepts **`'hint'` or `'teammate_walkthrough'`** (both remain assisted evidence).
     - `solved_after_editorial` **requires** `assistanceType: 'editorial'` (remains a distinct primary status).
     - Non-solved statuses (`not_started`, `attempted`) must **never** be interpreted as independent achievement regardless of `assistanceType`.
   - `needsUpsolve`: bool *(tracked separately from primary status)*
   - `firstAttemptAt`: timestamp | null *(optional concrete client-generated UTC `Timestamp` recording when the learner first attempted the problem; may be backfilled manually)*
   - `solvingTimeMinutes`: int | null (`>= 0`, total solving time)
   - `wrongSubmissions`: int | null (`>= 0`)
   - `mistakeCategories`: string[] *(optional subset of the 10-category mistake taxonomy defined in #6 below; max 5 items)*
   - `explanation`: string (`0–2000` chars, concise learning takeaway / explanation)
   - `upsolveCode`: string (`0–20000` chars, optional private draft via reused `CodeEditor` — **never** written to shared Team Challenge solution docs)
   - `upsolveLanguage`: `SolutionLanguage` *(optional, defaults to `'cpp'`)*
   - `updatedAt`: timestamp
   - `schemaVersion`: `1`
   - *Explicitly deferred (not in v0.2):* full multi-attempt event history logs, live stopwatch timers, and standalone transfer-task linking/scoring (transfer evidence is recorded via the `transfer` dimension on topic/milestone assessments).

6. **`users/{uid}/mistakeLogs/{entryId}`**
   - `ownerUid`: string (immutable, `== uid`)
   - `topicId`: string (`0–128` chars)
   - `problemId`: string (`0–128` chars)
   - `primaryCategory`: `'conceptual_gap' | 'observation_mistake' | 'algorithm_selection' | 'complexity_analysis' | 'implementation_bug' | 'edge_case' | 'overflow' | 'debugging' | 'proof_reasoning' | 'contest_execution'`
   - `secondaryCategories`: string[] *(optional subset of taxonomy, `<= 3` items)*
   - `summary`: string (`1–200` chars, non-blank)
   - `lesson`: string (`1–1000` chars, non-blank)
   - `createdAt`, `updatedAt`: timestamp
   - `schemaVersion`: `1`

7. **`users/{uid}/revisionItems/{itemId}`**
   - `ownerUid`: string (immutable, `== uid`)
   - `topicId`: string (`1–128` chars)
   - `problemId`: string (`0–128` chars)
   - `intervalDays`: int (`1..90`)
   - `reviewAt`: timestamp | null *(concrete client-generated UTC `Timestamp` captured when a review is recorded; `null` on newly created items)*
   - `dueAt`: timestamp *(concrete client-generated UTC `Timestamp`; calculated from `reviewAt + intervalDays` after each review)*
   - `reviewCount`: int (`>= 0`)
   - `lastOutcome`: `'confident' | 'partial' | 'still_shaky' | null`
   - `status`: `'due' | 'completed' | 'snoozed'`
     - `'due'`: scheduled and awaiting review.
     - `'snoozed'`: temporarily deferred by learner until `dueAt`. **Once `dueAt <= now`, the client treats the item as effectively due in the Due Queue without requiring any cron job or background write.**
     - `'completed'`: learner intentionally retired the item from active revision (no longer shown in Due Queue unless manually reopened). **Reopening** restores `status: 'due'` while **preserving** existing `intervalDays`, `dueAt`, `reviewCount`, and `lastOutcome` (no automatic recalculation or migration).
   - `createdAt`, `updatedAt`: timestamp *(audit timestamps via `serverTimestamp()`)*
   - `schemaVersion`: `1`

8. **`users/{uid}/academiaAssessments/{assessmentId}`**
   - `ownerUid`: string (immutable, `== uid`)
   - `kind`: `'topic' | 'milestone'` *(secure `'unseen'` delivery is outside v0.2)*
   - `targetId`: string (`topicId` or `'M0'..'M7'`)
   - `dimensions`: map `{ conceptual: 0..4, implementation: 0..4, independent: 0..4, transfer: 0..4 }`
   - `assisted`: bool
   - `reflection`: string (`0–1000` chars) — captures unfamiliar/transfer-task context, learner approach or observed performance, and resulting takeaway *(no standalone transfer-task scoring engine in v0.2)*
   - `recordedAt`: timestamp
   - `schemaVersion`: `1`

9. **`users/{uid}/academiaSettings/preferences`** *(single minimal owner-only settings doc)*
   - `ownerUid`: string (immutable, `== uid`)
   - `revisionIntervalsDays`: int[] *(default: `[1, 3, 7, 14, 30, 60]`; length `1..8`, positive integers, strictly ascending, each `<= 90`)*
   - `updatedAt`: timestamp
   - `schemaVersion`: `1`
   - *Change semantics:* Updating `revisionIntervalsDays` **preserves** existing revision items' current `intervalDays` and `dueAt`; the new sequence applies to **future** scheduling unless the learner manually adjusts an item.

> **Unresolved schema note:** Exact seeding workflow for the initial ~32–40 core CSES problems (Admin UI import JSON vs. manual entry) is **unresolved** — do not build a privileged Admin SDK script unless explicitly approved.

---

## 5. Firestore Access-Control Expectations *(Future Rules — Not Applied)*

- **Shared curriculum / problem bank / resources:**
  - `allow read: if isActiveMemberFast(teamId);`
  - `allow create, update, delete: if isTeamAdminFast(teamId) && ...;` (strict allowlists, URL validation, immutable `createdBy`/`createdAt`/`schemaVersion`, `updatedAt == request.time`).
- **All 6 `users/{uid}/academia*` personal paths (`academiaProgress`, `academiaProblemStates`, `mistakeLogs`, `revisionItems`, `academiaAssessments`, `academiaSettings/preferences`):**
  - `allow read, create, update, delete: if isAnyActiveMember() && request.auth.uid == uid;`
  - Strict field allowlists, `ownerUid == request.auth.uid`, immutable `ownerUid`/`createdAt`/`schemaVersion`, `updatedAt == request.time`.
  - **Every user (including an Admin) may read/write their own documents as owner. Admin role grants ZERO read, list, update, export, or delete access to another member's personal documents.**
- **Removed members:** Existing `isAnyActiveMember()` gate blocks access immediately without deleting personal documents. *(Unresolved v1.0 decision: whether removed members get read-only export later.)*
- **Pulse isolation:** No private Academia fields may be added to `teams/{teamId}` or shared counters.

---

## 6. UI Structure & Navigation

- **Route:** Add `id: 'academia'`, `label: 'Academia'`, `group: 'workspace'` in `src/app/navigation.ts` (**mandatory** lazy-load via `React.lazy` + `Suspense` fallback using `StatePanel` `kind="loading"`). Lazy-loading existing `ChallengeWorkspaceView` is a separate future performance task, not a v0.2 Academia dependency.
- **4 focused tabs inside `AcademiaView`** (reusing the accessible keyboard `tablist` pattern from `ArenaView.tsx`):
  1. **Curriculum** — M0–M7 milestone filter/list, topic cards showing *private* mastery badge (`Level 0–4`), prerequisite readiness hint (non-blocking), **Milestone Detail** action (`"Record Milestone Assessment"`), and **Topic Detail** panel (`"Record Topic Assessment"`).
  2. **Problem Bank** — Filter by Milestone / Topic / Difficulty band / *My Status* (joined client-side from private `academiaProblemStates`), safe external links via `extractProblemHostname`, inline rendering for M0 plain-text/safe-Markdown statements (never raw HTML), and private problem-state + upsolve drawer reusing `CodeEditor`.
  3. **Review & Mistakes** — Two clean sub-panels: *Due for Review* (client-sorted by `dueAt`, with outcome buttons `Confident` / `Partial` / `Still shaky`, manual **Snooze** default `+2d`, and manual due-date picker) and *Mistake Journal* (owner-only CRUD).
  4. **My Progress** — Owner-only 4-dimension mastery overview across M0–M7 plus private assessment history (zero peer comparison, zero team rankings, explicitly distinguishing *Assisted* vs. *Independent*).
- **Empty, loading, error states:** Reuse `StatePanel` consistently. Admin sees an inline `"Add topic"` / `"Add problem"` control only inside Curriculum / Problem Bank tabs.

---

## 7. Mastery & Revision Logic (Pure Helpers in `academiaValidation.ts`)

- **Honest level calculation helper (`computeHonestOverallLevel`):**
  - Input: `{ conceptual, implementation, independent, transfer }` (each `0..4`) + `assistedOnly: boolean`.
  - **Definition & derivation of `assistedOnly`:**
    - *Assisted evidence:* problem states with `solved_with_hint` / `solved_after_editorial`, any record using `assistanceType: 'teammate_walkthrough'` (or `'hint'` / `'editorial'`), and assessments with `assisted === true`.
    - *Independent evidence:* problem states with `solved_independently` (enforced `assistanceType: 'none'`), and unassisted assessments (`assisted === false`) containing meaningful evidence (at least one dimension `> 0`). Non-solved statuses (`not_started`, `attempted`) never count as independent achievement.
    - `assistedOnly === true` **only** when meaningful evidence exists on the topic **and all of it is assisted** (zero independent evidence).
    - Once **any** independent evidence exists on the topic, `assistedOnly` **must be `false`** — historical use of hints or editorials never traps a topic at `Level 1`.
  - Exact evaluation order:
    1. If all 4 dimensions are `0` → **`Level 0` (Not demonstrated — no meaningful evidence)**.
    2. Else if `assistedOnly === true` → **`Level 1` (Assisted — never represented as independent mastery)**.
    3. Else if all 4 dimensions are `4` → **`Level 4` (Transfer-ready)**.
    4. Else if all 4 dimensions are `>= 3` → **`Level 3` (Independent — requires all four dimensions `>= 3`)**.
    5. Else → **`Level 2` (Developing independence)** *(e.g. `{ conceptual: 3, implementation: 3, independent: 2, transfer: 1 }` with `assistedOnly: false` evaluates to **Level 2**, never forced to Level 1).*
- **DAG cycle detector (`hasPrerequisiteCycle`):** DFS check run on topic create/update before saving.
- **Revision interval progression (`nextRevisionIntervalDays`, provisional):**
  - Reads learner's `users/{uid}/academiaSettings/preferences.revisionIntervalsDays` (fallback default: **`[1, 3, 7, 14, 30, 60]`**, strictly ascending, `1..90`).
  - Updating the preference sequence **preserves** existing items' current `intervalDays` and `dueAt`; no migration or background jobs are run.
  - A **newly created** revision item starts with the **first** configured interval (`revisionIntervalsDays[0]`).
  - Recording a review captures concrete client UTC `Timestamp` **`reviewAt`**, increments `reviewCount`, sets `lastOutcome`, selects the new `intervalDays`, sets `status: 'due'`, and computes `dueAt = reviewAt + intervalDays` (never performing arithmetic on `serverTimestamp()`):
    - **`confident`**: smallest configured interval **strictly greater** than the current `intervalDays`; if none exists, clamp to the largest configured interval.
    - **`partial`**: retain the current `intervalDays`.
    - **`still_shaky`**: reset to the **first** configured interval (`revisionIntervalsDays[0]`).
  - Manual **snooze**: set `status: 'snoozed'` and `dueAt = now + snoozeDays` (concrete client UTC `Timestamp`, default `+2` days). Once `dueAt <= now`, the client treats the item as **effectively due** with no cron job or background write.
  - Manual **due-date edit**: directly overwrite `dueAt` without altering `intervalDays`.
  - Manual **complete**: set `status: 'completed'` to retire the item from the Due Queue.
  - Manual **reopen**: restore `status: 'due'` while **preserving** existing `intervalDays`, `dueAt`, `reviewCount`, and `lastOutcome` (no recalculation or migration).
  - *Clock note:* Client-computed scheduling depends on the client clock and is not a trusted server-side scheduler under Firebase Spark.

---

## 8. Integration Points with Existing Arena Features

- **Topic Detail → Practice:** Button `"Start Individual Practice"` opens Arena → `Individual` tab (pre-filling optional future target state, or simple tab navigation without duplicating session creation).
- **Topic Detail → Team Practice / Challenges:** Links directly to existing Arena tabs (`Team Practice`, `Challenges`).
- **Upsolving:** Opens existing `CodeEditor` component inline for private upsolve code drafts persisted strictly under `users/{uid}/academiaProblemStates/{problemId}` (`upsolveCode`, `upsolveLanguage`, `explanation`) — **never** written into shared `teams/{teamId}/challenges/*/solutions` unless the member explicitly shares a Team Challenge solution.

---

## 9. Accessibility & Responsive Requirements

- Reuse existing semantic Light/Dark tokens (`bg-surface-1`, `text-content-primary`, `border-line-subtle`, `bg-accent-subtle`, etc.).
- Mobile-first stacked layout at `320px` and `375px` (zero horizontal overflow); comfortable multi-column layout at `768px`, `1024px`, `1280px`, `1440px+`.
- Full keyboard navigation on `tablist` (`ArrowLeft`/`ArrowRight`/`Home`/`End` with focus movement matching `ArenaView.tsx`).
- Visible focus rings, descriptive `aria-label`s, inline confirmation for deletes (matching `TeamAdminView.tsx`).

---

## 10. Acceptance Criteria

1. Brand-new active member sees M0–M7 curriculum with clear prerequisite status and **zero** hardcoded team-size cap.
2. Member can update private progress across all 4 dimensions; `computeHonestOverallLevel` requires **all four dimensions `>= 3`** for `Level 3` and **all four `== 4`** for `Level 4`, and caps assisted-only work at `Level 1`.
3. Member can create, edit, and delete private `mistakeLogs` and `revisionItems`.
4. **Cross-user privacy enforced:** Every user (including an Admin) can read/write **their own** `academia*` records; **another active Member AND an Admin acting on someone else's UID are strictly denied** reading, listing, updating, or deleting those records (proven by Rules Emulator tests).
5. Non-Admin member is strictly denied writing shared `curriculumTopics`, `problemBank`, or `learningResources`.
6. Lazy-loaded `AcademiaView` does **not** inflate the initial Vite main bundle chunk.
7. All existing v0.1 / v0.1.5 Arena, Pulse, Auth, Invitation, and Admin tests continue passing unchanged.

---

## 11. Testing Requirements

- **Unit (`tests/auth/academia-unit.test.ts`):** Field bounds, URL validation, status ↔ `assistanceType` invariant checks (rejecting conflicting pairs & non-solved independence), `hasPrerequisiteCycle` (valid DAG, self-loop, 3-node cycle), `computeHonestOverallLevel` (Level 0, `assistedOnly` → Level 1, independent with dim `< 2` → Level 2, all `>= 3` → Level 3, all `== 4` → Level 4), `nextRevisionIntervalDays` (`confident` strictly-greater lookup after preference change & clamp at max, `partial` retain, `still_shaky` reset to first, new-item start, snooze).
- **Rules Emulator (`tests/firestore-rules/academia-rules.test.ts`):**
  - Active members read shared curriculum/bank/resources; only Admin writes.
  - Owner (including an Admin accessing their own UID) reads/writes all 6 `users/{uid}/academia*` personal paths (including `academiaSettings/preferences`).
  - **Another active Member AND an Admin targeting another member's UID are DENIED** reading/listing/writing/deleting those private docs.
  - Unauthenticated, non-member, and `removed` users are DENIED all paths.
  - Immutable fields, field allowlists, and `schemaVersion == 1` enforced.
- **Auth/Firestore Emulator (`tests/auth-emulator/academia-flows.test.ts`):** Full user journey (create topic/problem as Admin → track assisted vs. independent progress as Member → log mistake → complete revision → verify Admin cannot read private state).

---

## 12. Recommended Implementation Sequence & Dependencies

1. **Prerequisite (Safe Working Tree Check):** Inspect and reconcile the existing working tree without destroying any user changes. *(No Git commit, push, reset, checkout, stash, or clean operation is assumed or automatically authorized.)*
2. **M-A:** `academiaValidation.ts` + `academia-unit.test.ts`.
3. **M-B:** Additive `firestore.rules` blocks + `academia-rules.test.ts` (Rules Emulator verification).
4. **M-C:** `academiaService.ts` + `academia-flows.test.ts` (Auth/Firestore Emulator verification).
5. **M-D:** `AcademiaView.tsx` + `TopicDetailPanel.tsx` + `MistakeJournalPanel.tsx` + `RevisionQueuePanel.tsx` + lazy-loaded route in `App.tsx`/`navigation.ts`.
6. **M-E:** Full quality gate (`typecheck`, `typecheck:tests`, `test:unit`, `test:auth-emulator`, `test:rules`, `build`, `npm audit`) + Light/Dark responsive QA (`320px`–`1440px`).
7. **M-F:** Separately authorized Firestore Rules deploy → live Admin seeding of verified M0–M7 CSES core bank → Hosting deploy.

---

## 13. Known Technical Limitations & Unresolved Items

- **No server-side unseen assessment secrecy on Spark:** Secure unseen assessment delivery, client-side answer keys, hidden tests, automated judging, and anti-cheat are **not** guaranteed on Firebase Spark and remain **outside v0.2**.
- **External CSES IDs:** All CSES task IDs/titles listed in `CP-Academia-Blueprint-v1.0.md` (and M0's 8–10 custom C++ readiness exercises) must be verified live against `https://cses.fi/problemset/` before seeding.
- **No automated judge verification:** All problem statuses remain manually self-reported until a separately approved **v0.3** judge-adapter track.
- **No composite indexes assumed:** Initial queries filter single-field (`teamId` or owner subcollection path) and sort client-side; add composite indexes only if a real query requires them.
