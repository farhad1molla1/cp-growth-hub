# CP Academia Blueprint v1.0

**Status:** Draft for Product Owner review (no implementation authorized)  
**Version:** 1.0  
**Date:** 31 December 2026  
**Parent Project:** CP Growth Hub (`D:\CP Growth Hub`, Firebase project `cp-growth-hub`)  
**Canonical Baseline:** [CP_Growth_Hub_System_Architecture_v1.1.md](./CP_Growth_Hub_System_Architecture_v1.1.md) (28 December 2026)  
**Companion Documents:**
- [System-Architecture-v1.2-Proposal.md](./System-Architecture-v1.2-Proposal.md) *(PROPOSED — NOT APPROVED)*
- [CP-Academia-v0.2-Implementation-Specification.md](./CP-Academia-v0.2-Implementation-Specification.md)

---

## 1. Purpose, Philosophy, and Scope

**CP Academia** is a proposed integrated learning module inside **CP Growth Hub** that turns ad-hoc competitive programming practice into a structured, private-by-default, beginner-friendly progression from fundamentals (**M0**) to intermediate-plus contest readiness (**M7**), with a clear long-term bridge to advanced CP topics.

### Core Philosophy
- **Simple. Stable. Usable.** No bloated LMS, no video hosting, no points economy, no public leaderboards, and no forced competition streaks.
- **Complement, never duplicate.** Reuse CP Growth Hub's existing Authentication, Invitations, Membership, Individual Practice, Team Practice, Team Challenges, Solution Workspace (`CodeEditor`), Pulse, Design System, and Security Rules.
- **Private by default.** Individual learning progress, mastery ratings, assessments, mistake journals, and revision queues are strictly owner-only.
- **Honest mastery.** Problem count alone never proves mastery. Assisted solutions count as valid learning progress, never as independent achievement.

### Scope Boundaries

| Category | Included in CP Academia | Explicitly Excluded (v1.0) |
| --- | --- | --- |
| Learning structure | Milestones M0–M7, topic dependencies, curated resources, compact Problem Bank | Full LMS grading engine, video hosting, user-generated arbitrary HTML |
| Personal growth | Private progress, 4-dimension mastery, mistake journal, revision schedule, personal analytics | Public leaderboards, streak badges, points/XP, peer comparison rankings |
| Assessments | Owner-only topic & milestone assessment records (no server-side secrecy/anti-cheat) | Server-side automated judging, anti-cheat, or secure unseen assessment delivery (outside v0.2) |
| Collaboration | Flexible learning groups of **any** size, links to existing Team Practice & Challenges | Fixed 3-member cap on learning cohorts, chat/Lounge (belongs to Connect) |
| Contests | Separate official team contest rules configured per event (typically 3 contestants/team) | Hard-coded universal team size; replacing Codeforces, AtCoder, CSES, or VJudge |

---

## 2. Relationship with CP Growth Hub & Arena

CP Academia sits **alongside** Arena as the structured *curriculum and growth* layer, while Arena remains the *execution* layer:

- **Existing (Already Implemented — Reuse Directly):**
  - `src/features/auth/*` — Email/password Auth, invite-only signup, email verification, password reset.
  - `src/features/invitations/*` & `src/features/admin/*` — Single-use invitations, shareable `?invite=` links, member list, safe removal (`status: 'removed'`).
  - `src/features/practice/IndividualPracticeView.tsx` — Private ad-hoc practice sessions.
  - `src/features/practice/TeamPracticeView.tsx` — Shared team practice sessions and participant statuses.
  - `src/features/challenges/TeamChallengesView.tsx` & `ChallengeWorkspaceView.tsx` — Shared Team Challenges and 3-panel CodeMirror 6 Solution Workspace (`src/features/challenges/CodeEditor.tsx`).
  - `src/features/pulse/PulseView.tsx` — High-level team overview and owner-only personal summary.
  - `src/components/ui/*`, `src/components/layout/AppShell.tsx` (`wide` mode), `src/lib/theme.ts` — Design system and Light/Dark themes.
- **Proposed (Not Yet Implemented):**
  - Structured M0–M7 curriculum browser & dependency view.
  - Curated Problem Bank & Learning Resources catalog.
  - Owner-only learning progress, 4-dimension mastery, assessments, mistake journal, revision schedule, and personal learning analytics.
  - Structured Upsolving workflow and Official Team Contest rules tracker (separate from flexible learning groups).

