import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  query,
  writeBatch,
  serverTimestamp,
  limit,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType, User } from '../firebase';
import {
  ClassificacaoKey,
  DispensaMedicaLTS,
  EfetivoMilitar,
  EscalaTipo,
  OperacaoSupervisor,
  PostoGraduacao,
  PrevisaoFerias,
  QuadroOficial,
  QuadroVagasClassificacao,
  SoldierService,
  SupervisorOficial,
  TabLastUpdates,
  TabUpdateKey,
} from '../types';
import { INITIAL_EFETIVO } from './efetivoDatabase';

const VALID_POSTOS: PostoGraduacao[] = [
  'Cel',
  'Ten-Cel',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
  'Subten',
  '1º Sgt',
  '2º Sgt',
  '3º Sgt',
  'Cb',
  'Sd',
];

const VALID_OFICIAL_POSTOS: PostoGraduacao[] = [
  'Cel',
  'Ten-Cel',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
];

const VALID_SUPERVISOR_POSTOS: PostoGraduacao[] = [
  ...VALID_OFICIAL_POSTOS,
  'Subten',
];

const VALID_ESCALA_TIPOS: EscalaTipo[] = ['SOLO', 'FT', '24H', 'ADMIN', 'EXPEDIENTE'];

export const VALID_CLASSIFICACOES: ClassificacaoKey[] = [
  'Cel QOEM',
  'Cel QOE',
  'Ten-Cel QOEM',
  'Ten-Cel QOE',
  'Maj QOEM',
  'Maj QOE',
  'Cap QOEM',
  'Cap QOE',
  '1º Ten QOEM',
  '1º Ten QOE',
  '2º Ten QOEM',
  '2º Ten QOE',
  'Subten',
  '1º Sgt',
  '2º Sgt',
  '3º Sgt',
  'Cb',
  'Sd',
];

export const OFICIAL_FUNCOES_POR_CLASSIFICACAO: Partial<Record<ClassificacaoKey, string[]>> = {
  'Ten-Cel QOEM': ['Comandante do 4º BPM'],
  'Maj QOEM': ['Subcomandante do 4º BPM'],
  'Cap QOEM': ['Coordenador da P1', 'Coordenador da P2', 'Coordenador da P3'],
  'Cap QOE': ['Coordenador da P4'],
  '1º Ten QOEM': [
    'Supervisor da Secretaria',
    'Comandante do 1º Pelotão da 1ª Companhia',
    'Comandante do 1º Pelotão da 2ª Companhia',
    'Comandante do 1º Pelotão da 3ª Companhia',
  ],
  '2º Ten QOEM': [
    'Comandante do 2º Pelotão da 1ª Companhia',
    'Comandante do 3º Pelotão da 1ª Companhia',
    'Comandante do 2º Pelotão da 2ª Companhia',
    'Comandante do 3º Pelotão da 2ª Companhia',
    'Comandante do 2º Pelotão da 3ª Companhia',
    'Comandante do 3º Pelotão da 3ª Companhia',
  ],
  '2º Ten QOE': [
    'Supervisor da Seção de Motomecanização',
    'Supervisor da Seção de Material Bélico',
  ],
};

export function isOficialPostoGraduacao(posto: PostoGraduacao): boolean {
  return VALID_OFICIAL_POSTOS.includes(posto);
}

export function getClassificacaoAutomatica(
  posto: PostoGraduacao,
  quadroOficial?: QuadroOficial
): ClassificacaoKey {
  if (VALID_OFICIAL_POSTOS.includes(posto)) {
    const quadro: QuadroOficial = quadroOficial === 'QOE' ? 'QOE' : 'QOEM';
    return `${posto} ${quadro}` as ClassificacaoKey;
  }
  return posto as ClassificacaoKey;
}

export function normalizeClassificacaoKey(
  val: string | undefined | null,
  fallbackQuadro?: QuadroOficial
): ClassificacaoKey | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (VALID_CLASSIFICACOES.includes(trimmed as ClassificacaoKey)) {
    return trimmed as ClassificacaoKey;
  }
  if (VALID_OFICIAL_POSTOS.includes(trimmed as PostoGraduacao)) {
    const quadro: QuadroOficial = fallbackQuadro === 'QOE' ? 'QOE' : 'QOEM';
    return `${trimmed} ${quadro}` as ClassificacaoKey;
  }
  return undefined;
}

