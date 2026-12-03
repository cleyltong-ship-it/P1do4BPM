# Security Specification — 4º BPM Gestão de Efetivo (Firestore)

## 1. Data Invariants
1. **User Isolation & Verification**: Every domain document (`efetivo`, `ferias`, `dispensas`, `supervisores`, `supervisor_operacoes`, `extras_registros`, `classificacao_quadros`) MUST carry an immutable `ownerId` matching `request.auth.uid`, and every authenticated caller MUST have `request.auth.token.email_verified == true`.
2. **Parent Existence (No Orphan Records)**: Every operational record created in `efetivo`, `ferias`, `dispensas`, `supervisores`, `extras_registros`, and `classificacao_quadros` requires the owner profile `/users/{ownerId}` to exist. Every `supervisor_operacoes` document requires its referenced `/supervisores/{supervisorId}` document to exist (including within the same atomic batch via `existsAfter`/`getAfter`) and belong to the same `ownerId`.
3. **Self-Assigned Role Blocking**: `/users/{userId}` restricts `role` strictly to `'user'` on create and locks `role` and `uid` as immutable on update.
4. **PII & Medical Data Isolation**: Medical leave/ICD data (`dispensas`) and personnel phone numbers/names (`efetivo`, `ferias`, `supervisores`, `users`) have zero blanket reads; `allow list` strictly enforces `resource.data.ownerId == request.auth.uid`, and `/users` disallows `list` completely.
5. **Bounded Arrays & Strings**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`1..128`), all string fields have strict `maxLength` guards matching `firebase-blueprint.json`, and `extras_registros` arrays are bounded (`<= 120` history entries, `<= 30` future entries).
6. **Temporal Integrity**: `createdAt` and `updatedAt` are strictly checked against `request.time` on create; `createdAt` is immutable and `updatedAt == request.time` is required on update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/efetivo` or writing `/users/attacker` with `auth = null`.
2. **Unverified Email Bypass**: Authenticated user with `email_verified: false` creating a record in `/efetivo`.
3. **Cross-Tenant Identity Spoofing**: Authenticated user `userB` attempting to create an `/efetivo` document with `ownerId: "userA"`.
4. **Shadow Field Injection (Create)**: Creating `/efetivo/PM-1` with an extra undeclared field `"isAdmin": true` or `"ghostField": "x"`.
5. **Shadow Field Injection (Update)**: Updating `/efetivo/PM-1` with an allowed field plus an undeclared field `"extraQuota": 999`.
6. **Privilege Escalation on Profile**: Creating `/users/{uid}` with `"role": "admin"` instead of `"user"`, or updating `role` after creation.
7. **Immutable Field Tampering**: Updating `/ferias/F-1` to change `ownerId` or forge `createdAt`.
8. **ID Poisoning**: Creating `/efetivo/bad$id/with/spaces` or a >128-character document ID.
9. **Denial-of-Wallet String Overflow**: Creating `/dispensas/D-1` with a 10,000-character `observacoes` string (>500 char limit).
10. **Orphan Operation Creation**: Creating `/supervisor_operacoes/OP-1` pointing to a non-existent `supervisorId` or one owned by another user.
11. **Unscoped List Query**: Running `getDocs(collection(db, 'efetivo'))` without `where('ownerId', '==', uid)`.
12. **Client-Forged Timestamp**: Creating or updating a document with a manually fabricated past/future `Timestamp` instead of `serverTimestamp()`.
