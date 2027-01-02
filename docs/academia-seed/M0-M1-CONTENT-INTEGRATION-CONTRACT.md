# CP Academia — M0–M1 Content Integration Contract

**Date:** 31 December 2026  
**Repository:** `D:\CP Growth Hub`  
**Status:** Verified read-only contract for ChatGPT lesson authoring  
**Scope:** M0 and M1 only (no new lesson content authored, modified, or imported in this task)  
**Approved Architecture:** System Architecture v1.1 *(v1.2 remains an unapproved proposal)*

---

## 1. Exact M0 & M1 Topic Manifest

Source: `docs/academia-seed/curriculum-topics.json`

| Milestone | `topicId` | `title` | `prerequisiteTopicIds` | `order` |
| --- | --- | --- | --- | --- |
| `M0` | `m0-io-types-flow` | `C++ I/O, Types, Conditions & Loops` | `[]` | `0` |
| `M0` | `m0-functions-debug-overflow` | `Functions, Debugging & Integer Overflow` | `["m0-io-types-flow"]` | `1` |
| `M1` | `m1-simulation-implementation` | `Direct Simulation & Loop Invariants` | `["m0-functions-debug-overflow"]` | `2` |
| `M1` | `m1-arrays-strings-scans` | `Array & String Traversal Fluency` | `["m1-simulation-implementation"]` | `3` |

### Existing Seeded Problem References for M0 & M1

#### M0 Exercises (`docs/academia-seed/m0-exercises.json` — 9 items)
| Problem ID | Title | Linked `topicIds` |
| --- | --- | --- |
| `m0-ex-01-hello-sum` | Sum and Difference | `m0-io-types-flow` |
| `m0-ex-02-overflow-product` | Large Product Without Overflow | `m0-functions-debug-overflow` |
| `m0-ex-03-even-odd-sign` | Sign and Parity Classifier | `m0-io-types-flow` |
| `m0-ex-04-count-divisible` | Count Multiples in Range | `m0-io-types-flow` |
| `m0-ex-05-running-min-max` | Minimum and Maximum of N Numbers | `m0-io-types-flow` |
| `m0-ex-06-digit-sum-func` | Digit Sum Helper Function | `m0-functions-debug-overflow` |
| `m0-ex-07-reverse-digits` | Reverse Integer Safely | `m0-functions-debug-overflow` |
| `m0-ex-08-debug-average` | Debug Integer Division Average | `m0-functions-debug-overflow` |
| `m0-ex-09-triangle-pattern` | Right Triangle Star Pattern | `m0-io-types-flow` |

#### M1 Problems (`docs/academia-seed/problem-bank.json` — 4 items)
| Problem ID | Title | Linked `topicIds` | `difficultyBand` |
| --- | --- | --- | --- |
| `cses-1068` | Weird Algorithm | `m1-simulation-implementation` | `foundational` |
| `cses-1069` | Repetitions | `m1-arrays-strings-scans` | `foundational` |
| `cses-1083` | Missing Number | `m1-arrays-strings-scans` | `foundational` |
| `cses-1094` | Increasing Array | `m1-arrays-strings-scans` | `foundational` |

---

## 2. Complete Lesson JSON Schema & Validation Contract

Sources:
- `src/features/academia/academiaLessonValidation.ts`
- `src/features/academia/academiaLessonService.ts`
- `src/features/academia/academiaSeedImporter.ts`
- `firestore.rules` (`match /teams/{teamId}/curriculumTopics/{topicId}/lessons/{lessonId}`)

### Firestore Document Path
```text
teams/{teamId}/curriculumTopics/{topicId}/lessons/{lessonId}
```

### JSON Entry Fields (`SeedLessonEntry`)