export function sanitizeDocId(rawId: string, prefix = 'DOC'): string {
  const cleaned = (rawId || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${prefix}-${Date.now()}`;
}

export function makeOwnedDocId(ownerId: string, rawId: string, prefix = 'DOC'): string {
  const uidPrefix = sanitizeDocId(ownerId, 'USR').slice(0, 12);
  const base = sanitizeDocId(rawId, prefix);
  if (base.startsWith(`${uidPrefix}-`)) {
    return base.slice(0, 120);
  }
  return `${uidPrefix}-${base}`.slice(0, 120);
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const s = (val ?? '').toString().trim();
  return (s.length > 0 ? s : fallback).slice(0, maxLen);
}

function clampInt(val: number | undefined | null, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && !Number.isNaN(val) ? Math.round(val) : fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePosto(val: string | undefined): PostoGraduacao {
  if (val && VALID_POSTOS.includes(val as PostoGraduacao)) {
    return val as PostoGraduacao;
  }
  return 'Sd';
}

function normalizeSupervisorPosto(val: string | undefined): PostoGraduacao {
  if (val && VALID_SUPERVISOR_POSTOS.includes(val as PostoGraduacao)) {
    return val as PostoGraduacao;
  }
  return '1º Ten';
}

function normalizeEscalaTipo(val: string | undefined): EscalaTipo {
  if (val && VALID_ESCALA_TIPOS.includes(val as EscalaTipo)) {
    return val as EscalaTipo;
  }
  return 'SOLO';
}

async function commitInChunks(
  operations: ((batch: ReturnType<typeof writeBatch>) => void)[]
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + CHUNK_SIZE);
    slice.forEach((op) => op(batch));
    await batch.commit();
  }
}

const SHARED_TAB_UPDATES_DOC_ID = 'SHARED-TAB-UPDATES';

function toDateSafe(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    const dt = (val as { toDate: () => Date }).toDate();
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const dt = new Date(val);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

function extractMaxUpdatedAt(
  docs: Array<{ data: () => Record<string, unknown> }>
): Date | null {
  let latest: Date | null = null;
  docs.forEach((d) => {
    const raw = d.data();
    const candidate = toDateSafe(raw?.updatedAt) || toDateSafe(raw?.createdAt);
    if (candidate && (!latest || candidate.getTime() > latest.getTime())) {
      latest = candidate;
    }
  });
  return latest;
}

export function subscribeTabLastUpdates(
  onData: (updates: TabLastUpdates) => void
): Unsubscribe {
  const path = `app_metadata/${SHARED_TAB_UPDATES_DOC_ID}`;
  const ref = doc(db, 'app_metadata', SHARED_TAB_UPDATES_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({
          efetivo: null,
          ferias: null,
          dispensas: null,
          extras: null,
          supervisores: null,
          classificacoes: null,
        });
        return;
      }
      const raw = snap.data() as Record<string, unknown>;
      onData({
        efetivo: toDateSafe(raw.efetivoAt),
        ferias: toDateSafe(raw.feriasAt),
        dispensas: toDateSafe(raw.dispensasAt),
        extras: toDateSafe(raw.extrasAt),
        supervisores: toDateSafe(raw.supervisoresAt),
        classificacoes: toDateSafe(raw.classificacoesAt),
      });
    },
    (error) => {
      console.warn(`Aviso ao observar ${path}:`, error);
    }
  );
}

export async function touchTabLastUpdated(tabKey: TabUpdateKey): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const fieldName = `${tabKey}At`;
  const ref = doc(db, 'app_metadata', SHARED_TAB_UPDATES_DOC_ID);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        [fieldName]: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        [fieldName]: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn(`Aviso ao registrar última atualização (${tabKey}):`, error);
  }
}

// ============================================================================
// User Profile Initialization
// ============================================================================
export async function ensureUserProfile(user: User): Promise<{ isNewUser: boolean }> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampStr(
      user.displayName || user.email?.split('@')[0],
      120,
      'Usuário 4º BPM'
    );
    const email = clampStr(user.email, 200, 'sem-email@pmal.gov.br');

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { isNewUser: true };
    }

    const existing = snap.data();
    if (existing.displayName !== displayName || existing.email !== email) {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
    return { isNewUser: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// Serialization Helpers (strictly matching firebase-blueprint.json)
// ============================================================================
function buildEfetivoPayload(
  ownerId: string,
  m: Omit<EfetivoMilitar, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    matricula: clampStr(m.matricula, 32, 'S/N'),
    postoGraduacao: normalizePosto(m.postoGraduacao),
    nomeGuerra: clampStr(m.nomeGuerra, 80, 'MILITAR').toUpperCase(),
    nomeCompleto: clampStr(m.nomeCompleto || m.nomeGuerra, 160, 'MILITAR').toUpperCase(),
    situacao: clampStr(m.situacao, 80, 'Solo'),
    funcao: clampStr(m.funcao, 120, ''),
    contato: clampStr(m.contato, 40, ''),
    dataAdmissao: clampStr(m.dataAdmissao, 20, ''),
    escalaTipo: normalizeEscalaTipo(m.escalaTipo),
    updatedAt: serverTimestamp(),
  };

  if (m.quadroOficial === 'QOEM' || m.quadroOficial === 'QOE') {
    payload.quadroOficial = m.quadroOficial;
  }
  const normalizedPosto = normalizePosto(m.postoGraduacao);
  const autoKey = getClassificacaoAutomatica(normalizedPosto, m.quadroOficial);
  const normalizedClassif = normalizeClassificacaoKey(m.classificacaoPosto, m.quadroOficial);
  if (normalizedClassif && normalizedClassif !== autoKey) {
    payload.classificacaoPosto = normalizedClassif;
  }
  if (m.classificacaoFuncao?.trim()) {
    payload.classificacaoFuncao = clampStr(m.classificacaoFuncao, 120);
  }
  if (m.semClassificacaoVaga) {
    payload.semClassificacaoVaga = true;
  }
  if (m.semClassificacaoMotivo?.trim()) {
    payload.semClassificacaoMotivo = clampStr(m.semClassificacaoMotivo, 200);
  }
  if (m.localEscala?.trim()) payload.localEscala = clampStr(m.localEscala, 80);
  if (m.grupoEscala?.trim()) payload.grupoEscala = clampStr(m.grupoEscala, 40);
  if (m.observacao?.trim()) payload.observacao = clampStr(m.observacao, 500);
  if (m.dataRetorno?.trim()) payload.dataRetorno = clampStr(m.dataRetorno, 20);

  if (isCreate) {
    payload.ownerId = ownerId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildFeriasPayload(
  ownerId: string,
  f: Omit<PrevisaoFerias, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const validSituacoes = ['Prevista', 'Em Gozo', 'Concluída', 'Interrompida'];
  const validCategorias = ['Operacional', 'Administrativo', 'P2', 'Oficiais', 'À Disposição'];

  const payload: Record<string, unknown> = {
    matricula: clampStr(f.matricula, 32, 'S/N'),
    nome: clampStr(f.nome, 160, 'MILITAR'),
    posto: normalizePosto(f.posto),
    ano: clampInt(f.ano, 2020, 2040, Math.max(2027, new Date().getFullYear())),
    mesPrevisto: clampStr(f.mesPrevisto, 32, 'Janeiro'),
    situacao: validSituacoes.includes(f.situacao) ? f.situacao : 'Prevista',
    updatedAt: serverTimestamp(),
  };

  if (f.nomeGuerra?.trim()) payload.nomeGuerra = clampStr(f.nomeGuerra, 80);
  if (typeof f.anoReferencia === 'number' && !Number.isNaN(f.anoReferencia)) {
    payload.anoReferencia = clampInt(f.anoReferencia, 2015, 2040, new Date().getFullYear());
  }
  if (typeof f.periodoDias === 'number' && !Number.isNaN(f.periodoDias)) {
    payload.periodoDias = clampInt(f.periodoDias, 1, 90, 30);
  }
  if (f.dataInicio?.trim()) payload.dataInicio = clampStr(f.dataInicio, 20);
  if (f.dataFim?.trim()) payload.dataFim = clampStr(f.dataFim, 20);
  if (f.observacao?.trim()) payload.observacao = clampStr(f.observacao, 500);
  if (f.categoria && validCategorias.includes(f.categoria)) {
    payload.categoria = f.categoria;
  }

  if (isCreate) {
    payload.ownerId = ownerId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildDispensaPayload(
  ownerId: string,
  d: Omit<DispensaMedicaLTS, 'id'>,
  isCreate: boolean
): Record<string, unknown> {
  const validTipos = ['LTS', 'Dispensa Médica', 'Licença Médica', 'Outro'];
  const validSituacoes = ['Em Andamento', 'Concluída', 'Prevista'];

  const payload: Record<string, unknown> = {
    matricula: clampStr(d.matricula, 32, 'S/N'),
    nome: clampStr(d.nome, 160, 'MILITAR'),
    postoGraduacao: normalizePosto(d.postoGraduacao),
    tipo: validTipos.includes(d.tipo) ? d.tipo : 'Dispensa Médica',
    diasAfastamento: clampInt(d.diasAfastamento, 1, 3650, 1),
    dataInicio: clampStr(d.dataInicio, 20, new Date().toISOString().split('T')[0]),
    dataFimPrevista: clampStr(d.dataFimPrevista, 20, new Date().toISOString().split('T')[0]),
    situacao: validSituacoes.includes(d.situacao) ? d.situacao : 'Em Andamento',
    homologada: Boolean(d.homologada),
    updatedAt: serverTimestamp(),
  };

  if (d.nomeGuerra?.trim()) payload.nomeGuerra = clampStr(d.nomeGuerra, 80);
  if (d.cid?.trim()) payload.cid = clampStr(d.cid, 20);
  if (d.descricaoCid?.trim()) payload.descricaoCid = clampStr(d.descricaoCid, 250);
  if (d.medicoOuJunta?.trim()) payload.medicoOuJunta = clampStr(d.medicoOuJunta, 150);
  if (d.observacoes?.trim()) payload.observacoes = clampStr(d.observacoes, 500);
  if (d.documentoOrigem?.trim()) payload.documentoOrigem = clampStr(d.documentoOrigem, 160);
  if (d.documentoUrl?.trim()) payload.documentoUrl = clampStr(d.documentoUrl, 1000);
  if (d.storagePath?.trim()) payload.storagePath = clampStr(d.storagePath, 300);

  if (isCreate) {
    payload.ownerId = ownerId;
    payload.criadoEm = clampStr(d.criadoEm, 40, new Date().toISOString());
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function buildSupervisorPayload(
  ownerId: string,
  s: Omit<SupervisorOficial, 'id' | 'historicoOperacoes'>,
  isCreate: boolean
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    matricula: clampStr(s.matricula, 32, 'S/N'),
    postoGraduacao: normalizeSupervisorPosto(s.postoGraduacao),
    nomeGuerra: clampStr(s.nomeGuerra, 80, 'OFICIAL').toUpperCase(),
    nomeCompleto: clampStr(s.nomeCompleto || s.nomeGuerra, 160, 'OFICIAL').toUpperCase(),
    funcao: clampStr(s.funcao, 120, 'Oficial Supervisor'),
    contato: clampStr(s.contato, 40, ''),
    ativoNaEscala: Boolean(s.ativoNaEscala),
    updatedAt: serverTimestamp(),
  };

  if (s.ultimaOperacaoNome?.trim()) {
    payload.ultimaOperacaoNome = clampStr(s.ultimaOperacaoNome, 120);
  }
  if (s.ultimaOperacaoData?.trim()) {
    payload.ultimaOperacaoData = clampStr(s.ultimaOperacaoData, 20);
  }

  if (isCreate) {
    payload.ownerId = ownerId;
    payload.criadoEm = clampStr(s.criadoEm, 40, new Date().toISOString());
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

// ============================================================================
// Real-time Listeners (onSnapshot — Shared 4º BPM Workspace)
// ============================================================================
export function subscribeEfetivo(
  onData: (items: EfetivoMilitar[]) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  const path = 'efetivo';
  const q = query(collection(db, path), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: EfetivoMilitar[] = snapshot.docs.map((d) => {
        const raw = d.data();
        const posto = normalizePosto(raw.postoGraduacao);
        const quadro =
          raw.quadroOficial === 'QOEM' || raw.quadroOficial === 'QOE'
            ? (raw.quadroOficial as QuadroOficial)
            : undefined;
        const normalizedClassif = normalizeClassificacaoKey(raw.classificacaoPosto, quadro);
        const autoKey = getClassificacaoAutomatica(posto, quadro);

        return {
          id: d.id,
          matricula: raw.matricula || '',
          postoGraduacao: posto,
          quadroOficial: quadro,
          classificacaoPosto:
            normalizedClassif && normalizedClassif !== autoKey ? normalizedClassif : undefined,
          classificacaoFuncao: raw.classificacaoFuncao || undefined,
          semClassificacaoVaga: Boolean(raw.semClassificacaoVaga) || undefined,
          semClassificacaoMotivo:
            typeof raw.semClassificacaoMotivo === 'string' && raw.semClassificacaoMotivo.trim()
              ? raw.semClassificacaoMotivo
              : undefined,
          nomeGuerra: raw.nomeGuerra || '',
          nomeCompleto: raw.nomeCompleto || '',
          situacao: raw.situacao || 'Solo',
          localEscala: raw.localEscala,
          funcao: raw.funcao || '',
          contato: raw.contato || '',
          dataAdmissao: raw.dataAdmissao || '',
          escalaTipo: normalizeEscalaTipo(raw.escalaTipo),
          grupoEscala: raw.grupoEscala,
          observacao: raw.observacao,
          dataRetorno: raw.dataRetorno,
        };
      });
      onData(items);
      onMeta?.(extractMaxUpdatedAt(snapshot.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeFerias(
  onData: (items: PrevisaoFerias[]) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  const path = 'ferias';
  const q = query(collection(db, path), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PrevisaoFerias[] = snapshot.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          matricula: raw.matricula || '',
          nome: raw.nome || '',
          nomeGuerra: raw.nomeGuerra,
          posto: normalizePosto(raw.posto),
          ano: raw.ano || Math.max(2027, new Date().getFullYear()),
          anoReferencia: raw.anoReferencia,
          mesPrevisto: raw.mesPrevisto || 'Janeiro',
          periodoDias: raw.periodoDias,
          dataInicio: raw.dataInicio,
          dataFim: raw.dataFim,
          situacao: raw.situacao || 'Prevista',
          observacao: raw.observacao,
          categoria: raw.categoria,
        };
      });
      onData(items);
      onMeta?.(extractMaxUpdatedAt(snapshot.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeDispensas(
  onData: (items: DispensaMedicaLTS[]) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  const path = 'dispensas';
  const q = query(collection(db, path), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DispensaMedicaLTS[] = snapshot.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          matricula: raw.matricula || '',
          nome: raw.nome || '',
          nomeGuerra: raw.nomeGuerra,
          postoGraduacao: normalizePosto(raw.postoGraduacao),
          tipo: raw.tipo || 'Dispensa Médica',
          diasAfastamento: raw.diasAfastamento || 1,
          dataInicio: raw.dataInicio || '',
          dataFimPrevista: raw.dataFimPrevista || '',
          cid: raw.cid,
          descricaoCid: raw.descricaoCid,
          medicoOuJunta: raw.medicoOuJunta,
          situacao: raw.situacao || 'Em Andamento',
          observacoes: raw.observacoes,
          homologada: Boolean(raw.homologada),
          documentoOrigem: raw.documentoOrigem,
          documentoUrl: raw.documentoUrl,
          storagePath: raw.storagePath,
          criadoEm: raw.criadoEm || new Date().toISOString(),
        };
      });
      items.sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
      onData(items);
      onMeta?.(extractMaxUpdatedAt(snapshot.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeSupervisoresEOperacoes(
  onData: (
    supervisoresRaw: Omit<SupervisorOficial, 'historicoOperacoes'>[],
    operacoesRaw: (OperacaoSupervisor & { supervisorId: string })[]
  ) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  let latestSups: Omit<SupervisorOficial, 'historicoOperacoes'>[] = [];
  let latestOps: (OperacaoSupervisor & { supervisorId: string })[] = [];
  let latestSupDate: Date | null = null;
  let latestOpDate: Date | null = null;

  const emitMeta = () => {
    if (!onMeta) return;
    if (latestSupDate && latestOpDate) {
      onMeta(latestSupDate.getTime() >= latestOpDate.getTime() ? latestSupDate : latestOpDate);
    } else {
      onMeta(latestSupDate || latestOpDate);
    }
  };

  const supQuery = query(collection(db, 'supervisores'), limit(1000));
  const opQuery = query(collection(db, 'supervisor_operacoes'), limit(2000));

  const unsubSup = onSnapshot(
    supQuery,
    (snap) => {
      latestSups = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          matricula: raw.matricula || '',
          postoGraduacao: normalizeSupervisorPosto(raw.postoGraduacao),
          nomeGuerra: raw.nomeGuerra || '',
          nomeCompleto: raw.nomeCompleto || '',
          funcao: raw.funcao || '',
          contato: raw.contato || '',
          ativoNaEscala: raw.ativoNaEscala !== false,
          ultimaOperacaoNome: raw.ultimaOperacaoNome,
          ultimaOperacaoData: raw.ultimaOperacaoData,
          criadoEm: raw.criadoEm || new Date().toISOString(),
        };
      });
      latestSupDate = extractMaxUpdatedAt(snap.docs);
      onData(latestSups, latestOps);
      emitMeta();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'supervisores')
  );

  const unsubOp = onSnapshot(
    opQuery,
    (snap) => {
      latestOps = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          supervisorId: raw.supervisorId || '',
          nomeOperacao: raw.nomeOperacao || '',
          data: raw.data || '',
          observacao: raw.observacao,
          criadoEm: raw.criadoEm || new Date().toISOString(),
        };
      });
      latestOpDate = extractMaxUpdatedAt(snap.docs);
      onData(latestSups, latestOps);
      emitMeta();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'supervisor_operacoes')
  );

  return () => {
    unsubSup();
    unsubOp();
  };
}

export function mergeSupervisoresAndOperacoes(
  sups: Omit<SupervisorOficial, 'historicoOperacoes'>[],
  ops: (OperacaoSupervisor & { supervisorId: string })[]
): SupervisorOficial[] {
  const opsBySup = new Map<string, OperacaoSupervisor[]>();
  ops.forEach((op) => {
    const arr = opsBySup.get(op.supervisorId) || [];
    arr.push({
      id: op.id,
      nomeOperacao: op.nomeOperacao,
      data: op.data,
      observacao: op.observacao,
      criadoEm: op.criadoEm,
    });
    opsBySup.set(op.supervisorId, arr);
  });

  return sups.map((s) => {
    const hist = (opsBySup.get(s.id) || []).sort((a, b) => b.data.localeCompare(a.data));
    return {
      ...s,
      historicoOperacoes: hist,
      ultimaOperacaoData: hist[0]?.data ?? s.ultimaOperacaoData,
      ultimaOperacaoNome: hist[0]?.nomeOperacao ?? s.ultimaOperacaoNome,
    };
  });
}

// ============================================================================
// Initial Migration from Local Cache to Firestore (Only when Shared Cloud is Empty)
// ============================================================================
export async function seedCloudFromLocalIfEmpty(
  ownerId: string,
  localEfetivo: EfetivoMilitar[],
  localFerias: PrevisaoFerias[],
  localDispensas: DispensaMedicaLTS[],
  localSupervisores: SupervisorOficial[]
): Promise<void> {
  try {
    const [efSnap, ferSnap, dispSnap, supSnap] = await Promise.all([
      getDocs(query(collection(db, 'efetivo'), limit(1))),
      getDocs(query(collection(db, 'ferias'), limit(1))),
      getDocs(query(collection(db, 'dispensas'), limit(1))),
      getDocs(query(collection(db, 'supervisores'), limit(1))),
    ]);

    // Se já existem dados compartilhados no banco do batalhão, nunca sobrescreve nem semeia dados locais
    if (!efSnap.empty || !ferSnap.empty || !dispSnap.empty || !supSnap.empty) {
      return;
    }

    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    if (localEfetivo.length > 0) {
      localEfetivo.forEach((m, idx) => {
        const docId = makeOwnedDocId(ownerId, m.id || `PM-${idx + 1}`, 'PM');
        ops.push((b) => b.set(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, m, true)));
      });
    }

    if (localFerias.length > 0) {
      localFerias.forEach((f, idx) => {
        const docId = makeOwnedDocId(ownerId, f.id || `FERIAS-${idx + 1}`, 'FERIAS');
        ops.push((b) => b.set(doc(db, 'ferias', docId), buildFeriasPayload(ownerId, f, true)));
      });
    }

    if (localDispensas.length > 0) {
      localDispensas.forEach((d, idx) => {
        const docId = makeOwnedDocId(ownerId, d.id || `DISP-${idx + 1}`, 'DISP');
        ops.push((b) => b.set(doc(db, 'dispensas', docId), buildDispensaPayload(ownerId, d, true)));
      });
    }

    if (localSupervisores.length > 0) {
      localSupervisores.forEach((s, idx) => {
        const supId = makeOwnedDocId(ownerId, s.id || `SUP-${idx + 1}`, 'SUP');
        ops.push((b) => b.set(doc(db, 'supervisores', supId), buildSupervisorPayload(ownerId, s, true)));
        (s.historicoOperacoes || []).forEach((op, opIdx) => {
          const opId = makeOwnedDocId(ownerId, op.id || `OP-${idx}-${opIdx}`, 'OP');
          ops.push((b) =>
            b.set(doc(db, 'supervisor_operacoes', opId), {
              ownerId,
              supervisorId: supId,
              nomeOperacao: clampStr(op.nomeOperacao, 120, 'Operação'),
              data: clampStr(op.data, 20, new Date().toISOString().split('T')[0]),
              ...(op.observacao?.trim() ? { observacao: clampStr(op.observacao, 300) } : {}),
              criadoEm: clampStr(op.criadoEm, 40, new Date().toISOString()),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        });
      });
    }

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedCloudFromLocalIfEmpty');
  }
}

// ============================================================================
// CRUD: Efetivo
// ============================================================================
export async function fsAddMilitar(
  ownerId: string,
  militar: Omit<EfetivoMilitar, 'id'>,
  suggestedId?: string
): Promise<string> {
  const docId = makeOwnedDocId(
    ownerId,
    suggestedId || `PM-${militar.matricula || Date.now()}-${Math.floor(Math.random() * 1000)}`,
    'PM'
  );
  const path = `efetivo/${docId}`;
  try {
    await setDoc(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, militar, true));
    void touchTabLastUpdated('efetivo');
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fsUpdateMilitar(
  id: string,
  updates: Partial<EfetivoMilitar>
): Promise<void> {
  const path = `efetivo/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.matricula !== undefined) payload.matricula = clampStr(updates.matricula, 32, 'S/N');
    if (updates.postoGraduacao !== undefined) payload.postoGraduacao = normalizePosto(updates.postoGraduacao);
    if ('quadroOficial' in updates) {
      payload.quadroOficial =
        updates.quadroOficial === 'QOEM' || updates.quadroOficial === 'QOE'
          ? updates.quadroOficial
          : deleteField();
    }
    if ('classificacaoPosto' in updates) {
      const normalizedClassif = normalizeClassificacaoKey(
        updates.classificacaoPosto,
        updates.quadroOficial
      );
      payload.classificacaoPosto = normalizedClassif ? normalizedClassif : deleteField();
    }
    if ('classificacaoFuncao' in updates) {
      payload.classificacaoFuncao = updates.classificacaoFuncao?.trim()
        ? clampStr(updates.classificacaoFuncao, 120)
        : deleteField();
    }
    if ('semClassificacaoVaga' in updates) {
      payload.semClassificacaoVaga = updates.semClassificacaoVaga ? true : deleteField();
    }
    if ('semClassificacaoMotivo' in updates) {
      payload.semClassificacaoMotivo = updates.semClassificacaoMotivo?.trim()
        ? clampStr(updates.semClassificacaoMotivo, 200)
        : deleteField();
    }
    if (updates.nomeGuerra !== undefined) payload.nomeGuerra = clampStr(updates.nomeGuerra, 80, 'MILITAR').toUpperCase();
    if (updates.nomeCompleto !== undefined) payload.nomeCompleto = clampStr(updates.nomeCompleto, 160, 'MILITAR').toUpperCase();
    if (updates.situacao !== undefined) payload.situacao = clampStr(updates.situacao, 80, 'Solo');
    if (updates.localEscala !== undefined) {
      payload.localEscala = updates.localEscala.trim() ? clampStr(updates.localEscala, 80) : deleteField();
    }
    if (updates.funcao !== undefined) payload.funcao = clampStr(updates.funcao, 120, '');
    if (updates.contato !== undefined) payload.contato = clampStr(updates.contato, 40, '');
    if (updates.dataAdmissao !== undefined) payload.dataAdmissao = clampStr(updates.dataAdmissao, 20, '');
    if (updates.escalaTipo !== undefined) payload.escalaTipo = normalizeEscalaTipo(updates.escalaTipo);
    if (updates.grupoEscala !== undefined) {
      payload.grupoEscala = updates.grupoEscala.trim() ? clampStr(updates.grupoEscala, 40) : deleteField();
    }
    if (updates.observacao !== undefined) {
      payload.observacao = updates.observacao.trim() ? clampStr(updates.observacao, 500) : deleteField();
    }
    if (updates.dataRetorno !== undefined) {
      payload.dataRetorno = updates.dataRetorno.trim() ? clampStr(updates.dataRetorno, 20) : deleteField();
    }

    await updateDoc(doc(db, 'efetivo', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fsDeleteMilitar(id: string): Promise<void> {
  const path = `efetivo/${id}`;
  try {
    await deleteDoc(doc(db, 'efetivo', id));
    void touchTabLastUpdated('efetivo');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fsReplaceEfetivo(
  ownerId: string,
  currentIds: string[],
  newList: EfetivoMilitar[]
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'efetivo'), limit(2000)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
    const newIdSet = new Set<string>();

    newList.forEach((m, idx) => {
      const existingId = m.id && existingIds.has(m.id) ? m.id : null;
      const docId = existingId || makeOwnedDocId(ownerId, m.id || `PM-${idx + 1}-${Date.now()}`, 'PM');
      newIdSet.add(docId);

      if (existingIds.has(docId)) {
        ops.push((b) => b.update(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, m, false)));
      } else {
        ops.push((b) => b.set(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, m, true)));
      }
    });

    const idsToCheck = new Set([...currentIds, ...existingIds]);
    idsToCheck.forEach((oldId) => {
      if (!newIdSet.has(oldId)) {
        ops.push((b) => b.delete(doc(db, 'efetivo', oldId)));
      }
    });

    await commitInChunks(ops);
    void touchTabLastUpdated('efetivo');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'efetivo');
  }
}

