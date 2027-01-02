# CP Academia — Full Learner Experience, Content & UX Audit

**Date:** 31 December 2026  
**Repository:** `D:\CP Growth Hub`  
**Mode:** Read-only audit + external reference research (no source, schema, Rules, seed, or Git changes)  
**Canonical Approved Architecture:** System Architecture v1.1 (28 Dec 2026) *(v1.2 remains an unapproved proposal)*  
**Product References:** `docs/CP-Academia-Blueprint-v1.0.md`, `docs/CP-Academia-v0.2-Implementation-Specification.md`

---

## 1. Executive Summary

CP Academia's **engineering foundation** is strong: strict owner-only privacy, Firestore Security Rules verified by 48 emulator tests, a clean service layer verified by 42 Auth/Firestore Emulator tests, honest 4-dimension mastery (`computeHonestOverallLevel`), a safe non-overwriting seed importer, lazy-loaded routing (`AcademiaView` chunk `84.75 kB` / `20.08 kB` gzip), and 6/6 real-browser Playwright E2E checks passing on desktop (`1280×800`) and mobile (`375×812`).

However, from a **learner-experience and content** standpoint, CP Academia is currently a **metadata catalog + personal tracker**, *not yet* a complete Competitive Programming Academy:

1. **CRITICAL — Full Lesson Content Cannot Be Stored or Rendered Yet:** `curriculumTopics` only stores `title` and a `1–600` char `summary`. There is no structured lesson schema or renderer for ChatGPT-authored lessons (intuition, worked examples, C++ walkthroughs, complexity analysis, common mistakes, and edge cases).
2. **HIGH — Contests Experience Does Not Exist Yet:** There is no Contests view, Contest Brief, upcoming/past/practice contest categorization, or virtual ICPC/IUPC simulation wrapper over Arena.
3. **HIGH — Problem Bank Lacks Guided Solving Scaffolding:** `problemBank` has no `Before You Solve` guidance, target time, or separated Hint/Editorial sections, and opening a problem from a topic loses the topic return context (`Back to Problem Bank`).
4. **MEDIUM — Arena Deep-Linking Is Tab-Only:** Topic Detail buttons navigate to `Arena → Individual / Team / Challenges` without passing `topicId`/`problemId` context.
5. **MEDIUM — Production Data Is Still Unseeded & UI Not Yet Deployed to Hosting:** Only Firestore Rules are deployed to `cp-growth-hub`; the `AcademiaView` UI bundle is local/uncommitted and the 66-doc seed package has not been imported.

---

## 2. Actual Current Implementation Inventory

| Area | Files | Current State |
| --- | --- | --- |
| Route & lazy loading | `src/app/navigation.ts`, `src/app/App.tsx` | `academia` route in `workspace` group; lazy-loaded via `React.lazy` + `Suspense`; `onOpenArena(tab)` prop. |
| Top-level view | `src/features/academia/AcademiaView.tsx` | 4 tabs (`Curriculum`, `Problem Bank`, `Review & Mistakes`, `My Progress`), keyboard `tablist`, silent in-place refresh (`loadAll(true)`), Admin quick-add forms, `Continue: Mx` button. |
| Topic detail | `src/features/academia/TopicDetailPanel.tsx` | `title`, `summary`, prerequisite/dependent titles, Arena tab buttons, private 4-dimension mastery snapshot, resource links, related problems list. |
| Problem drawer | `src/features/academia/ProblemDrawerPanel.tsx` | Plain-text M0 statement/specs/samples, safe external link (`extractProblemHostname`), private 5-status + 4-`assistanceType` form, `needsUpsolve`, mistake categories, CodeMirror 6 `CodeEditor` upsolve draft, `"Add to Revision"`. |
| Mistake Journal | `src/features/academia/MistakeJournalPanel.tsx` | Owner-only CRUD, 10 approved categories, primary + up to 3 secondary categories, optional topic/problem links, category filter, inline delete confirm. |
| Revision Queue | `src/features/academia/RevisionQueuePanel.tsx` | `Due` / `Upcoming` / `Completed` queues, `Confident` / `Partial` / `Still shaky`, `Snooze +2d`, manual due date, `Complete`/`Reopen`, private interval preferences (`[1,3,7,14,30,60]` default). |
| Progress & Assessments | `src/features/academia/ProgressAssessmentsPanel.tsx` | M0–M7 milestone cards, immutable assessment creation (no edit UI), explicit `"Apply to topic mastery"` button, delete with inline confirmation. |
| Validation & service | `academiaValidation.ts`, `academiaService.ts`, `academiaUiHelpers.ts` | Pure validation, DAG cycle check, `computeHonestOverallLevel`, bounded Firestore queries, memory-only cache. |
| Seed package & importer | `docs/academia-seed/*`, `academiaSeedImporter.ts` | 16 topics, 39 problems (`9` M0 + `3` M2 + `27` CSES), 11 resources (`66` docs), dry-run-default safe importer refusing `cp-growth-hub`. |
| Tests | `tests/auth/*`, `tests/auth-emulator/*`, `tests/firestore-rules/*`, `tests/e2e/academia.spec.ts` | `102` unit, `42` Auth Emulator, `48` Rules, `6` Playwright E2E — all passing. |

