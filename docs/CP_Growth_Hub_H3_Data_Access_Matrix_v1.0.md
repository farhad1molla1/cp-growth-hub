# CP Growth Hub — H3 Collection-Level Data Access Matrix
**Document ID:** H3  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 `firestore.rules`  
**Parent baseline:** System Architecture v1.1, H1 v1.0, H2 v1.0

---

## 1. Design principles

1. **Database-level separation:** `PERSONAL`, `TEAM`, and `SYSTEM` data live in distinct paths. No mixed documents containing private fields readable by teammates.
2. **Deny by default:** Every path not explicitly allowed is denied.
3. **No privilege fields on user profiles:** `users/{uid}` never stores authoritative `role` or `teamId`. Authorization reads `teamMembers/{request.auth.uid}` exclusively.
4. **Single-team v0.1 invariant:** Document ID of `teamMembers` is `uid`, preventing duplicate or conflicting memberships for one user in v0.1.
5. **Server timestamps for security checks:** Expiry and audit timestamps compare against `request.time`, never client clocks.
6. **Exact field allowlists:** Every `create` and `update` rule validates allowed keys, types, size bounds, and immutable fields.
7. **Schema versioning:** All documents carry `schemaVersion: 1`.
8. **Offline persistence:** Disabled in v0.1 web client initialization.

---

## 2. Helper predicates (canonical semantics)

- `isSignedIn()`: `request.auth != null`
- `isVerifiedEmail()`: `isSignedIn() && request.auth.token.email_verified == true && request.auth.token.email is string`
- `normalizedAuthEmail()`: `request.auth.token.email.lower()`
- `isActiveMember(teamId)`: `isSignedIn() && exists(/databases/$(database)/documents/teamMembers/$(request.auth.uid)) && get(/databases/$(database)/documents/teamMembers/$(request.auth.uid)).data.teamId == teamId && get(/databases/$(database)/documents/teamMembers/$(request.auth.uid)).data.status == 'active'`
- `isTeamAdmin(teamId)`: `isActiveMember(teamId) && get(/databases/$(database)/documents/teamMembers/$(request.auth.uid)).data.role == 'admin'`
- `isAnyActiveMember()`: `isSignedIn() && exists(/databases/$(database)/documents/teamMembers/$(request.auth.uid)) && get(/databases/$(database)/documents/teamMembers/$(request.auth.uid)).data.status == 'active'`

---

## 3. v0.1 Collection & Path Matrix

### 3.1 `users/{uid}` — PERSONAL
- **Purpose:** Minimal owner-only profile and preferences (no auth role/team fields).
- **Fields:** `uid` (string, immutable, == `uid`), `displayName` (string, 1–80 chars), `emailNormalized` (string, ≤254 chars, immutable), `createdAt` (timestamp, immutable, == `request.time` on create), `updatedAt` (timestamp, == `request.time`), `schemaVersion` (int, == `1`).
- **Read (`get`):** `isSignedIn() && request.auth.uid == uid`.
- **List:** `false` (prevents user enumeration).
- **Create:** `isSignedIn() && request.auth.uid == uid`, exact field allowlist, `emailNormalized == request.auth.token.email.lower()` (if email present).
- **Update:** owner only; `uid`, `emailNormalized`, `createdAt`, `schemaVersion` immutable; only `displayName` and `updatedAt` may change.
- **Delete:** `false` in v0.1 (self-deletion workflow planned for v1.0).

### 3.2 `teams/{teamId}` — TEAM
- **Purpose:** Core team metadata and minimal settings.
- **Fields:** `teamId` (string, immutable, == `teamId`), `name` (string, 1–80 chars), `createdBy` (string, immutable), `createdAt` (timestamp, immutable), `updatedAt` (timestamp, == `request.time`), `schemaVersion` (int, == `1`).
- **Read (`get`):** `isActiveMember(teamId)`.
- **List:** `false` (no team discovery).
- **Create:** `false` (operator-run out-of-band bootstrap only).
- **Update:** `isTeamAdmin(teamId)`; only `name` and `updatedAt` may change.
- **Delete:** `false`.

### 3.3 `teamMembers/{memberUid}` — TEAM / SYSTEM
- **Purpose:** Authoritative membership and role record (one doc per user in v0.1).
- **Fields:** `uid` (string, immutable, == `memberUid`), `teamId` (string, immutable), `role` (`'admin' | 'member'`), `status` (`'active' | 'removed'`), `joinedAt` (timestamp, immutable), `invitationId` (string, optional on operator bootstrap, required on invite accept, immutable), `updatedAt` (timestamp, == `request.time`), `schemaVersion` (int, == `1`).
- **Read (`get`):** `(isSignedIn() && request.auth.uid == memberUid) || isActiveMember(resource.data.teamId)`.
- **List:** `isActiveMember(resource.data.teamId)` (queries **must** filter `where('teamId', '==', myTeamId)`).
- **Create:** **Invite-acceptance path ONLY:**
  - `isVerifiedEmail() && request.auth.uid == memberUid`
  - `request.resource.data.role == 'member'` (NEVER `'admin'`)
  - `request.resource.data.status == 'active'`
  - `request.resource.data.joinedAt == request.time && request.resource.data.updatedAt == request.time`
  - `request.resource.data.invitationId is string`
  - Atomic cross-doc check: the referenced `invitations/{invitationId}`:
    - existed before batch with `status == 'pending'`, `role == 'member'`, `teamId == request.resource.data.teamId`, `emailNormalized == normalizedAuthEmail()`, `expiresAt > request.time`
    - exists after batch (`getAfter`) with `status == 'used'`, `usedBy == request.auth.uid`, `usedAt == request.time`.