---

## 3. Learning Methodology & Problem-Solving Lifecycle

Every topic follows one consistent 7-stage learning loop:

```text
Learn → Guided Practice → Independent Practice → Challenge → Assessment → Upsolving → Review
```

| Stage | Intent | Where It Lives |
| --- | --- | --- |
| **1. Learn** | Read concise curated reference & understand core concept + edge cases | CP Academia (Topic detail & curated resources) |
| **2. Guided Practice** | Solve foundational problems with hints/editorials allowed (marked **assisted**) | CP Academia → optional link to Individual Practice |
| **3. Independent Practice** | Solve problems without hints or editorials (no premature peek) | Existing **Individual Practice** (linked from topic) |
| **4. Challenge** | Attempt a harder or collaborative problem with teammates | Existing **Team Challenges** / **Team Practice** |
| **5. Assessment** | Check conceptual understanding, implementation, independence, and transfer | CP Academia (owner-only Topic / Milestone assessment records; secure unseen assessments deferred outside v0.2) |
| **6. Upsolving** | Solve missed/assisted problems cleanly and record the key takeaway | Existing **Solution Workspace (`CodeEditor`)** + private upsolve record |
| **7. Review** | Revisit weak concepts, logged mistakes, and due revision items | CP Academia (Revision schedule & Mistake journal) |

### Assisted vs. Independent Transparency
- Problem tracking preserves five distinct primary statuses: **Not Started**, **Attempted**, **Solved Independently**, **Solved with Hint**, and **Solved after Editorial**.
- Hint-assisted (`assistanceType: 'hint'`), **teammate-walkthrough-assisted** (`assistanceType: 'teammate_walkthrough'`), and editorial-assisted (`assistanceType: 'editorial'`) solves all remain assisted learning evidence. Primary statuses stay at five values: `solved_with_hint` accepts `'hint'` or `'teammate_walkthrough'`, `solved_after_editorial` requires `'editorial'`, and `solved_independently` requires `'none'`. Assisted-only **topic** evidence results in `Level 1 — Assisted`, never inflating independent topic mastery (`Level 3` or `Level 4`). Once independent evidence exists on a topic, it is no longer assisted-only (`Level 2` until all four dimensions reach `>= 3`).
- **Upsolving need** (`needsUpsolve`) is tracked **separately** as an independent flag alongside optional metadata (`assistanceType`, `wrongSubmissions`, `solvingTimeMinutes`, and mistake categories).

---

## 4. Cohort & Official Contest Team Rules

- **Learning cohorts / groups:** **No fixed maximum.** CP Academia must scale smoothly for 1, 3, 10, 30, or more members. Do **not** impose a fixed three-member learning cohort.
- **Official ICPC / IUPC team contests:** Handled **separately** from learning groups. Team size is **event-specific** based on the applicable official contest regulations (three contestants per team is the typical default, never a hard-coded universal rule). **Multiple official teams** are allowed within the same CP Growth Hub workspace.
- Membership in a learning group never locks a member out of forming official contest teams, and official contest rules never restrict general learning or Team Practice participation.

---

## 5. Curriculum Milestones (M0–M7)

> **Verification note:** Core problem references below use the agreed compact CSES Problem Set starting baseline. Before seeding production Firestore data, every CSES ID, exact title, and URL **must be verified live against `https://cses.fi/problemset/`**.