---

## 3. Curriculum Audit

- **Strengths:** M0–M7 milestone filter buttons, acyclic DAG prerequisite/dependent titles, `Continue: Mx` header shortcut, honest 0–4 mastery badge per topic, and non-blocking prerequisite display.
- **Gaps:**
  - **Lesson body missing (CRITICAL):** `curriculumTopics` caps `summary` at `600` characters (`TOPIC_SUMMARY_MAX = 600` in `academiaValidation.ts`). There are no fields or UI sections for concept/purpose, intuition, worked examples, C++ code walkthroughs, complexity analysis, or common mistakes/edge cases.
  - **No in-topic section navigation:** `TopicDetailPanel.tsx` is a single vertical stack with no table of contents or stage tabs mapping to `Learn → Guided → Independent → Challenge → Assessment → Upsolving → Review`.
  - **No milestone-level detail/readiness view:** Milestone filter chips filter topic cards only; there is no milestone overview showing milestone objectives or a direct `"Record Milestone Assessment"` button inside the Curriculum tab.
  - **Visual dependency clarity:** The approved M0–M7 DAG is explained as one text sentence at the bottom of `AcademiaView.tsx` rather than a scannable milestone roadmap showing parallel M6/M7 tracks.

---

## 4. Problem Bank Audit

- **Strengths:** Multi-facet filtering (Milestone, Topic, Difficulty band, Personal status), clear distinction between `solved_independently`, `solved_with_hint` (`hint` / `teammate_walkthrough`), and `solved_after_editorial`, separate `needsUpsolve` flag, safe `http(s)` hostname links, inline M0 plain-text statement/sample display, and direct reuse of `CodeEditor`.
- **Gaps:**
  - **Missing guided metadata (HIGH):** `ProblemBankItemRecord` has no `targetMinutes`, `beforeYouSolve` prompt, `hints[]`, `editorialSummary`, or `purpose` tag (`guided` | `independent` | `challenge`).
  - **Broken return-context label (MEDIUM):** When a problem is opened from `TopicDetailPanel`, `AcademiaView.tsx` clears `selectedTopicId` and switches `activeTab` to `'bank'`, so `ProblemDrawerPanel`'s `"Back to Problem Bank"` button drops the learner away from the lesson they were reading.
  - **No direct link back to related lesson:** `ProblemDrawerPanel` does not display clickable chips linking back to its parent topic(s).
  - **No code syntax formatting for problem statement walkthroughs:** M0 statements render with `whitespace-pre-wrap` plain text only — safe against XSS, but cannot render inline code spans or fenced C++ blocks even though `containsRawHtml` already supports safe Markdown syntax.

---

## 5. Contests Audit

- **Current state:** **Not implemented.** Neither `AcademiaView.tsx` nor `ArenaView.tsx` provides:
  - A Contests listing (upcoming / past / practice contests).
  - A Contest Brief (rules, regulations, scoring, topics, submission details, preparation checklist).
  - Virtual contest timer / ICPC / IUPC simulation wrapper.
  - Event-specific contest team size configuration (e.g., 3-person team without hardcoding universal caps on learning groups).
  - Structured post-contest upsolving view linking back to Mistake Journal & Revision Queue.
