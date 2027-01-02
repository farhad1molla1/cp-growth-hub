# CP Growth Hub — UI/UX Audit Report (v0.1)

**Document Type:** Read-Only UI/UX & Frontend Quality Audit
**Audit Date:** 29 December 2026
**Design Direction:** Direction A — Preserve Existing Design, Professionally Polish
**Repository Branch / HEAD:** `main` @ `3207a091e63507f5fb701fd5c2c7cb979fdbfced`
**Scope:** Audit and documentation only. No source code, CSS, Tailwind, Firebase, Rules, indexes, or Git history were modified.

---

## 1. Executive Summary

CP Growth Hub's v0.1 interface already reflects a disciplined, minimal, light academic workspace: consistent `slate` neutral surfaces, restrained `teal-700` / `teal-800` primary accents, clear Lucide iconography, honest empty/loading/error/denied states (`StatePanel`), semantic form labels, and zero decorative clutter.

No **P0 (Critical)** blockers were found. The audit identified **13 prioritized findings**:

| Priority | Count | Summary |
|---|---|---|
| **P0 — Critical** | **0** | No blocking usability, security-UX, or broken core flow defects found |
| **P1 — High** | **2** | Mobile table overflow in `TeamAdminView`; missing arrow-key / roving `tabIndex` in `ArenaView` tablist |
| **P2 — Medium** | **6** | Stale "scaffold" footer label; UID-only participant list; duplicated inline form/badge/error utilities; mobile master-detail scroll gap; mobile drawer Escape dismissal; unstyled error button & small `28px` delete icon touch targets |
| **P3 — Low** | **5** | Non-admin `Team Admin` nav item visibility; plain-text wordmark; minor `p-5`/`p-6` & badge label drift; raw `teamId` on `AccountView` / verification resend UX; undocumented fallback fonts |

**Overall Verdict:** **Healthy v0.1 foundation — ready for a targeted Direction A polish pass** (no redesign needed).

---

## 2. Actual Inspected Routes, Pages & Components

Verified directly from `src/`:

### Application Shell & Shared UI
- `index.html`, `src/index.css`, `tailwind.config.js`
- `src/app/App.tsx` (state-gated workspace router)
- `src/app/navigation.ts` (4 approved v0.1 routes: `pulse`, `arena`, `admin`, `account`)
- `src/components/layout/AppShell.tsx` (desktop sidebar + mobile top bar/drawer)
- `src/components/ui/Button.tsx` (`primary`, `secondary`, `ghost`, `danger`; `sm`, `md`)
- `src/components/ui/Input.tsx` (auto `useId()`, `aria-invalid`, `aria-describedby`, `role="alert"`)
- `src/components/ui/StatePanel.tsx` (`loading`, `empty`, `error`, `denied`)

### Authentication & Access Gates
- `src/features/auth/SignInView.tsx`
- `src/features/auth/VerificationRequiredView.tsx`
- `src/features/auth/AccessRestrictedView.tsx` (`non-member` with invitation acceptance form; `removed` without)

### Authenticated Views
- `src/features/pulse/PulseView.tsx`
- `src/features/arena/ArenaView.tsx` (`Individual Practice` / `Team Practice` tabs)
- `src/features/practice/IndividualPracticeView.tsx`
- `src/features/practice/TeamPracticeView.tsx`
- `src/features/admin/TeamAdminView.tsx`
- `src/features/account/AccountView.tsx`

---

## 3. Audit Methodology

- Inspected repository state (`main` @ `3207a09`, clean except untracked `.firebaserc`).
- Performed a complete line-by-line **source-code audit** of every JSX component, Tailwind class, responsive breakpoint (`sm`, `lg`), ARIA attribute, focus style, and state transition.
- **Methodology transparency:** All findings in this document are **source-code verified**. No live hosted Firebase auth session was opened during this read-only audit, so pixel-level browser screenshots at `1440px` / `1280px` / `768px` / `375px` / `320px` remain a Phase 5 QA step once polish changes are tested locally against Emulators.

---

## 4. Overall UI/UX Assessment

- **Strengths:**
  - Calm, high-contrast academic palette (`bg-slate-50`, `bg-white`, `border-slate-200`, `text-slate-900`, `teal-700`/`teal-800` accent).
  - Consistent use of Lucide icons with zero emojis.
  - Clear privacy signaling (lock icons + explicit plain-English notices on Individual Practice, Pulse, and Team Practice).
  - Global `:focus-visible` outline (`outline-2 outline-offset-2 outline-teal-700`).
  - Honest empty/loading/error/denied states with zero fake/mock data.
  - Inline confirmations before destructive actions (`Delete session`, `Delete problem`, `Confirm revoke`).