| Milestone | Focus | Core Topics | Direct Prerequisites | Curated Starting Set *(verify IDs/URLs live before seeding)* |
| --- | --- | --- | --- | --- |
| **M0 — Programming Readiness** | C++ fundamentals & debugging basics | C++ basics, input/output, variables, data types, operators, conditions, loops, functions, debugging, integer limits, introductory overflow awareness | None | **8–10 custom C++ readiness exercises** *(no prime checking, GCD, or advanced CSES problems)* |
| **M1 — Programming Fluency** | Arrays, strings, STL & simulation | Arrays, strings, vectors, basic STL, sorting/searching usage, simulation, complete search basics, implementation fluency | M0 | CSES `1068` Weird Algorithm, `1069` Repetitions, `1083` Missing Number, `1094` Increasing Array |
| **M2 — Mathematics & Complexity** | Complexity & foundational number theory | Time/space complexity, divisibility, parity, GCD/LCM, prime checking & basic factorization, modular arithmetic foundations | M1 | CSES `1754` Coin Piles, `1071` Number Spiral + guided GCD, LCM, prime checking & complexity exercises |
| **M3 — Array & String Techniques** | Linear scans & subarray reasoning | Frequency counting, sorting-based reasoning, prefix sums, two pointers, sliding window, subarray reasoning, Kadane's algorithm | M2 | CSES `1646` Static Range Sum Queries, `1640` Sum of Two Values, `1643` Maximum Subarray Sum, `1660` Subarray Sums I |
| **M4 — Algorithmic Thinking** | Search, greedy & binary search | Brute force, complete search, recursion, backtracking, greedy algorithms & correctness reasoning, binary search, binary search on answer | M3 | CSES `1623` Apple Division, `1622` Creating Strings, `1090` Ferris Wheel, `1620` Factory Machines |
| **M5 — Core Data Structures** | Linear, associative & heap structures | Stack, queue, deque, set, multiset, map, hash lookup, priority queue/heap, monotonic stack | Implementation foundations (M1–M3) | CSES `1621` Distinct Numbers, `1645` Nearest Smaller Values, `1091` Concert Tickets, `2162` Josephus Problem I |
| **M6 — Graphs & Trees** | Traversal, shortest paths & intro DSU | Graph representation, BFS, DFS, connected components, grid traversal, unweighted shortest paths, bipartite checking, tree traversal, subtree aggregation, introductory DSU | Relevant M5 structures & graph foundations | CSES `1192` Counting Rooms, `1666` Building Roads, `1193` Labyrinth, `1668` Building Teams, `1674` Subordinates |
| **M7 — Dynamic Programming** | State design, memoization & tabulation | Recursion prerequisites, memoization, tabulation, state/transition/base cases, 1D DP, grid DP, knapsack, introductory sequence DP/LIS | M4 recursion & complete-search prerequisites *(does **not** wait for M5 or M6)* | CSES `1633` Dice Combinations, `1634` Minimizing Coins, `1638` Grid Paths, `1158` Book Shop |

### Topic Dependencies & Progression Rules
- Dependencies form a **Directed Acyclic Graph (DAG)** — no circular prerequisites.
- **Primary progression:** `M0 → M1 → M2 → M3 → M4`.
- **M5** follows implementation foundations (`M1–M3`).
- **M6** requires relevant **M5** structures and graph foundations.
- **M7** may begin after **M4** recursion and complete-search prerequisites; it does **not** need to wait for **M5** or **M6**.
- **M6 and M7 may progress in parallel** once their respective prerequisites are satisfied.
- Prerequisites are **recommended readiness gates, not hard locks:** a learner can browse any M0–M7 topic while unmet prerequisites are clearly flagged.
- Completing a milestone's **Milestone Assessment** at **Level 3+ (Independent — all four dimensions >= 3)** marks the milestone *Ready* in the learner's **private** view.

---

## 6. Curated Problem Bank & Resource Strategy

- **Compact by design:** Start with ~3–5 carefully curated core problems per milestone (roughly 32–40 core problems across M0–M7). Avoid giant 500-problem dumps.
- **One concept, clear purpose:** Each core problem uses the canonical Problem Bank contract: `platform`, `externalId`, `title`, `url`, `milestoneId`, `topicIds`, `prerequisiteTopicIds`, `difficultyBand`, and `learningGoal` (plus optional bounded plain-text/safe-Markdown statement fields for custom M0 exercises).
- **Unseen assessment separation:** Unseen assessment problems **MUST NOT** be stored inside the shared core Problem Bank collection. Under Firebase Spark (no Cloud Functions), any client-readable document can be inspected by a determined user; see Section 10 and the Implementation Spec for honest Spark-plan limitations.
- **Curated learning resources:** Prefer free, stable, authoritative references (e.g., CSES book, CP-Algorithms, USACO Guide). Store link metadata only — never mirror copyrighted textbooks or host pirated PDFs.

---

## 7. Assessment & Mastery Framework