- **Reuse opportunity:** Individual timed practice should link into `Arena → Individual Practice`, pair/team practice into `Arena → Team Practice`, and post-contest single-problem walkthroughs into `Arena → Team Challenges` (`ChallengeWorkspaceView`).

---

## 6. Overall Learner Journey Findings

| Persona / Scenario | Start | Current Friction / Dead End | Recommended Next Step Clarity |
| --- | --- | --- | --- |
| **1. New beginner opening Academia** | `Academia → Curriculum` | Sees empty state (until seeded) or 16 metadata-only cards with no guided "Start M0 Lesson 1" onboarding card. | Add a clear `"Start with M0"` entry card & lesson reading flow. |
| **2. Continuing unfinished topic** | `Academia` header | `"Continue: Mx"` button exists, opens `TopicDetailPanel`, but no lesson content or stage checklist exists inside. | Persist/show clear 7-stage topic progress cues. |
| **3. Choosing next problem after lesson** | `TopicDetailPanel` | Related Problems list shows flat items with no `Guided → Independent → Challenge` order. | Group related problems by learning role. |
| **4. Getting stuck & needing a hint** | `ProblemDrawerPanel` | Learner can record `assistanceType: 'hint'`, but there is no optional progressive hint or `Before You Solve` checklist inside the drawer. | Add progressive disclosure: `Before You Solve → Hint → Editorial`. |
| **5. Reviewing mistakes & due revisions** | `Review & Mistakes` tab | **Best existing workflow.** Clean queues, outcomes, snooze, due-date edit, complete/reopen, preferences, and Mistake Journal CRUD all work in-place. | Minor polish: show link to open the associated problem directly from a revision/mistake item. |
| **6. Preparing for an upcoming contest** | None | **Dead end** — no Contests tab or Contest Brief exists. | Add lightweight Contests section reusing Arena. |
| **7. Reviewing contest performance** | None / `My Progress` | No post-contest upsolve sheet; learner must manually log mistakes and revision items one by one. | Add post-contest upsolve checklist linking to Mistake Journal & Revision. |

---

## 7. Actual Lesson-Content Integration Gap Analysis

**Question: Can the current implementation render complete ChatGPT-authored lessons without a change?**  
**Answer: NO.**

- **What currently exists:**
  - `teams/{teamId}/curriculumTopics/{topicId}`: `teamId`, `milestoneId`, `title` (≤120), `summary` (≤600), `prerequisiteTopicIds` (≤10), `order`, `createdBy`, `createdAt`, `updatedAt`, `schemaVersion: 1`.
  - `teams/{teamId}/learningResources/{resourceId}`: external URLs only (`article`, `book_chapter`, `reference`, `video`).
- **What is missing:**
  - Structured lesson body storage (Concept & Purpose, Intuition & Explanation, Worked Examples, C++ Implementation & Walkthrough, Complexity Analysis, Common Mistakes & Edge Cases).
  - Safe Markdown + syntax-highlighted C++ code block renderer (reusing `CodeEditor` read-only mode or a minimal safe AST renderer — **never** `dangerouslySetInnerHTML`).
- **Two viable approaches (require Product Owner approval — NOT implemented here):**
  1. **Option A — Static Version-Controlled Lesson Files (recommended for Spark + simplicity):** Store ChatGPT-authored Markdown/JSON lessons in the repo (e.g., `src/features/academia/lessons/{topicId}.json`), lazy-loaded per topic. Zero Firestore document-size/read cost, instant Git review, zero Rules changes, works identically with `memoryLocalCache()`.
  2. **Option B — Firestore Subcollection (`teams/{teamId}/curriculumTopics/{topicId}/lesson/content`):** Editable by Admin at runtime, requires additive Rules + validator + importer extension + extra Firestore reads.

---

## 8. UI/UX Findings (With File References)