| Field | Type | Required | Constraints / Allowed Values | Default (if omitted in service) |
| --- | --- | --- | --- | --- |
| `id` | `string` | Yes | `1–128` chars, non-blank, must not contain `/`; unique within its `topicId` | None |
| `topicId` | `string` | Yes | Must match an existing `id` in `curriculum-topics.json` | None |
| `sectionType` | `LessonSectionType` | Yes | One of the 10 enum values below | None |
| `heading` | `string` | Yes | `1–140` chars, non-blank, raw HTML rejected | None |
| `body` | `string` | Yes | `1–12000` chars, non-blank, raw HTML rejected | None |
| `codeSnippet` | `string` | Optional | `0–16000` chars (raw HTML check is **not** applied to `codeSnippet`, allowing C++ `<iostream>`, `vector<int>`, `a < b`) | `""` |
| `codeLanguage` | `SolutionLanguage` | Optional | `cpp`, `python`, `java`, `javascript`, `typescript`, `c`, `rust`, `go`, `other` | `"cpp"` |
| `referenceUrls` | `string[]` | Optional | Max `10` entries; each must be a valid `http://` or `https://` URL, max `500` chars | `[]` |
| `order` | `integer` | Yes | Non-negative integer (`>= 0`); rendered ascending (`order`, tie-broken by `heading`) | None |
| `contentVersion` | `integer` | Yes | Positive integer (`>= 1`) | None |
| `publicationStatus` | `"draft" \| "published"` | Yes | `"draft"` (Admin-only read) or `"published"` (all active team members) | None |

### Server-Managed Fields (Added Automatically by `createTopicLesson`)
Do **not** include these in authored JSON files:
- `teamId`
- `createdBy`
- `createdAt` (`serverTimestamp()`)
- `updatedAt` (`serverTimestamp()`)
- `schemaVersion` (`1`)

### Allowed `sectionType` Enum Values (in Canonical Order)
1. `concept` — `"Concept"`
2. `intuition` — `"Intuition"`
3. `worked_examples` — `"Worked Examples"`
4. `cpp_implementation` — `"C++ Implementation"`
5. `complexity_analysis` — `"Complexity Analysis"`
6. `common_mistakes` — `"Common Mistakes & Edge Cases"`
7. `guided_practice` — `"Guided Practice"`
8. `independent_practice` — `"Independent Practice"`
9. `challenge` — `"Challenge"`
10. `assessment_guidance` — `"Assessment Guidance"`

### Minimal Valid Lesson JSON Example
```json
{
  "id": "m1-t1-01-concept",
  "topicId": "m1-simulation-implementation",
  "sectionType": "concept",
  "heading": "Direct Simulation & Loop Invariants",
  "body": "## Core Idea\nSimulation translates the problem statement directly into state updates.\n\n> Keep one clear invariant true at the start of every loop iteration.\n\n- Track state explicitly.\n- Stop as soon as the termination condition holds.",
  "codeSnippet": "#include <iostream>\nusing namespace std;\n\nint main() {\n    long long n;\n    cin >> n;\n    return 0;\n}",
  "codeLanguage": "cpp",
  "referenceUrls": ["https://cses.fi/problemset/task/1068"],
  "order": 0,
  "contentVersion": 1,
  "publicationStatus": "published"
}
```

---

## 3. Existing M0 Content Coverage (`docs/academia-seed/m0-lessons.json`)

**File status:** Preserved untouched.  
**Total entries:** `20` (`10` for `m0-io-types-flow`, `10` for `m0-functions-debug-overflow`).  
**Keys present on entries:** `id`, `topicId`, `sectionType`, `heading`, `body`, `codeSnippet`, `codeLanguage`, `referenceUrls`, `order`, `contentVersion`, `publicationStatus`.  
**All entries:** `contentVersion: 1`, `publicationStatus: "published"`, `codeLanguage: "cpp"`.

| Topic | Covered `sectionType`s (`order` 0–9) | `body` chars range | Sections with `codeSnippet` | Sections with `referenceUrls` |
| --- | --- | --- | --- | --- |
| `m0-io-types-flow` (`m0-t1-01-*` to `m0-t1-10-*`) | All 10 section types | `471–2040` | 5 (`01`, `02`, `03`, `04`, `07`) | 2 (`01`, `04`) |
| `m0-functions-debug-overflow` (`m0-t2-01-*` to `m0-t2-10-*`) | All 10 section types | `399–1394` | 4 (`01`, `03`, `04`, `07`) | 0 |