- **Update:** **Admin removal path ONLY:**
  - `isTeamAdmin(resource.data.teamId)`
  - `resource.data.role == 'member'` (Admins cannot remove other Admins via client)
  - `resource.data.status == 'active' && request.resource.data.status == 'removed'`
  - Only `status` and `updatedAt` may change (`updatedAt == request.time`).
- **Delete:** `false`.

### 3.4 `invitations/{inviteId}` — SYSTEM
- **Purpose:** Admin-issued, single-use, expiring invitations for `member` role only.
- **ID requirement:** Cryptographically random opaque ID (≥24 chars, unguessable).
- **Fields:** `teamId` (string, immutable), `emailNormalized` (string, lowercase email, 3–254 chars, immutable), `role` (string, immutable, **must equal `'member'`**), `status` (`'pending' | 'used' | 'revoked'`), `expiresAt` (timestamp, immutable, `> request.time` on create), `createdBy` (string, immutable, == `request.auth.uid`), `createdAt` (timestamp, immutable, == `request.time`), `usedBy` (string or null), `usedAt` (timestamp or null), `revokedBy` (string or null), `revokedAt` (timestamp or null), `schemaVersion` (int, == `1`).
- **Read (`get`):** `isTeamAdmin(resource.data.teamId) || (isVerifiedEmail() && resource.data.emailNormalized == normalizedAuthEmail())`.
- **List:** `isTeamAdmin(resource.data.teamId)` (queries **must** filter `where('teamId', '==', myTeamId)`). Non-admins cannot list.
- **Create:** `isTeamAdmin(request.resource.data.teamId)`, exact allowlist, `role == 'member'`, `status == 'pending'`, `createdBy == request.auth.uid`, `createdAt == request.time`, `expiresAt > request.time`, `usedBy == null`, `usedAt == null`, `revokedBy == null`, `revokedAt == null`.
- **Update (two mutually exclusive transitions from `pending`):**
  1. **Accept (atomic with `teamMembers/{auth.uid}` create):**
     - `isVerifiedEmail() && resource.data.status == 'pending'`
     - `resource.data.emailNormalized == normalizedAuthEmail()`
     - `resource.data.role == 'member'`
     - `resource.data.expiresAt > request.time`
     - Only `status`, `usedBy`, `usedAt` change → `'used'`, `request.auth.uid`, `request.time`
     - `!exists(/databases/$(database)/documents/teamMembers/$(request.auth.uid))`
     - `existsAfter(/databases/$(database)/documents/teamMembers/$(request.auth.uid))`
     - `getAfter(.../teamMembers/$(request.auth.uid)).data.teamId == resource.data.teamId`
     - `getAfter(.../teamMembers/$(request.auth.uid)).data.role == 'member'`
     - `getAfter(.../teamMembers/$(request.auth.uid)).data.status == 'active'`
     - `getAfter(.../teamMembers/$(request.auth.uid)).data.invitationId == inviteId`
  2. **Revoke (Admin only):**
     - `isTeamAdmin(resource.data.teamId) && resource.data.status == 'pending'`
     - Only `status`, `revokedBy`, `revokedAt` change → `'revoked'`, `request.auth.uid`, `request.time`.
- **Delete:** `false`.

### 3.5 `users/{uid}/individualSessions/{sessionId}` — PERSONAL
- **Purpose:** Private Individual Practice session owned solely by `uid`.
- **Fields:** `ownerUid` (string, immutable, == `uid`), `title` (string, 1–120 chars), `status` (`'planned' | 'active' | 'completed' | 'archived'`), `outcome` (string, 0–500 chars), `createdAt` (timestamp, immutable, == `request.time`), `updatedAt` (timestamp, == `request.time`), `completedAt` (timestamp or null), `schemaVersion` (int, == `1`).
- **Read (`get`/`list`):** `isAnyActiveMember() && request.auth.uid == uid`. (Admin of the team has NO access.)
- **Create/Update/Delete:** `isAnyActiveMember() && request.auth.uid == uid` with field allowlist and immutable `ownerUid`, `createdAt`, `schemaVersion`.
- **Subcollection `.../problems/{problemId}`:** Same owner-only rule; fields: `title` (1–160 chars), `url` (optional, 0–500 chars), `status` (`'todo' | 'attempting' | 'solved' | 'skipped'`), `order` (int ≥ 0), `updatedAt` (timestamp).

