import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Search,
  Users,
  Shield,
  ChevronDown,
  ChevronUp,
  UserPlus,
  CircleDashed,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
  ArrowRightLeft,
  X,
  Check,
  AlertTriangle,
  Briefcase,
  FileDown,
} from 'lucide-react';
import {
  ClassificacaoKey,
  EfetivoMilitar,
  PostoGraduacao,
  QuadroOficial,
  QuadroVagasClassificacao,
} from '../types';
import {
  DEFAULT_QUADRO_VAGAS,
  OFICIAL_FUNCOES_POR_CLASSIFICACAO,
  getClassificacaoAutomatica,
  isOficialPostoGraduacao,
  normalizeClassificacaoKey,
} from '../services/firestoreSyncService';
import { generateRelatorioClassificacoesPdf } from '../services/pdfReportService';

interface GestaoClassificacoesProps {
  efetivo: EfetivoMilitar[];
  quadroVagas: QuadroVagasClassificacao;
  onSaveQuadroVagas: (vagas: QuadroVagasClassificacao) => Promise<void> | void;
  onReclassificarMilitar: (
    militarId: string,
    targetKey: ClassificacaoKey | null,
    targetFuncao?: string | null
  ) => Promise<void> | void;
  onUpdateQuadroOficial: (militarId: string, quadro: QuadroOficial) => Promise<void> | void;
  onOpenAddMilitar?: () => void;
}

interface ClassificacaoDefinition {
  key: ClassificacaoKey;
  displayTag: string;
  postoBase: PostoGraduacao;
  quadro?: QuadroOficial;
  nomeCompleto: string;
  categoria: 'Oficiais QOEM' | 'Oficiais QOE' | 'Praças';
  subgrupo: string;
  ordem: number;
}

