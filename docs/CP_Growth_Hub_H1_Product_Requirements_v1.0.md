# CP Growth Hub — H1 Product Requirements & v0.1 Scope Specification
**Document ID:** H1  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Draft for Product Owner review  
**Parent baseline:** System Architecture v1.1

---

## 1. Purpose

This document converts the approved CP Growth Hub Product Blueprint into testable v0.1 requirements. It defines:
- the exact first-release boundary;
- actors and core user journeys;
- functional and non-functional requirements;
- acceptance criteria;
- explicit exclusions;
- traceability to the agreed product modules and later hardening documents.

This is a requirements specification, not implementation evidence. A requirement is not complete merely because a screen or button exists; its acceptance criteria must pass.

## 2. Product outcome for v0.1

At the end of v0.1, a small private team must be able to:
1. sign in with an individual account;
2. have one controlled initial Admin;
3. join the team only through a valid Admin-issued invitation;
4. see basic team information and permitted team status;
5. create and manage a private Individual Practice session;
6. create/join a basic Team Practice session;
7. see only the data their role and ownership permit;
8. leave/sign out without private state leaking to another account.

The first release is a secure team core, not yet a complete CP productivity suite.

## 3. Actors

| Actor | Description | Allowed scope |
|---|---|---|
| Visitor | Not authenticated | Sign-in / account access entry points only |
| Authenticated non-member | Has an account but no active team membership | No team content; invitation acceptance only if valid |
| Admin | Authorized initial/team Admin | Team settings, invitations, membership, team-owned data |
| Member | Active team member | Own personal data and permitted team activities |

No other roles are introduced in v0.1.

## 4. Scope

### 4.1 Included

- Email/password authentication.
- Email verification if required by the approved invitation trust model.
- Controlled initial Admin bootstrap.
- Admin-issued invitations bound to intended identity, team, role, expiry, and single-use state.
- Membership and role records.
- Minimal Pulse overview.
- Individual Practice session creation, viewing, updating, and completion.
- Basic Team Practice session creation, joining, participant status, shared problem list, and outcome.
- Strict separation between personal and team-owned fields/data.
- Responsive desktop and mobile layouts.
- Loading, empty, error, and permission-denied states.
- Security Rules and Emulator tests.
- Basic audit metadata for sensitive team administration.
- Sign-out and account-switch cleanup of in-memory private state.

### 4.2 Explicitly excluded

- Codeforces API integration or automatic judge data.
- AtCoder, VJudge, or any other judge integration.
- Team Lounge, problem discussion threads, chat, session messaging, or help desk.
- Upsolve, Mistake Log, Revision Queue, or Contest Debrief workflows.
- Virtual Contest and Official Contest functional workflows.
- Public registration or public team discovery.
- User self-service team creation.
- User self-promotion or role selection.
- Admin browsing/export/deletion of members' private data.
- Continuous synchronization of private notes to team space.
- Points, rankings, leaderboards, streak pressure, or complex scoring.
- First-to-solve lockout.
- Push notifications, email notification automation, voice/video.
- PWA installation and offline mode.
- Firestore persistent web offline cache.
- Paid services, billing enablement, or paid infrastructure.
- Multi-team membership unless a later approved requirement establishes it.
- Native mobile applications.

A placeholder for a future module must be clearly marked as “Coming later” or omitted. It must not imply that the feature currently works.

## 5. User journeys and acceptance criteria

### J-01 — Sign in

**Actor:** Existing user  
**Flow:** Open app → enter email/password → authenticate → route according to membership state.

Acceptance:
- AC-AUTH-01: Valid credentials authenticate the correct account.
- AC-AUTH-02: Invalid credentials show a safe, understandable error without exposing account-sensitive details unnecessarily.
- AC-AUTH-03: Unauthenticated users cannot read team data by directly navigating to an application URL.
- AC-AUTH-04: Auth state is checked before protected content is rendered.
- AC-AUTH-05: Sign-out ends the authenticated session and clears in-memory private state.
- AC-AUTH-06: Switching accounts in the same browser does not display the previous account's private data.

