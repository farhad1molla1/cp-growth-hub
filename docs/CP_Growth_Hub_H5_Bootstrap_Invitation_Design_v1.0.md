# CP Growth Hub — H5 Admin Bootstrap & Invitation Design (Spark-Compatible)
**Document ID:** H5  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Design complete; Emulator execution pending local Java runtime  
**Parent baseline:** System Architecture v1.1 §9, H1 J-02/J-03/J-04, H2 v1.0, H3 v1.0

---

## 1. Confirmed decisions enforced

1. **Admin bootstrap:** Operator-run out-of-band bootstrap via Firebase Console or a local operator-only Admin SDK script. **Zero** client-side Admin creation or escalation.
2. **Email verification:** `request.auth.token.email_verified == true` is **mandatory** for invitation lookup (non-admin) and acceptance.
3. **Invitation roles:** v0.1 invitations can grant `role: 'member'` **only**.
4. **Auth ≠ Membership:** Creating a Firebase Auth account grants zero access to team data.

---

## 2. Operator-run Admin bootstrap procedure

Performed **once** per environment by the authorized operator (never inside browser code):

1. Create the initial Admin user in Firebase Authentication (email/password) and verify the email.
2. Run a local out-of-band Admin SDK write (or Firebase Console manual create) creating:
   - `teams/{teamId}`:
     - `teamId`: string (e.g. `team-main`)
     - `name`: string
     - `createdBy`: `<adminUid>`
     - `createdAt`: server timestamp
     - `updatedAt`: server timestamp
     - `schemaVersion`: `1`
   - `teamMembers/{adminUid}`:
     - `uid`: `<adminUid>`
     - `teamId`: `<teamId>`
     - `role`: `'admin'`
     - `status`: `'active'`
     - `joinedAt`: server timestamp
     - `updatedAt`: server timestamp
     - `schemaVersion`: `1`
3. Service account credentials (if using a local Admin SDK script) MUST remain outside the repository (`.gitignore` blocks `*service-account*.json`, `*adminsdk*.json`, `credentials.json`). Never commit, print, or bundle them.
4. In Firestore Security Rules, there is **no** rule branch that allows any client to create a `teamMembers` doc with `role: 'admin'`, create a `teams` doc, or update any `role` field.

---

## 3. Invitation lifecycle & atomic acceptance protocol

### 3.1 Issuing an invitation (Admin client)
- Generate a cryptographically random opaque `inviteId` (≥24 URL-safe random characters using `crypto.getRandomValues`).
- Write `invitations/{inviteId}` with:
  - `teamId`, `emailNormalized` (trimmed lowercase), `role: 'member'`, `status: 'pending'`, `expiresAt` (future UTC timestamp, recommended 7 days), `createdBy: auth.uid`, `createdAt: serverTimestamp()`, `usedBy: null`, `usedAt: null`, `revokedBy: null`, `revokedAt: null`, `schemaVersion: 1`.
- In the same batch, append an `auditLogs/{logId}` entry (`action: 'invitation_created'`, `targetType: 'invitation'`, `targetId: inviteId`) — **never** log the invited email or token in `auditLogs`.
- Share the invitation link/ID with the invitee out-of-band.

### 3.2 Accepting an invitation (Invitee client)
1. Invitee authenticates with Firebase Auth using the invited email.
2. Invitee verifies their email (`email_verified == true`).
3. Client performs a single atomic `writeBatch` (or `runTransaction`):
   - **Op 1 (update):** `invitations/{inviteId}` → `{ status: 'used', usedBy: auth.uid, usedAt: serverTimestamp() }`
   - **Op 2 (create):** `teamMembers/{auth.uid}` → `{ uid: auth.uid, teamId: invite.teamId, role: 'member', status: 'active', joinedAt: serverTimestamp(), invitationId: inviteId, updatedAt: serverTimestamp(), schemaVersion: 1 }`
