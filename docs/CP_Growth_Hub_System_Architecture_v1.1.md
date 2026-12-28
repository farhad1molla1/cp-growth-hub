# CP Growth Hub — System Architecture v1.1
**Status:** Proposed baseline for documentation and pre-development hardening  
**Version:** 1.1  
**Date:** 28 December 2026

## 1. Authority and change control

This document supersedes the preliminary System Architecture v1.0 as the proposed architecture baseline. It incorporates the agreed Product Blueprint, phased release strategy, and Pre-Development Audit v1.0.

- The Product Owner has final approval authority.
- This document does not authorize production deployment, paid services, billing enablement, destructive database changes, or external account changes.
- No feature may be added beyond the agreed Blueprint without explicit discussion and approval.
- Changes to privacy, ownership, roles, access, or retention require a decision record and updated tests.
- If a secure implementation cannot be achieved within free-tier constraints, stop and present safe alternatives. Never weaken security to preserve schedule.
- This is a design baseline, not evidence that code, Firebase, security rules, or a repository have been implemented or audited.

## 2. Product definition

CP Growth Hub is a private, small-team Competitive Programming learning workspace. It organizes learning and collaboration around external judges; it does not replace Codeforces, AtCoder, or VJudge.

Principles:
1. Individual growth and collective team strength.
2. Share by choice; learn without judgment.
3. Personal data is private by default.
4. Every feature must have a clear CP learning outcome.
5. Keep the product focused; avoid duplication and unnecessary gamification.
6. Beginner-friendly workflows.
7. Prefer a small, reliable release over a broad, fragile first release.

Agreed assumptions:
- Initial team size: 3, expandable later.
- Individual account per member.
- Responsive web app first; PWA deferred.
- Email + password authentication.
- Admin-issued invitations only.
- Codeforces is the first judge integration.
- Individual Practice and Team Practice are distinct session types.
- Free-tier-only infrastructure unless separately approved.
- Always-online availability is preferred, but free-tier uptime is not guaranteed.

## 3. Product modules

| Module | Responsibility | Release |
|---|---|---|
| Pulse | Overview, team status, upcoming sessions/contests, permitted shared updates, owner-only personal insights | v0.1 minimal |
| Arena | Individual Practice, Team Practice, Virtual Contest, Official Contest tracking | v0.1 core; expand v0.2 |
| Connect | Team Lounge, problem discussions, session chat, contextual help | v0.3 |
| Growth | Upsolve, Mistake Log, Revision Queue, Contest Debrief | v0.4 |

Boundaries:
- Team Lounge belongs to Connect.
- Problem Room is a problem-specific discussion thread, not a top-level module.
- Help requests are contextual states/actions inside discussions, not a separate Help Desk.
- Session chat is tied to an Arena session and lives in Connect.
- Mistake Log, Upsolve, Revision Queue, and Contest Debrief belong to Growth.
- Sharing a personal note creates a separate team-owned copy; the private original remains private.
- No points economy, helpfulness leaderboard, artificial first-to-solve lockout, or broad social feed in v0.1.

## 4. Phased release strategy

### v0.1 — Private Team Core
Goal: a small team can securely sign in, join, and run basic practice sessions.

In scope:
- Email/password authentication.
- Controlled one-time Admin bootstrap.
- Admin-issued, single-use invitations.
- Membership and role management.
- Minimal Pulse overview.
- Individual Practice with private session/progress.
- Basic Team Practice: create/join, shared problem list, participant status, session outcome.
- Privacy/security foundation and responsive baseline.
- Loading, empty, error, and permission-denied states.

Out of scope:
- Codeforces integration.
- Chat, Lounge, discussions, or messaging.
- Virtual/Official Contest workflows beyond clearly labelled future placeholders.
- Growth workflows.
- Push notifications, PWA/offline mode, voice/video, complex scoring, leaderboards, lockout, paid infrastructure.