export async function fsUpsertEfetivoBatch(
  ownerId: string,
  list: EfetivoMilitar[]
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'efetivo'), limit(2000)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = list.map((m, idx) => {
      const existingId = m.id && existingIds.has(m.id) ? m.id : null;
      const docId = existingId || makeOwnedDocId(ownerId, m.id || `PM-${idx + 1}-${Date.now()}`, 'PM');
      if (existingIds.has(docId)) {
        return (b) => b.update(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, m, false));
      }
      return (b) => b.set(doc(db, 'efetivo', docId), buildEfetivoPayload(ownerId, m, true));
    });

    await commitInChunks(ops);
    void touchTabLastUpdated('efetivo');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'efetivo');
  }
}

// ============================================================================
// CRUD: Férias
// ============================================================================
export async function fsAddFerias(
  ownerId: string,
  record: Omit<PrevisaoFerias, 'id'>
): Promise<string> {
  const docId = makeOwnedDocId(
    ownerId,
    `FERIAS-${record.matricula || Date.now()}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    'FERIAS'
  );
  const path = `ferias/${docId}`;
  try {
    await setDoc(doc(db, 'ferias', docId), buildFeriasPayload(ownerId, record, true));
    void touchTabLastUpdated('ferias');
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fsUpdateFerias(
  id: string,
  updates: Partial<PrevisaoFerias>
): Promise<void> {
  const path = `ferias/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.matricula !== undefined) payload.matricula = clampStr(updates.matricula, 32, 'S/N');
    if (updates.nome !== undefined) payload.nome = clampStr(updates.nome, 160, 'MILITAR');
    if (updates.nomeGuerra !== undefined) {
      payload.nomeGuerra = updates.nomeGuerra.trim() ? clampStr(updates.nomeGuerra, 80) : deleteField();
    }
    if (updates.posto !== undefined) payload.posto = normalizePosto(updates.posto);
    if (updates.ano !== undefined) payload.ano = clampInt(updates.ano, 2020, 2040, Math.max(2027, new Date().getFullYear()));
    if (updates.anoReferencia !== undefined) {
      payload.anoReferencia = clampInt(updates.anoReferencia, 2015, 2040, new Date().getFullYear());
    }
    if (updates.mesPrevisto !== undefined) payload.mesPrevisto = clampStr(updates.mesPrevisto, 32, 'Janeiro');
    if (updates.periodoDias !== undefined) payload.periodoDias = clampInt(updates.periodoDias, 1, 90, 30);
    if (updates.dataInicio !== undefined) {
      payload.dataInicio = updates.dataInicio.trim() ? clampStr(updates.dataInicio, 20) : deleteField();
    }
    if (updates.dataFim !== undefined) {
      payload.dataFim = updates.dataFim.trim() ? clampStr(updates.dataFim, 20) : deleteField();
    }
    if (updates.situacao !== undefined) payload.situacao = updates.situacao;
    if (updates.observacao !== undefined) {
      payload.observacao = updates.observacao.trim() ? clampStr(updates.observacao, 500) : deleteField();
    }
    if (updates.categoria !== undefined) payload.categoria = updates.categoria;

    await updateDoc(doc(db, 'ferias', id), payload);
    void touchTabLastUpdated('ferias');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fsDeleteFerias(id: string): Promise<void> {
  const path = `ferias/${id}`;
  try {
    await deleteDoc(doc(db, 'ferias', id));
    void touchTabLastUpdated('ferias');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fsReplaceFerias(
  ownerId: string,
  currentIds: string[],
  newList: PrevisaoFerias[]
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'ferias'), limit(2000)));
    const existingById = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
    const newIdSet = new Set<string>();

    newList.forEach((f, idx) => {
      const existingId = f.id && existingById.has(f.id) ? f.id : null;
      const existingRaw = existingId ? existingById.get(existingId) : null;

      if (existingId && existingRaw?.situacao !== 'Concluída') {
        newIdSet.add(existingId);
        ops.push((b) => b.update(doc(db, 'ferias', existingId), buildFeriasPayload(ownerId, f, false)));
      } else {
        const docId = makeOwnedDocId(ownerId, `FERIAS-${idx + 1}-${Date.now()}-${Math.floor(Math.random() * 1000)}`, 'FERIAS');
        newIdSet.add(docId);
        ops.push((b) => b.set(doc(db, 'ferias', docId), buildFeriasPayload(ownerId, f, true)));
      }
    });

    const idsToCheck = new Set([...currentIds, ...existingById.keys()]);
    idsToCheck.forEach((oldId) => {
      if (!newIdSet.has(oldId)) {
        ops.push((b) => b.delete(doc(db, 'ferias', oldId)));
      }
    });

    await commitInChunks(ops);
    void touchTabLastUpdated('ferias');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'ferias');
  }
}

