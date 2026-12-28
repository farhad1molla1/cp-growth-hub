# CP Growth Hub — H8 GitHub Actions CI & Repository Protection
**Document ID:** H8  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 hardening (no remote created or workflow pushed yet)  
**Parent baseline:** System Architecture v1.1 §14, H1–H7 v1.0

---

## 1. Repository governance

1. Keep the GitHub repository **private** during early development unless the Product Owner explicitly changes visibility.
2. Maintain strict `.gitignore` **before** adding any Firebase config, `.env`, or local data.
3. Enable GitHub **Secret Scanning** and **Push Protection** (where available on the repository plan).
4. Enable **Branch Protection** on `main` once a remote exists:
   - Require pull request before merging (no direct pushes to `main`).
   - Require passing status checks before merge.
   - Require linear/clean history or reviewed commits; prevent force pushes.
5. Never commit: `.env`, `.env.*` (except `.env.example`), `*service-account*.json`, `*adminsdk*.json`, `credentials.json`, private keys (`*.pem`, `*.key`), `node_modules/`, `dist/`, `emulator-data/`, debug logs, exports, or database dumps.

---

## 2. Automated CI pipeline design

### Stage 1 — Current pre-frontend milestone (rules & security proof)
Workflow checks on every PR and push to `main`:
1. Checkout repository.
2. Set up Node.js (`24` or project LTS pinned when scaffolded) with `npm` cache.
3. Set up Java (`temurin` `21`) for Cloud Firestore Emulator.
4. Install exact lockfile dependencies: `npm ci`.
5. Install/cache `firebase-tools` (or pin in devDependencies when CI is enabled).
6. Run typecheck on rules tests: `npm run typecheck:tests`.
7. Run H5 Firestore Rules Emulator tests: `npm run test:rules` (strictly offline `--project demo-cp-growth-hub`).
8. Run dependency audit check (`npm audit --audit-level=high` as advisory/blocking per policy) and secret check.

### Stage 2 — After v0.1 frontend scaffold is approved
Add to the same pipeline:
- `npm run lint`
- `npm run typecheck`
- `npm run test` (Vitest + React Testing Library unit/component tests)
- `npm run build` (production Vite bundle)

*Note: `.github/workflows/ci.yml` will be added once the remote repository setup is authorized and `package-lock.json` is finalized.*

---

## 3. Pre-commit & pre-push secret-safe checklist

Before every commit or push:
1. Run `git status` — confirm no unexpected or untracked sensitive files.
2. Run `git diff --staged --stat` and `git diff --staged` — inspect every staged file.
3. Confirm no passwords, tokens, API keys, service account JSON, invite tokens, or private user data appear in diffs or test fixtures (use `example.test` synthetic addresses).
4. Confirm `package-lock.json` matches `package.json` (`npm ci`-clean).
5. Confirm tests pass locally.

---

## 4. Incident response if a secret is ever committed

1. **Stop** further pushes immediately.
2. **Revoke / rotate** the exposed credential or key at the provider.
3. **Audit** Git history and remove the secret (removing it in a follow-up commit is **insufficient**).
4. Record the incident and prevention fix before resuming development.