### J-02 — Controlled Admin bootstrap

**Actor:** Operator / designated initial Admin  
**Flow:** Authorized bootstrap procedure → initial Admin identity is established → Admin can access team administration.

Acceptance:
- AC-BOOT-01: Only the approved bootstrap procedure can establish the initial Admin.
- AC-BOOT-02: A normal client cannot grant itself Admin role by changing profile fields, request payloads, or Firestore documents.
- AC-BOOT-03: A second unauthorized bootstrap attempt is denied.
- AC-BOOT-04: Bootstrap behavior is tested in Firebase Emulator.
- AC-BOOT-05: If the proposed free-tier implementation cannot prove these properties, implementation stops and alternatives are presented.

### J-03 — Admin issues invitation

**Actor:** Admin  
**Flow:** Open member management → enter intended email and role → create invitation → share invitation through an out-of-band channel.

Acceptance:
- AC-INV-01: Only an authorized Admin can create an invitation.
- AC-INV-02: Invitation is bound to one team, normalized intended email, permitted role, expiry, and single-use state.
- AC-INV-03: The client cannot assign an arbitrary role or team to the invitation.
- AC-INV-04: Invitation creation is validated by Security Rules or a separately approved trusted mechanism; UI-only checks are insufficient.
- AC-INV-05: Invitation secrets/tokens are not written to application logs.
- AC-INV-06: Admin can revoke an unused invitation.
- AC-INV-07: Invitation lifecycle events are auditable without logging unnecessary private data.

### J-04 — User accepts invitation

**Actor:** Authenticated non-member  
**Flow:** Sign in with intended email → open invitation → accept → become member with invited role.

Acceptance:
- AC-ACCEPT-01: Only the intended normalized email identity can accept.
- AC-ACCEPT-02: If verified email is part of the trust model, unverified identities are rejected.
- AC-ACCEPT-03: Expired invitations are rejected.
- AC-ACCEPT-04: Revoked invitations are rejected.
- AC-ACCEPT-05: Used invitations cannot be reused.
- AC-ACCEPT-06: Concurrent acceptance attempts cannot create duplicate/conflicting memberships.
- AC-ACCEPT-07: Accepted role and team come from the invitation record, not client-supplied values.
- AC-ACCEPT-08: A user cannot accept an invitation and alter their role to Admin.
- AC-ACCEPT-09: All cases are verified in Firebase Emulator, including negative tests.

### J-05 — View minimal Pulse

**Actor:** Active team member  
**Flow:** Open Pulse → view basic team information and permitted team status.

Acceptance:
- AC-PULSE-01: Pulse displays only team-owned or explicitly permitted shared information.
- AC-PULSE-02: It does not reveal another member's private practice history, notes, mistakes, schedule, availability, submissions, or personal insights.
- AC-PULSE-03: Empty states are clear when no sessions exist.
- AC-PULSE-04: Permission failures do not fall back to broad or public reads.
- AC-PULSE-05: Pulse works at supported desktop and mobile widths.

### J-06 — Create and manage Individual Practice

**Actor:** Active member  
**Flow:** Arena → Individual Practice → create session → update own session → complete session.

Acceptance:
- AC-IND-01: A member can create an Individual Practice session owned by that member.
- AC-IND-02: Personal session details are readable only by the owner unless a future explicit sharing flow is approved.
- AC-IND-03: Another member, including Admin, cannot read or modify the private session through direct database/API access.
- AC-IND-04: A member cannot change the owner field to another user or team.
- AC-IND-05: The owner can update only allowed fields and valid state transitions.
- AC-IND-06: The owner can mark the session complete and record its permitted outcome.
- AC-IND-07: Empty, loading, error, and permission-denied states are handled.
- AC-IND-08: No private session data is stored in localStorage/sessionStorage or persistent browser cache.

### J-07 — Create and join Team Practice

