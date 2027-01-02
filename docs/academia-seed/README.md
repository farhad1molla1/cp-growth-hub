# CP Academia M0–M7 Seed Package (Review Only — Not Seeded)

> **Status:** Prepared for review only. **NOT seeded to production Firestore.**

## Files
- `curriculum-topics.json` — 16 topics across M0–M7 (2 per milestone) preserving the approved DAG (`M0 → M1 → M2 → M3 → M4`, `M5` from `M1–M3`, `M6` from `M5`, `M7` from `M4`, with M6 and M7 progressing independently).
- `m0-exercises.json` — 9 custom C++ readiness exercises (no GCD, primes, or CSES tasks in M0).
- `problem-bank.json` — 30 items: **27 verified CSES problems** (M1=4, M2=2, M3=4, M4=4, M5=4, M6=5, M7=4) plus **3 M2 guided exercises** (GCD/LCM, trial-division prime check, complexity analysis). Total across `m0-exercises.json` and `problem-bank.json`: **39 curated items** (9 M0 custom + 3 M2 guided + 27 CSES).
- `learning-resources.json` — 11 concise, curated references covering M0–M7 (`cppreference`, `USACO Guide`, `CP Handbook`, `CP-Algorithms`).

## Schema Compatibility
Each entry maps directly to the input interfaces in `src/features/academia/academiaService.ts` (`CurriculumTopicInput`, `ProblemBankItemInput`, `LearningResourceInput`) plus stable document `id`. When seeding is later approved, the importer adds `teamId`, `createdBy`, `createdAt: serverTimestamp()`, `updatedAt: serverTimestamp()`, and `schemaVersion: 1`.

## Validation & Safe Importer (Local / Emulator Only)
- **Seed audit & unit checks:** Run `npm run test:unit` (executes `tests/auth/academia-seed-validation.test.ts` and `tests/auth/academia-seed-importer-unit.test.ts`).
- **Safe importer module:** `src/features/academia/academiaSeedImporter.ts` reuses `academiaService.ts` and `academiaValidation.ts` (zero service-account keys, zero Rules bypass).
  - Default mode is strictly **`dry-run`** (zero Firestore writes).
  - Reports `examined`, `wouldCreate`, `created`, `unchanged`, `conflicts`, `invalid`, and `errors`.
  - **Never overwrites** existing documents: matching docs are skipped (`unchanged`), differing docs are flagged as blocking `conflict` entries.
  - **Resumable:** Operations are not transactional across documents; partial failures are reported per item so rerunning safely creates only still-missing entries.
  - **Safety guard:** Refuses production project ID (`cp-growth-hub`), missing project IDs, non-emulator targets, and non-loopback hosts.
- **Emulator verification:** Run `npm run test:auth-emulator` (executes `tests/auth-emulator/academia-seed-importer-flows.test.ts` verifying dry-run, 66-doc import, idempotency, conflict preservation, partial-failure resume, invalid-package blocking, production-target refusal, and non-Admin denial).

## Next Step (Requires Explicit Approval)
Choose the production seeding method (manual Admin UI entry vs. separately approved import workflow) before writing any document to production Firestore.
