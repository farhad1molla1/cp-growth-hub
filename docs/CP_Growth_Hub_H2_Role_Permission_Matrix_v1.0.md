# CP Growth Hub — H2 Role & Permission Matrix
**Document ID:** H2  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 hardening  
**Parent baseline:** System Architecture v1.1, H1 Product Requirements v1.0

---

## 1. Roles and authority model

| Role | Code value | How established |
|---|---|---|
| Visitor | *(unauthenticated)* | No Firebase Auth session |
| Authenticated non-member | *(no active `teamMembers/{uid}`)* | Firebase Auth account exists; no active membership |
| Member | `member` | Accepted valid Admin-issued invitation (email verified) |
| Session creator | `member` with `session.createdBy == uid` | Active member who created a specific Team Practice session |
| Admin | `admin` | Operator-run out-of-band bootstrap only (never client-granted) |
| Operator | *(out-of-band)* | Local Firebase Admin SDK / Firebase Console (not a browser role) |

### Hard invariants
1. Firebase Auth account creation does **not** grant team membership.
2. Uninvited / non-member accounts have **zero** access to team data.
3. No client action can create an `admin` role or promote any user to `admin`.
4. v0.1 invitations can grant `member` role **only**.
5. Admin has **zero** access to any member's `PERSONAL` data (including Individual Practice sessions and private notes).
6. Session creator rights apply only while the user remains an `active` member of that team.

---

## 2. Action-by-action permission matrix (v0.1)

Legend: `ALLOW` = permitted under rules preconditions, `DENY` = rejected by Firestore Security Rules, `OOB` = out-of-band operator action only, `N/A` = outside v0.1 scope.

### 2.1 Authentication & Account Profile

| Action | Owner / Class | Visitor | Non-member | Member | Admin | Operator |
|---|---|---|---|---|---|---|
| Sign in with email/password | SYSTEM / Auth | ALLOW | ALLOW | ALLOW | ALLOW | OOB |
| Create Firebase Auth account | SYSTEM / Auth | ALLOW (Auth only; zero team access) | N/A | N/A | N/A | OOB |
| Verify own email | SYSTEM / Auth | DENY | ALLOW | ALLOW | ALLOW | OOB |
| Read own `users/{uid}` profile | PERSONAL | DENY | ALLOW | ALLOW | ALLOW (own only) | OOB |
| Read another user's `users/{uid}` | PERSONAL | DENY | DENY | DENY | DENY | OOB |
| Create/update own `users/{uid}` (no role/team fields) | PERSONAL | DENY | ALLOW | ALLOW | ALLOW (own only) | OOB |
| Write `role` or `teamId` on `users/{uid}` | SYSTEM (forbidden) | DENY | DENY | DENY | DENY | DENY |

### 2.2 Bootstrap, Team & Membership

| Action | Owner / Class | Visitor | Non-member | Member | Admin | Operator |
|---|---|---|---|---|---|---|
| Initial Admin bootstrap (`teams/{teamId}` + `teamMembers/{uid}` with `role: admin`) | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Create new `teamMembers` with `role: admin` | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Promote any member to `admin` | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Read `teams/{teamId}` metadata | TEAM | DENY | DENY | ALLOW (own team, active) | ALLOW (own team, active) | OOB |
| Update `teams/{teamId}` settings | TEAM | DENY | DENY | DENY | ALLOW (own team, active) | OOB |
| Read own `teamMembers/{uid}` | TEAM/SYSTEM | DENY | ALLOW (own doc only, to check status) | ALLOW | ALLOW | OOB |
| List `teamMembers` for own team | TEAM/SYSTEM | DENY | DENY | ALLOW (active, scoped to `teamId`) | ALLOW (active, scoped to `teamId`) | OOB |
| Read/list `teamMembers` for another team | TEAM/SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Self-create `teamMembers/{uid}` without valid invite | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Accept valid invitation (atomic: invite `used` + `teamMembers/{uid}` `member`) | SYSTEM | DENY | ALLOW (verified matching email) | DENY (already member) | DENY (already member) | OOB |
| Remove member (`status: active → removed`) | TEAM/SYSTEM | DENY | DENY | DENY | ALLOW (non-admin member of own team) | OOB |
| Delete `teamMembers` document | SYSTEM | DENY | DENY | DENY | DENY | OOB |

### 2.3 Invitations