### v0.2 — Judge-aware Practice
- Codeforces public problem metadata and selected public data.
- Central adapter, cache, on-demand/manual refresh, stale-cache fallback, request throttling.
- Virtual Contest and Official Contest tracking.
- Contest rule-aware collaboration restrictions.
- No Codeforces password or private account credentials stored.

### v0.3 — Connect
- Team Lounge, threaded problem discussions, session chat, contextual help.
- Safe text/Markdown rendering and URL handling.
- Privacy-aware notifications.
- Explicit one-time sharing actions.

### v0.4 — Growth
- Upsolve, Mistake Log, Revision Queue, Contest Debrief.
- Private by default; explicit user action creates a team-owned shared copy.

### v1.0 — Complete and hardened Hub
- Team lifecycle/admin improvements.
- Member self-service export/deletion.
- Retention/lifecycle controls.
- Full regression, privacy, security, accessibility, usability review.
- Recovery rehearsal and release documentation.

Version labels describe delivery stages, not a guarantee of production-grade completeness.

## 5. Roles and authority

Roles:
- **Admin:** manages team settings, invitations, membership, and team-owned data.
- **Member:** participates in team activities and manages their own personal data.
- **Unauthenticated visitor:** no private team access.

Non-negotiable boundaries:
- Users cannot create their own membership or promote their role.
- Admin cannot browse, export, or delete members' private data.
- Admin powers apply to team-owned data only.
- A consent record alone does not authorize broad Admin access to private data.
- v1 prefers members to self-export and self-delete personal data.
- Any future Admin-assisted private-data operation requires a separately designed, narrowly scoped, expiring, auditable, tested workflow; it is not part of v0.1.
- Sensitive Admin actions affecting team-owned data must be auditable without logging private content.

H2 must provide an action-by-action permission matrix.

## 6. Privacy, ownership, consent, lifecycle

Privacy is a foundational data and authorization requirement, not a UI preference.

| Class | Meaning | Default access |
|---|---|---|
| PERSONAL | User-owned private information | Owner only |
| TEAM | Team-owned content | Authorized team members under rules |
| CONSENTED_COPY | Separate copy shared by explicit owner action | Team access under copy policy |
| SYSTEM | Operational records such as invitations/audit metadata | Narrowly scoped access |

Personal data includes practice history, notes, mistakes, weakest topics, submissions, schedules, availability, private reflections, and personal learning insights.

Consent rules:
1. Sharing is initiated by the data owner.
2. Consent identifies specific data and purpose.
3. Consent for one share does not authorize future shares or continuous sync.
4. v1 uses one-time snapshots, not live sync.
5. The private original remains private and owner-controlled.
6. Revocation blocks future sharing/access as defined by policy; it cannot retrieve screenshots, downloads, or already exported copies.
7. Removal of an existing team copy follows a separate retention/removal policy.
8. Consent events are recorded without unnecessary sensitive content.

Member departure:
- Revoke access to team resources.
- Personal data remains private and follows the member's export/deletion lifecycle.
- Team-owned contributions remain with the team under the retention policy.
- Never silently convert personal data into team-owned data.

Client-side privacy:
- Disable Firestore web persistent offline cache in v0.1.
- Do not store personal notes or sensitive progress in localStorage/sessionStorage.
- Clear in-memory private state on sign-out and account switch.
- Do not expose private data in notification previews.
- Aggregate statistics must not enable inference of individual private data.

H4 defines exact share, revoke, departure, export, deletion, and retention semantics.

## 7. Proposed technology baseline

| Layer | Proposed technology | Constraints |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | Responsive web first |
| UI | Tailwind CSS + Lucide | No emoji in product UI |
| Authentication | Firebase Authentication | Email/password |
| Database | Cloud Firestore | Rules authoritative for client access |
| Hosting | Firebase Hosting | Spark/free plan initially |
| Judge data | Codeforces public API | Adapter, cache, throttling, manual refresh |
| Tests | Vitest/React Testing Library + Firebase Emulator Suite | Allow and deny tests |
| CI | GitHub Actions | Lockfile-based install and automated checks |

Free-tier rule: use Firebase Spark initially. Re-check quotas, terms, and feature availability before deployment. Do not enable billing or introduce paid services without explicit approval.