const CLASSIFICACAO_CATALOG: ClassificacaoDefinition[] = [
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

const DISPLAY_TAG_MAP = new Map<ClassificacaoKey, string>(
  CLASSIFICACAO_CATALOG.map((c) => [c.key, c.displayTag])
);

type FilterTab = 'todos' | 'qoem' | 'qoe' | 'pracas' | 'reclassificados' | 'restantes';

interface OfficerFunctionSlot {
  index: number;
  funcaoNome: string;
  militar: EfetivoMilitar | null;
}

interface DropTarget {
  key: ClassificacaoKey;
  funcao?: string;
}

const getSituacaoBadgeClass = (situacao: string) => {
  const s = (situacao || '').toLowerCase();
  if (
    s.includes('lts') ||
    s.includes('dispensa') ||
    s.includes('licença') ||
    s.includes('licenca')
  ) {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  if (s.includes('férias') || s.includes('ferias')) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (s.includes('disposição') || s.includes('disposicao') || s === 'folga' || s === 'pronto') {
    return 'bg-slate-100 text-slate-700 border-slate-200';
  }
  return 'bg-blue-50 text-[#0F2447] border-blue-200';
};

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
  if (alvo.includes('comandante do 4') && (texto.includes('comandante de batalhao') || texto === 'comandante')) {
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
  if (alvo.includes('motomecanizacao') && (texto.includes('motomec') || texto.includes('transporte'))) return true;
  if (alvo.includes('material belico') && (texto.includes('belico') || texto.includes('armeiro'))) return true;
  return false;
}

function allocateMilitaresIntoSlots(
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

  // 1. Atribuição explícita salva em classificacaoFuncao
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

  // 2. Correspondência automática com a função/situação declarada no cadastro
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

  // 3. Alocação sequencial nos postos/funções ainda em aberto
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

export const GestaoClassificacoes: React.FC<GestaoClassificacoesProps> = ({
  efetivo,
  quadroVagas,
  onSaveQuadroVagas,
  onReclassificarMilitar,
  onUpdateQuadroOficial,
  onOpenAddMilitar,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('todos');
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});

  // Estado de Drag & Drop (Desktop HTML5 + Touch Mobile Long-Press)
  const [draggingMilitarId, setDraggingMilitarId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<DropTarget | null>(null);
  const [touchPos, setTouchPos] = useState<{ x: number; y: number } | null>(null);

  const touchTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const touchDragIdRef = useRef<string | null>(null);
  const dragOverTargetRef = useRef<DropTarget | null>(null);

  // Modal de edição das vagas previstas do quadro
  const [isQuadroModalOpen, setIsQuadroModalOpen] = useState(false);
  const [draftQuadro, setDraftQuadro] = useState<QuadroVagasClassificacao>(quadroVagas);
  const [savingQuadro, setSavingQuadro] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const getAutoKey = (militar: EfetivoMilitar): ClassificacaoKey =>
    getClassificacaoAutomatica(militar.postoGraduacao, militar.quadroOficial);

  const getEffectiveKey = (militar: EfetivoMilitar): ClassificacaoKey => {
    const normalized = normalizeClassificacaoKey(
      militar.classificacaoPosto,
      militar.quadroOficial
    );
    return normalized || getAutoKey(militar);
  };

  const draggingMilitar = useMemo(
    () => efetivo.find((m) => m.id === draggingMilitarId) || null,
    [efetivo, draggingMilitarId]
  );

  // Agrupamento nos 18 tópicos (Oficiais QOEM, Oficiais QOE e Praças QPC) + vagas nomeadas dos oficiais
  const classificacoes = useMemo(() => {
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
      const effectiveKey = getEffectiveKey(militar);
      if (grouped[effectiveKey]) {
        grouped[effectiveKey].push(militar);
      } else {
        grouped['Sd'].push(militar);
      }
    });

    return CLASSIFICACAO_CATALOG.map((item) => {
      const militares = [...grouped[item.key]].sort((a, b) => {
        const aReclass = getEffectiveKey(a) !== getAutoKey(a);
        const bReclass = getEffectiveKey(b) !== getAutoKey(b);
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
        (m) => getEffectiveKey(m) !== getAutoKey(m)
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
  }, [efetivo, quadroVagas]);

  // Exibe apenas postos/graduações com vagas previstas > 0 (ou que possuam algum militar alocado)
  const activeClassificacoes = useMemo(
    () => classificacoes.filter((c) => c.previstas > 0 || c.militares.length > 0),
    [classificacoes]
  );

  const slotMapByMilitarId = useMemo(() => {
    const map = new Map<string, string>();
    classificacoes.forEach((c) => {
      c.assignedSlotByMilitarId.forEach((fn, mId) => {
        map.set(mId, fn);
      });
    });
    return map;
  }, [classificacoes]);

  const canDropOnTarget = (
    militar: EfetivoMilitar | null,
    targetKey: ClassificacaoKey,
    targetFuncao?: string
  ): boolean => {
    if (!militar) return false;
    const effectiveKey = getEffectiveKey(militar);
    if (effectiveKey !== targetKey) return true;
    if (targetFuncao) {
      const currentSlot = militar.classificacaoFuncao || slotMapByMilitarId.get(militar.id);
      return currentSlot !== targetFuncao;
    }
    return false;
  };

  const resolveDefaultSlotFuncao = (
    targetKey: ClassificacaoKey,
    explicitFuncao?: string
  ): string | undefined => {
    if (explicitFuncao) return explicitFuncao;
    const topic = classificacoes.find((c) => c.key === targetKey);
    if (!topic || topic.namedSlots.length === 0) return undefined;
    const openSlot = topic.namedSlots.find((s) => s.militar === null);
    return openSlot?.funcaoNome;
  };

  const commitReclassificacao = (
    militar: EfetivoMilitar,
    targetKey: ClassificacaoKey,
    explicitFuncao?: string
  ) => {
    const autoKey = getAutoKey(militar);
    const effectiveKey = getEffectiveKey(militar);
    const currentSlot = militar.classificacaoFuncao || slotMapByMilitarId.get(militar.id);
    const resolvedFuncao = resolveDefaultSlotFuncao(targetKey, explicitFuncao);

    if (effectiveKey === targetKey && resolvedFuncao === currentSlot) {
      return;
    }

    const isBackToAutoWithoutExplicitSlot =
      targetKey === autoKey && !explicitFuncao;

    if (isBackToAutoWithoutExplicitSlot) {
      onReclassificarMilitar(militar.id, null, null);
      return;
    }

    onReclassificarMilitar(
      militar.id,
      targetKey === autoKey ? autoKey : targetKey,
      resolvedFuncao ?? null
    );
  };

  // Limpeza de listeners globais para touch drag (celular/tablet)
  useEffect(() => {
    const handleTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;

      if (touchTimerRef.current && touchOriginRef.current && !touchDragIdRef.current) {
        const dx = Math.abs(touch.clientX - touchOriginRef.current.x);
        const dy = Math.abs(touch.clientY - touchOriginRef.current.y);
        if (dx > 10 || dy > 10) {
          window.clearTimeout(touchTimerRef.current);
          touchTimerRef.current = null;
          touchOriginRef.current = null;
        }
        return;
      }

      if (!touchDragIdRef.current) return;
      e.preventDefault();
      setTouchPos({ x: touch.clientX, y: touch.clientY });

      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const dropContainer = el?.closest('[data-classificacao-key]') as HTMLElement | null;
      const foundKey = (dropContainer?.dataset.classificacaoKey as ClassificacaoKey) || null;
      const foundFuncao = dropContainer?.dataset.classificacaoFuncao || undefined;
      const activeMilitar = efetivo.find((m) => m.id === touchDragIdRef.current) || null;

      const validTarget =
        foundKey && canDropOnTarget(activeMilitar, foundKey, foundFuncao)
          ? { key: foundKey, funcao: foundFuncao }
          : null;

      if (
        dragOverTargetRef.current?.key !== validTarget?.key ||
        dragOverTargetRef.current?.funcao !== validTarget?.funcao
      ) {
        dragOverTargetRef.current = validTarget;
        setDragOverTarget(validTarget);
      }
    };

    const handleTouchEnd = () => {
      if (touchTimerRef.current) {
        window.clearTimeout(touchTimerRef.current);
        touchTimerRef.current = null;
      }
      touchOriginRef.current = null;

      if (touchDragIdRef.current) {
        const activeMilitar = efetivo.find((m) => m.id === touchDragIdRef.current) || null;
        const target = dragOverTargetRef.current;
        if (activeMilitar && target && canDropOnTarget(activeMilitar, target.key, target.funcao)) {
          commitReclassificacao(activeMilitar, target.key, target.funcao);
        }
      }

      touchDragIdRef.current = null;
      dragOverTargetRef.current = null;
      setDraggingMilitarId(null);
      setDragOverTarget(null);
      setTouchPos(null);
    };

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd);
    window.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [efetivo, slotMapByMilitarId]);

  const startTouchLongPress = (e: React.TouchEvent, militar: EfetivoMilitar) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const startX = touch.clientX;
    const startY = touch.clientY;
    touchOriginRef.current = { x: startX, y: startY };

    if (touchTimerRef.current) window.clearTimeout(touchTimerRef.current);
    touchTimerRef.current = window.setTimeout(() => {
      touchTimerRef.current = null;
      touchDragIdRef.current = militar.id;
      setDraggingMilitarId(militar.id);
      setTouchPos({ x: startX, y: startY });
    }, 220);
  };

  const metrics = useMemo(() => {
    const totalPrevistas = classificacoes.reduce((acc, c) => acc + c.previstas, 0);
    const totalOficiaisPrevistas = classificacoes
      .filter((c) => c.categoria !== 'Praças')
      .reduce((acc, c) => acc + c.previstas, 0);
    const totalPracasPrevistas = classificacoes
      .filter((c) => c.categoria === 'Praças')
      .reduce((acc, c) => acc + c.previstas, 0);
    const totalPreenchidas = efetivo.length;
    const totalRestantes = classificacoes.reduce((acc, c) => acc + c.restantes, 0);
    const reclassificadosCount = efetivo.filter(
      (m) => getEffectiveKey(m) !== getAutoKey(m)
    ).length;
    const comRestantesCount = classificacoes.filter((c) => c.restantes > 0).length;

    return {
      totalPrevistas,
      totalOficiaisPrevistas,
      totalPracasPrevistas,
      totalPreenchidas,
      totalRestantes,
      reclassificadosCount,
      comRestantesCount,
    };
  }, [classificacoes, efetivo]);

  const filteredClassificacoes = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return activeClassificacoes
      .filter((item) => {
        if (activeFilter === 'qoem' && item.categoria !== 'Oficiais QOEM') return false;
        if (activeFilter === 'qoe' && item.categoria !== 'Oficiais QOE') return false;
        if (activeFilter === 'pracas' && item.categoria !== 'Praças') return false;
        if (activeFilter === 'reclassificados' && item.reclassificadosNaVaga === 0) return false;
        if (activeFilter === 'restantes' && item.restantes === 0) return false;
        return true;
      })
      .map((item) => {
        const baseMilitares =
          activeFilter === 'reclassificados'
            ? item.militares.filter((m) => getEffectiveKey(m) !== getAutoKey(m))
            : item.militares;

        const baseNamedSlots =
          activeFilter === 'reclassificados'
            ? item.namedSlots.filter(
                (s) => s.militar && getEffectiveKey(s.militar) !== getAutoKey(s.militar)
              )
            : item.namedSlots;

        const baseUnslotted =
          activeFilter === 'reclassificados'
            ? item.unslottedMilitares.filter((m) => getEffectiveKey(m) !== getAutoKey(m))
            : item.unslottedMilitares;

        if (!query) {
          return {
            ...item,
            militares: baseMilitares,
            namedSlots: baseNamedSlots,
            unslottedMilitares: baseUnslotted,
          };
        }

        const topicMatches =
          item.key.toLowerCase().includes(query) ||
          item.displayTag.toLowerCase().includes(query) ||
          item.nomeCompleto.toLowerCase().includes(query) ||
          item.categoria.toLowerCase().includes(query) ||
          item.subgrupo.toLowerCase().includes(query);

        if (topicMatches) {
          return {
            ...item,
            militares: baseMilitares,
            namedSlots: baseNamedSlots,
            unslottedMilitares: baseUnslotted,
          };
        }

        const militarMatches = (m: EfetivoMilitar) =>
          m.nomeGuerra.toLowerCase().includes(query) ||
          m.nomeCompleto.toLowerCase().includes(query) ||
          m.matricula.toLowerCase().includes(query) ||
          m.funcao.toLowerCase().includes(query) ||
          m.situacao.toLowerCase().includes(query) ||
          (m.quadroOficial || '').toLowerCase().includes(query) ||
          m.postoGraduacao.toLowerCase().includes(query);

        const matchedNamedSlots = baseNamedSlots.filter(
          (slot) =>
            slot.funcaoNome.toLowerCase().includes(query) ||
            (slot.militar ? militarMatches(slot.militar) : false)
        );
        const matchedUnslotted = baseUnslotted.filter(militarMatches);
        const matchedMilitares = baseMilitares.filter(militarMatches);

        return {
          ...item,
          militares: matchedMilitares,
          namedSlots: matchedNamedSlots,
          unslottedMilitares: matchedUnslotted,
        };
      })
      .filter((item) => {
        if (!query) return true;
        const topicMatches =
          item.key.toLowerCase().includes(query) ||
          item.displayTag.toLowerCase().includes(query) ||
          item.nomeCompleto.toLowerCase().includes(query) ||
          item.categoria.toLowerCase().includes(query) ||
          item.subgrupo.toLowerCase().includes(query);
        return (
          topicMatches ||
          item.namedSlots.length > 0 ||
          item.unslottedMilitares.length > 0 ||
          item.militares.length > 0
        );
      });
  }, [activeClassificacoes, activeFilter, searchTerm]);

  const toggleCollapse = (key: ClassificacaoKey) => {
    setCollapsedTopics((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleOpenQuadroModal = () => {
    setDraftQuadro({ ...quadroVagas });
    setIsQuadroModalOpen(true);
  };

  const handleSaveQuadroSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQuadro(true);
    try {
      await onSaveQuadroVagas(draftQuadro);
      setIsQuadroModalOpen(false);
    } finally {
      setSavingQuadro(false);
    }
  };

  const handleDragStart = (e: React.DragEvent, militar: EfetivoMilitar) => {
    setDraggingMilitarId(militar.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', militar.id);
  };

  const handleDragEnd = () => {
    setDraggingMilitarId(null);
    setDragOverTarget(null);
  };

  const handleDropOnTarget = (
    e: React.DragEvent,
    targetKey: ClassificacaoKey,
    targetFuncao?: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const militarId = draggingMilitarId || e.dataTransfer.getData('text/plain');
    const militar = efetivo.find((m) => m.id === militarId) || null;
    setDraggingMilitarId(null);
    setDragOverTarget(null);

    if (!militar || !canDropOnTarget(militar, targetKey, targetFuncao)) return;
    commitReclassificacao(militar, targetKey, targetFuncao);
  };

  const draftTotalVagas = useMemo(
    () => CLASSIFICACAO_CATALOG.reduce((acc, c) => acc + (Number(draftQuadro[c.key]) || 0), 0),
    [draftQuadro]
  );

  const filterButtons: { id: FilterTab; label: string; count: number }[] = [
    { id: 'todos', label: 'Todos os Quadros', count: activeClassificacoes.length },
    {
      id: 'qoem',
      label: 'Oficiais QOEM',
      count: activeClassificacoes.filter((c) => c.categoria === 'Oficiais QOEM').length,
    },
    {
      id: 'qoe',
      label: 'Oficiais QOE',
      count: activeClassificacoes.filter((c) => c.categoria === 'Oficiais QOE').length,
    },
    {
      id: 'pracas',
      label: 'Praças (QPC)',
      count: activeClassificacoes.filter((c) => c.categoria === 'Praças').length,
    },
    { id: 'reclassificados', label: 'Em Outra Vaga', count: metrics.reclassificadosCount },
    { id: 'restantes', label: 'Com Vagas Restantes', count: metrics.comRestantesCount },
  ];

  const modalGroups: {
    title: string;
    badgeClass: string;
    items: ClassificacaoDefinition[];
  }[] = [
    {
      title: 'Oficiais QOEM (Estado-Maior)',
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      items: CLASSIFICACAO_CATALOG.filter((c) => c.categoria === 'Oficiais QOEM'),
    },
    {
      title: 'Oficiais QOE (Especialistas)',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
      items: CLASSIFICACAO_CATALOG.filter((c) => c.categoria === 'Oficiais QOE'),
    },
    {
      title: 'Praças (QPC)',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
      items: CLASSIFICACAO_CATALOG.filter((c) => c.categoria === 'Praças'),
    },
  ];

  const renderMilitarRow = (
    militar: EfetivoMilitar,
    topic: (typeof classificacoes)[number],
    vagaLabel: string,
    slotFuncao?: string
  ) => {
    const autoKey = getAutoKey(militar);
    const effectiveKey = getEffectiveKey(militar);
    const isReclassificado = effectiveKey !== autoKey;
    const isOficial = isOficialPostoGraduacao(militar.postoGraduacao);
    const autoTag = DISPLAY_TAG_MAP.get(autoKey) || autoKey;
    const currentSelectValue = slotFuncao ? `${effectiveKey}::${slotFuncao}` : effectiveKey;

    return (
      <div
        key={militar.id}
        draggable
        onDragStart={(e) => handleDragStart(e, militar)}
        onDragEnd={handleDragEnd}
        onTouchStart={(e) => startTouchLongPress(e, militar)}
        className={`px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors select-none cursor-grab active:cursor-grabbing ${
          draggingMilitarId === militar.id
            ? 'opacity-50 bg-blue-50'
            : isReclassificado
            ? 'bg-amber-50/95 hover:bg-amber-100/75 border-l-4 border-l-amber-500'
            : 'hover:bg-slate-50/70'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <span
            title="Clique no nome e arraste para qualquer outra vaga ou classificação"
            className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
          >
            <GripVertical size={15} />
          </span>

          <span
            className={`inline-flex items-center justify-center px-2 py-1 rounded-md font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
              isReclassificado
                ? 'bg-amber-200/80 text-amber-950 border border-amber-300'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {vagaLabel}
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {slotFuncao && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#0F2447]/8 text-[#0F2447] border border-[#0F2447]/20">
                  <Briefcase size={11} className="shrink-0" />
                  <span>{slotFuncao}</span>
                </span>
              )}

              <span
                title="Arraste pelo nome para mover para outra patente, função ou graduação"
                className={`text-xs font-extrabold ${
                  isReclassificado ? 'text-amber-950' : 'text-[#0F2447]'
                }`}
              >
                {militar.postoGraduacao} {militar.nomeGuerra}
              </span>

              {/* Indicação explícita QOEM / QOE ao lado dos oficiais */}
              {isOficial && (
                <div
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="inline-flex items-center rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs"
                  title="Quadro do oficial: QOEM ou QOE"
                >
                  {(['QOEM', 'QOE'] as QuadroOficial[]).map((quadro) => {
                    const selected = (militar.quadroOficial || 'QOEM') === quadro;
                    return (
                      <button
                        key={quadro}
                        type="button"
                        draggable={false}
                        onClick={() => onUpdateQuadroOficial(militar.id, quadro)}
                        className={`px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                          selected
                            ? quadro === 'QOEM'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-teal-600 text-white'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {quadro}
                      </button>
                    );
                  })}
                </div>
              )}

              {isOficial && !militar.quadroOficial && (
                <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                  Padrão QOEM (clique p/ ajustar)
                </span>
              )}

              {isReclassificado && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-200/90 text-amber-950 border border-amber-400">
                  <ArrowRightLeft size={11} />
                  <span>
                    Origem: {autoTag} → Vaga de {topic.displayTag}
                  </span>
                </span>
              )}

              <span className="text-[11px] font-mono text-slate-500 bg-white/80 border border-slate-200/80 px-1.5 py-0.5 rounded">
                Mat. {militar.matricula}
              </span>
            </div>

            <p className="text-[11px] text-slate-600 truncate mt-0.5">
              {militar.nomeCompleto}
              {militar.funcao ? ` • ${militar.funcao}` : ''}
            </p>
          </div>
        </div>

        {/* Controles manuais de movimentação + status */}
        <div
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0 pl-6 lg:pl-0"
        >
          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${getSituacaoBadgeClass(
              militar.situacao
            )}`}
          >
            {militar.situacao || 'Pronto'}
          </span>

          {/* Seletor direto para mover para qualquer classificação ou função de oficial */}
          <select
            value={currentSelectValue}
            onChange={(e) => {
              const rawVal = e.target.value;
              const [chosenKey, chosenFuncao] = rawVal.split('::') as [
                ClassificacaoKey,
                string | undefined,
              ];
              commitReclassificacao(militar, chosenKey, chosenFuncao);
            }}
            title="Mover militar para outra classificação ou função"
            className={`h-7 max-w-[240px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer focus:outline-hidden ${
              isReclassificado
                ? 'bg-amber-100 text-amber-950 border-amber-300'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {classificacoes
              .filter((dest) => dest.previstas > 0 || dest.key === effectiveKey)
              .map((dest) => {
                const funcoesDest = OFICIAL_FUNCOES_POR_CLASSIFICACAO[dest.key];
                if (funcoesDest && funcoesDest.length > 0 && dest.previstas > 0) {
                  return (
                    <optgroup key={dest.key} label={dest.displayTag}>
                      {funcoesDest.slice(0, dest.previstas).map((fn) => (
                        <option key={`${dest.key}::${fn}`} value={`${dest.key}::${fn}`}>
                          {dest.key === autoKey && !militar.classificacaoPosto && slotFuncao === fn
                            ? `Atual: ${dest.displayTag} — ${fn}`
                            : `${dest.displayTag} — ${fn}`}
                        </option>
                      ))}
                    </optgroup>
                  );
                }
                return (
                  <option key={dest.key} value={dest.key}>
                    {dest.key === autoKey
                      ? `Origem: ${dest.displayTag} (Auto)`
                      : `Mover p/ ${dest.displayTag}`}
                  </option>
                );
              })}
          </select>

          {isReclassificado && (
            <button
              type="button"
              draggable={false}
              onClick={() => onReclassificarMilitar(militar.id, null, null)}
              title={`Retornar para classificação automática (${autoTag})`}
              className="h-7 px-2 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <RotateCcw size={11} />
              <span>Restaurar {autoTag}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Módulo */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <Award size={19} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Classificações, Funções dos Oficiais e Quadro de Vagas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todo militar cadastrado no Efetivo entra automaticamente em seu quadro (QOEM, QOE ou
              QPC). Clique no nome e arraste (ou segure no celular) para qualquer outra patente,
              graduação ou função de oficial — militares em vaga diferente da sua origem ficam em
              âmbar e contabilizam normalmente.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isGeneratingPdf}
            onClick={async () => {
              setIsGeneratingPdf(true);
              try {
                await generateRelatorioClassificacoesPdf(efetivo, quadroVagas);
              } finally {
                setIsGeneratingPdf(false);
              }
            }}
            className="h-9 px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-[#0F2447] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileDown size={14} />
            <span>{isGeneratingPdf ? 'Gerando PDF...' : 'Gerar Relatório (PDF)'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenQuadroModal}
            className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F2447] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal size={14} />
            <span>Configurar Vagas do Quadro</span>
          </button>

          {onOpenAddMilitar && (
            <button
              type="button"
              onClick={onOpenAddMilitar}
              className="h-9 px-3.5 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Cadastrar Militar</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs Resumidos de Vagas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Vagas Previstas (Quadro)</span>
            <Shield size={15} className="text-[#0F2447]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalPrevistas}
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              {metrics.totalOficiaisPrevistas} Oficiais • {metrics.totalPracasPrevistas} Praças
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Vagas Preenchidas</span>
            <Users size={15} className="text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#0F2447] tabular-nums">
              {metrics.totalPreenchidas}
            </span>
            <span className="text-[11px] text-slate-400">
              de {metrics.totalPrevistas} previstas
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Vagas Restantes</span>
            <CircleDashed size={15} className="text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-emerald-700 tabular-nums">
              {metrics.totalRestantes}
            </span>
            <span className="text-[11px] text-slate-400">em aberto no quadro</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-xs bg-amber-50/30">
          <div className="flex items-center justify-between text-xs text-amber-800 font-medium">
            <span>Em Outra Classificação</span>
            <ArrowRightLeft size={15} className="text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-amber-700 tabular-nums">
              {metrics.reclassificadosCount}
            </span>
            <span className="text-[11px] text-amber-700/80">alerta visual ativo</span>
          </div>
        </div>
      </div>

      {/* Barra de Busca, Filtros e Legenda */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por posto/quadro (TC QOEM, CAP QOE, 3º SGT QPC), função (Coordenador da P1, 1º Pelotão...), nome ou matrícula..."
            className="w-full h-10 pl-9 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => {
              const active = activeFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setActiveFilter(btn.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F2447] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {btn.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 border border-amber-500 inline-block" />
              Ocupando vaga fora de sua graduação/quadro
            </span>
          </div>
        </div>
      </div>

      {/* Aviso contextual fixo durante arraste */}
      {draggingMilitar && (
        <div className="sticky top-20 z-30 bg-[#0F2447] text-white px-4 py-3 rounded-2xl shadow-lg flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <GripVertical size={15} className="text-amber-300 shrink-0" />
            <span>
              Arrastando{' '}
              <strong>
                {draggingMilitar.postoGraduacao}
                {isOficialPostoGraduacao(draggingMilitar.postoGraduacao)
                  ? ` ${draggingMilitar.quadroOficial || 'QOEM'}`
                  : ''}{' '}
                {draggingMilitar.nomeGuerra}
              </strong>
              . Solte sobre qualquer função de oficial ou quadro de praças abaixo para preencher a
              vaga.
            </span>
          </div>
        </div>
      )}

      {/* Ghost flutuante durante arraste por toque (celular) */}
      {draggingMilitar && touchPos && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-2 rounded-xl bg-[#0F2447] text-white text-xs font-bold shadow-2xl border border-amber-300 flex items-center gap-2"
          style={{
            left: Math.min(window.innerWidth - 180, Math.max(12, touchPos.x - 80)),
            top: Math.max(12, touchPos.y - 44),
          }}
        >
          <GripVertical size={14} className="text-amber-300" />
          <span>
            {draggingMilitar.postoGraduacao} {draggingMilitar.nomeGuerra}
          </span>
        </div>
      )}

      {/* Lista dos Tópicos de Classificação com Vagas (QOEM, QOE e Praças QPC) */}
      {filteredClassificacoes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-8 text-center">
          <p className="text-xs font-semibold text-slate-700">
            Nenhuma classificação ou militar encontrado para o filtro aplicado.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setActiveFilter('todos');
            }}
            className="mt-3 px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0F2447] cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredClassificacoes.map((topic) => {
            const hasNamedSlots = topic.namedSlots.length > 0;
            const isEmpty = topic.militares.length === 0 && !hasNamedSlots;
            const isCollapsed = Boolean(collapsedTopics[topic.key]);
            const dropAllowedOnTopic = draggingMilitar
              ? canDropOnTarget(draggingMilitar, topic.key)
              : false;
            const isTopicDragTarget =
              dragOverTarget?.key === topic.key &&
              !dragOverTarget?.funcao &&
              dropAllowedOnTopic;
            const fillPercent =
              topic.previstas > 0
                ? Math.min(100, Math.round((topic.preenchidas / topic.previstas) * 100))
                : topic.preenchidas > 0
                ? 100
                : 0;

            const topicBadgeColor =
              topic.categoria === 'Oficiais QOEM'
                ? 'bg-indigo-50 text-indigo-800 border-indigo-200/80'
                : topic.categoria === 'Oficiais QOE'
                ? 'bg-teal-50 text-teal-800 border-teal-200/80'
                : 'bg-slate-100 text-slate-700 border-slate-200';

            const topicTagBg =
              topic.militares.length === 0 && !hasNamedSlots
                ? 'bg-slate-100 text-slate-500 border border-slate-200'
                : topic.categoria === 'Oficiais QOEM'
                ? 'bg-indigo-900 text-white'
                : topic.categoria === 'Oficiais QOE'
                ? 'bg-teal-800 text-white'
                : 'bg-[#0F2447] text-white';

            return (
              <div
                key={topic.key}
                data-classificacao-key={topic.key}
                onDragOver={(e) => {
                  if (dropAllowedOnTopic) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverTarget?.key !== topic.key || dragOverTarget?.funcao) {
                      setDragOverTarget({ key: topic.key });
                    }
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    if (dragOverTarget?.key === topic.key) setDragOverTarget(null);
                  }
                }}
                onDrop={(e) => handleDropOnTarget(e, topic.key)}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden transition-all ${
                  isTopicDragTarget
                    ? 'border-blue-600 ring-2 ring-blue-500/40 bg-blue-50/30'
                    : dropAllowedOnTopic
                    ? 'border-amber-400 border-dashed ring-1 ring-amber-300/70'
                    : 'border-slate-200/80'
                }`}
              >
                {/* Cabeçalho do Tópico de Classificação */}
                <div className="px-4 py-3.5 bg-slate-50/60 border-b border-slate-100 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex items-center justify-center min-w-[104px] h-8 px-2.5 rounded-lg text-xs font-bold tracking-tight shrink-0 ${topicTagBg}`}
                      >
                        {topic.displayTag}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {topic.nomeCompleto}
                          </h3>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${topicBadgeColor}`}
                          >
                            {topic.categoria}
                          </span>
                          {topic.reclassificadosNaVaga > 0 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
                              {topic.reclassificadosNaVaga} de outra graduação/quadro
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">{topic.subgrupo}</p>
                      </div>
                    </div>

                    {/* Contadores explícitos de Vagas Preenchidas vs Restantes */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border bg-blue-50 text-[#0F2447] border-blue-200">
                        Preenchidas: {topic.preenchidas}/{topic.previstas}
                      </span>

                      {topic.excedente > 0 ? (
                        <span className="px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border bg-rose-50 text-rose-700 border-rose-200">
                          Excedente: +{topic.excedente}
                        </span>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border ${
                            topic.restantes > 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          Restantes: {topic.restantes}
                        </span>
                      )}

                      {(topic.militares.length > 0 || hasNamedSlots) && (
                        <button
                          type="button"
                          onClick={() => toggleCollapse(topic.key)}
                          aria-label={isCollapsed ? 'Expandir vagas' : 'Recolher vagas'}
                          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Barra de preenchimento do quadro */}
                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          topic.excedente > 0
                            ? 'bg-rose-500'
                            : fillPercent >= 100
                            ? 'bg-emerald-600'
                            : topic.categoria === 'Oficiais QOE'
                            ? 'bg-teal-600'
                            : topic.categoria === 'Oficiais QOEM'
                            ? 'bg-indigo-700'
                            : 'bg-[#0F2447]'
                        }`}
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                      {fillPercent}% ocupado
                    </span>
                  </div>

                  {isTopicDragTarget && (
                    <div className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold text-center">
                      Solte aqui para preencher uma vaga em {topic.displayTag} ({topic.nomeCompleto})
                    </div>
                  )}
                </div>

                {/* Corpo da Classificação */}
                {isEmpty ? (
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <CircleDashed size={14} className="text-slate-400 shrink-0" />
                      <span>
                        {dropAllowedOnTopic
                          ? `Solte aqui para preencher uma vaga em ${topic.displayTag}.`
                          : `Quadro previsto com ${topic.previstas} ${
                              topic.previstas === 1 ? 'vaga' : 'vagas'
                            } — nenhuma preenchida até o momento (${topic.restantes} ${
                              topic.restantes === 1 ? 'restante' : 'restantes'
                            }).`}
                      </span>
                    </div>
                    <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400 shrink-0">
                      0/{topic.previstas} ocupadas
                    </span>
                  </div>
                ) : (
                  !isCollapsed && (
                    <div className="divide-y divide-slate-100">
                      {/* Vagas nomeadas dos Oficiais (18 funções distribuídas) */}
                      {topic.namedSlots.map((slot) => {
                        const vagaNum = String(slot.index + 1).padStart(2, '0');
                        const slotDropAllowed = draggingMilitar
                          ? canDropOnTarget(draggingMilitar, topic.key, slot.funcaoNome)
                          : false;
                        const isSlotDragTarget =
                          dragOverTarget?.key === topic.key &&
                          dragOverTarget?.funcao === slot.funcaoNome &&
                          slotDropAllowed;

                        return (
                          <div
                            key={`${topic.key}-${slot.funcaoNome}`}
                            data-classificacao-key={topic.key}
                            data-classificacao-funcao={slot.funcaoNome}
                            onDragOver={(e) => {
                              if (slotDropAllowed) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = 'move';
                                if (
                                  dragOverTarget?.key !== topic.key ||
                                  dragOverTarget?.funcao !== slot.funcaoNome
                                ) {
                                  setDragOverTarget({
                                    key: topic.key,
                                    funcao: slot.funcaoNome,
                                  });
                                }
                              }
                            }}
                            onDragLeave={(e) => {
                              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                if (
                                  dragOverTarget?.key === topic.key &&
                                  dragOverTarget?.funcao === slot.funcaoNome
                                ) {
                                  setDragOverTarget(null);
                                }
                              }
                            }}
                            onDrop={(e) => handleDropOnTarget(e, topic.key, slot.funcaoNome)}
                            className={`transition-colors ${
                              isSlotDragTarget
                                ? 'bg-blue-50 ring-2 ring-inset ring-blue-500/50'
                                : ''
                            }`}
                          >
                            {slot.militar ? (
                              renderMilitarRow(
                                slot.militar,
                                topic,
                                `Vaga ${vagaNum}`,
                                slot.funcaoNome
                              )
                            ) : (
                              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50/30">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200 tabular-nums shrink-0">
                                    Vaga {vagaNum}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                                    <Briefcase size={13} className="text-slate-400 shrink-0" />
                                    <span>{slot.funcaoNome}</span>
                                  </span>
                                </div>
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                                    isSlotDragTarget
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : slotDropAllowed
                                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  {isSlotDragTarget
                                    ? 'Solte para ocupar esta função'
                                    : slotDropAllowed
                                    ? 'Soltar aqui (Em aberto)'
                                    : 'Vaga em aberto (1)'}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Demais militares (Praças QPC ou oficiais excedentes) */}
                      {topic.unslottedMilitares.map((militar, idx) =>
                        renderMilitarRow(
                          militar,
                          topic,
                          hasNamedSlots
                            ? `Exced. ${String(idx + 1).padStart(2, '0')}`
                            : `Vaga ${String(idx + 1).padStart(2, '0')}`
                        )
                      )}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Configurar Vagas Previstas do Quadro (18 tópicos: QOEM, QOE e Praças QPC) */}
      {isQuadroModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0F2447] text-white flex items-center justify-center">
                  <SlidersHorizontal size={15} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Configurar Vagas Previstas por Quadro
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Defina as vagas de Oficiais QOEM, Oficiais QOE e Praças (QPC) do 4º BPM.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuadroModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveQuadroSubmit} className="space-y-4">
              <div className="max-h-[56vh] overflow-y-auto pr-1 space-y-4">
                {modalGroups.map((group) => (
                  <div key={group.title} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${group.badgeClass}`}
                      >
                        {group.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        Subtotal:{' '}
                        {group.items.reduce(
                          (acc, item) => acc + (Number(draftQuadro[item.key]) || 0),
                          0
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {group.items.map((item) => {
                        const ocupadas =
                          classificacoes.find((c) => c.key === item.key)?.preenchidas ?? 0;
                        const val = draftQuadro[item.key] ?? 0;
                        return (
                          <div
                            key={item.key}
                            className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-[#0F2447] truncate">
                                {item.displayTag}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                Ocup: {ocupadas}
                              </span>
                            </div>
                            <input
                              type="number"
                              min={0}
                              max={2000}
                              value={val}
                              onChange={(e) => {
                                const num = Math.max(
                                  0,
                                  Math.min(2000, parseInt(e.target.value, 10) || 0)
                                );
                                setDraftQuadro((prev) => ({
                                  ...prev,
                                  [item.key]: num,
                                }));
                              }}
                              className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-100 text-xs">
                <span className="font-semibold text-slate-700">Total de Vagas Previstas:</span>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-[#0F2447] tabular-nums">
                    {draftTotalVagas}
                  </span>
                  {draftTotalVagas !== 400 && (
                    <span className="text-[10px] text-amber-700 inline-flex items-center gap-1">
                      <AlertTriangle size={11} />
                      Padrão: 400
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDraftQuadro({ ...DEFAULT_QUADRO_VAGAS })}
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Restaurar Padrão Oficial (18 Of. / 382 Pr.)
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsQuadroModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuadro}
                    className="px-4 py-2 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check size={14} />
                    <span>{savingQuadro ? 'Salvando...' : 'Salvar Quadro'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