4. Firestore Security Rules validate **both** writes atomically using `exists()`, `get()`, `existsAfter()`, and `getAfter()`:
   - Wrong email → rejected.
   - Unverified email → rejected.
   - Expired invite (`expiresAt <= request.time`) → rejected.
   - Revoked or already-used invite (`status != 'pending'`) → rejected.
   - Role tampering (`role != 'member'`) → rejected.
   - Team tampering (`teamId != invite.teamId`) → rejected.
   - Single-side write (only updating invite OR only creating membership) → rejected.
   - Duplicate/concurrent acceptance → Firestore transaction/batch serializes writes; the second attempt sees `status == 'used'` and/or existing `teamMembers/{uid}` and is rejected.

### 3.3 Revoking an invitation (Admin client)
- Admin updates `invitations/{inviteId}` from `pending` → `revoked` with `revokedBy: auth.uid`, `revokedAt: serverTimestamp()`.
- Optional audit log entry in same batch (`action: 'invitation_revoked'`).

---

## 4. Required Emulator test matrix

Implemented in `tests/firestore-rules/h5-bootstrap-invitations.test.ts`:
1. **Unauthenticated visitor:** denied read/write on `teams`, `teamMembers`, `invitations`, `auditLogs`, `sessions`, `individualSessions`.
2. **Authenticated non-member:** denied read/list/write on `teams`, `teamMembers` (other), `invitations` (list), `auditLogs`, `teams/{teamId}/sessions`.
3. **Unauthorized Admin bootstrap / self-promotion:**
   - non-member cannot create `teams/{teamId}`
   - non-member cannot create `teamMembers/{uid}` with `role: 'admin'`
   - non-member cannot create `teamMembers/{uid}` with `role: 'member'` without valid invite
   - member cannot promote self to `admin`
   - Admin cannot invite `role: 'admin'`
   - Admin cannot remove another Admin
4. **Invitation creation & revocation:**
   - Admin can create valid `member` invitation with future expiry
   - Member cannot create invitation
   - Admin cannot create invitation with past `expiresAt`
   - Admin can revoke pending invitation
   - Non-admin cannot list invitations
5. **Invitation acceptance (allowed & denied):**
   - **Allowed:** verified matching email atomically marks invite `used` and creates `teamMembers/{uid}` (`member`, `active`)
   - **Denied:** unverified matching email
   - **Denied:** verified wrong email
   - **Denied:** expired invitation
   - **Denied:** revoked invitation
   - **Denied:** replay (reusing already `used` invitation)
   - **Denied:** concurrent acceptance attempts (only one succeeds; second rejected)
   - **Denied:** role tampering (`role: 'admin'` during accept)
   - **Denied:** team tampering (`teamId` mismatch during accept)
   - **Denied:** non-atomic single-side write (creating membership without marking invite `used`, or vice versa)
6. **Privacy & Team Practice boundaries:**
   - Member cannot read Admin's or another member's `individualSessions`
   - Admin cannot read a member's `individualSessions`
   - Session creator can edit shared problem list; other participant cannot; Admin can
   - Participant can update own shared status, cannot edit another participant's status
   - Removed member immediately loses access to team data
   - Audit logs cannot be updated or deleted; non-admin cannot read or create them

---

## 5. Exact local Java & Emulator setup requirements

Cloud Firestore Emulator requires a **Java runtime** on `PATH`.

- **Requirement:** JDK **17 or 21** (recommended: Eclipse Temurin / OpenJDK 21 LTS; Firebase Tools requires Java 11+ and 21 is current LTS).
- **Current machine status:** `java` was **not found on `PATH`**.
- **Manual setup steps (requires user action — not performed automatically):**
  1. Install Eclipse Temurin OpenJDK 21 (MSI installer) from Adoptium or via `winget install EclipseAdoptium.Temurin.21.JDK` and ensure "Set JAVA_HOME" / "Add to PATH" is enabled.
  2. Re-open the terminal and verify `java -version` prints version 17 or 21.
  3. Install test dependencies in the workspace (`npm install`).
  4. Run the Emulator test suite: `npm run test:rules` (invokes `firebase emulators:exec --only firestore --project demo-cp-growth-hub "npx vitest run"`).
  5. Using `demo-cp-growth-hub` keeps the Emulator 100% offline with zero connection to any hosted Firebase project.