export async function migrateFeriasTo2027IfNeeded(ownerId: string): Promise<number> {
  const migrationKey = 'ferias_migrated_2027_shared_v1';
  try {
    if (localStorage.getItem(migrationKey) === 'done') {
      return 0;
    }
  } catch {
    // ignore localStorage access errors
  }

  try {
    const feriasSnap = await getDocs(query(collection(db, 'ferias'), limit(2000)));

    const toMigrate = feriasSnap.docs.filter((d) => {
      const raw = d.data();
      const anoNum = Number(raw.ano);
      const rawMes = String(raw.mesPrevisto || '').trim().toLowerCase();
      const isDezembro2026 =
        anoNum === 2026 && (rawMes === 'dezembro' || rawMes.startsWith('dez'));
      if (isDezembro2026) return false;
      return !anoNum || anoNum < 2027;
    });

    if (toMigrate.length === 0) {
      try {
        localStorage.setItem(migrationKey, 'done');
      } catch {
        // ignore
      }
      return 0;
    }

    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
    const affectedMatriculas = new Set<string>();

    toMigrate.forEach((d) => {
      const raw = d.data();
      const rawMes = String(raw.mesPrevisto || '').trim().toLowerCase();
      const wasActiveOrDec =
        raw.situacao === 'Em Gozo' ||
        rawMes === 'dezembro' ||
        rawMes.startsWith('dez');

      if (wasActiveOrDec && raw.matricula) {
        affectedMatriculas.add(String(raw.matricula).trim());
      }

      const nextSituacao: PrevisaoFerias['situacao'] =
        raw.situacao === 'Em Gozo' || raw.situacao === 'Concluída'
          ? 'Prevista'
          : (raw.situacao as PrevisaoFerias['situacao']) || 'Prevista';

      const fixDatePrefix = (val: unknown): string | undefined => {
        if (typeof val !== 'string' || !val.trim()) return undefined;
        return val.trim().replace(/^202[0-6]-/, '2027-');
      };

      const nextInicio = fixDatePrefix(raw.dataInicio);
      const nextFim = fixDatePrefix(raw.dataFim);

      if (raw.situacao === 'Concluída') {
        // firestore.rules restricts updates on 'Concluída' docs; recreate with 2027 ID and delete old doc
        const newDocId = makeOwnedDocId(ownerId, `${d.id}-2027`, 'FERIAS');
        const nextRecord: Omit<PrevisaoFerias, 'id'> = {
          matricula: raw.matricula || 'S/N',
          nome: raw.nome || 'MILITAR',
          nomeGuerra: raw.nomeGuerra,
          posto: normalizePosto(raw.posto),
          ano: 2027,
          anoReferencia: raw.anoReferencia,
          mesPrevisto: raw.mesPrevisto || 'Janeiro',
          periodoDias: raw.periodoDias,
          dataInicio: nextInicio,
          dataFim: nextFim,
          situacao: nextSituacao,
          observacao: raw.observacao,
          categoria: raw.categoria,
        };
        ops.push((b) =>
          b.set(doc(db, 'ferias', newDocId), buildFeriasPayload(ownerId, nextRecord, true))
        );
        ops.push((b) => b.delete(doc(db, 'ferias', d.id)));
      } else {
        const updatePayload: Record<string, unknown> = {
          ano: 2027,
          situacao: nextSituacao,
          updatedAt: serverTimestamp(),
        };
        if (nextInicio !== undefined) updatePayload.dataInicio = clampStr(nextInicio, 20);
        if (nextFim !== undefined) updatePayload.dataFim = clampStr(nextFim, 20);
        ops.push((b) => b.update(doc(db, 'ferias', d.id), updatePayload));
      }
    });

    // Clear stale 'Férias' status on Efetivo if caused by 2026 December / Em Gozo vacation records
    if (affectedMatriculas.size > 0) {
      const efetivoSnap = await getDocs(query(collection(db, 'efetivo'), limit(2000)));
      efetivoSnap.docs.forEach((d) => {
        const raw = d.data();
        const mat = String(raw.matricula || '').trim();
        const sit = String(raw.situacao || '').trim().toLowerCase();
        if (
          affectedMatriculas.has(mat) &&
          (sit === 'férias' || sit === 'ferias')
        ) {
          ops.push((b) =>
            b.update(doc(db, 'efetivo', d.id), {
              situacao: 'À Disposição',
              updatedAt: serverTimestamp(),
            })
          );
        }
      });
    }

    if (ops.length > 0) {
      await commitInChunks(ops);
    }

    try {
      localStorage.setItem(migrationKey, 'done');
    } catch {
      // ignore
    }

    return toMigrate.length;
  } catch (error) {
    console.warn('Migração de férias para 2027 falhou ou foi ignorada:', error);
    return 0;
  }
}