### 3.6 `teams/{teamId}/sessions/{sessionId}` — TEAM
- **Purpose:** Shared Team Practice session.
- **Fields:** `teamId` (string, immutable, == `teamId`), `createdBy` (string, immutable, == `request.auth.uid` on create), `title` (string, 1–120 chars), `status` (`'scheduled' | 'active' | 'completed' | 'cancelled'`), `outcome` (string, 0–500 chars), `scheduledStartAt` (timestamp or null), `startedAt` (timestamp or null), `completedAt` (timestamp or null), `createdAt` (timestamp, immutable, == `request.time`), `updatedAt` (timestamp, == `request.time`), `schemaVersion` (int, == `1`).
- **Read (`get`/`list`):** `isActiveMember(teamId)`.
- **Create:** `isActiveMember(teamId)`, `createdBy == request.auth.uid`, `teamId == teamId`, `status in ['scheduled', 'active']`.
- **Update:** `isActiveMember(teamId) && (resource.data.createdBy == request.auth.uid || isTeamAdmin(teamId))`; `teamId`, `createdBy`, `createdAt`, `schemaVersion` immutable.
- **Delete:** `isTeamAdmin(teamId)`.

### 3.7 `teams/{teamId}/sessions/{sessionId}/problems/{problemId}` — TEAM
- **Purpose:** Shared problem list for a Team Practice session.
- **Fields:** `title` (string, 1–160 chars), `url` (optional string, 0–500 chars), `order` (int ≥ 0), `addedBy` (string, immutable, == `request.auth.uid`), `createdAt` (timestamp, immutable, == `request.time`), `updatedAt` (timestamp, == `request.time`).
- **Read (`get`/`list`):** `isActiveMember(teamId)`.
- **Create/Update/Delete:** `isActiveMember(teamId) && (get(/databases/$(database)/documents/teams/$(teamId)/sessions/$(sessionId)).data.createdBy == request.auth.uid || isTeamAdmin(teamId))`.

### 3.8 `teams/{teamId}/sessions/{sessionId}/participants/{participantUid}` — TEAM
- **Purpose:** Public-to-team participation status only (no private notes).
- **Fields:** `uid` (string, immutable, == `participantUid`), `status` (`'joined' | 'solving' | 'solved' | 'stuck' | 'left'`), `joinedAt` (timestamp, immutable, == `request.time`), `updatedAt` (timestamp, == `request.time`).
- **Read (`get`/`list`):** `isActiveMember(teamId)`.
- **Create:** `isActiveMember(teamId) && request.auth.uid == participantUid`.
- **Update:** `isActiveMember(teamId) && request.auth.uid == participantUid` (cannot modify another participant's doc).
- **Delete:** `false` (use `status: 'left'`).

### 3.9 `auditLogs/{logId}` — SYSTEM
- **Purpose:** Append-only metadata log of sensitive Admin actions (no private content, emails, passwords, or invite tokens).
- **Fields:** `teamId` (string), `actorUid` (string, == `request.auth.uid`), `action` (enum: `'invitation_created' | 'invitation_revoked' | 'member_removed' | 'team_settings_updated' | 'session_deleted'`), `targetType` (string, 1–40 chars), `targetId` (string, 1–128 chars), `createdAt` (timestamp, == `request.time`), `schemaVersion` (int, == `1`).
- **Read (`get`/`list`):** `isTeamAdmin(resource.data.teamId)` (queries **must** filter `where('teamId', '==', myTeamId)`).
- **Create:** `isTeamAdmin(request.resource.data.teamId) && request.resource.data.actorUid == request.auth.uid && request.resource.data.createdAt == request.time`.
- **Update/Delete:** `false`.

---

## 4. Query shapes & required indexes

- `teamMembers`: `where('teamId', '==', teamId)` (single-field index, auto).
- `invitations` (Admin): `where('teamId', '==', teamId)` + `orderBy('createdAt', 'desc')` (composite index).
- `auditLogs` (Admin): `where('teamId', '==', teamId)` + `orderBy('createdAt', 'desc')` (composite index).
- `teams/{teamId}/sessions`: `orderBy('createdAt', 'desc')` + `limit(25)` (single-field index, auto).
- `users/{uid}/individualSessions`: `orderBy('createdAt', 'desc')` + `limit(25)` (single-field index, auto).

---

## 5. Deferred collections (not allowed in v0.1 rules)

`discussions`, `messages`, `helpRequests` (v0.3); `personalNotes`, `revisionItems`, `sharedNotes`, `upsolveItems`, `contestDebriefs`, `consents` (v0.4). All remain **denied by default** in v0.1.