### Four Learning Dimensions
Mastery is evaluated across **four dimensions**, never by problem count alone:
1. **Conceptual Understanding** — can explain *why* the algorithm works, invariants, and complexity.
2. **Implementation Ability** — can code the solution cleanly with minimal bugs and edge-case mistakes.
3. **Independent Problem-Solving** — can solve standard problems without hints, editorials, or peeking.
4. **Transfer Ability** — can recognize and adapt the concept inside unfamiliar or disguised problems.

### Mastery Levels
| Level | Label | Operational Meaning |
| :---: | --- | --- |
| **0** | **Not demonstrated** | No meaningful evidence recorded yet. |
| **1** | **Assisted** | Meaningful evidence exists, and **all** of it is assisted (hints, editorials, or teammate walkthroughs). Historical assistance never permanently traps a topic at Level 1. |
| **2** | **Developing** | Independent evidence exists, but not all four dimensions are `>= 3`. |
| **3** | **Independent** | All four dimensions are `>= 3`. |
| **4** | **Transfer-ready** | All four dimensions equal `4`. |

### Rules of Evidence
- Overall topic mastery reflects **independent evidence across all four dimensions**, not raw problem count:
  - **Level 0 (Not demonstrated):** No meaningful evidence yet.
  - **Level 1 (Assisted):** Meaningful evidence exists, and **all** of it is assisted (hints, editorials, or teammate walkthroughs); **never** represented as independent mastery. Historical assistance never permanently traps a topic at Level 1.
  - **Level 2 (Developing):** Developing independence (partial evidence; not yet all four dimensions at `>= 3`).
  - **Level 3 (Independent):** **All four dimensions must be `>= 3`.**
  - **Level 4 (Transfer-ready):** **All four dimensions must be `4`.**
- Hint-assisted and editorial-assisted solves remain visibly credited as learning progress without inflating `Level 3` or `Level 4`.
- **Assessment scope (v0.2):** Topic and milestone assessment records are supported strictly privately under the learner's own UID. Secure **unseen assessment delivery**, problem secrecy, client-side answer keys, hidden tests, automated judging, and anti-cheat are **not** guaranteed under Firebase Spark and remain a **separately scoped future capability**.

---

## 8. Revision & Mistake-Tracking Methodology

- **Mistake Journal (private):** Record concise post-attempt entries with a **primary category** and optional **secondary categories** from this controlled taxonomy:
  - `conceptual_gap` — Conceptual gap
  - `observation_mistake` — Observation mistake
  - `algorithm_selection` — Algorithm selection
  - `complexity_analysis` — Complexity analysis
  - `implementation_bug` — Implementation bug
  - `edge_case` — Edge case
  - `overflow` — Overflow
  - `debugging` — Debugging
  - `proof_reasoning` — Proof/reasoning
  - `contest_execution` — Contest execution
  Each entry also captures a short `summary`, actionable `lesson`, and optional link to the related topic/problem/solution.
- **Lightweight Revision Schedule (private, provisional):** Stored per learner in `users/{uid}/academiaSettings/preferences` (`revisionIntervalsDays`), with provisional default **`[1, 3, 7, 14, 30, 60]` days** (positive, strictly ascending, capped at `90` max). Changing the configured sequence preserves existing items' current `intervalDays` and `dueAt`. New revision items start at the first configured interval with `reviewAt: null`. On each review (`reviewAt`, concrete client UTC `Timestamp`): *confident* selects the smallest configured interval **strictly greater** than current `intervalDays` (clamped to the largest if none), *partial* retains the current `intervalDays`, and *still shaky* resets to the first configured interval. Each review increments `reviewCount`, updates `lastOutcome`/`intervalDays`/`reviewAt`, and computes `dueAt = reviewAt + intervalDays` (never performing arithmetic on `serverTimestamp()`). Client-computed scheduling depends on the client clock and is not a trusted server-side scheduler under Firebase Spark. Manual **snooze** sets `status: 'snoozed'` and shifts `dueAt` forward (default `+2d`); once a snoozed item's `dueAt` has passed, the client treats it as **effectively due** with zero cron jobs or background writes. Direct manual `dueAt` adjustment is also supported. Reopening a manually **completed** item restores `status: 'due'` while preserving existing `intervalDays`, `dueAt`, `reviewCount`, and `lastOutcome` (no automatic recalculation or migration).
- **No guilt metrics:** Missed reviews never trigger streak penalties or public notifications.

