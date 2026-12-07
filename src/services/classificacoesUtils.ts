import {
  ClassificacaoKey,
  EfetivoMilitar,
  PostoGraduacao,
  QuadroOficial,
  QuadroVagasClassificacao,
} from '../types';
import {
  OFICIAL_FUNCOES_POR_CLASSIFICACAO,
  getClassificacaoAutomatica,
  normalizeClassificacaoKey,
} from './firestoreSyncService';

export interface ClassificacaoDefinition {
  key: ClassificacaoKey;
  displayTag: string;
  postoBase: PostoGraduacao;
  quadro?: QuadroOficial;
  nomeCompleto: string;
  categoria: 'Oficiais QOEM' | 'Oficiais QOE' | 'Praças';
  subgrupo: string;
  ordem: number;
}

export interface OfficerFunctionSlot {
  index: number;
  funcaoNome: string;
  militar: EfetivoMilitar | null;
}

export interface ClassificacaoComputedTopic extends ClassificacaoDefinition {
  militares: EfetivoMilitar[];
  namedSlots: OfficerFunctionSlot[];
  unslottedMilitares: EfetivoMilitar[];
  assignedSlotByMilitarId: Map<string, string>;
  previstas: number;
  preenchidas: number;
  restantes: number;
  excedente: number;
  reclassificadosNaVaga: number;
}

export const CLASSIFICACAO_CATALOG: ClassificacaoDefinition[] = [
  {
    key: 'Cel QOEM',
    displayTag: 'CEL QOEM',
    postoBase: 'Cel',
    quadro: 'QOEM',
    nomeCompleto: 'Coronel PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Superior • Estado-Maior (QOEM)',
    ordem: 1,
  },
  {
    key: 'Cel QOE',
    displayTag: 'CEL QOE',
    postoBase: 'Cel',
    quadro: 'QOE',
    nomeCompleto: 'Coronel PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Superior • Especialistas (QOE)',
    ordem: 2,
  },
  {
    key: 'Ten-Cel QOEM',
    displayTag: 'TC QOEM',
    postoBase: 'Ten-Cel',
    quadro: 'QOEM',
    nomeCompleto: 'Tenente-Coronel PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Superior • Estado-Maior (QOEM)',
    ordem: 3,
  },
  {
    key: 'Ten-Cel QOE',
    displayTag: 'TC QOE',
    postoBase: 'Ten-Cel',
    quadro: 'QOE',
    nomeCompleto: 'Tenente-Coronel PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Superior • Especialistas (QOE)',
    ordem: 4,
  },
  {
    key: 'Maj QOEM',
    displayTag: 'MAJ QOEM',
    postoBase: 'Maj',
    quadro: 'QOEM',
    nomeCompleto: 'Major PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Superior • Estado-Maior (QOEM)',
    ordem: 5,
  },
  {
    key: 'Maj QOE',
    displayTag: 'MAJ QOE',
    postoBase: 'Maj',
    quadro: 'QOE',
    nomeCompleto: 'Major PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Superior • Especialistas (QOE)',
    ordem: 6,
  },
  {
    key: 'Cap QOEM',
    displayTag: 'CAP QOEM',
    postoBase: 'Cap',
    quadro: 'QOEM',
    nomeCompleto: 'Capitão PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Intermediário • Estado-Maior (QOEM)',
    ordem: 7,
  },
  {
    key: 'Cap QOE',
    displayTag: 'CAP QOE',
    postoBase: 'Cap',
    quadro: 'QOE',
    nomeCompleto: 'Capitão PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Intermediário • Especialistas (QOE)',
    ordem: 8,
  },
  {
    key: '1º Ten QOEM',
    displayTag: '1º TEN QOEM',
    postoBase: '1º Ten',
    quadro: 'QOEM',
    nomeCompleto: '1º Tenente PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Subalterno • Estado-Maior (QOEM)',
    ordem: 9,
  },
  {
    key: '1º Ten QOE',
    displayTag: '1º TEN QOE',
    postoBase: '1º Ten',
    quadro: 'QOE',
    nomeCompleto: '1º Tenente PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Subalterno • Especialistas (QOE)',
    ordem: 10,
  },
  {
    key: '2º Ten QOEM',
    displayTag: '2º TEN QOEM',
    postoBase: '2º Ten',
    quadro: 'QOEM',
    nomeCompleto: '2º Tenente PM — QOEM',
    categoria: 'Oficiais QOEM',
    subgrupo: 'Oficial Subalterno • Estado-Maior (QOEM)',
    ordem: 11,
  },
  {
    key: '2º Ten QOE',
    displayTag: '2º TEN QOE',
    postoBase: '2º Ten',
    quadro: 'QOE',
    nomeCompleto: '2º Tenente PM — QOE',
    categoria: 'Oficiais QOE',
    subgrupo: 'Oficial Subalterno • Especialistas (QOE)',
    ordem: 12,
  },
  {
    key: 'Subten',
    displayTag: 'ST QPC',
    postoBase: 'Subten',
    nomeCompleto: 'Subtenente PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça Especial / Graduado (QPC)',
    ordem: 13,
  },
  {
    key: '1º Sgt',
    displayTag: '1º SGT QPC',
    postoBase: '1º Sgt',
    nomeCompleto: '1º Sargento PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça Graduado (QPC)',
    ordem: 14,
  },
  {
    key: '2º Sgt',
    displayTag: '2º SGT QPC',
    postoBase: '2º Sgt',
    nomeCompleto: '2º Sargento PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça Graduado (QPC)',
    ordem: 15,
  },
  {
    key: '3º Sgt',
    displayTag: '3º SGT QPC',
    postoBase: '3º Sgt',
    nomeCompleto: '3º Sargento PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça Graduado (QPC)',
    ordem: 16,
  },
  {
    key: 'Cb',
    displayTag: 'CB QPC',
    postoBase: 'Cb',
    nomeCompleto: 'Cabo PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça (QPC)',
    ordem: 17,
  },
  {
    key: 'Sd',
    displayTag: 'SD QPC',
    postoBase: 'Sd',
    nomeCompleto: 'Soldado PM — QPC',
    categoria: 'Praças',
    subgrupo: 'Praça (QPC)',
    ordem: 18,
  },
];