No trusted backend assumption:
- Browser is untrusted.
- Firestore Security Rules enforce access independently of UI.
- Firestore Admin SDK/server credentials bypass Security Rules.
- Never put privileged credentials in the frontend.
- Do not simulate trusted server behavior in React.
- Cloud Functions are not assumed available under the selected free-tier plan.
- Cloudflare Worker or another server component is not in initial scope; consider only if a demonstrated need arises and the Product Owner approves.

Codeforces constraints:
- Never store Codeforces passwords or private account credentials.
- Centralize judge requests in one adapter.
- Design for no more than one request every two seconds.
- Cache responses; avoid repeated polling.
- Prefer on-demand/manual refresh and stale-cache fallback.
- Test browser CORS behavior for the exact required API methods before choosing direct browser requests.
- Treat public judge data as external data, not authorization input.
- Label inferred weakness/topic insights and suppress them when data is insufficient.

## 8. Provisional Firestore collection map

This is a logical starting map, not a final schema. H3 must define every path, field policy, and query before implementation.

| Collection/path family | Intended ownership | Initial use |
|---|---|---|
| `users` | PERSONAL/SYSTEM fields separated | Account profile and minimal preferences |
| `teams` | TEAM | Team metadata/settings |
| `teamMembers` | TEAM/SYSTEM | Membership and roles |
| `invitations` | SYSTEM | Admin-issued invitation lifecycle |
| `sessions` | TEAM or PERSONAL by type | Arena session metadata |
| `sessionProblems` | Same owner as session | Session problem list |
| `sessionParticipants` | TEAM plus private fields separated | Participation state |
| `discussions` | TEAM | v0.3 threads |
| `messages` | TEAM | v0.3 messages |
| `helpRequests` | TEAM | v0.3 contextual help |
| `personalNotes` | PERSONAL | v0.4 private notes |
| `revisionItems` | PERSONAL | v0.4 revision queue |
| `sharedNotes` | TEAM/CONSENTED_COPY | Shared snapshots |
| `upsolveItems` | PERSONAL | v0.4 upsolve records |
| `contestDebriefs` | PERSONAL by default | v0.4 private debriefs |
| `consents` | SYSTEM metadata + owner-scoped access | Sharing decisions |
| `auditLogs` | SYSTEM | Sensitive team-admin action metadata |

Schema principles:
- Separate personal and team-owned data at database level, not only in UI.
- Avoid mixed documents containing private fields readable by all team members.
- Avoid broad wildcard allow rules.
- Firestore Rules are not query filters; each query must be provably allowed.
- Define immutable fields and allowed field changes for every write path.
- Define schema version/migration strategy before production data schema.
- Store canonical timestamps in UTC; display in local timezone.
- Keep audit logs free of message bodies, private notes, credentials, and unnecessary private values.

H3 may refine or replace this map before implementation.

## 9. Invitation and Admin bootstrap — P0 gate

Admin bootstrap:
- One controlled, operator-authorized initial Admin bootstrap.
- No public client route/UI action can grant arbitrary Admin role.
- Bootstrap authority cannot rely on a user-editable profile field.
- Must be compatible with approved free-tier architecture and proven in Firebase Emulator.
- If no safe Spark-compatible mechanism exists, stop and present alternatives; do not weaken the trust model.

Invitation acceptance must bind a specific team, normalized intended email, allowed role, expiry, and single-use state. Acceptance must be replay-resistant and atomic.

Emulator tests must prove:
- wrong email cannot accept;
- unverified email cannot accept if verified identity is required;
- expired or revoked invitation cannot be accepted;
- used invitation cannot be reused;
- concurrent attempts cannot create duplicate/conflicting membership;
- client cannot change role/team;
- client cannot self-promote.

This is a hard gate before v0.1 implementation acceptance.

## 10. Security architecture and threat boundaries