1. **`ProblemDrawerPanel.tsx` (lines ~193–200):** Back button hardcodes `"Back to Problem Bank"` even when entered from `TopicDetailPanel`.
2. **`AcademiaView.tsx` (lines ~420–425):** Opening a problem from `TopicDetailPanel` calls `setSelectedTopicId(null)` and `setActiveTab('bank')`, discarding return state.
3. **`AcademiaView.tsx` (Admin quick-add forms):** Admin can create topics, problems, and resources, but there is no edit UI for existing topics/problems/resources (only create & delete for topics/resources; problem edit/delete is missing from UI even though `updateProblemBankItem` and `deleteProblemBankItem` exist in `academiaService.ts`).
4. **`RevisionQueuePanel.tsx` & `MistakeJournalPanel.tsx`:** Display linked topic/problem titles as plain text instead of clickable buttons that open the topic or problem drawer.
5. **`ProgressAssessmentsPanel.tsx`:** Shows milestone summary cards nicely, but lacks a direct `"Record Milestone Assessment"` shortcut from Curriculum milestone headers.
6. **`ProblemDrawerPanel.tsx`:** `CodeEditor` is rendered unconditionally with `minHeight: 320px`, pushing the `"Save Private State"` button well below the fold on mobile (`375px`). Making the code editor collapsible or showing a sticky/top save action improves mobile ergonomics.

---

## 9. External Platform Research

| Platform | URL | Observed Patterns | Community Feedback |
| --- | --- | --- | --- |
| **USACO Guide** | https://usaco.guide/ | Structured divisions (`General → Bronze → Silver → Gold → Platinum`), focused module pattern (*Focus Problem → Explanation → C++ Implementation → Tagged Practice*), module status dropdowns (`Not Started / In Progress / Completed / Skipped`). | Praised as the most structured CP syllabus; common complaint is overwhelming volume of practice problems without curation. |
| **CSES Problem Set** | https://cses.fi/problemset/ | Clean, distraction-free topic-grouped problem lists with classic algorithmic benchmarks. | Universally praised for solidifying implementation; common complaint is zero tutorials/theory — beginners burn out if they jump in cold. |
| **CP-Algorithms** | https://cp-algorithms.com/ | Rigorous algorithmic explanations, proofs, complexity analysis, and concise C++ templates. | Praised as the best reference dictionary; common complaint is dense textbook tone that does not teach problem-solving intuition to beginners. |
| **Codeforces** | https://codeforces.com/ | Virtual contests, untagged problem statements during contests, post-contest editorials & hacks. | Community consensus: *"You improve by upsolving, not just taking contests."* Early Div. 2/3 rounds can feel intimidating for absolute beginners. |
| **AtCoder** | https://atcoder.jp/ | AtCoder Beginner Contests (ABC) with smooth `A → D` curve, clean statements, predictable math/logic focus. | Widely recommended by community discussions as the best starting virtual-contest sequence before Codeforces Div. 2/3. |

---

## 10. Positive Patterns Worth Adopting
- **USACO Guide's *Focus Problem → Theory → C++ Implementation → Practice* flow** — directly matches the requested ChatGPT lesson structure.
- **CSES's compact, zero-fluff curation** — already embodied by our 66-doc M0–M7 seed package.
- **AtCoder ABC's gentle beginner curve** — great fit when designing future Contest Briefs & virtual practice tracks.
- **Codeforces' *untagged during contest, upsolve after* discipline** — maps cleanly to Arena's virtual practice + CP Academia's `needsUpsolve` flag and Mistake Journal.

## 11. Problems Worth Avoiding
- **Dumping 200–500 problems per topic** (causes overwhelm; keep M0–M7 compact).
- **Mixing theory-free problem lists with zero lesson context** (CSES pitfall for beginners).
- **Dense proof-first encyclopedia pages as the primary lesson** (CP-Algorithms pitfall for M0–M2 learners).
- **Gamified streak guilt or public leaderboards** (explicitly excluded by CP Academia Blueprint).
- **Hardcoding a 3-member cap** on learning cohorts (only official ICPC/IUPC events configure event-specific team size).

---