export async function cleanupDemoSeedDuplicatesIfNeeded(): Promise<number> {
  const cleanupKey = 'cleanup_demo_seed_shared_v1';
  try {
    if (localStorage.getItem(cleanupKey) === 'done') {
      return 0;
    }
  } catch {
    // ignore
  }

  try {
    const efetivoSnap = await getDocs(query(collection(db, 'efetivo'), limit(2000)));
    if (efetivoSnap.empty) {
      return 0;
    }

    const demoPairSet = new Set(
      INITIAL_EFETIVO.map(
        (m) => `${m.matricula.trim().toUpperCase()}|${m.nomeCompleto.trim().toUpperCase()}`
      )
    );
    const demoIdSuffixes = INITIAL_EFETIVO.map((m) => m.id);

    const demoEfetivoDocs: typeof efetivoSnap.docs = [];
    const realOwnerCounts = new Map<string, number>();
    const demoOwnerCounts = new Map<string, number>();

    efetivoSnap.docs.forEach((d) => {
      const raw = d.data();
      const ownerId = String(raw.ownerId || '');
      const mat = String(raw.matricula || '').trim().toUpperCase();
      const nomeComp = String(raw.nomeCompleto || '').trim().toUpperCase();
      const pairKey = `${mat}|${nomeComp}`;

      const matchesPair = demoPairSet.has(pairKey);
      const matchesId = demoIdSuffixes.some((suf) => d.id === suf || d.id.endsWith(`-${suf}`));

      if (matchesPair && matchesId) {
        demoEfetivoDocs.push(d);
        if (ownerId) {
          demoOwnerCounts.set(ownerId, (demoOwnerCounts.get(ownerId) || 0) + 1);
        }
      } else if (ownerId) {
        realOwnerCounts.set(ownerId, (realOwnerCounts.get(ownerId) || 0) + 1);
      }
    });

    const realCount = efetivoSnap.docs.length - demoEfetivoDocs.length;

    if (realCount === 0 || demoEfetivoDocs.length === 0) {
      try {
        localStorage.setItem(cleanupKey, 'done');
      } catch {
        // ignore
      }
      return 0;
    }

    const demoOnlyOwners = new Set<string>();
    demoOwnerCounts.forEach((_count, oid) => {
      if (!realOwnerCounts.has(oid)) {
        demoOnlyOwners.add(oid);
      }
    });

    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
    demoEfetivoDocs.forEach((d) => {
      ops.push((b) => b.delete(doc(db, 'efetivo', d.id)));
    });

    if (demoOnlyOwners.size > 0) {
      const [ferSnap, dispSnap, supSnap, opSnap] = await Promise.all([
        getDocs(query(collection(db, 'ferias'), limit(2000))),
        getDocs(query(collection(db, 'dispensas'), limit(2000))),
        getDocs(query(collection(db, 'supervisores'), limit(1000))),
        getDocs(query(collection(db, 'supervisor_operacoes'), limit(2000))),
      ]);

      ferSnap.docs.forEach((d) => {
        const raw = d.data();
        const ownerId = String(raw.ownerId || '');
        const mat = String(raw.matricula || '').trim().toUpperCase();
        const nome = String(raw.nome || '').trim().toUpperCase();
        if (demoOnlyOwners.has(ownerId) && demoPairSet.has(`${mat}|${nome}`)) {
          ops.push((b) => b.delete(doc(db, 'ferias', d.id)));
        }
      });

      dispSnap.docs.forEach((d) => {
        const raw = d.data();
        const ownerId = String(raw.ownerId || '');
        const mat = String(raw.matricula || '').trim().toUpperCase();
        const nome = String(raw.nome || '').trim().toUpperCase();
        if (
          demoOnlyOwners.has(ownerId) &&
          (demoPairSet.has(`${mat}|${nome}`) ||
            d.id.endsWith('-disp-001') ||
            d.id.endsWith('-disp-002') ||
            d.id.endsWith('-disp-003'))
        ) {
          ops.push((b) => b.delete(doc(db, 'dispensas', d.id)));
        }
      });

      const deletedSupIds = new Set<string>();
      supSnap.docs.forEach((d) => {
        const raw = d.data();
        const ownerId = String(raw.ownerId || '');
        const mat = String(raw.matricula || '').trim().toUpperCase();
        const nomeComp = String(raw.nomeCompleto || '').trim().toUpperCase();
        if (demoOnlyOwners.has(ownerId) && demoPairSet.has(`${mat}|${nomeComp}`)) {
          deletedSupIds.add(d.id);
          ops.push((b) => b.delete(doc(db, 'supervisores', d.id)));
        }
      });

      if (deletedSupIds.size > 0) {
        opSnap.docs.forEach((d) => {
          const raw = d.data();
          if (deletedSupIds.has(String(raw.supervisorId || ''))) {
            ops.push((b) => b.delete(doc(db, 'supervisor_operacoes', d.id)));
          }
        });
      }
    }

    if (ops.length > 0) {
      await commitInChunks(ops);
    }

    try {
      localStorage.setItem(cleanupKey, 'done');
    } catch {
      // ignore
    }

    return demoEfetivoDocs.length;
  } catch (error) {
    console.warn('Limpeza de registros demo duplicados ignorada:', error);
    return 0;
  }
}