- **Primary Polish Opportunities:**
  - Tightening narrow-mobile (`320px–375px`) ergonomics (tables, master-detail scroll, touch targets, drawer keyboard dismissal).
  - Extracting small shared primitives (`Select`, `Textarea`, `Badge`, `formatError`, `formatDate`) to remove duplication without over-engineering.
  - Completing ARIA tablist keyboard navigation in `ArenaView`.

---

## 5. Findings Grouped by Page / Component

### Global Application Shell (`AppShell.tsx`, `App.tsx`, `navigation.ts`)
- **`UI-003` (P2):** Sidebar footer displays `"Private Team Core (v0.1 scaffold)"` (`AppShell.tsx:55-57`), which is outdated now that all v0.1 modules are implemented and deployed.
- **`UI-007` (P2):** Mobile navigation drawer (`AppShell.tsx:80-112`) has `aria-expanded` / `aria-controls`, but does not close on `Escape` or outside click.
- **`UI-008` (P2, shared):** `App.tsx:58-66` error-state Sign out action uses a raw `<button className="... underline">` instead of the shared `<Button>` primitive.
- **`UI-009` (P3):** Non-admin members always see `Team Admin` in primary navigation (`navigation.ts`, `AppShell.tsx:34-52`). Safe (Rules enforce access and UI shows denied panel), but noisy for regular members.
- **`UI-010` (P3):** Brand wordmark is plain text only (`AppShell.tsx:28-31`, `SignInView.tsx:40-44`). A restrained Lucide mark would improve recognition under Direction A.

### Authentication & Access (`SignInView.tsx`, `VerificationRequiredView.tsx`, `AccessRestrictedView.tsx`)
- **`UI-012` (P3):** `VerificationRequiredView` (`lines 13-29`) has no brief resend cooldown indicator after sending a verification email, which may encourage repeated clicks against Auth rate limits.
- *Positive note:* `SignInView` is focused, minimal, uses proper `autoComplete="email"` / `"current-password"`, `role="alert"`, and clears password state after submit.

### Pulse (`PulseView.tsx`)
- **`UI-011` (P3, shared):** Uses `p-5` on summary cards whereas `AccountView`, `TeamAdminView`, and auth cards use `p-6`. Counts grid (`grid-cols-3 gap-3`) works cleanly down to `320px`, though `text-xs` labels on `320px` sit tightly — worth visual verification at `320px`.

