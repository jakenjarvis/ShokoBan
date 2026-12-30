# Security Specification & Payload-First Security TDD (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path is unconditionally denied (`allow read, write: if false;`).
2. **Owner-Only Hosted Lock**: Once `/system/instanceConfig` exists with `allowPublicSignup: false`, ONLY `ownerUid` may read or write under `/users/{userId}/...` or create/revoke `/shares/{shareId}`. `/system/instanceConfig` can never be deleted and `ownerUid` is immutable after creation.
3. **Strict Tenant & Verified Email Isolation**: Every user chunk write requires `request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`, `incoming().ownerId == request.auth.uid`, and server-timestamp enforcement (`request.time`).
4. **Zero-Knowledge Ciphertext Boundaries**: Every string field is bounded by `.size()` (`ciphertextBase64 <= 750000` bytes to prevent Denial-of-Wallet and stay well below Firestore's 1MB limit), path IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and unknown shadow fields are rejected via `hasOnly()`.
5. **Tamper-Proof Scoped Shares**: `list` on `/shares` is permanently denied. `get` is permitted only while `revoked == false && viewCount < maxViews && request.time < expiresAt`. Non-owner `update` is permitted ONLY to increment `viewCount` by exactly `+1` and set `lastAccessedAt == request.time`. Once `revoked == true` or `viewCount >= maxViews`, no guest update is allowed (terminal state lock).

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Vault Read**: Unauthenticated `get` on `/users/u1/global/vault-config`.
2. **Cross-Tenant Read**: Authenticated user `u2` reading `/users/u1/cases/c1/chunks/idx`.
3. **Non-Owner Write on Owner-Only Instance**: Verified user `u2` creating `/users/u2/global/vault-config` when `/system/instanceConfig.ownerUid == 'u1'` and `allowPublicSignup == false`.
4. **Ownership Hijack (Delete Lock)**: User `u2` deleting `/system/instanceConfig`.
5. **Ownership Hijack (Modify ownerUid)**: Owner `u1` or attacker `u2` changing `ownerUid` on `/system/instanceConfig`.
6. **Unverified Email Spoofing**: Authenticated user with `email_verified: false` writing to `/users/u1/global/vault-config`.
7. **Shadow Field Injection**: Valid owner `u1` writing extra ghost field `isAdmin: true` to `/users/u1/global/vault-config`.
8. **ID Poisoning**: Creating `/users/u1/global/invalid$id..` or ID > 128 characters.
9. **Client Timestamp Spoofing**: Creating a chunk with `createdAt` not equal to `request.time`.
10. **Share Collection Enumeration**: `list` query on `/shares`.
11. **Share View-Count Reset / Multi-Increment**: Guest updating `/shares/{shareId}` with `viewCount: 0` or `viewCount: existing + 2` or modifying `ciphertextBase64`.
12. **Terminal State Bypass on Revoked/Expired Share**: Guest reading or updating `/shares/{shareId}` when `revoked == true` or `viewCount >= maxViews`.