// ============================================================================
// CRUD: Dispensas Médicas & LTS
// ============================================================================
export async function fsAddDispensa(
  ownerId: string,
  record: Omit<DispensaMedicaLTS, 'id' | 'criadoEm'>
): Promise<string> {
  const docId = makeOwnedDocId(
    ownerId,
    `DISP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    'DISP'
  );
  const path = `dispensas/${docId}`;
  try {
    await setDoc(
      doc(db, 'dispensas', docId),
      buildDispensaPayload(ownerId, { ...record, criadoEm: new Date().toISOString() }, true)
    );
    void touchTabLastUpdated('dispensas');
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fsUpdateDispensa(
  id: string,
  updates: Partial<DispensaMedicaLTS>
): Promise<void> {
  const path = `dispensas/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.matricula !== undefined) payload.matricula = clampStr(updates.matricula, 32, 'S/N');
    if (updates.nome !== undefined) payload.nome = clampStr(updates.nome, 160, 'MILITAR');
    if (updates.nomeGuerra !== undefined) {
      payload.nomeGuerra = updates.nomeGuerra.trim() ? clampStr(updates.nomeGuerra, 80) : deleteField();
    }
    if (updates.postoGraduacao !== undefined) payload.postoGraduacao = normalizePosto(updates.postoGraduacao);
    if (updates.tipo !== undefined) payload.tipo = updates.tipo;
    if (updates.diasAfastamento !== undefined) {
      payload.diasAfastamento = clampInt(updates.diasAfastamento, 1, 3650, 1);
    }
    if (updates.dataInicio !== undefined) payload.dataInicio = clampStr(updates.dataInicio, 20);
    if (updates.dataFimPrevista !== undefined) payload.dataFimPrevista = clampStr(updates.dataFimPrevista, 20);
    if (updates.cid !== undefined) payload.cid = updates.cid.trim() ? clampStr(updates.cid, 20) : deleteField();
    if (updates.descricaoCid !== undefined) {
      payload.descricaoCid = updates.descricaoCid.trim() ? clampStr(updates.descricaoCid, 250) : deleteField();
    }
    if (updates.medicoOuJunta !== undefined) {
      payload.medicoOuJunta = updates.medicoOuJunta.trim() ? clampStr(updates.medicoOuJunta, 150) : deleteField();
    }
    if (updates.situacao !== undefined) payload.situacao = updates.situacao;
    if (updates.homologada !== undefined) payload.homologada = Boolean(updates.homologada);
    if (updates.observacoes !== undefined) {
      payload.observacoes = updates.observacoes.trim() ? clampStr(updates.observacoes, 500) : deleteField();
    }
    if (updates.documentoOrigem !== undefined) {
      payload.documentoOrigem = updates.documentoOrigem.trim()
        ? clampStr(updates.documentoOrigem, 160)
        : deleteField();
    }
    if (updates.documentoUrl !== undefined) {
      payload.documentoUrl = updates.documentoUrl.trim()
        ? clampStr(updates.documentoUrl, 1000)
        : deleteField();
    }
    if (updates.storagePath !== undefined) {
      payload.storagePath = updates.storagePath.trim()
        ? clampStr(updates.storagePath, 300)
        : deleteField();
    }

    await updateDoc(doc(db, 'dispensas', id), payload);
    void touchTabLastUpdated('dispensas');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fsDeleteDispensa(id: string): Promise<void> {
  const path = `dispensas/${id}`;
  try {
    await deleteDoc(doc(db, 'dispensas', id));
    void touchTabLastUpdated('dispensas');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CRUD: Supervisores & Operações
// ============================================================================
export async function fsAddSupervisor(
  ownerId: string,
  oficial: Omit<SupervisorOficial, 'id' | 'historicoOperacoes' | 'criadoEm'>
): Promise<string> {
  const supId = makeOwnedDocId(
    ownerId,
    `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    'SUP'
  );
  try {
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    batch.set(
      doc(db, 'supervisores', supId),
      buildSupervisorPayload(ownerId, { ...oficial, criadoEm: nowIso }, true)
    );

    if (oficial.ultimaOperacaoData && oficial.ultimaOperacaoNome) {
      const opId = makeOwnedDocId(ownerId, `OP-${Date.now()}-${Math.floor(Math.random() * 1000)}`, 'OP');
      batch.set(doc(db, 'supervisor_operacoes', opId), {
        ownerId,
        supervisorId: supId,
        nomeOperacao: clampStr(oficial.ultimaOperacaoNome, 120),
        data: clampStr(oficial.ultimaOperacaoData, 20),
        criadoEm: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    void touchTabLastUpdated('supervisores');
    return supId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `supervisores/${supId}`);
  }
}

export async function fsUpdateSupervisor(
  id: string,
  updates: Partial<SupervisorOficial>
): Promise<void> {
  const path = `supervisores/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.matricula !== undefined) payload.matricula = clampStr(updates.matricula, 32, 'S/N');
    if (updates.postoGraduacao !== undefined) payload.postoGraduacao = normalizeSupervisorPosto(updates.postoGraduacao);
    if (updates.nomeGuerra !== undefined) payload.nomeGuerra = clampStr(updates.nomeGuerra, 80, 'OFICIAL').toUpperCase();
    if (updates.nomeCompleto !== undefined) payload.nomeCompleto = clampStr(updates.nomeCompleto, 160, 'OFICIAL').toUpperCase();
    if (updates.funcao !== undefined) payload.funcao = clampStr(updates.funcao, 120, 'Supervisor');
    if (updates.contato !== undefined) payload.contato = clampStr(updates.contato, 40, '');
    if (updates.ativoNaEscala !== undefined) payload.ativoNaEscala = Boolean(updates.ativoNaEscala);

    await updateDoc(doc(db, 'supervisores', id), payload);
    void touchTabLastUpdated('supervisores');
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fsDeleteSupervisor(
  id: string,
  relatedOperacoesIds: string[]
): Promise<void> {
  try {
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
      (b) => b.delete(doc(db, 'supervisores', id)),
      ...relatedOperacoesIds.map((opId) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'supervisor_operacoes', opId))
      ),
    ];
    await commitInChunks(ops);
    void touchTabLastUpdated('supervisores');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `supervisores/${id}`);
  }
}

