# AlertaPy Firestore Security Specification

## 1. Data Invariants
1. Shared public snapshots (`/radarSnapshots/{id}`, `/realEarthSnapshots/{id}`, `/weatherSnapshots/{id}`) contain **zero PII** and allow single-document `get` reads only (no `list` scraping). Writes are restricted strictly to verified admins (`isAdmin()` with `email_verified == true` or `/admins/{uid}` marker).
2. User preferences (`/users/{userId}/settings/{settingId}`) are strictly owner-only (`request.auth.uid == userId && email_verified == true`), bounded in numeric ranges, with immutable `ownerId` and `createdAt`, and server-enforced `updatedAt == request.time`.
3. Alert history (`/users/{userId}/alertHistory/{alertId}`) is strictly owner-only and **immutable after creation** (`allow update: if false`). `list` queries enforce `resource.data.ownerId == request.auth.uid`.
4. Web Push subscriptions (`/users/{userId}/pushSubscriptions/{subId}`) are strictly owner-only (contain sensitive push endpoints/keys). `endpoint` must use `https://`, arrays are bounded (`<= 25`), and `list` enforces `resource.data.ownerId == request.auth.uid`.
5. `/admins/{adminUid}` allows owner `get` only and denies all client writes.
6. Catch-all default deny blocks every unspecified collection or action.

## 2. "Dirty Dozen" Payloads (All MUST Return PERMISSION_DENIED)
1. **Unauthenticated snapshot write**: Anonymous write to `/radarSnapshots/latest` with valid schema.
2. **Non-admin snapshot spoof**: Signed-in verified user writing to `/weatherSnapshots/latest` with `updatedBy: otherUid`.
3. **Email spoofing**: User with `email: "servernogardru@gmail.com"` and `email_verified: false` writing to `/radarSnapshots/latest`.
4. **Shadow field on preferences**: Owner writing `/users/{uid}/settings/preferences` with extra field `isAdmin: true`.
5. **Cross-user preference read**: User B calling `get` on `/users/{userA}/settings/preferences`.
6. **Out-of-bounds threshold**: Owner writing `windGustThresholdKmh: 9999` or `sirenVolume: 5`.
7. **Forged ownerId on alertHistory**: Owner writing `/users/{userA}/alertHistory/a1` with `ownerId: userB`.
8. **Client-forged timestamp**: Owner creating `/users/{userA}/alertHistory/a2` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Alert history tampering**: Owner attempting `update` on `/users/{userA}/alertHistory/a1`.
10. **Insecure push endpoint**: Owner writing `/users/{userA}/pushSubscriptions/s1` with `endpoint: "http://evil.example/push"`.
11. **Oversized document ID poisoning**: Calling `create` on `/users/{uid}/alertHistory/${"a".repeat(200)}`.
12. **Self-assigned admin**: Signed-in user calling `create` on `/admins/{uid}` with `{ enabled: true }`.