### M1 Coverage
- **No `docs/academia-seed/m1-lessons.json` exists yet.** Both M1 topics (`m1-simulation-implementation`, `m1-arrays-strings-scans`) have `0` authored lesson sections.

### Missing / Incomplete Content Notes
- `m0-functions-debug-overflow` has `0` `referenceUrls` across all 10 sections (valid, optional, but sparse compared to `m0-io-types-flow`).
- Several M0 sections rely on inline fenced code inside `body` or prose only (`codeSnippet: ""`).

---

## 4. `LessonRenderer.tsx` Compatibility Rules

Source: `src/features/academia/LessonRenderer.tsx` and `parseSafeLessonBlocks` / `parseSafeInlineSegments` in `academiaLessonValidation.ts`.

### Supported Block Syntax inside `body`
- **Subheadings:** `## Heading` (rendered as `<h4>`) and `### Subheading` (rendered as `<h5>`).
- **Paragraphs:** Consecutive non-empty plain lines joined with spaces.
- **Callouts / blockquotes:** Consecutive lines starting with `> ` or `>` (rendered in an `<aside>` with accent-subtle styling).
- **Unordered lists:** Consecutive lines starting with `- ` or `* `.
- **Ordered lists:** Consecutive lines starting with `1. `, `2. `, etc.
- **Fenced code blocks:** ```` ```lang ... ``` ```` (rendered using read-only CodeMirror `CodeEditor` with a Copy button). Unrecognized language names fall back to `cpp`.

### Supported Inline Syntax (within headings, paragraphs, callouts, list items)
- **Inline code:** `` `code` ``
- **Bold:** `**text**`
- Everything else is rendered as plain React text nodes.

### Unsupported / Rejected Syntax
- **Raw HTML:** Rejected by `validateLessonInput` on `heading` and `body` (`rejectRawHtml: true`). Never emits `dangerouslySetInnerHTML`.
- **Single-`#` H1 headings, Markdown tables, nested lists, Markdown links `[label](url)`, italics `*text*`, and images `![alt](url)`:** Not parsed; rendered literally as plain text. Put external URLs in `referenceUrls` instead.
- **Angle brackets in prose (`body`):** Avoid raw `<tag>`-like substrings that could trip raw-HTML validation; wrap C++ headers/types/comparisons in backticks or place full code in `codeSnippet` / fenced blocks.

### Standalone `codeSnippet` Field
- Rendered below `body` in a read-only `CodeEditor` with a language label and Copy button when non-empty.
- Use `codeSnippet` for the primary section example and fenced code blocks in `body` for secondary inline examples.

---

## 5. Deterministic IDs, Ordering & Safe Emulator-Only Import Procedure

### Deterministic Naming Convention
- **M0 (existing):** `m0-t{1|2}-{01..10}-{section-slug}` (`order: 0..9`)
- **M1 (recommended for ChatGPT):** `m1-t{1|2}-{01..10}-{section-slug}` (`order: 0..9`)
  - Topic 1 (`m1-simulation-implementation`): `m1-t1-01-concept` … `m1-t1-10-assessment-guidance`
  - Topic 2 (`m1-arrays-strings-scans`): `m1-t2-01-concept` … `m1-t2-10-assessment-guidance`
- Because `listTopicLessons()` sorts by `order` ascending (then `heading` ascending), deterministic `0..9` ordering guarantees consistent rendering across every reload.

### Non-Overwriting Guarantee (`academiaSeedImporter.ts`)
- `runAcademiaSeedImport()` checks `getTopicLesson(db, teamId, topicId, id)` before writing:
  - **Missing doc in `dry-run` mode:** `would_create` (zero writes).
  - **Missing doc in `import` mode:** `create` via `createTopicLesson()`.
  - **Existing doc with identical content:** `unchanged` (skipped, no write).
  - **Existing doc with any differing field:** `conflict` (never overwritten; returns `ok: false`).