| Action | Owner / Class | Visitor | Non-member | Member | Admin | Operator |
|---|---|---|---|---|---|---|
| Create invitation (`role: member` only) | SYSTEM | DENY | DENY | DENY | ALLOW (own team, active) | OOB |
| Create invitation with `role: admin` | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| List invitations for own team | SYSTEM | DENY | DENY | DENY | ALLOW (own team, active) | OOB |
| Get single invitation by opaque ID | SYSTEM | DENY | ALLOW (only if `email_verified` & matching email) | DENY | ALLOW (own team, active) | OOB |
| Revoke pending invitation (`pending → revoked`) | SYSTEM | DENY | DENY | DENY | ALLOW (own team, active) | OOB |
| Delete invitation document | SYSTEM | DENY | DENY | DENY | DENY | OOB |
| Reuse `used` or `revoked` or expired invite | SYSTEM | DENY | DENY | DENY | DENY | OOB |

### 2.4 Individual Practice (PERSONAL)

| Action | Owner / Class | Visitor | Non-member | Member (Other) | Member (Owner) | Admin |
|---|---|---|---|---|---|---|
| Create `users/{uid}/individualSessions/{id}` | PERSONAL | DENY | ALLOW (own only)* | DENY | ALLOW | DENY (other) |
| Read/list own Individual Practice sessions | PERSONAL | DENY | ALLOW (own only)* | DENY | ALLOW | DENY (other) |
| Update own Individual Practice session | PERSONAL | DENY | ALLOW (own only)* | DENY | ALLOW | DENY (other) |
| Delete own Individual Practice session | PERSONAL | DENY | ALLOW (own only)* | DENY | ALLOW | DENY (other) |
| Change `ownerUid` on Individual session | PERSONAL | DENY | DENY | DENY | DENY | DENY |
| Manage problems inside own Individual session | PERSONAL | DENY | ALLOW (own only)* | DENY | ALLOW | DENY (other) |

*\*Wait: should non-members have access to Individual Practice? In H1 J-06, Actor is "Active member". Per conservative v0.1 scope ("Authenticated non-member: No team content; invitation acceptance only"), **H3 restricts Individual Practice to active members only** to prevent uninvited accounts from storing arbitrary data on Spark quota.*

### 2.5 Team Practice (TEAM)

| Action | Owner / Class | Visitor | Non-member | Member (Other) | Session Creator | Admin |
|---|---|---|---|---|---|---|
| Create Team Practice session | TEAM | DENY | DENY | ALLOW (active member) | ALLOW | ALLOW |
| Read/list Team Practice sessions | TEAM | DENY | DENY | ALLOW (active member) | ALLOW | ALLOW |
| Update Team Practice metadata / outcome | TEAM | DENY | DENY | DENY | ALLOW (own session) | ALLOW |
| Delete Team Practice session | TEAM | DENY | DENY | DENY | DENY | ALLOW (own team) |
| Read shared problem list | TEAM | DENY | DENY | ALLOW (active member) | ALLOW | ALLOW |
| Create/update/delete shared problem list | TEAM | DENY | DENY | DENY | ALLOW (own session) | ALLOW |
| Read participant shared statuses | TEAM | DENY | DENY | ALLOW (active member) | ALLOW | ALLOW |
| Create/update own participant shared status | TEAM | DENY | DENY | ALLOW (own `uid` only) | ALLOW (own `uid` only) | ALLOW (own `uid` only) |
| Modify another participant's status/data | TEAM | DENY | DENY | DENY | DENY | DENY |

### 2.6 Audit Logs (SYSTEM)

| Action | Owner / Class | Visitor | Non-member | Member | Admin |
|---|---|---|---|---|---|
| Create audit metadata record (`actorUid == auth.uid`) | SYSTEM | DENY | DENY | DENY | ALLOW (own team, active) |
| Read/list audit metadata records | SYSTEM | DENY | DENY | DENY | ALLOW (own team, active) |
| Update/delete audit metadata records | SYSTEM | DENY | DENY | DENY | DENY |

---

## 3. Traceability notes

- Resolves H1 §12 items 1 (operator bootstrap), 2 (verified email + rules-enforced invite), and 3 (session creator/Admin edits shared problem list).
- Feeds directly into H3 (`firestore.rules` path and field policies) and H5 (Emulator test suite).