**Actor:** Active team member  
**Flow:** Arena → Team Practice → create session → invite/join eligible team members → collaborate using shared problem list/status → record outcome.

Acceptance:
- AC-TEAM-01: Only an active team member can create or join a Team Practice session.
- AC-TEAM-02: The session is team-owned and accessible only to current authorized team members.
- AC-TEAM-03: A participant can see the shared problem list and permitted participant status.
- AC-TEAM-04: A participant cannot modify another participant's private fields.
- AC-TEAM-05: Team session documents do not contain unrelated private member data.
- AC-TEAM-06: Membership revocation prevents future access to protected team session data according to the approved lifecycle policy.
- AC-TEAM-07: Session completion/outcome is recorded as team-owned data.
- AC-TEAM-08: There is no chat, message thread, scoring engine, leaderboard, or first-to-solve lockout in v0.1.
- AC-TEAM-09: Concurrent updates do not silently overwrite another participant's unrelated fields.

### J-08 — Admin manages team-owned data and membership

**Actor:** Admin  
**Flow:** Open administration → update team settings, issue/revoke invitations, manage membership, manage team-owned content.

Acceptance:
- AC-ADMIN-01: Only Admin can perform defined Admin-only actions.
- AC-ADMIN-02: Admin cannot read/export/delete personal practice data or private notes.
- AC-ADMIN-03: Admin can manage team-owned records only within the documented permission matrix.
- AC-ADMIN-04: Sensitive Admin actions create an audit metadata record.
- AC-ADMIN-05: Audit metadata excludes private content, passwords, tokens, and unnecessary personal data.
- AC-ADMIN-06: Removing a member revokes team access but does not silently transfer or expose their personal data.

### J-09 — Sign out and account switch

**Actor:** Authenticated user  
**Flow:** Sign out → return to public/auth entry → another account may sign in.

Acceptance:
- AC-SESSION-01: Sign-out clears in-memory personal/team data from the application state.
- AC-SESSION-02: Cached UI state from the previous account is not rendered for the next account.
- AC-SESSION-03: No private notes/progress are persisted in localStorage/sessionStorage.
- AC-SESSION-04: Firestore persistent web cache is disabled for v0.1.
- AC-SESSION-05: Protected routes re-check authentication and authorization after account changes.

## 6. Cross-cutting non-functional requirements

### Security
- NFR-SEC-01: Firestore Rules deny by default.
- NFR-SEC-02: Authorization is enforced by backend rules, not only frontend visibility.
- NFR-SEC-03: Every data path has explicit read/create/update/delete policy before implementation.
- NFR-SEC-04: Role, owner, team, consent, and lifecycle fields cannot be escalated by client tampering.
- NFR-SEC-05: Security tests include both permitted and forbidden operations.
- NFR-SEC-06: No secrets are shipped to the browser or committed to Git.

### Privacy
- NFR-PRIV-01: Personal data is private by default.
- NFR-PRIV-02: Personal and team-owned data are separated at database level.
- NFR-PRIV-03: Admin has no general access to member-private data.
- NFR-PRIV-04: No private data in logs, notifications, or persistent browser storage.
- NFR-PRIV-05: Account sign-out/switch clears in-memory private state.

### Reliability and usability
- NFR-REL-01: Loading, empty, error, and permission-denied states are explicit.
- NFR-REL-02: The app remains understandable when Firebase is unavailable or quota is exhausted.
- NFR-UX-01: Core flows are usable on desktop and mobile.
- NFR-UX-02: Keyboard focus and semantic labels are present for interactive controls.
- NFR-UX-03: Layouts remain readable at narrow mobile widths.
- NFR-UX-04: Destructive actions require confirmation.
- NFR-UX-05: Avoid unnecessary modals and confusing duplicate navigation.

### Performance and limits
- NFR-PERF-01: Avoid unnecessary Firestore listeners and repeated reads.
- NFR-PERF-02: Use bounded queries and pagination where lists can grow; do not load unbounded collections.
- NFR-PERF-03: Define practical field and document size limits before implementing user-generated content.
- NFR-PERF-04: Do not introduce polling without a documented need and interval.

