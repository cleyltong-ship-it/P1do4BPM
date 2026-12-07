# Security Specification — 4º BPM Gestão de Efetivo (Shared Battalion Workspace)

## 1. Data Invariants
1. **Verified Battalion Membership (`isMember()`)**: Every shared operational collection (`efetivo`, `ferias`, `dispensas`, `supervisores`, `supervisor_operacoes`, `extras_registros`, `classificacao_quadros`) is accessible only to authenticated callers with `request.auth.token.email_verified == true` AND an active `/users/{request.auth.uid}` profile document.
2. **Audit Attribution & Immutable Ownership**: Every document created MUST carry `ownerId == request.auth.uid` on create. On update by any verified battalion member, `ownerId` and `createdAt` remain strictly immutable (`incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`).
3. **Private User Profile Isolation**: `/users/{userId}` strictly enforces owner-only `get`, `create`, and `update`, completely disables `list` and `delete`, locks `role` to `'user'`, and prevents privilege escalation.
4. **Parent Existence (No Orphan Records)**: Every operational record created requires `/users/{request.auth.uid}` to exist. Every `supervisor_operacoes` document requires its referenced `/supervisores/{supervisorId}` document to exist (including within the same atomic batch via `existsAfter`).
5. **Bounded Arrays & Strings**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`1..128`), all string fields have strict `maxLength` guards matching `firebase-blueprint.json`, and `extras_registros` arrays are bounded (`<= 120` history entries, `<= 40` future entries).
6. **Temporal Integrity**: `createdAt` and `updatedAt` are strictly checked against `request.time` on create; `createdAt` is immutable and `updatedAt == request.time` is required on update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/efetivo` or writing `/users/attacker` with `auth = null`.
2. **Unverified Email Bypass**: Authenticated user with `email_verified: false` creating or reading a record in `/efetivo`.
3. **Spoofed Creator `ownerId` on Create**: Verified member `userB` attempting to create an `/efetivo` document with `ownerId: "userA"`.
4. **Shadow Field Injection (Create)**: Creating `/efetivo/PM-1` with an extra undeclared field `"isAdmin": true` or `"ghostField": "x"`.
5. **Shadow Field Injection (Update)**: Updating `/efetivo/PM-1` with an allowed field plus an undeclared field `"extraQuota": 999`.
6. **Privilege Escalation on Profile**: Creating `/users/{uid}` with `"role": "admin"` instead of `"user"`, or updating `role` after creation.
7. **Immutable Field Tampering**: Updating `/ferias/F-1` to change `ownerId` or forge `createdAt`.
8. **ID Poisoning**: Creating `/efetivo/bad$id/with/spaces` or a >128-character document ID.
9. **Denial-of-Wallet String Overflow**: Creating `/dispensas/D-1` with a 10,000-character `observacoes` string (>500 char limit).
10. **Orphan Operation Creation**: Creating `/supervisor_operacoes/OP-1` pointing to a non-existent `supervisorId`.
11. **Missing Member Profile Bypass**: Verified user without a `/users/{uid}` profile reading or listing `/dispensas`.
12. **Client-Forged Timestamp**: Creating or updating a document with a manually fabricated past/future `Timestamp` instead of `serverTimestamp()`.
