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
  ChevronRight,
  User,
  Phone,
  Clock,
  UserMinus,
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
import { LastUpdatedBadge } from './LastUpdatedBadge';

interface GestaoClassificacoesProps {
  efetivo: EfetivoMilitar[];
  quadroVagas: QuadroVagasClassificacao;
  lastUpdatedAt?: Date | null;
  onSaveQuadroVagas: (vagas: QuadroVagasClassificacao) => Promise<void> | void;
  onReclassificarMilitar: (
    militarId: string,
    targetKey: ClassificacaoKey | null,
    targetFuncao?: string | null
  ) => Promise<void> | void;
  onUpdateQuadroOficial: (militarId: string, quadro: QuadroOficial) => Promise<void> | void;
  onSetSemClassificacaoVaga: (
    militarId: string,
    semVaga: boolean,
    motivo?: string
  ) => Promise<void> | void;
  onUpdateSemClassificacaoMotivo: (
    militarId: string,
    motivo: string
  ) => Promise<void> | void;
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

type FilterTab =
  | 'todos'
  | 'qoem'
  | 'qoe'
  | 'pracas'
  | 'reclassificados'
  | 'restantes'
  | 'sem_vaga';

const MOTIVOS_EXCEPCIONAIS_PRESETS: string[] = [
  'LTS',
  'Afastamento por decisão judicial',
  'Recém movimentado (aguardando publicação)',
  'Licença / Afastamento temporário',
];

interface OfficerFunctionSlot {
  index: number;
  funcaoNome: string;
  militar: EfetivoMilitar | null;
}

interface DropTarget {
  key?: ClassificacaoKey;
  funcao?: string;
  semVaga?: boolean;
}

interface ExceptionalMilitarRowProps {
  militar: EfetivoMilitar;
  autoTag: string;
  isDragging: boolean;
  onDragStart: (e: React.DragEvent, m: EfetivoMilitar) => void;
  onDragEnd: () => void;
  onTouchStart: (e: React.TouchEvent, m: EfetivoMilitar) => void;
  onOpenDetails: (m: EfetivoMilitar) => void;
  onSaveMotivo: (militarId: string, motivo: string) => Promise<void> | void;
  onRestoreToVaga: (militarId: string) => Promise<void> | void;
}

const ExceptionalMilitarRow: React.FC<ExceptionalMilitarRowProps> = ({
  militar,
  autoTag,
  isDragging,
  onDragStart,
  onDragEnd,
  onTouchStart,
  onOpenDetails,
  onSaveMotivo,
  onRestoreToVaga,
}) => {
  const savedMotivo = militar.semClassificacaoMotivo || '';
  const [draftMotivo, setDraftMotivo] = useState(savedMotivo);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraftMotivo(savedMotivo);
  }, [savedMotivo]);

  const isDirty = draftMotivo.trim() !== savedMotivo.trim();

  const commitMotivo = async () => {
    if (!isDirty) return;
    setIsSaving(true);
    try {
      await onSaveMotivo(militar.id, draftMotivo.trim());
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className={`rounded-xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 transition-all ${
        isDragging
          ? 'opacity-45 bg-blue-50 border-blue-300'
          : 'bg-amber-50/55 border-amber-200/90 border-l-4 border-l-amber-500'
      }`}
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_1px_minmax(0,1.25fr)] items-center gap-2 sm:gap-3">
        {/* Coluna Esquerda — Militar (clicável e arrastável para voltar a uma vaga) */}
        <div
          role="button"
          tabIndex={0}
          draggable
          onDragStart={(e) => onDragStart(e, militar)}
          onDragEnd={onDragEnd}
          onTouchStart={(e) => onTouchStart(e, militar)}
          onClick={() => onOpenDetails(militar)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDetails(militar);
            }
          }}
          title="Clique para detalhes ou arraste para classificar em uma vaga"
          className="flex items-center justify-between gap-2 min-w-0 cursor-pointer select-none group"
        >
          <div className="flex items-start gap-2 min-w-0">
            <GripVertical
              size={14}
              className="mt-0.5 text-amber-700/60 group-hover:text-amber-900 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-[13px] font-bold text-[#0F2447] leading-snug truncate">
                {militar.postoGraduacao} {militar.nomeGuerra}
              </p>
              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                <span className="inline-block px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums bg-white text-slate-600 border border-amber-200/80">
                  Mat. {militar.matricula}
                </span>
                <span className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white text-[#0F2447] border border-slate-200">
                  {autoTag}
                </span>
                {militar.situacao && (
                  <span className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-100/80 text-amber-950 border border-amber-300/70">
                    {militar.situacao}
                  </span>
                )}
              </div>
            </div>
          </div>

          <ChevronRight
            size={15}
            className="text-slate-400 group-hover:text-[#0F2447] shrink-0"
          />
        </div>

        {/* Linha divisória vertical discreta (desktop) */}
        <div className="hidden md:block w-px self-stretch bg-amber-200/90 my-0.5" />

        {/* Coluna Direita — Motivo editável ao lado */}
        <div
          className="flex items-center gap-1.5 min-w-0"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <input
            type="text"
            value={draftMotivo}
            maxLength={200}
            onChange={(e) => setDraftMotivo(e.target.value)}
            onBlur={commitMotivo}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitMotivo();
              }
            }}
            placeholder="Motivo (ex: LTS, Decisão Judicial, Recém movimentado...)"
            className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-amber-300/90 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
          />
          {isDirty && (
            <button
              type="button"
              disabled={isSaving}
              onClick={commitMotivo}
              title="Salvar motivo"
              className="h-8 px-2.5 rounded-lg bg-[#0F2447] hover:bg-[#173363] text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Check size={12} />
              <span className="hidden sm:inline">{isSaving ? '...' : 'Salvar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onRestoreToVaga(militar.id)}
            title="Retornar militar para o quadro de vagas"
            className="h-8 px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-[#0F2447] text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span className="hidden sm:inline">Vaga</span>
          </button>
        </div>
      </div>
    </div>
  );
};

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

const OfficerCapIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M3 10.5L12 6l9 4.5-2.2 4.2a2 2 0 0 1-1.78 1.1H6.98a2 2 0 0 1-1.78-1.1L3 10.5Z" />
    <path d="M6.2 15.8v1.4c0 .8 2.6 1.8 5.8 1.8s5.8-1 5.8-1.8v-1.4" />
    <circle cx="12" cy="11.2" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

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
  lastUpdatedAt,
  onSaveQuadroVagas,
  onReclassificarMilitar,
  onUpdateQuadroOficial,
  onSetSemClassificacaoVaga,
  onUpdateSemClassificacaoMotivo,
  onOpenAddMilitar,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('todos');
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});
  const [isSemVagaCollapsed, setIsSemVagaCollapsed] = useState(false);

  // Estado de Drag & Drop (Desktop HTML5 + Touch Mobile Long-Press)
  const [draggingMilitarId, setDraggingMilitarId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<DropTarget | null>(null);
  const [touchPos, setTouchPos] = useState<{ x: number; y: number } | null>(null);

  const touchTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const touchDragIdRef = useRef<string | null>(null);
  const dragOverTargetRef = useRef<DropTarget | null>(null);
  const didTouchDragRef = useRef(false);

  // Modais de detalhes da classificação / preenchimento de vaga / edição de quadro / situações excepcionais
  const [selectedMilitarId, setSelectedMilitarId] = useState<string | null>(null);
  const [detailMotivoDraft, setDetailMotivoDraft] = useState('');
  const [openSlotTarget, setOpenSlotTarget] = useState<{
    topicKey: ClassificacaoKey;
    displayTag: string;
    funcaoNome: string;
    vagaLabel: string;
  } | null>(null);
  const [openSlotSearch, setOpenSlotSearch] = useState('');
  const [isAddSemVagaModalOpen, setIsAddSemVagaModalOpen] = useState(false);
  const [addSemVagaSearch, setAddSemVagaSearch] = useState('');
  const [addSemVagaMotivo, setAddSemVagaMotivo] = useState('');
  const [addSemVagaSelectedId, setAddSemVagaSelectedId] = useState<string | null>(null);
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

  const inferDefaultMotivo = (militar: EfetivoMilitar): string => {
    const sit = (militar.situacao || '').toLowerCase();
    if (sit.includes('lts')) return 'LTS';
    if (sit.includes('dispensa')) return 'Dispensa médica / afastamento';
    return 'Aguardando classificação / situação excepcional';
  };

  const draggingMilitar = useMemo(
    () => efetivo.find((m) => m.id === draggingMilitarId) || null,
    [efetivo, draggingMilitarId]
  );

  // Separação entre militares que ocupam vaga no quadro e os em situações excepcionais (sem vaga)
  const militaresComVaga = useMemo(
    () => efetivo.filter((m) => !m.semClassificacaoVaga),
    [efetivo]
  );

  const militaresSemVaga = useMemo(
    () =>
      efetivo
        .filter((m) => Boolean(m.semClassificacaoVaga))
        .sort((a, b) =>
          (a.nomeGuerra || a.nomeCompleto).localeCompare(
            b.nomeGuerra || b.nomeCompleto,
            'pt-BR'
          )
        ),
    [efetivo]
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

    militaresComVaga.forEach((militar) => {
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
  }, [militaresComVaga, quadroVagas]);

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
    if (militar.semClassificacaoVaga) return true;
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

    if (
      !militar.semClassificacaoVaga &&
      effectiveKey === targetKey &&
      resolvedFuncao === currentSlot
    ) {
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
      const activeMilitar = efetivo.find((m) => m.id === touchDragIdRef.current) || null;
      const semVagaContainer = el?.closest('[data-sem-vaga-drop="true"]') as HTMLElement | null;

      let validTarget: DropTarget | null = null;
      if (semVagaContainer && activeMilitar && !activeMilitar.semClassificacaoVaga) {
        validTarget = { semVaga: true };
      } else {
        const dropContainer = el?.closest('[data-classificacao-key]') as HTMLElement | null;
        const foundKey = (dropContainer?.dataset.classificacaoKey as ClassificacaoKey) || null;
        const foundFuncao = dropContainer?.dataset.classificacaoFuncao || undefined;
        if (foundKey && canDropOnTarget(activeMilitar, foundKey, foundFuncao)) {
          validTarget = { key: foundKey, funcao: foundFuncao };
        }
      }

      if (
        dragOverTargetRef.current?.key !== validTarget?.key ||
        dragOverTargetRef.current?.funcao !== validTarget?.funcao ||
        Boolean(dragOverTargetRef.current?.semVaga) !== Boolean(validTarget?.semVaga)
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
        if (activeMilitar && target) {
          if (target.semVaga && !activeMilitar.semClassificacaoVaga) {
            onSetSemClassificacaoVaga(
              activeMilitar.id,
              true,
              activeMilitar.semClassificacaoMotivo || inferDefaultMotivo(activeMilitar)
            );
          } else if (target.key && canDropOnTarget(activeMilitar, target.key, target.funcao)) {
            commitReclassificacao(activeMilitar, target.key, target.funcao);
          }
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
    didTouchDragRef.current = false;
    const touch = e.touches[0];
    const startX = touch.clientX;
    const startY = touch.clientY;
    touchOriginRef.current = { x: startX, y: startY };

    if (touchTimerRef.current) window.clearTimeout(touchTimerRef.current);
    touchTimerRef.current = window.setTimeout(() => {
      touchTimerRef.current = null;
      didTouchDragRef.current = true;
      touchDragIdRef.current = militar.id;
      setDraggingMilitarId(militar.id);
      setTouchPos({ x: startX, y: startY });
    }, 220);
  };

  const liveMilitarDetailMap = useMemo(() => {
    const map = new Map<
      string,
      {
        militar: EfetivoMilitar;
        topic: (typeof classificacoes)[number];
        vagaLabel: string;
        slotFuncao?: string;
      }
    >();

    classificacoes.forEach((topic) => {
      const hasNamedSlots = topic.namedSlots.length > 0;
      topic.namedSlots.forEach((slot) => {
        if (slot.militar) {
          map.set(slot.militar.id, {
            militar: slot.militar,
            topic,
            vagaLabel: `Vaga ${String(slot.index + 1).padStart(2, '0')}`,
            slotFuncao: slot.funcaoNome,
          });
        }
      });
      topic.unslottedMilitares.forEach((m, idx) => {
        map.set(m.id, {
          militar: m,
          topic,
          vagaLabel: hasNamedSlots
            ? `Exced. ${String(idx + 1).padStart(2, '0')}`
            : `Vaga ${String(idx + 1).padStart(2, '0')}`,
        });
      });
    });

    return map;
  }, [classificacoes]);

  const selectedDetail = useMemo(() => {
    if (!selectedMilitarId) return null;
    const fromSlot = liveMilitarDetailMap.get(selectedMilitarId);
    if (fromSlot) return { ...fromSlot, isSemVaga: false as const };

    const semVagaMilitar = militaresSemVaga.find((m) => m.id === selectedMilitarId);
    if (semVagaMilitar) {
      const autoKey = getAutoKey(semVagaMilitar);
      const fallbackTopic =
        classificacoes.find((c) => c.key === autoKey) || classificacoes[classificacoes.length - 1];
      return {
        militar: semVagaMilitar,
        topic: fallbackTopic,
        vagaLabel: 'Sem Vaga',
        slotFuncao: undefined,
        isSemVaga: true as const,
      };
    }
    return null;
  }, [selectedMilitarId, liveMilitarDetailMap, militaresSemVaga, classificacoes]);

  useEffect(() => {
    if (selectedDetail) {
      setDetailMotivoDraft(selectedDetail.militar.semClassificacaoMotivo || '');
    } else {
      setDetailMotivoDraft('');
    }
  }, [selectedDetail?.militar.id, selectedDetail?.militar.semClassificacaoMotivo]);

  const openSlotCandidates = useMemo(() => {
    if (!openSlotTarget) return [];
    const q = normalizeText(openSlotSearch);
    return [...efetivo]
      .filter((m) => {
        if (!q) return true;
        return (
          normalizeText(m.nomeGuerra).includes(q) ||
          normalizeText(m.nomeCompleto).includes(q) ||
          normalizeText(m.matricula).includes(q) ||
          normalizeText(m.postoGraduacao).includes(q) ||
          normalizeText(m.funcao).includes(q)
        );
      })
      .sort((a, b) => {
        const aSameKey = !a.semClassificacaoVaga && getEffectiveKey(a) === openSlotTarget.topicKey ? 0 : 1;
        const bSameKey = !b.semClassificacaoVaga && getEffectiveKey(b) === openSlotTarget.topicKey ? 0 : 1;
        if (aSameKey !== bSameKey) return aSameKey - bSameKey;
        return (a.nomeGuerra || a.nomeCompleto).localeCompare(
          b.nomeGuerra || b.nomeCompleto,
          'pt-BR'
        );
      });
  }, [efetivo, openSlotTarget, openSlotSearch]);

  const addSemVagaCandidates = useMemo(() => {
    if (!isAddSemVagaModalOpen) return [];
    const q = normalizeText(addSemVagaSearch);
    return [...militaresComVaga]
      .filter((m) => {
        if (!q) return true;
        return (
          normalizeText(m.nomeGuerra).includes(q) ||
          normalizeText(m.nomeCompleto).includes(q) ||
          normalizeText(m.matricula).includes(q) ||
          normalizeText(m.postoGraduacao).includes(q) ||
          normalizeText(m.situacao).includes(q) ||
          normalizeText(m.funcao).includes(q)
        );
      })
      .sort((a, b) =>
        (a.nomeGuerra || a.nomeCompleto).localeCompare(b.nomeGuerra || b.nomeCompleto, 'pt-BR')
      );
  }, [isAddSemVagaModalOpen, militaresComVaga, addSemVagaSearch]);

  const filteredMilitaresSemVaga = useMemo(() => {
    const q = normalizeText(searchTerm);
    if (!q) return militaresSemVaga;
    return militaresSemVaga.filter(
      (m) =>
        normalizeText(m.nomeGuerra).includes(q) ||
        normalizeText(m.nomeCompleto).includes(q) ||
        normalizeText(m.matricula).includes(q) ||
        normalizeText(m.postoGraduacao).includes(q) ||
        normalizeText(m.situacao).includes(q) ||
        normalizeText(m.funcao).includes(q) ||
        normalizeText(m.semClassificacaoMotivo || '').includes(q) ||
        'sem vaga lts judicial movimentado'.includes(q)
    );
  }, [militaresSemVaga, searchTerm]);

  const metrics = useMemo(() => {
    const totalPrevistas = classificacoes.reduce((acc, c) => acc + c.previstas, 0);
    const totalOficiaisPrevistas = classificacoes
      .filter((c) => c.categoria !== 'Praças')
      .reduce((acc, c) => acc + c.previstas, 0);
    const totalPracasPrevistas = classificacoes
      .filter((c) => c.categoria === 'Praças')
      .reduce((acc, c) => acc + c.previstas, 0);
    const totalPreenchidas = militaresComVaga.length;
    const totalRestantes = classificacoes.reduce((acc, c) => acc + c.restantes, 0);
    const reclassificadosCount = militaresComVaga.filter(
      (m) => getEffectiveKey(m) !== getAutoKey(m)
    ).length;
    const comRestantesCount = classificacoes.filter((c) => c.restantes > 0).length;
    const semVagaCount = militaresSemVaga.length;

    return {
      totalPrevistas,
      totalOficiaisPrevistas,
      totalPracasPrevistas,
      totalPreenchidas,
      totalRestantes,
      reclassificadosCount,
      comRestantesCount,
      semVagaCount,
    };
  }, [classificacoes, militaresComVaga, militaresSemVaga]);

  const filteredClassificacoes = useMemo(() => {
    if (activeFilter === 'sem_vaga') return [];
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

  const handleDropOnSemVaga = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const militarId = draggingMilitarId || e.dataTransfer.getData('text/plain');
    const militar = efetivo.find((m) => m.id === militarId) || null;
    setDraggingMilitarId(null);
    setDragOverTarget(null);
    if (!militar || militar.semClassificacaoVaga) return;
    onSetSemClassificacaoVaga(
      militar.id,
      true,
      militar.semClassificacaoMotivo || inferDefaultMotivo(militar)
    );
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
    { id: 'sem_vaga', label: 'Sem Ocupar Vaga', count: metrics.semVagaCount },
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

  const renderCompactRow = (
    militar: EfetivoMilitar,
    topic: (typeof classificacoes)[number],
    vagaLabel: string,
    slotFuncao?: string
  ) => {
    const autoKey = getAutoKey(militar);
    const effectiveKey = getEffectiveKey(militar);
    const isReclassificado = effectiveKey !== autoKey;
    const funcaoDisplay =
      slotFuncao || militar.funcao?.trim() || militar.situacao?.trim() || topic.nomeCompleto;

    return (
      <div
        key={militar.id}
        role="button"
        tabIndex={0}
        draggable
        onDragStart={(e) => handleDragStart(e, militar)}
        onDragEnd={handleDragEnd}
        onTouchStart={(e) => startTouchLongPress(e, militar)}
        onClick={() => {
          if (didTouchDragRef.current) {
            didTouchDragRef.current = false;
            return;
          }
          setSelectedMilitarId(militar.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedMilitarId(militar.id);
          }
        }}
        title="Clique para ver detalhes, alterar classificação ou arraste para mover"
        className={`group rounded-xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 transition-all select-none cursor-pointer active:scale-[0.995] ${
          draggingMilitarId === militar.id
            ? 'opacity-45 bg-blue-50 border-blue-300'
            : isReclassificado
            ? 'bg-amber-50/90 hover:bg-amber-100/75 border-amber-200 border-l-4 border-l-amber-400'
            : 'bg-slate-50/80 hover:bg-slate-100/80 border-slate-200/85'
        }`}
      >
        <div className="grid grid-cols-[minmax(0,1.2fr)_1px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.35fr)_1px_minmax(0,1fr)] items-center gap-2 sm:gap-3">
          {/* Coluna Esquerda — Função / Vaga */}
          <div className="flex items-start gap-2 min-w-0">
            <OfficerCapIcon
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                isReclassificado ? 'text-amber-800' : 'text-[#0F2447]'
              }`}
            />
            <div className="min-w-0">
              <p
                className={`text-xs sm:text-[13px] font-extrabold leading-snug break-words ${
                  isReclassificado ? 'text-amber-950' : 'text-slate-900'
                }`}
              >
                {funcaoDisplay}
              </p>
              <span
                className={`inline-block mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums border ${
                  isReclassificado
                    ? 'bg-amber-100/90 text-amber-900 border-amber-300/80'
                    : 'bg-white text-slate-600 border-slate-200/90'
                }`}
              >
                {vagaLabel}
              </span>
            </div>
          </div>

          {/* Linha divisória vertical discreta */}
          <div
            className={`w-px self-stretch my-0.5 ${
              isReclassificado ? 'bg-amber-200/90' : 'bg-slate-200/90'
            }`}
          />

          {/* Coluna Direita — Classificado */}
          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-start gap-1.5 sm:gap-2 min-w-0">
              <User
                size={14}
                className={`mt-0.5 shrink-0 ${
                  isReclassificado ? 'text-amber-800/80' : 'text-slate-500'
                }`}
              />
              <div className="min-w-0">
                <p
                  className={`text-xs sm:text-[13px] font-bold leading-snug truncate ${
                    isReclassificado ? 'text-amber-950' : 'text-[#0F2447]'
                  }`}
                >
                  {militar.postoGraduacao} {militar.nomeGuerra}
                </p>
                <div className="mt-1 flex items-center gap-1 flex-wrap">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums border ${
                      isReclassificado
                        ? 'bg-white/90 text-amber-900 border-amber-200'
                        : 'bg-white text-slate-600 border-slate-200/90'
                    }`}
                  >
                    Mat. {militar.matricula}
                  </span>
                </div>
              </div>
            </div>

            <ChevronRight
              size={15}
              className="text-slate-400 group-hover:text-[#0F2447] group-hover:translate-x-0.5 transition-all shrink-0"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Cabeçalho Compacto de Ações */}
      <div className="bg-white px-3.5 py-3 sm:px-4 sm:py-3.5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <Award size={17} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
              Classificações e Quadro de Vagas
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              Toque em qualquer vaga para ver detalhes ou alterar a classificação.
            </p>
            <LastUpdatedBadge timestamp={lastUpdatedAt} className="mt-1.5" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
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
            className="h-8 px-2.5 sm:px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-[#0F2447] text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileDown size={13} />
            <span>{isGeneratingPdf ? 'Gerando...' : 'Gerar PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenQuadroModal}
            className="h-8 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F2447] text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal size={13} />
            <span>Configurar Vagas</span>
          </button>

          {onOpenAddMilitar && (
            <button
              type="button"
              onClick={onOpenAddMilitar}
              className="h-8 px-2.5 sm:px-3 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <UserPlus size={13} />
              <span>Cadastrar</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs Compactos de Vagas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <div className="bg-white px-3 py-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span>Vagas Previstas</span>
            <Shield size={14} className="text-[#0F2447] shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
            <span className="text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalPrevistas}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-500 font-medium">
              {metrics.totalOficiaisPrevistas} Of. • {metrics.totalPracasPrevistas} Pr.
            </span>
          </div>
        </div>

        <div className="bg-white px-3 py-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span>Preenchidas</span>
            <Users size={14} className="text-blue-600 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-2xl font-extrabold text-[#0F2447] tabular-nums">
              {metrics.totalPreenchidas}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-400">
              de {metrics.totalPrevistas}
            </span>
          </div>
        </div>

        <div className="bg-white px-3 py-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span>Restantes</span>
            <CircleDashed size={14} className="text-emerald-600 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-2xl font-extrabold text-emerald-700 tabular-nums">
              {metrics.totalRestantes}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-400">em aberto</span>
          </div>
        </div>

        <div className="bg-amber-50/40 px-3 py-2.5 sm:p-3.5 rounded-2xl border border-amber-200/80 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-amber-800 font-medium">
            <span>Em Outra Vaga</span>
            <ArrowRightLeft size={14} className="text-amber-600 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg sm:text-2xl font-extrabold text-amber-700 tabular-nums">
              {metrics.reclassificadosCount}
            </span>
            <span className="text-[10px] sm:text-[11px] text-amber-700/80">fora da origem</span>
          </div>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="bg-white p-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar posto, função, nome ou matrícula..."
            className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
          {filterButtons.map((btn) => {
            const active = activeFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setActiveFilter(btn.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
      </div>

      {/* Aviso contextual fixo durante arraste */}
      {draggingMilitar && (
        <div className="sticky top-16 z-30 bg-[#0F2447] text-white px-3.5 py-2.5 rounded-2xl shadow-lg flex items-center gap-2 text-xs">
          <GripVertical size={15} className="text-amber-300 shrink-0" />
          <span>
            Arrastando{' '}
            <strong>
              {draggingMilitar.postoGraduacao} {draggingMilitar.nomeGuerra}
            </strong>
            . Solte sobre qualquer vaga abaixo para mover.
          </span>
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

      {/* Campo Dedicado: Situações Excepcionais (Sem Ocupação de Vaga + Motivo ao Lado) */}
      {(activeFilter === 'todos' ||
        activeFilter === 'sem_vaga' ||
        (searchTerm.trim() !== '' && filteredMilitaresSemVaga.length > 0)) && (() => {
        const dropAllowedOnSemVaga = Boolean(
          draggingMilitar && !draggingMilitar.semClassificacaoVaga
        );
        const isSemVagaDragTarget =
          Boolean(dragOverTarget?.semVaga) && dropAllowedOnSemVaga;

        return (
          <div
            data-sem-vaga-drop="true"
            onDragOver={(e) => {
              if (dropAllowedOnSemVaga) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                if (!dragOverTarget?.semVaga) {
                  setDragOverTarget({ semVaga: true });
                }
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                if (dragOverTarget?.semVaga) setDragOverTarget(null);
              }
            }}
            onDrop={handleDropOnSemVaga}
            className={`bg-white rounded-2xl border shadow-xs p-3 sm:p-4 space-y-2.5 transition-all ${
              isSemVagaDragTarget
                ? 'border-blue-600 ring-2 ring-blue-500/40 bg-blue-50/30'
                : dropAllowedOnSemVaga
                ? 'border-amber-400 border-dashed ring-1 ring-amber-300/70'
                : 'border-amber-200/90'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold tracking-tight bg-amber-600 text-white shrink-0">
                  <UserMinus size={14} />
                  <span>SEM OCUPAR VAGA</span>
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  Situações Excepcionais
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200 tabular-nums">
                  {militaresSemVaga.length}{' '}
                  {militaresSemVaga.length === 1 ? 'militar' : 'militares'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAddSemVagaSearch('');
                    setAddSemVagaMotivo('');
                    setAddSemVagaSelectedId(null);
                    setIsAddSemVagaModalOpen(true);
                  }}
                  className="h-8 px-2.5 sm:px-3 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <UserPlus size={13} />
                  <span>Incluir Militar</span>
                </button>

                {militaresSemVaga.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsSemVagaCollapsed((prev) => !prev)}
                    aria-label={
                      isSemVagaCollapsed
                        ? 'Expandir situações excepcionais'
                        : 'Recolher situações excepcionais'
                    }
                    className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {isSemVagaCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                  </button>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Militares em LTS, afastamento por decisão judicial, recém-movimentados aguardando publicação ou outras situações pontuais que ainda não ocupam vaga no quadro.
            </p>

            {isSemVagaDragTarget && (
              <div className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold text-center">
                Solte aqui para retirar da vaga atual e registrar em Situações Excepcionais
              </div>
            )}

            {filteredMilitaresSemVaga.length === 0 ? (
              <div className="px-3 py-2.5 rounded-xl bg-amber-50/40 border border-dashed border-amber-200 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {dropAllowedOnSemVaga
                    ? 'Solte o militar aqui para movê-lo sem ocupar vaga.'
                    : searchTerm.trim()
                    ? 'Nenhum militar em situação excepcional corresponde à busca.'
                    : 'Nenhum militar em situação excepcional no momento. Clique em "Incluir Militar" ou arraste um cartão para cá.'}
                </span>
              </div>
            ) : (
              !isSemVagaCollapsed && (
                <div className="space-y-1.5">
                  <div className="hidden md:grid grid-cols-[minmax(0,1fr)_1px_minmax(0,1.25fr)] gap-3 px-3.5 pt-0.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Militar / Origem
                    </span>
                    <span aria-hidden="true" />
                    <span className="text-[11px] font-semibold text-slate-500">
                      Motivo (editável ao lado)
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {filteredMilitaresSemVaga.map((militar) => {
                      const autoKey = getAutoKey(militar);
                      const autoTag = DISPLAY_TAG_MAP.get(autoKey) || autoKey;
                      return (
                        <ExceptionalMilitarRow
                          key={militar.id}
                          militar={militar}
                          autoTag={autoTag}
                          isDragging={draggingMilitarId === militar.id}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onTouchStart={startTouchLongPress}
                          onOpenDetails={(m) => setSelectedMilitarId(m.id)}
                          onSaveMotivo={onUpdateSemClassificacaoMotivo}
                          onRestoreToVaga={(id) => onSetSemClassificacaoVaga(id, false)}
                        />
                      );
                    })}
                  </div>
                </div>
              )
            )}
          </div>
        );
      })()}

      {/* Lista Compacta dos Grupos de Classificação */}
      {activeFilter !== 'sem_vaga' && filteredClassificacoes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 text-center">
          <p className="text-xs font-semibold text-slate-700">
            Nenhuma classificação ou militar encontrado para o filtro aplicado.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setActiveFilter('todos');
            }}
            className="mt-2.5 px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0F2447] cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : activeFilter !== 'sem_vaga' ? (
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
                className={`bg-white rounded-2xl border shadow-xs p-3 sm:p-4 space-y-2.5 transition-all ${
                  isTopicDragTarget
                    ? 'border-blue-600 ring-2 ring-blue-500/40 bg-blue-50/30'
                    : dropAllowedOnTopic
                    ? 'border-amber-400 border-dashed ring-1 ring-amber-300/70'
                    : 'border-slate-200/85'
                }`}
              >
                {/* A) Cabeçalho do Grupo */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold tracking-tight bg-[#0F2447] text-white shrink-0">
                      {topic.displayTag}
                    </span>

                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50/90 text-[#0F2447] border border-blue-200/80 shrink-0">
                      {topic.categoria}
                    </span>

                    {topic.reclassificadosNaVaga > 0 && (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                        {topic.reclassificadosNaVaga} de outra graduação/quadro
                      </span>
                    )}
                  </div>

                  {(topic.militares.length > 0 || hasNamedSlots) && (
                    <button
                      type="button"
                      onClick={() => toggleCollapse(topic.key)}
                      aria-label={isCollapsed ? 'Expandir vagas' : 'Recolher vagas'}
                      className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                      {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                    </button>
                  )}
                </div>

                {/* B) Indicadores de Vagas em Linha Horizontal Única */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 sm:px-3 py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-slate-600 tabular-nums">
                    <Users size={14} className="text-[#0F2447] shrink-0 mr-0.5" />
                    <span>
                      Total de vagas:{' '}
                      <strong className="text-slate-900 font-bold">{topic.previstas}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span>
                      Preenchidas:{' '}
                      <strong className="text-slate-900 font-bold">{topic.preenchidas}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    {topic.excedente > 0 ? (
                      <span>
                        Excedente:{' '}
                        <strong className="text-rose-700 font-bold">+{topic.excedente}</strong>
                      </span>
                    ) : (
                      <span>
                        Restantes:{' '}
                        <strong className="text-slate-900 font-bold">{topic.restantes}</strong>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    <div className="w-14 sm:w-24 h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          topic.excedente > 0 ? 'bg-rose-500' : 'bg-emerald-600'
                        }`}
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-slate-700 tabular-nums w-9 text-right">
                      {fillPercent}%
                    </span>
                  </div>
                </div>

                {isTopicDragTarget && (
                  <div className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold text-center">
                    Solte aqui para preencher uma vaga em {topic.displayTag}
                  </div>
                )}

                {/* C) Identificação das Funções e Militares em Duas Colunas */}
                {isEmpty ? (
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50/70 border border-dashed border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex items-center gap-2">
                      <CircleDashed size={14} className="text-slate-400 shrink-0" />
                      <span>
                        {dropAllowedOnTopic
                          ? `Solte aqui para preencher uma vaga em ${topic.displayTag}.`
                          : `Nenhuma classificação preenchida (${topic.restantes} ${
                              topic.restantes === 1 ? 'vaga restante' : 'vagas restantes'
                            }).`}
                      </span>
                    </div>
                  </div>
                ) : (
                  !isCollapsed && (
                    <div className="space-y-1.5">
                      {/* Cabeçalho das 2 colunas */}
                      <div className="grid grid-cols-[minmax(0,1.2fr)_1px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.35fr)_1px_minmax(0,1fr)] gap-2 sm:gap-3 px-2.5 sm:px-3.5 pt-0.5">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Função / Vaga
                        </span>
                        <span aria-hidden="true" />
                        <span className="text-[11px] font-semibold text-slate-500">
                          Classificado
                        </span>
                      </div>

                      {/* Linhas compactas */}
                      <div className="space-y-1.5">
                        {topic.namedSlots.map((slot) => {
                          const vagaNum = String(slot.index + 1).padStart(2, '0');
                          const vagaLabel = `Vaga ${vagaNum}`;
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
                              className={`rounded-xl transition-all ${
                                isSlotDragTarget ? 'ring-2 ring-blue-500 bg-blue-50/40' : ''
                              }`}
                            >
                              {slot.militar ? (
                                renderCompactRow(slot.militar, topic, vagaLabel, slot.funcaoNome)
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenSlotSearch('');
                                    setOpenSlotTarget({
                                      topicKey: topic.key,
                                      displayTag: topic.displayTag,
                                      funcaoNome: slot.funcaoNome,
                                      vagaLabel,
                                    });
                                  }}
                                  className={`w-full text-left rounded-xl border px-2.5 py-2 sm:px-3.5 sm:py-2.5 transition-colors cursor-pointer ${
                                    isSlotDragTarget
                                      ? 'bg-blue-50 border-blue-400'
                                      : slotDropAllowed
                                      ? 'bg-amber-50/60 border-amber-300 border-dashed'
                                      : 'bg-slate-50/50 hover:bg-slate-100/70 border-dashed border-slate-200'
                                  }`}
                                >
                                  <div className="grid grid-cols-[minmax(0,1.2fr)_1px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.35fr)_1px_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                                    <div className="flex items-start gap-2 min-w-0">
                                      <OfficerCapIcon className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
                                      <div className="min-w-0">
                                        <p className="text-xs sm:text-[13px] font-extrabold text-slate-700 leading-snug break-words">
                                          {slot.funcaoNome}
                                        </p>
                                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums bg-white text-slate-500 border border-slate-200">
                                          {vagaLabel}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="w-px self-stretch bg-slate-200/90 my-0.5" />

                                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <CircleDashed
                                          size={14}
                                          className="text-emerald-600 shrink-0"
                                        />
                                        <div className="min-w-0">
                                          <p className="text-xs font-bold text-emerald-700 truncate">
                                            {isSlotDragTarget
                                              ? 'Solte aqui'
                                              : 'Vaga em aberto'}
                                          </p>
                                          <p className="text-[10px] text-slate-500 truncate">
                                            Toque para classificar
                                          </p>
                                        </div>
                                      </div>
                                      <ChevronRight size={15} className="text-slate-400 shrink-0" />
                                    </div>
                                  </div>
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {/* Praças QPC ou oficiais excedentes */}
                        {topic.unslottedMilitares.map((militar, idx) =>
                          renderCompactRow(
                            militar,
                            topic,
                            hasNamedSlots
                              ? `Exced. ${String(idx + 1).padStart(2, '0')}`
                              : `Vaga ${String(idx + 1).padStart(2, '0')}`
                          )
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Modal: Detalhes e Edição da Classificação do Militar */}
      {selectedDetail && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={() => setSelectedMilitarId(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 sm:my-8"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const { militar, topic, vagaLabel, slotFuncao, isSemVaga } = selectedDetail;
              const autoKey = getAutoKey(militar);
              const effectiveKey = getEffectiveKey(militar);
              const isReclassificado = !isSemVaga && effectiveKey !== autoKey;
              const isOficial = isOficialPostoGraduacao(militar.postoGraduacao);
              const autoTag = DISPLAY_TAG_MAP.get(autoKey) || autoKey;
              const currentSelectValue = isSemVaga
                ? '__SEM_VAGA__'
                : slotFuncao
                ? `${effectiveKey}::${slotFuncao}`
                : effectiveKey;

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold text-white ${
                            isSemVaga ? 'bg-amber-600' : 'bg-[#0F2447]'
                          }`}
                        >
                          {isSemVaga ? 'SEM OCUPAR VAGA' : topic.displayTag}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                          {vagaLabel}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${getSituacaoBadgeClass(
                            militar.situacao
                          )}`}
                        >
                          {militar.situacao || 'Pronto'}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug">
                        {isSemVaga
                          ? 'Situação Excepcional (Não ocupa vaga no quadro)'
                          : slotFuncao || militar.funcao?.trim() || topic.nomeCompleto}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedMilitarId(null)}
                      aria-label="Fechar detalhes"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Dados Completos do Militar */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isReclassificado || isSemVaga
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0F2447]">
                          {militar.postoGraduacao} {militar.nomeGuerra}
                        </p>
                        <p className="text-xs text-slate-700 font-medium break-words">
                          {militar.nomeCompleto}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                        Mat. {militar.matricula}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px] text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Briefcase size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          Cadastro: <strong className="text-slate-800">{militar.funcao || '—'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          Escala: <strong className="text-slate-800">{militar.escalaTipo || '—'}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 sm:col-span-2">
                        <Phone size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          Contato: <strong className="text-slate-800">{militar.contato || '—'}</strong>
                        </span>
                      </div>
                    </div>

                    {isReclassificado && (
                      <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-amber-100/90 border border-amber-300 text-[11px] font-bold text-amber-950 flex items-center gap-1.5">
                        <ArrowRightLeft size={13} className="shrink-0" />
                        <span>
                          Origem: {autoTag} → Ocupando vaga de {topic.displayTag}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Controles de Classificação & Situação Excepcional */}
                  <div className="space-y-3">
                    {isOficial && (
                      <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white">
                        <div>
                          <p className="text-xs font-bold text-slate-900">Quadro do Oficial</p>
                          <p className="text-[11px] text-slate-500">
                            {militar.quadroOficial
                              ? `Definido como ${militar.quadroOficial}`
                              : 'Padrão QOEM (clique para ajustar)'}
                          </p>
                        </div>
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                          {(['QOEM', 'QOE'] as QuadroOficial[]).map((quadro) => {
                            const selected = (militar.quadroOficial || 'QOEM') === quadro;
                            return (
                              <button
                                key={quadro}
                                type="button"
                                onClick={() => onUpdateQuadroOficial(militar.id, quadro)}
                                className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[#0F2447] text-white'
                                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                }`}
                              >
                                {quadro}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Situação Excepcional (Sem Ocupar Vaga + Motivo) */}
                    <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                          <UserMinus size={14} className="text-amber-700" />
                          <span>Situação Excepcional (Sem Ocupar Vaga)</span>
                        </span>
                        {isSemVaga && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950">
                            Ativo
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {MOTIVOS_EXCEPCIONAIS_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDetailMotivoDraft(preset)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                              detailMotivoDraft === preset
                                ? 'bg-[#0F2447] text-white border-[#0F2447]'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={detailMotivoDraft}
                          maxLength={200}
                          onChange={(e) => setDetailMotivoDraft(e.target.value)}
                          placeholder="Informe o motivo (ex: LTS, Decisão Judicial, Recém movimentado)..."
                          className="flex-1 min-w-0 h-9 px-2.5 bg-white border border-amber-300 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                        />
                        {isSemVaga ? (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSemClassificacaoMotivo(militar.id, detailMotivoDraft.trim())
                            }
                            className="h-9 px-3 rounded-lg bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Check size={13} />
                            <span>Salvar</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onSetSemClassificacaoVaga(
                                militar.id,
                                true,
                                detailMotivoDraft.trim() || inferDefaultMotivo(militar)
                              );
                            }}
                            className="h-9 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Mover s/ Vaga
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        {isSemVaga
                          ? 'Classificar em uma Vaga do Quadro'
                          : 'Alterar Classificação / Função'}
                      </label>
                      <select
                        value={currentSelectValue}
                        onChange={(e) => {
                          const rawVal = e.target.value;
                          if (rawVal === '__SEM_VAGA__') return;
                          const [chosenKey, chosenFuncao] = rawVal.split('::') as [
                            ClassificacaoKey,
                            string | undefined,
                          ];
                          commitReclassificacao(militar, chosenKey, chosenFuncao);
                        }}
                        className={`w-full h-10 px-3 rounded-xl border text-xs font-semibold cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20 ${
                          isReclassificado || isSemVaga
                            ? 'bg-amber-50 text-amber-950 border-amber-300'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {isSemVaga && (
                          <option value="__SEM_VAGA__">
                            Sem Ocupar Vaga — Selecione para classificar...
                          </option>
                        )}
                        {classificacoes
                          .filter((dest) => dest.previstas > 0 || dest.key === effectiveKey)
                          .map((dest) => {
                            const funcoesDest = OFICIAL_FUNCOES_POR_CLASSIFICACAO[dest.key];
                            if (funcoesDest && funcoesDest.length > 0 && dest.previstas > 0) {
                              return (
                                <optgroup key={dest.key} label={dest.displayTag}>
                                  {funcoesDest.slice(0, dest.previstas).map((fn) => (
                                    <option key={`${dest.key}::${fn}`} value={`${dest.key}::${fn}`}>
                                      {!isSemVaga &&
                                      dest.key === autoKey &&
                                      !militar.classificacaoPosto &&
                                      slotFuncao === fn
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
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {isSemVaga ? (
                      <button
                        type="button"
                        onClick={() => onSetSemClassificacaoVaga(militar.id, false)}
                        className="h-9 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw size={13} />
                        <span>Retornar para {autoTag}</span>
                      </button>
                    ) : isReclassificado ? (
                      <button
                        type="button"
                        onClick={() => onReclassificarMilitar(militar.id, null, null)}
                        className="h-9 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw size={13} />
                        <span>Restaurar {autoTag}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Classificação compatível com a origem ({autoTag})
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedMilitarId(null)}
                      className="h-9 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold cursor-pointer ml-auto"
                    >
                      Concluir
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Incluir Militar em Situações Excepcionais (Sem Ocupar Vaga) */}
      {isAddSemVagaModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={() => setIsAddSemVagaModalOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-3.5 sm:my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-amber-600 text-white">
                    SEM OCUPAR VAGA
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                  Incluir Militar em Situação Excepcional
                </h3>
                <p className="text-[11px] text-slate-500">
                  O militar deixará de ocupar vaga no quadro e poderá ter o motivo editado ao lado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddSemVagaModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                1. Motivo da situação excepcional
              </label>
              <div className="flex flex-wrap gap-1">
                {MOTIVOS_EXCEPCIONAIS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAddSemVagaMotivo(preset)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                      addSemVagaMotivo === preset
                        ? 'bg-[#0F2447] text-white border-[#0F2447]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={addSemVagaMotivo}
                maxLength={200}
                onChange={(e) => setAddSemVagaMotivo(e.target.value)}
                placeholder="Digite o motivo (ex: LTS, Decisão Judicial, Recém movimentado...)"
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                2. Selecione o militar
              </label>
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={addSemVagaSearch}
                  onChange={(e) => setAddSemVagaSearch(e.target.value)}
                  placeholder="Buscar por nome, matrícula ou posto..."
                  className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
                />
              </div>

              <div className="max-h-[34vh] overflow-y-auto space-y-1.5 pr-1">
                {addSemVagaCandidates.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-4">
                    Nenhum militar encontrado.
                  </p>
                ) : (
                  addSemVagaCandidates.map((m) => {
                    const effKey = getEffectiveKey(m);
                    const effTag = DISPLAY_TAG_MAP.get(effKey) || effKey;
                    const isSelected = addSemVagaSelectedId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAddSemVagaSelectedId(m.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400/50'
                            : 'border-slate-200/80 hover:border-[#0F2447]/40 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F2447] truncate">
                            {m.postoGraduacao} {m.nomeGuerra}{' '}
                            <span className="font-mono text-[10px] font-normal text-slate-500">
                              (Mat. {m.matricula})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Atual: {effTag} • {m.situacao || 'Pronto'}
                          </p>
                        </div>
                        {isSelected && <Check size={15} className="text-amber-700 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsAddSemVagaModalOpen(false)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!addSemVagaSelectedId}
                onClick={async () => {
                  if (!addSemVagaSelectedId) return;
                  const targetM = efetivo.find((m) => m.id === addSemVagaSelectedId);
                  await onSetSemClassificacaoVaga(
                    addSemVagaSelectedId,
                    true,
                    addSemVagaMotivo.trim() ||
                      (targetM ? inferDefaultMotivo(targetM) : 'Situação excepcional')
                  );
                  setIsAddSemVagaModalOpen(false);
                }}
                className="h-9 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Check size={14} />
                <span>Incluir Sem Ocupar Vaga</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Preencher Vaga em Aberto */}
      {openSlotTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={() => setOpenSlotTarget(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-3.5 sm:my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-[#0F2447] text-white">
                    {openSlotTarget.displayTag}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700">
                    {openSlotTarget.vagaLabel}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                  {openSlotTarget.funcaoNome}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Selecione um militar do efetivo para ocupar esta função.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenSlotTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={openSlotSearch}
                onChange={(e) => setOpenSlotSearch(e.target.value)}
                placeholder="Buscar militar por nome, matrícula ou posto..."
                className="w-full h-9 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
              />
            </div>

            <div className="max-h-[45vh] overflow-y-auto space-y-1.5 pr-1">
              {openSlotCandidates.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">
                  Nenhum militar encontrado.
                </p>
              ) : (
                openSlotCandidates.map((m) => {
                  const effKey = getEffectiveKey(m);
                  const effTag = DISPLAY_TAG_MAP.get(effKey) || effKey;
                  const currentFn = m.classificacaoFuncao || slotMapByMilitarId.get(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        commitReclassificacao(
                          m,
                          openSlotTarget.topicKey,
                          openSlotTarget.funcaoNome
                        );
                        setOpenSlotTarget(null);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl border border-slate-200/80 hover:border-[#0F2447]/40 hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0F2447] truncate">
                          {m.postoGraduacao} {m.nomeGuerra}{' '}
                          <span className="font-mono text-[10px] font-normal text-slate-500">
                            (Mat. {m.matricula})
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Atual: {effTag}
                          {currentFn ? ` — ${currentFn}` : ''}
                        </p>
                      </div>
                      <ChevronRight size={14} className="text-slate-400 shrink-0" />
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {onOpenAddMilitar && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenSlotTarget(null);
                    onOpenAddMilitar();
                  }}
                  className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F2447] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={13} />
                  <span>Cadastrar Novo</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenSlotTarget(null)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer ml-auto"
              >
                Fechar
              </button>
            </div>
          </div>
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