Trust boundaries:
1. Browser/client ↔ Firebase Authentication.
2. Browser/client ↔ Firestore Security Rules.
3. Application ↔ Codeforces public API.
4. Admin UI ↔ team-owned administrative operations.
5. Personal data ↔ explicit sharing boundary.
6. Repository/CI ↔ deployment configuration and secrets.

Threats requiring mitigations:
- Unauthorized access to another member's personal data.
- Self-promotion or forged membership.
- Invitation replay, race conditions, wrong-email acceptance.
- Malicious user content (XSS, unsafe URLs, oversized payloads).
- Leakage through logs, notifications, browser cache, or aggregate analytics.
- Client tampering with role, ownership, consent, or timestamps.
- Dependency compromise and accidental secret commits.
- Quota exhaustion or abusive refresh/message/invitation behavior.
- Accidental deletion, account loss, and provider outages.

H6 maps each threat to assets, attacker capability, mitigation, residual risk, and test evidence.

## 11. Firestore access-control principles

Before implementation, every path needs a data access matrix defining:
- owner;
- read/create/update/delete permissions;
- role and membership preconditions;
- field allowlist and immutable fields;
- consent requirements;
- query shape and required indexes;
- retention/deletion behavior;
- positive and negative test cases.

Rules must deny by default, validate identity/current membership/ownership/allowed fields, prevent role or ownership escalation, avoid broad wildcard access, and be tested for allowed and denied operations. The UI is never the security boundary.

## 12. User-generated content and abuse controls

For v0.3 onward:
- Render safe text or a deliberately restricted Markdown subset; never arbitrary raw HTML.
- Validate/normalize links and reject unsafe URL schemes.
- Set sensible message/title/payload size limits.
- Do not log message bodies or private content.
- Add practical rate limits for invitations, messages, session creation, and judge refreshes.
- Test malicious markup, malformed URLs, oversized inputs, and permission changes.

Exact limits are chosen in the relevant milestone specification.

## 13. Reliability, recovery, operations

Free-tier service has no guaranteed uptime commitment. Before production use, define:
- owner export capabilities;
- accidental deletion handling;
- account recovery expectations;
- quota exhaustion behavior;
- response to Firebase/Codeforces outages;
- reconstructable data from public sources;
- restore test and authorized operators.

Do not claim automatic backup or point-in-time recovery until exact provider capability and plan are verified. H7 defines environment separation, backup/export expectations, restore rehearsal, and limitations.

## 14. Repository, CI, release discipline

Repository:
- Keep repository private during early development unless the Product Owner decides otherwise.
- Maintain `.gitignore` before adding local configuration.
- Never commit API keys, tokens, passwords, credentials, private environment files, service-account files, private keys, sensitive personal data, private exports, or database dumps.
- Use safe placeholders in docs/examples.
- Enable available secret scanning and push protection.
- Review `git status`, staged file list, and staged diff before every push.
- Push only necessary files.
- If a secret is committed: stop, revoke/rotate it, and address repository history. Removing it in a later commit is insufficient.

CI minimum:
- lockfile-based dependency install;
- lint;
- TypeScript typecheck;
- unit/component tests;
- Firestore Rules Emulator tests;
- production build;
- secret/dependency checks where available.

Use branch protection and PR review where practical. H8 defines exact workflows after repository inspection. This document does not imply repository changes.

## 15. UI/UX baseline

- Minimal developer-workspace aesthetic.
- Dark-first is proposed; light mode can follow after core stability.
- Deep navy/charcoal surfaces, teal primary accent, muted gold secondary accent, restrained status colors.
- Pixel art only for small identity/empty-state/milestone moments; never dense problem statements, code, tables, timers, or primary controls.
- Desktop: compact left navigation, page header, central work area, optional contextual panel.
- Mobile: compact navigation, thumb-friendly actions, readable discussions.
- Discussion prioritizes conversation; problem details may collapse.
- Arena contest views may use a focused wider layout.
- Readable sans-serif body, monospace code, syntax highlighting/math where needed.
- Keyboard navigation, visible focus, semantic labels, adequate contrast, reduced motion, clear permission-denied states.
- Destructive actions require confirmation.
- Use Lucide icons rather than emoji.
- English UI is a working recommendation; discussions may be Bangla or English. Confirm before locking language policy.