### Arena & Practice (`ArenaView.tsx`, `IndividualPracticeView.tsx`, `TeamPracticeView.tsx`)
- **`UI-002` (P1):** `ArenaView.tsx:12-46` implements `role="tablist"` and `role="tab"` without `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard switching or roving `tabIndex`.
- **`UI-004` (P2):** `TeamPracticeView.tsx:830-845` displays raw Firebase UIDs in the Participants list (`font-mono text-xs`). This is a known v0.1 usability limitation driven by the approved owner-only `users/{uid}` privacy rule. **No new member directory is assumed for v0.1.**
- **`UI-006` (P2):** On mobile (`< lg`), `IndividualPracticeView.tsx:386-451` and `TeamPracticeView.tsx:419-484` stack the session list above the detail panel with no auto-scroll or "Back to list" jump link when a user selects a session.
- **`UI-008` (P2, shared):** Inline delete problem buttons (`IndividualPracticeView.tsx:680-690`, `TeamPracticeView.tsx:730-740`) use `p-1.5` around `h-4 w-4` (`~28×28px`), below recommended mobile touch target size (`40–44px`).

### Team Admin (`TeamAdminView.tsx`)
- **`UI-001` (P1):** The 5-column invitations `<table>` (`TeamAdminView.tsx:287-360`) overflows horizontally on `375px` and `320px` viewports, especially when inline `Confirm revoke` / `Cancel` buttons appear. A stacked card list below `md:` would eliminate horizontal scrolling on phones.
- **`UI-011` (P3, shared):** Uses explicit `STATUS_LABELS` (`Pending`, `Expired`, `Used`, `Revoked`) while Practice views rely on CSS `capitalize` on raw enum values.

### Account (`AccountView.tsx`)
- **`UI-012` (P3, shared):** Displays raw `teamId` (`AccountView.tsx:36-41`) in `font-mono text-xs`. Minor polish; readable, though showing the team name (when available) alongside or instead of ID is friendlier.

### Shared Styling & System (`src/index.css`, `tailwind.config.js`, `src/components/ui/*`)
- **`UI-005` (P2):** `<select>`, `<textarea>`, status badges, `formatError()`, and `formatDate()` are duplicated across `TeamAdminView`, `IndividualPracticeView`, `TeamPracticeView`, and `PulseView`.
- **`UI-013` (P3):** `tailwind.config.js` and `src/index.css` list `Inter` and `JetBrains Mono` without importing/bundling font files; browsers fall back cleanly to system fonts (good for offline/perf, but should be documented).

---

## 6. Prioritized Issue Register

| ID | Page / Component | Problem | Evidence | User Impact | Priority | Recommended Fix | Complexity |
|---|---|---|---|---|---|---|---|
| `UI-001` | `TeamAdminView` | 5-col invitations table overflows on narrow mobile | `TeamAdminView.tsx:287-360` | Horizontal scrolling; cramped `Confirm revoke` buttons | **P1** | Render stacked cards below `md:` while keeping table on desktop | Small |
| `UI-002` | `ArenaView` | Tablist lacks arrow-key nav & roving `tabIndex` | `ArenaView.tsx:12-46` | Incomplete keyboard navigation for ARIA tabs | **P1** | Add `onKeyDown` (`ArrowLeft`/`ArrowRight`/`Home`/`End`) + roving `tabIndex` | Small |
| `UI-003` | `AppShell` | Sidebar footer still says `(v0.1 scaffold)` | `AppShell.tsx:55-57` | Signals unfinished app despite deployed v0.1 | **P2** | Update text to `CP Growth Hub · v0.1` | Small |
| `UI-004` | `TeamPracticeView` | Raw UID shown in Participants list | `TeamPracticeView.tsx:830-845` | Teammates cannot easily identify participants | **P2** | Document as v0.1 privacy limit; consider opt-in shared label in future release | Medium (future) |
| `UI-005` | Shared / 4 views | Duplicated `<select>`, `<textarea>`, badge, `formatError`/`formatDate` | `TeamAdminView`, `IndividualPracticeView`, `TeamPracticeView`, `PulseView` | Minor visual/behavior drift and maintenance overhead | **P2** | Extract `Select`, `Textarea`, `StatusBadge`, and `src/lib/format.ts` | Small |
| `UI-006` | `IndividualPracticeView`, `TeamPracticeView` | No mobile scroll/jump to selected session detail | `IndividualPracticeView.tsx:386-451`, `TeamPracticeView.tsx:419-484` | Tapping a session on mobile gives no immediate visible feedback above fold | **P2** | Scroll detail panel into view on mobile + add subtle "Back to sessions" link | Small |
| `UI-007` | `AppShell` | Mobile drawer lacks `Escape` and outside-click close | `AppShell.tsx:80-112` | Keyboard/touch friction closing menu | **P2** | Add `Escape` key handler and subtle click-outside overlay | Small |
| `UI-008` | `App.tsx`, Practice views | Unstyled error Sign out button; `~28px` delete icon targets | `App.tsx:58-66`; `IndividualPracticeView.tsx:680-690`; `TeamPracticeView.tsx:730-740` | Inconsistent controls; hard-to-tap destructive icons on mobile | **P2** | Reuse `<Button>`; enlarge icon buttons to `min-h-[36px] min-w-[36px]` (or `h-10 w-10` on mobile) | Small |
| `UI-009` | `AppShell`, `navigation.ts` | Non-admins see `Team Admin` nav item | `AppShell.tsx:34-52` | Extra nav entry leading to denied state | **P3** | Optional UX hide for non-admins (Rules stay authoritative) | Small |
| `UI-010` | `AppShell`, `SignInView` | Plain text brand wordmark only | `AppShell.tsx:28-31`, `SignInView.tsx:40-44` | Subtle lack of visual anchor | **P3** | Add small Lucide icon mark in `teal-700` | Small |
| `UI-011` | `PulseView`, Practice, Admin, Account | Minor `p-5`/`p-6` padding & badge capitalization drift | `PulseView`, `AccountView`, `TeamAdminView`, Practice views | Slightly uneven vertical rhythm | **P3** | Standardize card padding (`p-5 sm:p-6`) and badge label mapping | Small |
| `UI-012` | `VerificationRequiredView`, `AccountView` | No resend cooldown hint; raw `teamId` displayed | `VerificationRequiredView.tsx:13-29`; `AccountView.tsx:36-41` | Minor friction / technical label exposure | **P3** | Add brief disabled cooldown after resend; keep `teamId` subtle or pair with team name | Small |
| `UI-013` | `tailwind.config.js`, `src/index.css` | `Inter` / `JetBrains Mono` not bundled | `tailwind.config.js:6-24`, `src/index.css:6-8` | Relies on OS fallback fonts | **P3** | Document system-font fallback intentionally (or load fonts in future opt-in step) | Small |

---

## 7. Responsive Audit Summary (Source-Code Assessment)

| Viewport | Assessment | Key Observation |
|---|---|---|
| **1440px (Wide desktop)** | Good | `max-w-5xl` container + `w-60` sidebar keeps line lengths comfortable and balanced |
| **1280px (Laptop)** | Good | `lg:grid-cols-5` (2/3 split) in Practice views and `lg:grid-cols-2` in Pulse fit cleanly |
| **768px (Tablet)** | Fair–Good | Mobile top bar remains active below `1024px` (`lg:hidden`); single-column stacks avoid crowding |
| **375px (Narrow mobile)** | Needs Polish | `TeamAdminView` table overflows horizontally (`UI-001`); Practice master-detail requires scrolling (`UI-006`); delete icons are small (`UI-008`) |
| **320px (Small mobile)** | Needs Polish | Same as `375px`, plus Pulse 3-col count cards (`Scheduled`/`Active`/`Completed`) need visual check for truncation |

---

## 8. Accessibility Findings

- **Strong baseline:** Global `:focus-visible` teal outline; `html lang="en"`; semantic `<nav>`, `<main>`, `<header>`, `<section>`, `<dl>`; `Input` uses `useId()`, `aria-invalid`, and `aria-describedby`; `StatePanel` uses `role="status"`/`role="alert"` and `aria-live="polite"`; `aria-current="page"` on active nav buttons; `aria-pressed` on selected session cards; `aria-label` on icon-only delete/menu buttons.
- **Gaps to address:**
  1. `ArenaView` tablist missing arrow-key navigation and roving `tabIndex` (`UI-002`).
  2. Mobile menu drawer missing `Escape` dismissal (`UI-007`).
  3. Icon-only remove buttons below recommended touch target size (`UI-008`).

---

## 9. Design System Assessment (Direction A)

Current implicit tokens are cohesive and worth codifying lightly — **no replacement needed**:
- **Surfaces:** `bg-slate-50` (page), `bg-white` (cards/nav), `border-slate-200` (dividers), `border-slate-300` (inputs).
- **Text:** `text-slate-900` (primary), `text-slate-700`/`text-slate-600` (secondary), `text-slate-500` (muted).
- **Accent:** `teal-700` (primary action/focus), `teal-800` (active nav/links), `teal-50`/`teal-200` (active/info surface).
- **Status:** `emerald` (completed), `amber` (expired/archived/denied), `red-700` (danger/error/revoked).
- **Radii:** `rounded-lg` (cards), `rounded-md` (buttons/inputs/nav items), `rounded` (badges/tabs).
- **Icons:** Lucide React (`h-4 w-4` nav/actions, `h-3.5 w-3.5` compact inline, `h-5 w-5` state panels). No emojis.

---

## 10. Proposed Phased Implementation Sequence (Recommendation Only)

1. **Phase 1 — Global layout & shared components:** `UI-003`, `UI-005`, `UI-007`, `UI-008`, `UI-010` (clean footer label, small shared `Select`/`Textarea`/`StatusBadge`/`format` helpers, drawer `Escape` close, consistent `<Button>` & touch targets, optional subtle icon mark).
2. **Phase 2 — Dashboard & Practice pages:** `UI-002`, `UI-006`, `UI-011` (`ArenaView` keyboard tabs, mobile detail scroll/back link, standardized card padding & badge labels).
3. **Phase 3 — Admin, Account & Auth pages:** `UI-001`, `UI-009`, `UI-012` (responsive mobile card view for invitations table, optional non-admin `Team Admin` nav hiding, resend cooldown hint).
4. **Phase 4 — Responsive & accessibility refinements:** Verify `320px`, `375px`, `768px`, `1280px`, `1440px` live in browser against Emulators; verify keyboard-only tab/drawer/form flows.
5. **Phase 5 — Final UI regression QA:** Run `npm run typecheck`, `npm run typecheck:tests`, `npm run test:unit`, `npm run test:auth-emulator`, `npm run test:rules`, `npm run build`, and `npm audit`.

---

## 11. Explicit Out-of-Scope Items

- New design system, dark-mode theme switcher, or unnecessary animations.
- New member directory to resolve UID labels in v0.1 (`UI-004` — deferred).
- Codeforces integration, Lounge/chat, Growth workflows, PWA/offline cache, points/streaks/leaderboards, notifications, billing, multi-admin/multi-team.
- Any changes to `firestore.rules`, `firestore.indexes.json`, Auth logic, or hosted Firebase resources.

---

## 12. Final Audit Verdict

**Audit complete (source-code verified).** The v0.1 UI is clean, minimal, accessible at baseline, and aligned with Direction A. Addressing **2 P1** and **6 P2** items in a small, focused polish pass will make the app significantly sharper on narrow mobile screens and complete keyboard accessibility without altering product scope or security boundaries.