---

## 9. Privacy Principles (Non-Negotiable)

1. **Private by default:** All personal learning progress, mastery ratings, assessment attempts/scores, mistake journals, revision items, private upsolve drafts, and personal analytics live under `users/{uid}/...` (owner-only).
2. **Strict cross-user privacy for Admins:** Every user — **including an Admin** — may access their **own** personal data as its owner. However, the **Admin role grants zero additional permission** to browse, export, update, or delete **another member's** private Individual Practice or CP Academia learning data.
3. **Clean Pulse separation:** Personal scores, mistakes, weak topics, and mastery levels are **never** written into shared team documents or shared Pulse summaries.
4. **Intentional sharing only:** Sharing a solution or reflection creates an explicit opt-in shared copy (matching the existing `ChallengeWorkspaceView` `private → shared` pattern).
5. **Departure safety:** Removing a member (`teamMembers/{uid}.status = 'removed'`) revokes team access immediately and **never** automatically deletes personal learning data. *(Note: current v0.1 Rules gate in-app reading behind `isAnyActiveMember()`; future self-service export/deletion for departed members is an unresolved v1.0 item.)*
6. **Client cache discipline:** Maintain `memoryLocalCache()` (zero IndexedDB persistence for private data). Never persist private learning data in `localStorage` or `sessionStorage`.

---

## 10. Long-Term Advanced CP Learning Pathway (Post-M7 Optional Track)

Beyond M7, learners can extend into optional specialized tracks (outside initial v0.2 CP Academia scope):
- **Trees & Range Queries:** Binary lifting / **LCA**, Fenwick (BIT), **Segment Tree** (point/range/lazy), Heavy-Light Decomposition, Centroid Decomposition.
- **Advanced Graphs & Flows:** **SCC**, bridges/articulation points, Bellman-Ford, Floyd-Warshall, MST optimizations, **Network Flow** / Min Cut, Bipartite Matching.
- **Strings:** String hashing, **KMP**, Z-function, Suffix Array, Aho-Corasick, Manacher's algorithm.
- **Advanced DP:** Bitmask DP, Digit DP, Rerooting/Tree DP, Convex Hull Trick / D&C optimization.
- **Math & Combinatorics:** Modular combinatorics, Mobius inversion, NTT/FFT (intro), Game theory (Sprague-Grundy).
- **Geometry:** Orientation, Convex Hull, Line Sweep.

---

## 11. Success Criteria & Known Limitations

### Success Criteria
- A brand-new member can open **M0**, read a curated resource, log an assisted or independent practice attempt, launch an existing **Individual Practice** session, and record a mistake without leaving CP Growth Hub.
- Every user (including an Admin acting on their own account) can read/write **their own** private progress, mastery, and assessment results. **No member or Admin can query another member's private data** (proven by Firestore Rules Emulator tests).
- Existing v0.1 / v0.1.5 Arena features continue working with zero duplicated code editors or practice-session engines.
- Zero paid infrastructure or Cloud Functions required.

### Known Limitations (Firebase Spark)
- **No trusted server-side grading:** Self-reported mastery and assessment honesty depend on learner integrity; client-side apps cannot cryptographically prevent a user from reading an assessment prompt that has been downloaded to their browser.
- **No automated judge sync yet:** Problem completion is manual until a separately approved **v0.3** judge-adapter track (e.g., Codeforces public API).
- **No scheduled background jobs:** Revision queues are computed on read inside the client when the user opens CP Academia.

---

## 12. Unresolved Decisions (For Product Owner Review)

1. Should unseen assessment problems live in a separate operator-managed collection released *only* during scheduled assessments, or remain strictly off-platform links (e.g., private mashups/PDFs)?
2. Should departing (`removed`) members gain read-only self-service export access to their `users/{uid}/academia*` records in a later milestone?
3. Who may edit the shared M0–M7 curriculum and Problem Bank — Team Admins only, or a separate `curator` flag? *(Default recommendation: Admin-only initially to avoid adding a new role.)*
4. Should the optional `displayName` profile editor (`users/{uid}`) ship before CP Academia so shared upsolve notes stop defaulting to `email.split('@')[0]`?