export async function fsRegistrarOperacao(
  ownerId: string,
  supervisoresCurrent: SupervisorOficial[],
  supervisorIds: string[],
  nomeOperacao: string,
  data: string,
  observacao?: string
): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    supervisorIds.forEach((supId, idx) => {
      const sup = supervisoresCurrent.find((s) => s.id === supId);
      if (!sup) return;

      const opId = makeOwnedDocId(ownerId, `OP-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`, 'OP');
      ops.push((b) =>
        b.set(doc(db, 'supervisor_operacoes', opId), {
          ownerId,
          supervisorId: supId,
          nomeOperacao: clampStr(nomeOperacao, 120, 'Operação'),
          data: clampStr(data, 20),
          ...(observacao?.trim() ? { observacao: clampStr(observacao, 300) } : {}),
          criadoEm: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Update supervisor summary if this operation is equal/newer than current ultimaOperacaoData
      if (!sup.ultimaOperacaoData || data >= sup.ultimaOperacaoData) {
        ops.push((b) =>
          b.update(doc(db, 'supervisores', supId), {
            ultimaOperacaoNome: clampStr(nomeOperacao, 120),
            ultimaOperacaoData: clampStr(data, 20),
            updatedAt: serverTimestamp(),
          })
        );
      }
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
      void touchTabLastUpdated('supervisores');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'supervisor_operacoes');
  }
}

export async function fsRemoverOperacao(
  supervisor: SupervisorOficial,
  operacaoId: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'supervisor_operacoes', operacaoId));

    const remaining = (supervisor.historicoOperacoes || [])
      .filter((op) => op.id !== operacaoId)
      .sort((a, b) => b.data.localeCompare(a.data));

    if (remaining.length > 0) {
      batch.update(doc(db, 'supervisores', supervisor.id), {
        ultimaOperacaoNome: clampStr(remaining[0].nomeOperacao, 120),
        ultimaOperacaoData: clampStr(remaining[0].data, 20),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'supervisores', supervisor.id), {
        ultimaOperacaoNome: deleteField(),
        ultimaOperacaoData: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    void touchTabLastUpdated('supervisores');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `supervisor_operacoes/${operacaoId}`);
  }
}

export async function fsSyncSupervisores(
  ownerId: string,
  toAdd: SupervisorOficial[],
  toRemoveIds: string[],
  supervisoresCurrent: SupervisorOficial[]
): Promise<void> {
  try {
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    toAdd.forEach((s) => {
      const supId = makeOwnedDocId(ownerId, s.id, 'SUP');
      ops.push((b) => b.set(doc(db, 'supervisores', supId), buildSupervisorPayload(ownerId, s, true)));
    });

    toRemoveIds.forEach((supId) => {
      ops.push((b) => b.delete(doc(db, 'supervisores', supId)));
      const sup = supervisoresCurrent.find((s) => s.id === supId);
      (sup?.historicoOperacoes || []).forEach((op) => {
        ops.push((b) => b.delete(doc(db, 'supervisor_operacoes', op.id)));
      });
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
      void touchTabLastUpdated('supervisores');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'supervisores');
  }
}

// ============================================================================
// Extras Registros (Persistência em Nuvem dos Serviços Extras)
// ============================================================================
function serializeSoldierService(ownerId: string, s: SoldierService, isCreate: boolean) {
  const historyEntries = (s.history || [])
    .slice(0, 120)
    .map((h) => clampStr(`${h.day}/${h.month}/${h.year || new Date().getFullYear()}|${h.original}|${h.isFuture ? '1' : '0'}`, 120));

  const futureEntries = (s.futureExtras || [])
    .slice(0, 40)
    .map((f) => clampStr(`${f.date.toISOString()}|${f.original}|${f.note || ''}`, 160));

  const payload: Record<string, unknown> = {
    name: clampStr(s.name, 160, 'MILITAR'),
    historyEntries,
    futureEntries,
    updatedAt: serverTimestamp(),
  };

  if (s.lastService instanceof Date && !Number.isNaN(s.lastService.getTime())) {
    payload.lastServiceIso = s.lastService.toISOString().slice(0, 32);
  }

  if (isCreate) {
    payload.ownerId = ownerId;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

function normalizeExtrasSoldierKey(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function subscribeExtrasRegistros(
  onData: (items: SoldierService[]) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  const path = 'extras_registros';
  const q = query(collection(db, path), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const byName = new Map<string, SoldierService>();
      snapshot.docs.forEach((d) => {
        const raw = d.data();
        const historyEntries: string[] = Array.isArray(raw.historyEntries) ? raw.historyEntries : [];
        const futureEntries: string[] = Array.isArray(raw.futureEntries) ? raw.futureEntries : [];

        const history = historyEntries
          .map((entry) => {
            const [dmy, original, isFutureFlag] = entry.split('|');
            const [day, month, year] = (dmy || '').split('/').map(Number);
            if (!day || !month) return null;
            return {
              day,
              month,
              year: year || new Date().getFullYear(),
              original: original || dmy,
              isFuture: isFutureFlag === '1',
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const futureExtras = futureEntries
          .map((entry) => {
            const [iso, original, note] = entry.split('|');
            const dt = new Date(iso);
            if (Number.isNaN(dt.getTime())) return null;
            return {
              date: dt,
              original: original || dt.toLocaleDateString('pt-BR'),
              note: note || undefined,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const allServices = history
          .map((h) => new Date(h.year || new Date().getFullYear(), h.month - 1, h.day))
          .filter((dt) => !Number.isNaN(dt.getTime()));

        const lastService = raw.lastServiceIso ? new Date(raw.lastServiceIso) : null;
        const parsedItem: SoldierService = {
          name: raw.name || '',
          lastService: lastService && !Number.isNaN(lastService.getTime()) ? lastService : null,
          history,
          allServices,
          futureExtras,
        };

        const key = normalizeExtrasSoldierKey(parsedItem.name);
        if (!key) return;
        const existing = byName.get(key);
        if (!existing) {
          byName.set(key, parsedItem);
        } else {
          const allD = [...existing.allServices];
          parsedItem.allServices.forEach((dt) => {
            if (!allD.some((x) => x.getTime() === dt.getTime())) allD.push(dt);
          });
          allD.sort((a, b) => a.getTime() - b.getTime());

          const mergedHistory = [...existing.history];
          parsedItem.history.forEach((h) => {
            if (!mergedHistory.some((mh) => mh.original === h.original && mh.month === h.month && mh.day === h.day)) {
              mergedHistory.push(h);
            }
          });

          const mergedFuture = [...(existing.futureExtras || [])];
          (parsedItem.futureExtras || []).forEach((f) => {
            if (!mergedFuture.some((mf) => mf.original === f.original)) {
              mergedFuture.push(f);
            }
          });

          byName.set(key, {
            ...existing,
            allServices: allD,
            lastService:
              parsedItem.lastService && (!existing.lastService || parsedItem.lastService > existing.lastService)
                ? parsedItem.lastService
                : existing.lastService,
            history: mergedHistory,
            futureExtras: mergedFuture,
          });
        }
      });
      onData(Array.from(byName.values()));
      onMeta?.(extractMaxUpdatedAt(snapshot.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function fsSyncExtrasRegistros(
  ownerId: string,
  soldiers: SoldierService[]
): Promise<void> {
  if (!soldiers || soldiers.length === 0) return;
  try {
    const existingSnap = await getDocs(query(collection(db, 'extras_registros'), limit(2000)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const existingByName = new Map<string, string>();
    existingSnap.docs.forEach((d) => {
      const nm = normalizeExtrasSoldierKey(String(d.data().name || ''));
      if (nm && !existingByName.has(nm)) {
        existingByName.set(nm, d.id);
      }
    });

    const seenIds = new Set<string>();
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    soldiers.forEach((s) => {
      const cleanKey = normalizeExtrasSoldierKey(s.name);
      const matchedId = existingByName.get(cleanKey);
      const docId = matchedId || sanitizeDocId(`EXT-${s.name}`, 'EXT');
      if (seenIds.has(docId)) return;
      seenIds.add(docId);

      if (existingIds.has(docId)) {
        const updatePayload = serializeSoldierService(ownerId, s, false);
        if (!('lastServiceIso' in updatePayload)) {
          updatePayload.lastServiceIso = deleteField();
        }
        ops.push((b) => b.update(doc(db, 'extras_registros', docId), updatePayload));
      } else {
        ops.push((b) => b.set(doc(db, 'extras_registros', docId), serializeSoldierService(ownerId, s, true)));
      }
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
      void touchTabLastUpdated('extras');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'extras_registros');
  }
}

export async function fsReplaceExtrasRegistros(
  ownerId: string,
  soldiers: SoldierService[]
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'extras_registros'), limit(2000)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const existingByName = new Map<string, string>();
    existingSnap.docs.forEach((d) => {
      const nm = normalizeExtrasSoldierKey(String(d.data().name || ''));
      if (nm && !existingByName.has(nm)) {
        existingByName.set(nm, d.id);
      }
    });

    const newIdSet = new Set<string>();
    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    soldiers.forEach((s) => {
      const cleanKey = normalizeExtrasSoldierKey(s.name);
      const matchedId = existingByName.get(cleanKey);
      const docId = matchedId || sanitizeDocId(`EXT-${s.name}`, 'EXT');
      if (newIdSet.has(docId)) return;
      newIdSet.add(docId);

      if (existingIds.has(docId)) {
        const updatePayload = serializeSoldierService(ownerId, s, false);
        if (!('lastServiceIso' in updatePayload)) {
          updatePayload.lastServiceIso = deleteField();
        }
        ops.push((b) => b.update(doc(db, 'extras_registros', docId), updatePayload));
      } else {
        ops.push((b) => b.set(doc(db, 'extras_registros', docId), serializeSoldierService(ownerId, s, true)));
      }
    });

    existingIds.forEach((oldId) => {
      if (!newIdSet.has(oldId)) {
        ops.push((b) => b.delete(doc(db, 'extras_registros', oldId)));
      }
    });

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
    void touchTabLastUpdated('extras');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'extras_registros');
  }
}

// ============================================================================
// Quadro de Vagas Previstas por Classificação (QOEM, QOE e Praças QPC)
// ============================================================================
export const DEFAULT_QUADRO_VAGAS: QuadroVagasClassificacao = {
  'Cel QOEM': 0,
  'Cel QOE': 0,
  'Ten-Cel QOEM': 1,
  'Ten-Cel QOE': 0,
  'Maj QOEM': 1,
  'Maj QOE': 0,
  'Cap QOEM': 3,
  'Cap QOE': 1,
  '1º Ten QOEM': 4,
  '1º Ten QOE': 0,
  '2º Ten QOEM': 6,
  '2º Ten QOE': 2,
  Subten: 3,
  '1º Sgt': 12,
  '2º Sgt': 28,
  '3º Sgt': 70,
  Cb: 83,
  Sd: 186,
};

const PREVIOUS_DEFAULT_QUADRO_VAGAS: QuadroVagasClassificacao = {
  'Cel QOEM': 0,
  'Cel QOE': 0,
  'Ten-Cel QOEM': 1,
  'Ten-Cel QOE': 0,
  'Maj QOEM': 2,
  'Maj QOE': 0,
  'Cap QOEM': 4,
  'Cap QOE': 2,
  '1º Ten QOEM': 5,
  '1º Ten QOE': 3,
  '2º Ten QOEM': 5,
  '2º Ten QOE': 3,
  Subten: 6,
  '1º Sgt': 14,
  '2º Sgt': 25,
  '3º Sgt': 50,
  Cb: 90,
  Sd: 190,
};

function quadroDocToMap(raw: Record<string, unknown>): QuadroVagasClassificacao {
  const mapped: QuadroVagasClassificacao = {
    'Cel QOEM': clampInt(raw.vagasCel as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Cel QOEM']),
    'Cel QOE': clampInt(raw.vagasCelQoe as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Cel QOE']),
    'Ten-Cel QOEM': clampInt(
      raw.vagasTenCel as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['Ten-Cel QOEM']
    ),
    'Ten-Cel QOE': clampInt(
      raw.vagasTenCelQoe as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['Ten-Cel QOE']
    ),
    'Maj QOEM': clampInt(raw.vagasMaj as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Maj QOEM']),
    'Maj QOE': clampInt(raw.vagasMajQoe as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Maj QOE']),
    'Cap QOEM': clampInt(raw.vagasCap as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Cap QOEM']),
    'Cap QOE': clampInt(raw.vagasCapQoe as number, 0, 2000, DEFAULT_QUADRO_VAGAS['Cap QOE']),
    '1º Ten QOEM': clampInt(
      raw.vagas1Ten as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['1º Ten QOEM']
    ),
    '1º Ten QOE': clampInt(
      raw.vagas1TenQoe as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['1º Ten QOE']
    ),
    '2º Ten QOEM': clampInt(
      raw.vagas2Ten as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['2º Ten QOEM']
    ),
    '2º Ten QOE': clampInt(
      raw.vagas2TenQoe as number,
      0,
      2000,
      DEFAULT_QUADRO_VAGAS['2º Ten QOE']
    ),
    Subten: clampInt(raw.vagasSubten as number, 0, 2000, DEFAULT_QUADRO_VAGAS.Subten),
    '1º Sgt': clampInt(raw.vagas1Sgt as number, 0, 2000, DEFAULT_QUADRO_VAGAS['1º Sgt']),
    '2º Sgt': clampInt(raw.vagas2Sgt as number, 0, 2000, DEFAULT_QUADRO_VAGAS['2º Sgt']),
    '3º Sgt': clampInt(raw.vagas3Sgt as number, 0, 2000, DEFAULT_QUADRO_VAGAS['3º Sgt']),
    Cb: clampInt(raw.vagasCb as number, 0, 2000, DEFAULT_QUADRO_VAGAS.Cb),
    Sd: clampInt(raw.vagasSd as number, 0, 2000, DEFAULT_QUADRO_VAGAS.Sd),
  };

  const matchesPreviousDefault = VALID_CLASSIFICACOES.every(
    (key) => mapped[key] === PREVIOUS_DEFAULT_QUADRO_VAGAS[key]
  );
  if (matchesPreviousDefault) {
    return { ...DEFAULT_QUADRO_VAGAS };
  }

  return mapped;
}

const SHARED_QUADRO_DOC_ID = 'SHARED-QUADRO-VAGAS';

export function subscribeQuadroVagas(
  onData: (vagas: QuadroVagasClassificacao) => void,
  onMeta?: (latestUpdatedAt: Date | null) => void
): Unsubscribe {
  const path = 'classificacao_quadros';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData({ ...DEFAULT_QUADRO_VAGAS });
        onMeta?.(null);
        return;
      }
      const canonical = snap.docs.find((d) => d.id === SHARED_QUADRO_DOC_ID);
      const targetDoc =
        canonical ||
        [...snap.docs].sort((a, b) => {
          const aTime = a.data()?.updatedAt?.toMillis?.() ?? 0;
          const bTime = b.data()?.updatedAt?.toMillis?.() ?? 0;
          return bTime - aTime;
        })[0];
      onData(quadroDocToMap(targetDoc.data() as Record<string, unknown>));
      onMeta?.(extractMaxUpdatedAt(snap.docs));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function fsSaveQuadroVagas(
  ownerId: string,
  vagas: QuadroVagasClassificacao
): Promise<void> {
  const path = `classificacao_quadros/${SHARED_QUADRO_DOC_ID}`;
  const ref = doc(db, 'classificacao_quadros', SHARED_QUADRO_DOC_ID);
  try {
    const existingSnap = await getDoc(ref);
    const fields = {
      vagasCel: clampInt(vagas['Cel QOEM'], 0, 2000, 0),
      vagasCelQoe: clampInt(vagas['Cel QOE'], 0, 2000, 0),
      vagasTenCel: clampInt(vagas['Ten-Cel QOEM'], 0, 2000, 0),
      vagasTenCelQoe: clampInt(vagas['Ten-Cel QOE'], 0, 2000, 0),
      vagasMaj: clampInt(vagas['Maj QOEM'], 0, 2000, 0),
      vagasMajQoe: clampInt(vagas['Maj QOE'], 0, 2000, 0),
      vagasCap: clampInt(vagas['Cap QOEM'], 0, 2000, 0),
      vagasCapQoe: clampInt(vagas['Cap QOE'], 0, 2000, 0),
      vagas1Ten: clampInt(vagas['1º Ten QOEM'], 0, 2000, 0),
      vagas1TenQoe: clampInt(vagas['1º Ten QOE'], 0, 2000, 0),
      vagas2Ten: clampInt(vagas['2º Ten QOEM'], 0, 2000, 0),
      vagas2TenQoe: clampInt(vagas['2º Ten QOE'], 0, 2000, 0),
      vagasSubten: clampInt(vagas.Subten, 0, 2000, 0),
      vagas1Sgt: clampInt(vagas['1º Sgt'], 0, 2000, 0),
      vagas2Sgt: clampInt(vagas['2º Sgt'], 0, 2000, 0),
      vagas3Sgt: clampInt(vagas['3º Sgt'], 0, 2000, 0),
      vagasCb: clampInt(vagas.Cb, 0, 2000, 0),
      vagasSd: clampInt(vagas.Sd, 0, 2000, 0),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    void touchTabLastUpdated('classificacoes');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