- Default mode is strictly `'dry-run'`.
- `assertSafeSeedTarget()` refuses:
  - `projectId === 'cp-growth-hub'` (production guard)
  - missing `projectId`
  - `useEmulators !== true`
  - any non-loopback `emulatorHost`
- Imports are **not** transactional across documents; partial failures are reported per item so rerunning safely creates only still-missing entries.

### Safe Emulator-Only Import Procedure
1. Place the authored M1 file at `docs/academia-seed/m1-lessons.json` as a JSON array of `SeedLessonEntry` objects.
2. Validate locally (zero network/Firestore writes) with `validateSeedPackage({ topics, problems, resources, lessons })` — modeled on `tests/auth/academia-m0-lessons.test.ts`.
3. Run the Firebase Auth + Firestore Emulator suite against `demo-cp-growth-hub` (`127.0.0.1:9099` / `127.0.0.1:8080`) using an **Admin** emulator account:
   - First pass: `runAcademiaSeedImport(db, { projectId: 'demo-cp-growth-hub', useEmulators: true, emulatorHost: '127.0.0.1', teamId, actorUid, mode: 'dry-run' }, pkg)` → verify `wouldCreate` count and `validationIssues: []`.
   - Second pass: same parameters with `mode: 'import'` → verify `created` count and `conflicts: 0`, `errors: 0`.
   - Third pass: re-run `mode: 'import'` → verify idempotency (`created: 0`, `unchanged == total`, `conflicts: 0`).
   - Verify permissions: active Member sees only `published` sections; drafts are hidden; removed Members and cross-team users are denied.
4. Reference implementation: `tests/auth-emulator/academia-m0-lessons-import.test.ts`.

---

## 6. Blockers & Inconsistencies Identified

1. **M0 exercise ID mismatch (`m0-lessons.json` vs `m0-exercises.json`):**
   - `m0-lessons.json` references `M0-01` through `M0-10` (including `M0-05 Digit Report` and `M0-10 Number Analyzer`), whereas `docs/academia-seed/m0-exercises.json` contains **9** exercises (`m0-ex-01-hello-sum` through `m0-ex-09-triangle-pattern`) with different titles and topic links.
   - **Action needed before M0 release:** Reconcile references so lesson prose links accurately to the actual seeded Problem Bank IDs (or update the exercises separately with Product Owner approval).
2. **M0 topic scope/title drift (`m0-lessons.json` vs `curriculum-topics.json`):**
   - `m0-io-types-flow` is titled `"C++ I/O, Types, Conditions & Loops"` in `curriculum-topics.json`, while `m0-t1-01-concept` covers `"C++ I/O, Variables, Types & Operators"`.
   - `m0-functions-debug-overflow` is titled `"Functions, Debugging & Integer Overflow"` in `curriculum-topics.json`, while `m0-t2-01-concept` covers `"Conditions, Loops, Functions & Basic Overflow"`.
   - For M1 authoring, ChatGPT should align directly with the `curriculum-topics.json` titles and linked CSES IDs (`cses-1068`, `cses-1069`, `cses-1083`, `cses-1094`).
3. **Missing `checkAllowedKeys` check for `lessons` in `academiaSeedImporter.ts`:**
   - `validateSeedPackage()` checks allowed keys for `curriculumTopics`, `problemBank`, and `learningResources`, but omits `checkAllowedKeys` for `lessons`. Unknown keys on a lesson entry would be silently ignored by the client validator and dropped by `createTopicLesson()` (Firestore Rules still reject extra keys on direct writes).
   - **Recommendation:** Add an `ALLOWED_LESSON_KEYS` check in a future small code batch.
4. **M1 lesson file not yet authored:**
   - Only `m0-lessons.json` exists; `m1-lessons.json` has not been authored or imported.