## 7. Data ownership requirements

| Data | Owner | Admin access |
|---|---|---|
| Account identity/auth state | Individual/system | Only minimum membership/admin metadata needed |
| Private Individual Practice session | Individual | No |
| Team Practice session metadata/problem list | Team | Yes, within team permissions |
| Participant's private notes/reflection | Individual | No |
| Participant's shared status explicitly defined as team data | Team | Yes, as specified |
| Invitation | System/team administration | Yes, authorized Admin |
| Membership/role record | Team/system | Yes, authorized Admin |
| Audit metadata | System | Narrowly authorized |
| Future Growth records | Individual by default | No |

Exact fields and paths are finalized in H3, not inferred from this table.

## 8. v0.1 navigation and screen inventory

Only the following functional areas are required:

1. Authentication entry (sign in; account creation only through approved account policy).
2. Pulse (minimal overview).
3. Arena
   - Individual Practice
   - Team Practice
4. Team administration (Admin only)
   - Team settings (minimum required)
   - Membership
   - Invitations
5. Account/session controls (profile basics, sign out).

Connect and Growth may be omitted or shown as non-interactive future placeholders. Do not build empty sub-pages that imply completed features.

## 9. Error and edge-case requirements

- Invalid/expired/revoked/used invitation: show a clear, non-sensitive reason and safe next action.
- Wrong-email invitation: reject without creating membership.
- User with no team membership: show a restricted state; never display cached team data.
- Removed member: deny future team reads/writes.
- Firebase unavailable: show service-unavailable state; do not silently pretend writes succeeded.
- Permission denied: show a clear access message; do not retry indefinitely.
- Duplicate submit: prevent accidental duplicate invitation/session creation where practical.
- Concurrent updates: avoid replacing whole documents when only a specific allowed field should change.
- Empty team/session: show a useful empty state.
- Account switch: clear prior account's in-memory data before rendering the next account.

## 10. Traceability to hardening documents

| Requirement group | Depends on / must be cross-checked with |
|---|---|
| Authentication and identity | H2, H3, H5, H6 |
| Admin bootstrap and invitations | H2, H3, H5, H6, H9 |
| Pulse visibility | H2, H3, H4, H6 |
| Individual Practice privacy | H2, H3, H4, H6 |
| Team Practice permissions | H2, H3, H6 |
| Sign-out/cache behavior | H4, H6, H7, H9 |
| Recovery and service failure | H7, H9 |
| CI and test gates | H8, H9 |
| Release acceptance | H2–H8, H9 |

## 11. v0.1 acceptance gate

v0.1 cannot be accepted unless:
- all applicable AC and NFR requirements have test evidence;
- H2–H8 are complete and consistent;
- invitation/Admin bootstrap has Emulator proof;
- Security Rules have positive and negative test coverage;
- privacy regression tests pass;
- no critical/high unresolved security issue remains;
- mobile and desktop core journeys pass;
- no secrets or private data are present in repository history/commits;
- H9 release checklist and rollback/recovery expectations are approved.

## 12. Open decisions deliberately not invented

The following are not silently decided by this document. Resolve them only when needed, preferably with a recommendation and rationale:
1. Exact account-creation/onboarding mechanism compatible with secure Admin bootstrap.
2. Exact invitation token delivery/validation mechanism compatible with Spark and Emulator proof.
3. Whether v0.1 Team Practice allows any participant to edit the shared problem list or only the creator/Admin.
4. Exact session status vocabulary and allowed transitions.
5. Whether a member may belong to more than one team in a future release.
6. Exact retention period for team-owned content after a member leaves.
7. Final UI language policy and whether light theme is needed in v0.1.

These decisions must be recorded before they affect implementation. Questions should be asked only when a decision cannot be safely derived from the agreed Blueprint or security requirements.

---

**H1 completion status:** Draft prepared. Requires cross-check against H2–H5 before being marked approved/final.
