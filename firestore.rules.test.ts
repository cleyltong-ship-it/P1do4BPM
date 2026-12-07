/**
 * Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Verifies that all 12 adversarial payloads fail with PERMISSION_DENIED
 * against the shared-battalion rules defined in firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on efetivo',
    collectionPath: '/efetivo/PM-001',
    operation: 'get',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email creating efetivo document',
    collectionPath: '/efetivo/PM-001',
    operation: 'create',
    auth: { uid: 'user_unverified', email_verified: false },
    payload: { ownerId: 'user_unverified', matricula: '10001-1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Creator ownerId spoofing on create',
    collectionPath: '/efetivo/PM-999',
    operation: 'create',
    auth: { uid: 'attacker_uid', email_verified: true },
    payload: { ownerId: 'victim_uid', matricula: '10001-1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on efetivo create',
    collectionPath: '/efetivo/PM-002',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      ownerId: 'user_1',
      matricula: '10002-2',
      postoGraduacao: 'Sd',
      nomeGuerra: 'TESTE',
      nomeCompleto: 'TESTE SILVA',
      situacao: 'Solo',
      funcao: 'Patrulheiro',
      contato: '8299999999',
      dataAdmissao: '2020-01-01',
      escalaTipo: 'SOLO',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow field injection on efetivo update',
    collectionPath: '/efetivo/PM-001',
    operation: 'update',
    auth: { uid: 'user_1', email_verified: true },
    payload: { situacao: 'Férias', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Self-assigned admin role on user profile create',
    collectionPath: '/users/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      uid: 'user_1',
      displayName: 'User One',
      email: 'u1@example.com',
      role: 'admin',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable ownerId tampering on ferias update',
    collectionPath: '/ferias/FER-001',
    operation: 'update',
    auth: { uid: 'user_2', email_verified: true },
    payload: { ownerId: 'user_2', situacao: 'Em Gozo' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Document ID poisoning with invalid characters',
    collectionPath: '/efetivo/invalid$id!space',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: { ownerId: 'user_1', matricula: '10001-1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Denial-of-Wallet oversized observacoes string on dispensa',
    collectionPath: '/dispensas/DISP-001',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      ownerId: 'user_1',
      observacoes: 'A'.repeat(2000),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphan operation referencing non-existent supervisorId',
    collectionPath: '/supervisor_operacoes/OP-001',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      ownerId: 'user_1',
      supervisorId: 'NON_EXISTENT_SUP',
      nomeOperacao: 'Operação Teste',
      data: '2026-12-01',
      criadoEm: '2026-12-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'User without /users profile attempting to list dispensas',
    collectionPath: '/dispensas',
    operation: 'list',
    auth: { uid: 'orphan_user_no_profile', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Client-forged timestamp bypassing request.time',
    collectionPath: '/supervisores/SUP-001',
    operation: 'create',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      ownerId: 'user_1',
      createdAt: '1999-01-01T00:00:00Z',
      updatedAt: '1999-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