export const DISPLAY_TAG_MAP = new Map<ClassificacaoKey, string>(
  CLASSIFICACAO_CATALOG.map((c) => [c.key, c.displayTag])
);

export function getMilitarAutoKey(militar: EfetivoMilitar): ClassificacaoKey {
  return getClassificacaoAutomatica(militar.postoGraduacao, militar.quadroOficial);
}

export function getMilitarEffectiveKey(militar: EfetivoMilitar): ClassificacaoKey {
  const normalized = normalizeClassificacaoKey(militar.classificacaoPosto, militar.quadroOficial);
  return normalized || getMilitarAutoKey(militar);
}

function normalizeText(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesFuncaoHint(militar: EfetivoMilitar, funcaoSlot: string): boolean {
  const texto = normalizeText(`${militar.funcao || ''} ${militar.situacao || ''}`);
  const alvo = normalizeText(funcaoSlot);
  if (!texto) return false;
  if (texto.includes(alvo)) return true;
  if (
    alvo.includes('comandante do 4') &&
    (texto.includes('comandante de batalhao') || texto === 'comandante')
  ) {
    return true;
  }
  if (alvo.includes('subcomandante do 4') && texto.includes('subcomandante')) {
    return true;
  }
  if (alvo.includes('p1') && /\bp1\b/.test(texto)) return true;
  if (alvo.includes('p2') && /\bp2\b/.test(texto)) return true;
  if (alvo.includes('p3') && /\bp3\b/.test(texto)) return true;
  if (alvo.includes('p4') && /\bp4\b/.test(texto)) return true;
  if (alvo.includes('secretaria') && texto.includes('secretaria')) return true;
  if (
    alvo.includes('motomecanizacao') &&
    (texto.includes('motomec') || texto.includes('transporte'))
  ) {
    return true;
  }
  if (alvo.includes('material belico') && (texto.includes('belico') || texto.includes('armeiro'))) {
    return true;
  }
  return false;
}

export function allocateMilitaresIntoSlots(
  key: ClassificacaoKey,
  previstas: number,
  militares: EfetivoMilitar[]
): {
  namedSlots: OfficerFunctionSlot[];
  unslottedMilitares: EfetivoMilitar[];
  assignedSlotByMilitarId: Map<string, string>;
} {
  const definedNames = (OFICIAL_FUNCOES_POR_CLASSIFICACAO[key] || []).slice(
    0,
    Math.max(0, previstas)
  );
  const assignedSlotByMilitarId = new Map<string, string>();

  if (definedNames.length === 0) {
    return {
      namedSlots: [],
      unslottedMilitares: militares,
      assignedSlotByMilitarId,
    };
  }

  const slotOwners: (EfetivoMilitar | null)[] = new Array(definedNames.length).fill(null);
  const remaining: EfetivoMilitar[] = [];

  const afterExplicit: EfetivoMilitar[] = [];
  militares.forEach((m) => {
    if (m.classificacaoFuncao) {
      const idx = definedNames.findIndex(
        (fn, i) => slotOwners[i] === null && fn === m.classificacaoFuncao
      );
      if (idx !== -1) {
        slotOwners[idx] = m;
        assignedSlotByMilitarId.set(m.id, definedNames[idx]);
        return;
      }
    }
    afterExplicit.push(m);
  });

  afterExplicit.forEach((m) => {
    const idx = definedNames.findIndex(
      (fn, i) => slotOwners[i] === null && matchesFuncaoHint(m, fn)
    );
    if (idx !== -1) {
      slotOwners[idx] = m;
      assignedSlotByMilitarId.set(m.id, definedNames[idx]);
    } else {
      remaining.push(m);
    }
  });

  const unslottedMilitares: EfetivoMilitar[] = [];
  remaining.forEach((m) => {
    const openIdx = slotOwners.findIndex((o) => o === null);
    if (openIdx !== -1) {
      slotOwners[openIdx] = m;
      assignedSlotByMilitarId.set(m.id, definedNames[openIdx]);
    } else {
      unslottedMilitares.push(m);
    }
  });

  const namedSlots: OfficerFunctionSlot[] = definedNames.map((funcaoNome, index) => ({
    index,
    funcaoNome,
    militar: slotOwners[index],
  }));

  return { namedSlots, unslottedMilitares, assignedSlotByMilitarId };
}

export function getMilitaresSemClassificacaoVaga(
  efetivo: EfetivoMilitar[]
): EfetivoMilitar[] {
  return efetivo
    .filter((m) => Boolean(m.semClassificacaoVaga))
    .sort((a, b) =>
      (a.nomeGuerra || a.nomeCompleto).localeCompare(
        b.nomeGuerra || b.nomeCompleto,
        'pt-BR'
      )
    );
}

export function buildClassificacoesTopics(
  efetivo: EfetivoMilitar[],
  quadroVagas: QuadroVagasClassificacao
): ClassificacaoComputedTopic[] {
  const grouped: Record<ClassificacaoKey, EfetivoMilitar[]> = {
    'Cel QOEM': [],
    'Cel QOE': [],
    'Ten-Cel QOEM': [],
    'Ten-Cel QOE': [],
    'Maj QOEM': [],
    'Maj QOE': [],
    'Cap QOEM': [],
    'Cap QOE': [],
    '1º Ten QOEM': [],
    '1º Ten QOE': [],
    '2º Ten QOEM': [],
    '2º Ten QOE': [],
    Subten: [],
    '1º Sgt': [],
    '2º Sgt': [],
    '3º Sgt': [],
    Cb: [],
    Sd: [],
  };

  efetivo.forEach((militar) => {
    if (militar.semClassificacaoVaga) return;
    const effectiveKey = getMilitarEffectiveKey(militar);
    if (grouped[effectiveKey]) {
      grouped[effectiveKey].push(militar);
    } else {
      grouped.Sd.push(militar);
    }
  });

  return CLASSIFICACAO_CATALOG.map((item) => {
    const militares = [...grouped[item.key]].sort((a, b) => {
      const aReclass = getMilitarEffectiveKey(a) !== getMilitarAutoKey(a);
      const bReclass = getMilitarEffectiveKey(b) !== getMilitarAutoKey(b);
      if (aReclass !== bReclass) return aReclass ? 1 : -1;
      return (a.nomeGuerra || a.nomeCompleto).localeCompare(
        b.nomeGuerra || b.nomeCompleto,
        'pt-BR'
      );
    });

    const previstas = quadroVagas[item.key] ?? 0;
    const preenchidas = militares.length;
    const restantes = Math.max(0, previstas - preenchidas);
    const excedente = Math.max(0, preenchidas - previstas);
    const reclassificadosNaVaga = militares.filter(
      (m) => getMilitarEffectiveKey(m) !== getMilitarAutoKey(m)
    ).length;

    const { namedSlots, unslottedMilitares, assignedSlotByMilitarId } =
      allocateMilitaresIntoSlots(item.key, previstas, militares);

    return {
      ...item,
      militares,
      namedSlots,
      unslottedMilitares,
      assignedSlotByMilitarId,
      previstas,
      preenchidas,
      restantes,
      excedente,
      reclassificadosNaVaga,
    };
  });
}
