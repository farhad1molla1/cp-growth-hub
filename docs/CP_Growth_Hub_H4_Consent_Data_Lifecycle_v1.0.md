# CP Growth Hub — H4 Consent & Data Lifecycle Policy
**Document ID:** H4  
**Version:** 1.0  
**Date:** 28 December 2026  
**Status:** Baseline for v0.1 hardening  
**Parent baseline:** System Architecture v1.1, H1 v1.0, H2 v1.0, H3 v1.0

---

## 1. Data classification

| Class | Ownership | Default access | v0.1 examples |
|---|---|---|---|
| `PERSONAL` | Individual user | Owner only (Admin excluded) | `users/{uid}`, `users/{uid}/individualSessions/**` |
| `TEAM` | Team | Active team members under H2/H3 | `teams/{teamId}`, `teams/{teamId}/sessions/**`, shared problem list, participant status |
| `CONSENTED_COPY` | Team (created via explicit snapshot) | Team under copy policy | Deferred (v0.3/v0.4 `sharedNotes`, etc.) |
| `SYSTEM` | Platform / team administration | Narrowly scoped per H3 | `teamMembers`, `invitations`, `auditLogs` |

---

## 2. Explicit sharing & consent (future v0.3/v0.4 contract)

No private-to-team sharing feature exists in v0.1. When introduced later:
1. Sharing requires explicit owner action specifying the exact source item and target purpose.
2. Sharing creates a **one-time snapshot copy** (`CONSENTED_COPY`); no live sync or automatic updates from the private original.
3. The private original remains strictly `PERSONAL` and owner-controlled.
4. Consent to share one item never authorizes future shares or broad Admin access.
5. Revocation stops future sharing and can mark the copy removed under team copy policy, but cannot recall screenshots, downloads, or external copies already taken.

---

## 3. Member departure & removal

When an Admin removes a member (`teamMembers/{uid}.status: 'active' → 'removed'`):
- **Immediate effect:** All `TEAM` and `SYSTEM` reads/writes requiring `isActiveMember(teamId)` are denied by Firestore Security Rules.
- **Personal data:** Remains owned by the departed user; **never** automatically deleted, transferred, copied, browsed, or deleted by Admin. Account is not automatically deleted on team removal.
- **Team-owned contributions:** Created Team Practice sessions, problem lists, and historical participant statuses remain with the team under team retention policy.
- **Re-joining:** Requires a new Admin-issued invitation (note: v0.1 single-team `teamMembers/{uid}` rule requires an explicit operator action or a future v0.2+ re-join transition if a removed member is re-invited; do not loosen `create` rules in v0.1).

---

## 4. Export, deletion & retention

| Data | v0.1 policy | v1.0 target |
|---|---|---|
| `PERSONAL` data | Owner may delete own Individual Practice sessions; no Admin export/delete | Self-service export (JSON) and self-deletion |
| `TEAM` sessions | Retained while team is active; Admin may delete cancelled/obsolete sessions | Team archive & export policy |
| `invitations` | Retained (no client delete) for replay prevention & auditability | Periodic operator-reviewed purge of old expired/revoked records |
| `auditLogs` | Append-only, no client update/delete; metadata only | Retention window defined in H7 |

Specific retention/deletion durations for post-departure team content and departed accounts remain deferred to a later lifecycle policy (approved 28 December 2026; not blocking v0.1).

---

## 5. Client-side privacy & session cleanup

1. **Firestore offline persistence:** Explicitly **disabled** in v0.1 web client initialization (use in-memory cache only).
2. **Browser storage:** Do not write personal notes, session contents, invitation tokens, or private progress to `localStorage`, `sessionStorage`, or `IndexedDB`.
3. **Sign-out & account switch:** Cancel all active Firestore listeners and clear all in-memory React/app state before rendering the auth entry screen or another user's session.
4. **Logs & errors:** Never log invitation IDs/tokens, private session contents, passwords, or raw auth error payloads containing sensitive user details.
