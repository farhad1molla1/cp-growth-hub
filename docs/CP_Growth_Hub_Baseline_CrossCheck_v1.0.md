# CP Growth Hub — Baseline Cross-Check (H1 v1.0 & Architecture v1.1)
**Version:** 1.0  
**Date:** 28 December 2026  
**Purpose:** Record required clarifications and deltas discovered while drafting H2–H6, **without silently modifying** the preserved baseline documents in `/docs`.

---

## 1. Preserved baseline documents (unmodified)

- `docs/CP_Growth_Hub_System_Architecture_v1.1.md`
- `docs/CP_Growth_Hub_H1_Product_Requirements_v1.0.md`

---

## 2. Recorded decisions & required baseline updates

| Source | Baseline text / open item | Confirmed resolution / delta | Captured in |
|---|---|---|---|
| H1 §12 #1 & Arch §9 | Exact Admin bootstrap mechanism open | **Operator-run out-of-band bootstrap** (Firebase Console or local Admin SDK script). Zero client-side Admin creation or escalation. | H2, H3, H5, H6 |
| H1 §4.1, AC-ACCEPT-02 & Arch §9 | "If verified email is required" (conditional) | **`email_verified == true` is mandatory** before non-admin invitation lookup and acceptance. | H2, H3, H5, H6 |
| H1 J-03 & Arch §9 | "Allowed/permitted role" on invitations unspecified | **v0.1 invitations grant `role: 'member'` only.** Admin role remains operator-controlled. | H2, H3, H5, H6 |
| H1 §12 #3 | Team Practice shared problem list edit permissions open | **Session creator** edits their own session's shared problem list; **Admin** manages team-owned content; other participants view and update only their own shared status. | H2, H3, H6 |
| H1 J-06 vs. H1 §3 | J-06 lists Actor "Active member", while §3 says non-member has no team content | H3 enforces `isAnyActiveMember()` on `users/{uid}/individualSessions/**` so uninvited Spark Auth accounts cannot store arbitrary data. | H2, H3 |
| H1 §12 #4 | Session status vocabulary open | **Individual:** `planned | active | completed | archived`. **Team:** `scheduled | active | completed | cancelled`. **Participant:** `joined | solving | solved | stuck | left`. | H3 |
| H1 §12 #5 & Arch §8 | Provisional `teamMembers` implies multi-team; H1 excludes multi-team in v0.1 | v0.1 keys `teamMembers/{uid}` by `uid` (one active team per user), preventing conflicting/duplicate memberships in rules. Re-joining after removal requires operator intervention or a future v0.2+ schema revision. | H3, H4, H5 |
| H1 AC-ADMIN-04 & Arch §5 | Sensitive Admin actions auditable | Under Spark (no Cloud Functions), `auditLogs` are append-only metadata written by the Admin client with strict allowlists. H6 documents the residual risk that client-side audit writes are best-effort without a trusted backend. | H3, H6 |

---

## 3. Product Owner approvals recorded (28 December 2026)

1. **H1–H9 & Architecture v1.1 approved** as the v0.1 baseline. *(Historical draft labels inside preserved `System_Architecture_v1.1.md` §19, `H1` footer, and `H5` header reflect their creation snapshot and are intentionally not rewritten; this record supersedes their draft status.)*
2. **Member departure (resolves H1 §12 #6):** Do not automatically delete the member's account or personal data. Personal data remains individually owned and is never silently transferred to team ownership. Specific retention/deletion durations will be defined in a later lifecycle policy.
3. **UI language (resolves H1 §12 #7a):** English-first UI.
4. **Theme (resolves H1 §12 #7b):** Dark-first is not mandatory; keep theme support only if straightforward and architecturally clean. No theme-switching feature in v0.1.
5. **Firebase SDK security remediation:** Must be completed and verified before v0.1 frontend scaffolding.