## 12. Prioritized Gap List

| Priority | Gap | Impact |
| --- | --- | --- |
| **Critical** | No structured lesson content model or renderer for ChatGPT-authored lessons | Prevents the core `Learn` stage of the Academy. |
| **High** | No Contests section / Contest Brief / virtual contest prep workflow | Leaves contest-readiness pillar unimplemented. |
| **High** | Problem Bank lacks `Before You Solve`, progressive Hint vs Editorial, target time, and role tags (`guided`/`independent`/`challenge`) | Weakens guided-to-independent progression. |
| **Medium** | `ProblemDrawerPanel` loses return context to `TopicDetailPanel` & Mistake/Revision links are non-clickable | Creates unnecessary navigation friction. |
| **Medium** | No Admin edit UI for existing topics/problems/resources (service APIs exist) | Limits curriculum maintenance via UI. |
| **Medium** | Arena links don't pass `topicId`/`problemId` context | Manual re-selection inside Arena. |
| **Medium** | Mobile `CodeEditor` height pushes `"Save Private State"` far below fold | Extra scrolling on `375px` mobile. |
| **Low** | Text-only M0–M7 DAG note instead of compact visual milestone roadmap | Harder for beginners to see parallel M6/M7 tracks. |

---

## 13. Recommended Implementation Batches (Proposal Only)
1. **Batch A — Return-Context & Navigation Polish (small, no schema change):** Fix `TopicDetailPanel ↔ ProblemDrawerPanel` return context, clickable topic/problem links in Revision & Mistake panels, collapsible mobile `CodeEditor`, and Admin edit/delete controls using existing service APIs.
2. **Batch B — Structured Lesson Model & Safe Renderer:** Implement the approved lesson storage option (Option A static lazy-loaded files or Option B Firestore subcollection) + safe Markdown/C++ renderer reusing read-only `CodeEditor` + 7-stage topic layout.
3. **Batch C — Problem Bank Scaffolding:** Add optional `beforeYouSolve`, `hints`, `editorialSummary`, `targetMinutes`, and `role` (`guided`/`independent`/`challenge`) fields + progressive disclosure UI (strictly hiding hints/editorials until clicked).
4. **Batch D — Lightweight Contests Hub (Reusing Arena):** Add Contests tab with Contest Briefs, upcoming/past/practice categories, event-specific team-size rules, and post-contest upsolving links into Mistake Journal & Revision Queue.

---

## 14. Items Requiring Product / Architectural Approval
1. **Lesson content storage:** Option A (version-controlled lazy-loaded static JSON/Markdown files in repo — recommended) vs. Option B (new Firestore subcollection + Rules change).
2. **Problem Bank scaffolding schema expansion:** Adding optional `beforeYouSolve`, `hints`, `editorialSummary`, `targetMinutes`, and `purposeRole` fields (requires Rules/validator update if stored in Firestore).
3. **Contests data model & scope:** Confirm whether Contests lives inside `AcademiaView` or `ArenaView`, and whether Contest Briefs are shared team docs or static curated entries.
4. **Production seeding & Hosting deployment:** Separate explicit approvals when ready.

---

## 15. Division of Work: ChatGPT vs. Agent
- **ChatGPT (Authoring Educational Content):**
  - Full M0–M7 topic lessons (concept, intuition, worked examples, C++ walkthroughs, complexity analysis, common mistakes & edge cases).
  - Problem-specific `Before You Solve` prompts, progressive hints, and editorial summaries.
  - Contest Brief explanations and preparation checklists.
- **Agent (Engineering & Integration):**
  - Storage/schema wiring (once approved), safe Markdown/C++ renderer (zero `dangerouslySetInnerHTML`), UI/UX polish, progressive hint disclosure, Contests view reusing Arena, Rules/service/importer updates, and automated unit/emulator/Rules/Playwright verification.

---

## Verification & Safety Confirmation
- Only `docs/CP-Academia-Full-Learner-Experience-Audit.md` was created.
- Zero existing source, test, seed, Rules, config, or doc files were modified.
- Zero production Firebase access, deployments, dependency changes, or Git mutations occurred.