## 16. Time and event semantics

- Store canonical timestamps in UTC; display local time.
- Distinguish scheduled start, actual start, deadline, and completion.
- Define whether timers are informational or authoritative.
- Do not trust client clock for security-sensitive expiry or role decisions.
- Invitation expiry and single-use acceptance need trusted time semantics supported by the implementation.

## 17. Required pre-development deliverables (H1–H9)

| ID | Deliverable | Exit condition |
|---|---|---|
| H1 | Product requirements + v0.1 scope | Every v0.1 requirement has ID and acceptance test |
| H2 | Role/permission matrix | Every action has owner and allowed roles |
| H3 | Collection-level data access matrix | Every path has explicit read/write/delete and field rules |
| H4 | Consent/data lifecycle policy | Share, revoke, leave, export, delete, retention are clear |
| H5 | Invitation/Admin bootstrap design | Emulator proof: no self-promotion, wrong-email acceptance, or invite replay |
| H6 | Threat model | High-risk threats have mitigations and tests |
| H7 | Environment/recovery plan | Local/test/prod separation and restore expectations defined |
| H8 | CI/repository protection | Automated checks and secret-safe push checklist defined |
| H9 | v0.1 release criteria | E2E criteria, known limitations, rollback plan defined |

Recommended order: H1 → H2 → H3 → H4 → H5 → H6 → H7 → H8 → H9. Cross-check deliverables against each other.

## 18. Milestone Definition of Done

A milestone completes only when applicable conditions are met:
1. Scope matches approved Blueprint; no unapproved feature creep.
2. Acceptance criteria pass.
3. TypeScript and lint pass.
4. Relevant unit/component/integration tests pass.
5. Firestore Rules allow and deny tests pass.
6. Privacy regression tests pass.
7. Desktop and mobile checks pass.
8. Loading, empty, error, and permission-denied states are handled.
9. No secrets/private user data in fixtures, logs, or commits.
10. Documentation and decision log are updated.
11. Git diff and staged files are reviewed.
12. Secret scanning/push protection checked where available.
13. Only necessary files are committed/pushed, and only when authorized.
14. Release report records tests, known issues, acceptance status, and next gate.

A failed security or privacy test blocks acceptance even if the UI works.

## 19. Readiness decision

**NOT READY for v0.1 feature implementation yet.**

The product direction and phased scope are established, and this document provides a coherent proposed baseline. However, H1–H9 and cross-checks remain outstanding. Invitation/Admin bootstrap and Firestore access rules are high-risk gates. No source-code, Firebase project, Emulator, or repository audit has been performed as part of this document.

**Next action:** Create H1 — Product Requirements and v0.1 Scope Specification, translating the approved Blueprint into uniquely identified requirements, user journeys, acceptance criteria, exclusions, and traceability.

## 20. Decision log

| Decision | Current position | Status |
|---|---|---|
| Product scope | Four modules; phased delivery | Agreed |
| Initial team size | 3, expandable | Agreed |
| Account model | Individual accounts | Agreed |
| Authentication | Email + password | Agreed |
| Invitations | Admin-issued only | Agreed |
| Initial platform | Responsive web app | Agreed |
| Judge integration | Codeforces first | Agreed |
| Practice modes | Individual and Team separate; later Virtual/Official | Agreed |
| Privacy default | Private; explicit scoped sharing | Agreed |
| Admin private-data access | No general access; self-service preferred | Hardening baseline |
| Sharing model | One-time team-owned snapshot | Hardening baseline |
| Offline persistence | Disabled in v0.1 | Hardening baseline |
| Infrastructure | Firebase Spark/free tier initially | Proposed; verify current limits |
| PWA | Deferred | Agreed direction |
| Paid services | None without explicit approval | Agreed |
| UI language | English recommendation; Bangla/English discussions | Not locked |
| Theme | Dark-first recommendation | Not locked |

---
**End — CP Growth Hub System Architecture v1.1**
