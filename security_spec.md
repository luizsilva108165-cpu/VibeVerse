# VibeVerse Create with AI — Security Specification

## 1. Data Invariants
1. Zero arbitrary code execution: AI-generated effects are strictly JSON parametric definitions validated against explicit key allowlists, numeric bounds, hex color regexes, and enum sets on both server and client.
2. Owner isolation: `/users/{userId}` and `/users/{userId}/savedEffects/{effectId}` can only be read or modified by the verified authenticated owner (`request.auth.uid == userId`).
3. Voluntary publishing: Effects remain private until the user explicitly confirms publication inside the publish modal. Server-side moderation runs before creating `/publicEffects/{effectId}`.
4. Immutable identity & timestamps: `ownerUid`, `creatorUid`, `reporterUid`, and `createdAt` cannot be modified after creation. All `createdAt`/`updatedAt` must equal `request.time`.
5. Atomic unique reporting: One report per user per public effect keyed at `/effectReports/{effectId}_{reporterUid}`. The parent `publicEffects` document's `reportCount` increments by `+1` atomically via `existsAfter(...)`, auto-flagging at 5 reports (`status: 'flagged'`).
6. No PII exposure: Public library documents store only a voluntary `creatorName` (2–40 chars), never user emails or phone numbers.
7. Local face tracking: Real-time MediaPipe Face Landmarker processing runs strictly on-device; camera frames are never sent to Gemini.
8. Server-side Gemini proxy: `GEMINI_API_KEY` stays strictly in `server.ts` environment variables and is never bundled to the client or exposed via UI.

## 2. Adversarial "Dirty Dozen" Payloads (All Rejected)
1. **Shadow field injection** on `savedEffects` create: `{ ..., isVerified: true }` -> rejected by `hasOnly(...)`.
2. **Identity spoofing** on `publicEffects` create: `{ creatorUid: "victim_uid", ... }` -> rejected by `creatorUid == request.auth.uid`.
3. **Unverified email spoof**: token with admin email and `email_verified: false` -> rejected by `isVerifiedUser()`.
4. **Status bypass on publish**: `{ status: "flagged", reportCount: 99 }` -> rejected by `status == 'active' && reportCount == 0`.
5. **Executable script payload**: `name: "<script>alert(1)</script>"` -> rejected by sanitizer & server safety filter.
6. **ID poisoning**: document ID longer than 128 chars or containing `$`/`/` -> rejected by `isValidId()`.
7. **Report count tampering**: owner attempts `updateDoc` setting `reportCount: 0` -> rejected by `affectedKeys().hasOnly(...)` & `incoming().reportCount == existing().reportCount`.
8. **Fake report increment without report doc**: attacker increments `reportCount` directly without writing `/effectReports/{effectId}_{uid}` -> rejected by `existsAfter(...)`.
9. **Duplicate report spam**: same user submits a second report for the same effect -> rejected by `!exists(...)` and fixed report ID.
10. **PII blanket read**: non-owner attempts `get /users/otherUid` -> rejected by `isOwner(userId)`.
11. **Report list scraping**: non-admin queries `/effectReports` without scoping to `reporterUid == request.auth.uid` -> rejected by `allow list`.
12. **Client timestamp forgery**: `createdAt: Timestamp(2020-01-01)` -> rejected by `createdAt == request.time`.
