import React, { useMemo, useState } from 'react';
import { 
  Users, 
  Search, 
  UserPlus, 
  Filter, 
  Edit, 
  Trash2, 
  Phone, 
  ShieldCheck, 
  Clock, 
  AlertCircle, 
  Calendar, 
  Download, 
  RotateCcw,
  CheckCircle2,
  X,
  Plus,
  FileSpreadsheet,
  FileDown,
  FileText
} from 'lucide-react';
import {
  EfetivoMilitar,
  SituacaoOperacional,
  PostoGraduacao,
  EscalaTipo,
  QuadroOficial,
  PrevisaoFerias,
  DispensaMedicaLTS,
} from '../types';
import { downloadModeloExcelEfetivo } from '../services/excelEfetivoParser';
import {
  getClassificacaoAutomatica,
  normalizeClassificacaoKey,
} from '../services/firestoreSyncService';
import { generateRelatorioEfetivoPdf } from '../services/pdfReportService';
import { classifyEfetivoSnapshot } from '../services/efetivoDatabase';
import { LastUpdatedBadge } from './LastUpdatedBadge';

interface GestaoEfetivoProps {
  efetivo: EfetivoMilitar[];
  ferias?: PrevisaoFerias[];
  dispensas?: DispensaMedicaLTS[];
  lastUpdatedAt?: Date | null;
  onAddMilitar: (m: Omit<EfetivoMilitar, 'id'>) => void;
  onUpdateMilitar: (id: string, updates: Partial<EfetivoMilitar>) => void;
  onDeleteMilitar: (id: string) => void;
  onResetDefault: () => void;
  onClearAllEfetivo: (clearFerias: boolean) => void;
  isAddModalOpen: boolean;
  setIsAddModalOpen: (open: boolean) => void;
  onOpenImportModal: () => void;
  onOpenImportPdfModal: () => void;
}

const POSTOS_LIST: PostoGraduacao[] = [
  'Cel', 'Ten-Cel', 'Maj', 'Cap', '1º Ten', '2º Ten', 'Subten', '1º Sgt', '2º Sgt', '3º Sgt', 'Cb', 'Sd'
];

const POSTOS_OFICIAIS_SET = new Set<PostoGraduacao>([
  'Cel', 'Ten-Cel', 'Maj', 'Cap', '1º Ten', '2º Ten'
]);

export const POSTOS_ESCALA_BATALHAO: string[] = [
  'Comandante',
  'Subcomandante',
  'Supervisor',
  'Aux. do Of. de Operações',
  'Auxiliar do Supervisor',
  'Guarnição do Oficial de Operações',
  'Solo',
  'Força Tática',
  'Base Comunitária',
  'Comandante da Base Comunitária',
  'Administrativo',
  'P2',
  'Guarda do Quartel',
  'Armeiro',
  'Reserva de Armamento',
  'Vistoriador'
];

export const SITUACOES_FORA_ESCALA: string[] = [
  'À Disposição',
  'LTS',
  'Férias',
  'Decisão Judicial'
];

export const COMMON_POSTS_LIST: string[] = [
  ...SITUACOES_FORA_ESCALA,
  ...POSTOS_ESCALA_BATALHAO
];

export const GestaoEfetivo: React.FC<GestaoEfetivoProps> = ({
  efetivo,
  ferias = [],
  dispensas = [],
  lastUpdatedAt,
  onAddMilitar,
  onUpdateMilitar,
  onDeleteMilitar,
  onResetDefault,
  onClearAllEfetivo,
  isAddModalOpen,
  setIsAddModalOpen,
  onOpenImportModal,
  onOpenImportPdfModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSituacao, setFilterSituacao] = useState<string>('TODAS');
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [clearFeriasChecked, setClearFeriasChecked] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Edit Modal State
  const [editingMilitar, setEditingMilitar] = useState<EfetivoMilitar | null>(null);

  // Add Form State
  const [newMatricula, setNewMatricula] = useState('');
  const [newPosto, setNewPosto] = useState<PostoGraduacao>('Sd');
  const [newQuadroOficial, setNewQuadroOficial] = useState<QuadroOficial>('QOEM');
  const [newNomeGuerra, setNewNomeGuerra] = useState('');
  const [newNomeCompleto, setNewNomeCompleto] = useState('');
  const [newSituacao, setNewSituacao] = useState<string>('À Disposição');
  const [newFuncao, setNewFuncao] = useState('Patrulheiro');
  const [newContato, setNewContato] = useState('(82) 988');
  const [newEscalaTipo, setNewEscalaTipo] = useState<EscalaTipo>('SOLO');
  const [newObservacao, setNewObservacao] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const isDecisaoJudicial = (s: string) => {
    const l = (s || '').toLowerCase();
    return l.includes('decisão judicial') || l.includes('decisao judicial');
  };
  const isAfastado = (s: string) =>
    [
      'férias',
      'ferias',
      'lts',
      'dispensa',
      'atestado',
      'saúde',
      'saude',
      'junta médica',
      'junta medica',
      'licença',
      'licenca',
      'curso',
      'missão',
      'missao',
      'especial',
      'decisão judicial',
      'decisao judicial',
    ].some((t) => (s || '').toLowerCase().includes(t));
  const isADisposicao = (s: string) => {
    const l = (s || '').toLowerCase().trim();
    return l.includes('disposição') || l.includes('disposicao') || l === 'ad';
  };

  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);

  const snapshot = useMemo(
    () => classifyEfetivoSnapshot(efetivo, ferias, dispensas),
    [efetivo, ferias, dispensas]
  );

  const snapshotMetrics = snapshot.metrics;
  const bucketById = snapshot.bucketById;

  const afastadosEfetivoCount = useMemo(
    () =>
      efetivo.filter((m) => {
        const b = bucketById.get(m.id);
        return (
          b === 'ferias' ||
          b === 'lts' ||
          b === 'dispensa' ||
          b === 'licenca_especial' ||
          b === 'decisao_judicial'
        );
      }).length,
    [efetivo, bucketById]
  );

  const distributionData = useMemo(() => {
    return [
      {
        key: 'fim',
        label: 'Atividade Fim',
        value: snapshotMetrics.atividadeFimGeral,
        color: '#2563EB',
        filterValue: 'ATIVIDADE_FIM',
      },
      {
        key: 'meio',
        label: 'Atividade Meio',
        value: snapshotMetrics.atividadeMeio,
        color: '#0F2447',
        filterValue: 'ATIVIDADE_MEIO',
      },
      {
        key: 'disposicao',
        label: 'À Disposição',
        value: snapshotMetrics.aDisposicaoCount,
        color: '#64748B',
        filterValue: 'À Disposição',
      },
      {
        key: 'ferias',
        label: 'Em Férias',
        value: snapshotMetrics.feriasCount,
        color: '#F59E0B',
        filterValue: 'Férias',
      },
      {
        key: 'lts',
        label: 'LTS / Dispensas',
        value: snapshotMetrics.ltsDispensasCount,
        color: '#DC2626',
        filterValue: 'LTS',
      },
      {
        key: 'judicial',
        label: 'Decisão Judicial',
        value: snapshotMetrics.decisaoJudicialCount,
        color: '#7C3AED',
        filterValue: 'Decisão Judicial',
      },
    ];
  }, [snapshotMetrics]);

  const totalDonut = distributionData.reduce((acc, item) => acc + item.value, 0);

  const donutSegments = useMemo(() => {
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    const activeItems = distributionData.filter((d) => d.value > 0);

    if (totalDonut === 0 || activeItems.length === 0) {
      return [];
    }

    const gapLength = activeItems.length > 1 ? 3 : 0;
    let cumulativeOffset = 0;

    return activeItems.map((item) => {
      const rawLength = (item.value / totalDonut) * circumference;
      const strokeLength = Math.max(0, rawLength - gapLength);
      const segment = {
        ...item,
        radius,
        circumference,
        strokeDasharray: `${strokeLength} ${circumference - strokeLength}`,
        strokeDashoffset: -cumulativeOffset,
        percent: Math.round((item.value / totalDonut) * 100),
      };
      cumulativeOffset += rawLength;
      return segment;
    });
  }, [distributionData, totalDonut]);

  const hoveredItem = distributionData.find((d) => d.key === hoveredSlice);

  // Filtered List
  const filteredEfetivo = efetivo.filter((m) => {
    const matchesSearch =
      m.nomeGuerra.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.nomeCompleto.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.matricula.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.funcao.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.postoGraduacao.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.situacao.toLowerCase().includes(searchTerm.toLowerCase());

    const bucket = bucketById.get(m.id);
    const matchesSituacao =
      filterSituacao === 'TODAS'
        ? true
        : filterSituacao === 'ESCALADOS'
        ? bucket === 'atividade_fim' || bucket === 'atividade_meio'
        : filterSituacao === 'ATIVIDADE_FIM'
        ? bucket === 'atividade_fim'
        : filterSituacao === 'ATIVIDADE_MEIO'
        ? bucket === 'atividade_meio'
        : filterSituacao === 'NAO_ESCALADOS'
        ? bucket !== 'atividade_fim' && bucket !== 'atividade_meio'
        : filterSituacao === 'AFASTADOS'
        ? bucket === 'ferias' ||
          bucket === 'lts' ||
          bucket === 'dispensa' ||
          bucket === 'licenca_especial' ||
          bucket === 'decisao_judicial'
        : filterSituacao === 'À Disposição'
        ? bucket === 'a_disposicao'
        : filterSituacao === 'LTS'
        ? bucket === 'lts' || bucket === 'dispensa' || bucket === 'licenca_especial'
        : filterSituacao === 'Férias'
        ? bucket === 'ferias'
        : filterSituacao === 'Decisão Judicial'
        ? bucket === 'decisao_judicial'
        : m.situacao === filterSituacao;

    return matchesSearch && matchesSituacao;
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNomeGuerra.trim() || !newNomeCompleto.trim()) {
      setFormError('Preencha ao menos o Nome de Guerra e o Nome Completo.');
      return;
    }

    setFormError(null);
    onAddMilitar({
      matricula: newMatricula.trim() || `${Math.floor(10000 + Math.random() * 90000)}-${Math.floor(Math.random() * 9)}`,
      postoGraduacao: newPosto,
      ...(POSTOS_OFICIAIS_SET.has(newPosto) ? { quadroOficial: newQuadroOficial } : {}),
      nomeGuerra: newNomeGuerra.trim(),
      nomeCompleto: newNomeCompleto.trim(),
      situacao: newSituacao,
      funcao: newFuncao.trim(),
      contato: newContato.trim(),
      dataAdmissao: new Date().toISOString().split('T')[0],
      escalaTipo: newEscalaTipo,
      observacao: newObservacao.trim(),
    });

    // Reset fields
    setNewMatricula('');
    setNewNomeGuerra('');
    setNewNomeCompleto('');
    setNewObservacao('');
    setIsAddModalOpen(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMilitar) return;

    const isOficial = POSTOS_OFICIAIS_SET.has(editingMilitar.postoGraduacao);
    const nextQuadro = isOficial ? editingMilitar.quadroOficial || 'QOEM' : undefined;
    const autoKey = getClassificacaoAutomatica(editingMilitar.postoGraduacao, nextQuadro);
    const normalizedClassif = normalizeClassificacaoKey(
      editingMilitar.classificacaoPosto,
      nextQuadro
    );

    const cleanedUpdates: Partial<EfetivoMilitar> = {
      ...editingMilitar,
      quadroOficial: nextQuadro,
      classificacaoPosto:
        normalizedClassif && normalizedClassif !== autoKey ? normalizedClassif : undefined,
    };

    onUpdateMilitar(editingMilitar.id, cleanedUpdates);
    setEditingMilitar(null);
  };

  const exportEfetivoCSV = () => {
    const headers = 'ID,Matrícula,Posto/Grad,Nome de Guerra,Nome Completo,Situação,Função,Contato\n';
    const rows = filteredEfetivo.map(m => 
      `"${m.id}","${m.matricula}","${m.postoGraduacao}","${m.nomeGuerra}","${m.nomeCompleto}","${m.situacao}","${m.funcao}","${m.contato}"`
    ).join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `efetivo_4bpm_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleGeneratePdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const label =
        filterSituacao === 'TODAS'
          ? 'Todas as situações'
          : filterSituacao === 'ESCALADOS'
          ? 'Em Escala (Postos)'
          : filterSituacao === 'ATIVIDADE_FIM'
          ? 'Atividade Fim (Operacional)'
          : filterSituacao === 'ATIVIDADE_MEIO'
          ? 'Atividade Meio (Administrativo)'
          : filterSituacao === 'NAO_ESCALADOS'
          ? 'Não Escalados'
          : filterSituacao;
      await generateRelatorioEfetivoPdf(
        filteredEfetivo,
        efetivo.length,
        searchTerm.trim() ? `${label} | Busca: "${searchTerm.trim()}"` : label
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Controls */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
              <Users size={19} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Banco de Dados do Efetivo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Gestão completa do quadro de militares do 4º BPM — Cadastro, funções, situações operacionais e contatos.
              </p>
              <LastUpdatedBadge timestamp={lastUpdatedAt} className="mt-2" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenImportPdfModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#526782] hover:bg-[#43566E] text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <FileText size={14} />
            Importar Escala (PDF)
          </button>
          <button
            onClick={onOpenImportModal}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0F2447] hover:bg-[#173363] text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <FileSpreadsheet size={14} />
            Importar Excel
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <UserPlus size={14} />
            Novo Militar
          </button>
          <button
            onClick={() => setIsClearModalOpen(true)}
            title="Limpar toda a lista e zerar o banco de dados (0 militares)"
            className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Trash2 size={14} className="text-rose-600" />
            Limpar Efetivo
          </button>
          <button
            onClick={downloadModeloExcelEfetivo}
            title="Baixar planilha modelo de exemplo com colunas pré-formatadas"
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <FileDown size={14} />
            Modelo Excel
          </button>
          <button
            onClick={exportEfetivoCSV}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download size={14} />
            Exportar CSV
          </button>
          <button
            type="button"
            disabled={isGeneratingPdf}
            onClick={handleGeneratePdf}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <FileDown size={14} />
            {isGeneratingPdf ? 'Gerando PDF...' : 'Gerar Relatório (PDF)'}
          </button>
          <button
            onClick={() => {
              if (confirm('Deseja restaurar o banco com o efetivo padrão original do Batalhão?')) {
                onResetDefault();
              }
            }}
            title="Restaurar dados padrão"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>

      {/* Quick Battalion Readiness & Circular Distribution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-6 grid grid-cols-2 gap-3 text-xs">
          <button
            type="button"
            onClick={() => setFilterSituacao('TODAS')}
            className={`bg-white p-4 rounded-2xl border shadow-xs flex flex-col justify-between text-left transition-colors cursor-pointer ${
              filterSituacao === 'TODAS'
                ? 'border-[#0F2447]/40 ring-1 ring-[#0F2447]/15'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <span className="text-slate-500 font-medium">Efetivo Total</span>
            <span className="font-extrabold font-mono text-slate-900 text-2xl tabular-nums mt-2">
              {efetivo.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilterSituacao((prev) => (prev === 'ESCALADOS' ? 'TODAS' : 'ESCALADOS'))
            }
            className={`bg-white p-4 rounded-2xl border shadow-xs flex flex-col justify-between text-left transition-colors cursor-pointer ${
              filterSituacao === 'ESCALADOS'
                ? 'border-blue-400 ring-1 ring-blue-400/25'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <span className="text-slate-600 font-medium">Em Escala (Postos)</span>
            <span className="font-extrabold font-mono text-[#0F2447] text-2xl tabular-nums mt-2">
              {snapshotMetrics.efetivoDisponivel}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilterSituacao((prev) => (prev === 'À Disposição' ? 'TODAS' : 'À Disposição'))
            }
            className={`bg-white p-4 rounded-2xl border shadow-xs flex flex-col justify-between text-left transition-colors cursor-pointer ${
              filterSituacao === 'À Disposição'
                ? 'border-slate-400 ring-1 ring-slate-400/25'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <span className="text-slate-600 font-medium">À Disposição</span>
            <span className="font-extrabold font-mono text-slate-800 text-2xl tabular-nums mt-2">
              {snapshotMetrics.aDisposicaoCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilterSituacao((prev) => (prev === 'AFASTADOS' ? 'TODAS' : 'AFASTADOS'))
            }
            className={`bg-white p-4 rounded-2xl border shadow-xs flex flex-col justify-between text-left transition-colors cursor-pointer ${
              filterSituacao === 'AFASTADOS'
                ? 'border-amber-400 ring-1 ring-amber-400/25'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <span className="text-amber-700 font-medium">Afastados (LTS/Férias/Jud.)</span>
            <span className="font-extrabold font-mono text-amber-800 text-2xl tabular-nums mt-2">
              {afastadosEfetivoCount}
            </span>
          </button>
        </div>

        {/* Gráfico Circular: Distribuição Geral do Efetivo */}
        <div className="lg:col-span-6 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Distribuição Geral do Efetivo
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {efetivo.length} militares
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-around gap-5 pt-3">
            <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                {totalDonut === 0 ? (
                  <circle
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="22"
                  />
                ) : (
                  donutSegments.map((seg) => (
                    <circle
                      key={seg.key}
                      cx="70"
                      cy="70"
                      r={seg.radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredSlice === seg.key ? 25 : 22}
                      strokeDasharray={seg.strokeDasharray}
                      strokeDashoffset={seg.strokeDashoffset}
                      strokeLinecap="butt"
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredSlice(seg.key)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      onClick={() =>
                        setFilterSituacao((prev) =>
                          prev === seg.filterValue ? 'TODAS' : seg.filterValue
                        )
                      }
                    />
                  ))
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
                <span className="text-xl font-extrabold text-slate-900 tabular-nums leading-none">
                  {hoveredItem ? hoveredItem.value : efetivo.length}
                </span>
                <span className="text-[10px] font-medium text-slate-500 mt-0.5 truncate max-w-[78px]">
                  {hoveredItem ? hoveredItem.label : 'Efetivo'}
                </span>
                {hoveredItem && totalDonut > 0 && (
                  <span className="text-[10px] font-mono font-semibold text-slate-400 tabular-nums">
                    {Math.round((hoveredItem.value / totalDonut) * 100)}%
                  </span>
                )}
              </div>
            </div>

            <div className="w-full sm:w-auto flex-1 max-w-[260px] space-y-1.5">
              {distributionData.map((item) => {
                const pct =
                  totalDonut > 0 ? Math.round((item.value / totalDonut) * 100) : 0;
                const isActiveFilter = filterSituacao === item.filterValue;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setHoveredSlice(item.key)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    onClick={() =>
                      setFilterSituacao((prev) =>
                        prev === item.filterValue ? 'TODAS' : item.filterValue
                      )
                    }
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer ${
                      isActiveFilter
                        ? 'bg-slate-100 text-slate-900 font-semibold'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold shrink-0">
                      {item.value}{' '}
                      <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-line shadow-xs grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" size={16} />
          <input
            type="text"
            placeholder="Buscar por nome de guerra, nome completo, matrícula, posto..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-line/60 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 font-sans"
          />
        </div>

        <div>
          <select
            value={filterSituacao}
            onChange={(e) => setFilterSituacao(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-line/60 rounded-xl text-xs focus:outline-hidden font-sans cursor-pointer text-ink font-semibold"
          >
            <option value="TODAS">Escala / Situação: Todas</option>
            <option value="ESCALADOS">★ Em Posto na Escala</option>
            <option value="ATIVIDADE_FIM">★ Atividade Fim (Operacional)</option>
            <option value="ATIVIDADE_MEIO">★ Atividade Meio (Administrativo)</option>
            <option value="AFASTADOS">★ Afastados (LTS / Férias / Dec. Judicial)</option>
            <optgroup label="Situação Fora da Escala">
              <option value="À Disposição">À Disposição (Disponíveis)</option>
              <option value="LTS">LTS / Dispensas Médicas</option>
              <option value="Férias">Férias</option>
              <option value="Decisão Judicial">Decisão Judicial</option>
            </optgroup>
            <optgroup label="Postos na escala do Batalhão">
              {POSTOS_ESCALA_BATALHAO.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/* Efetivo Directory Table / Cards */}
      <div className="bg-white rounded-2xl border border-line shadow-xs overflow-hidden">
        <div className="p-4 border-b border-line flex items-center justify-between text-xs font-mono text-ink/60">
          <span>Exibindo <strong>{filteredEfetivo.length}</strong> de <strong>{efetivo.length}</strong> militares</span>
          <span>Atualizado em tempo real</span>
        </div>

        <div className="divide-y divide-line/60">
          {filteredEfetivo.map((militar) => (
            <div 
              key={militar.id}
              className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              {/* Left Column: Soldier Identity */}
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-950/10 text-emerald-950 flex items-center justify-center font-bold text-xs font-mono shrink-0">
                  {militar.postoGraduacao}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-ink text-sm sm:text-base uppercase tracking-tight">
                      {militar.postoGraduacao} {militar.nomeGuerra}
                    </h3>
                    {POSTOS_OFICIAIS_SET.has(militar.postoGraduacao) && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          militar.quadroOficial === 'QOE'
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : militar.quadroOficial === 'QOEM'
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {militar.quadroOficial || 'QOEM/QOE'}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                      Matr: {militar.matricula}
                    </span>
                  </div>
                  <p className="text-xs text-ink/60 font-sans mt-0.5">
                    {militar.nomeCompleto}
                  </p>
                  <p className="text-[10px] text-ink/50 font-mono mt-0.5">
                    Função: <strong className="text-ink/70">{militar.funcao}</strong>
                  </p>
                </div>
              </div>

              {/* Right Column: Status, Contact, Actions */}
              <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 self-stretch md:self-auto border-t md:border-t-0 pt-2 md:pt-0 border-line/40">
                {/* Local na Escala / Situação (Substitui o antigo campo em verde) */}
                <div className="relative">
                  <select
                    value={militar.situacao}
                    onChange={(e) => {
                      if (e.target.value === '__CUSTOM__') {
                        const custom = prompt('Informe o local/posto na escala para este militar:', militar.situacao);
                        if (custom && custom.trim()) {
                          onUpdateMilitar(militar.id, { situacao: custom.trim() });
                        }
                      } else {
                        onUpdateMilitar(militar.id, { situacao: e.target.value });
                      }
                    }}
                    title="Local na escala ou situação atual do militar"
                    className={`text-xs font-bold font-mono px-3 py-1.5 rounded-xl border cursor-pointer focus:outline-hidden transition-all shadow-2xs max-w-[220px] truncate ${
                      isAfastado(militar.situacao)
                        ? isDecisaoJudicial(militar.situacao)
                          ? 'bg-purple-50 text-purple-900 border-purple-300'
                          : militar.situacao.toLowerCase().includes('lts')
                          ? 'bg-rose-50 text-rose-900 border-rose-300'
                          : 'bg-amber-50 text-amber-900 border-amber-300'
                        : isADisposicao(militar.situacao)
                        ? 'bg-slate-100 text-slate-800 border-slate-300'
                        : 'bg-emerald-50 text-emerald-950 border-emerald-400 ring-1 ring-emerald-400/30'
                    }`}
                  >
                    <optgroup label="Situação Fora da Escala">
                      <option value="À Disposição">À Disposição</option>
                      <option value="LTS">LTS (Licença Saúde)</option>
                      <option value="Férias">Férias</option>
                      <option value="Decisão Judicial">Decisão Judicial</option>
                    </optgroup>
                    <optgroup label="Postos na escala do Batalhão">
                      {!POSTOS_ESCALA_BATALHAO.includes(militar.situacao) && !SITUACOES_FORA_ESCALA.includes(militar.situacao) && (
                        <option value={militar.situacao}>{militar.situacao}</option>
                      )}
                      {POSTOS_ESCALA_BATALHAO.map(p => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </optgroup>
                    <option value="__CUSTOM__">✏️ Outro Posto / Personalizado...</option>
                  </select>
                </div>

                <div className="text-right hidden sm:block">
                  <span className="text-[11px] font-mono text-ink/60 flex items-center gap-1">
                    <Phone size={11} /> {militar.contato}
                  </span>
                  <span className="text-[9px] font-mono text-ink/40">
                    Escala: {militar.escalaTipo}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingMilitar(militar)}
                    title="Editar dados do militar"
                    className="p-2 text-ink/60 hover:text-emerald-950 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    <Edit size={16} />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Excluir o militar ${militar.postoGraduacao} ${militar.nomeGuerra} do banco?`)) {
                        onDeleteMilitar(militar.id);
                      }
                    }}
                    title="Excluir militar"
                    className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {filteredEfetivo.length === 0 && (
            <div className="p-12 text-center text-ink/50 text-xs">
              {efetivo.length === 0 ? (
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-900 border border-blue-200 flex items-center justify-center mx-auto">
                    <Users size={24} />
                  </div>
                  <h4 className="text-sm font-bold text-ink">Banco de Dados Vazio (0 Militares)</h4>
                  <p className="text-xs text-ink/60">
                    Nenhum militar cadastrado no sistema. A lista anterior foi limpa com sucesso. Você pode importar sua planilha Excel com o efetivo ou restaurar a base original de demonstração.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      onClick={onOpenImportModal}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-950 hover:bg-blue-900 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <FileSpreadsheet size={14} />
                      Importar Excel
                    </button>
                    <button
                      onClick={onResetDefault}
                      className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-ink rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      Restaurar Padrão
                    </button>
                  </div>
                </div>
              ) : (
                <span className="italic">Nenhum militar encontrado com os filtros selecionados.</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Confirmar Limpeza Total do Banco */}
      {isClearModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-line space-y-4 my-8">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertCircle size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">
                  Limpar Todo o Banco de Dados?
                </h3>
                <p className="text-xs text-ink/60 mt-1">
                  Esta ação excluirá permanentemente todos os <strong>{efetivo.length} militares</strong> cadastrados ou importados anteriormente.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
              <span className="font-bold flex items-center gap-1.5">
                <Trash2 size={13} className="text-rose-600" />
                O sistema ficará com 0 militares
              </span>
              <p className="text-[11px] leading-relaxed opacity-90">
                Toda a lista atual será esvaziada. Você poderá em seguida realizar uma nova importação limpa via planilha Excel ou PDF.
              </p>
            </div>

            <label className="flex items-center gap-2 p-3 rounded-xl border border-line bg-slate-50 text-xs font-semibold text-ink cursor-pointer hover:bg-slate-100/70 transition-colors">
              <input
                type="checkbox"
                checked={clearFeriasChecked}
                onChange={(e) => setClearFeriasChecked(e.target.checked)}
                className="w-4 h-4 rounded text-blue-900 focus:ring-blue-900"
              />
              <span>Limpar também a lista e previsões de férias vinculadas</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setIsClearModalOpen(false)}
                className="px-4 py-2 border border-line rounded-xl text-xs font-semibold text-ink hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAllEfetivo(clearFeriasChecked);
                  setIsClearModalOpen(false);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
              >
                <Trash2 size={14} />
                Sim, Limpar Todo o Efetivo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adicionar Novo Militar */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-line space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <UserPlus size={18} className="text-emerald-800" />
                Cadastrar Novo Militar no Efetivo
              </h3>
              <button 
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg cursor-pointer text-ink/50"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Posto / Graduação</label>
                  <select
                    value={newPosto}
                    onChange={(e) => setNewPosto(e.target.value as PostoGraduacao)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  >
                    {POSTOS_LIST.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-ink/70 block mb-1">Matrícula / RE</label>
                  <input
                    type="text"
                    placeholder="Ex: 12345-6"
                    value={newMatricula}
                    onChange={(e) => setNewMatricula(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>
              </div>

              {POSTOS_OFICIAIS_SET.has(newPosto) && (
                <div>
                  <label className="font-bold text-ink/70 block mb-1">
                    Quadro do Oficial (QOEM / QOE)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['QOEM', 'QOE'] as QuadroOficial[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setNewQuadroOficial(q)}
                        className={`py-2 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                          newQuadroOficial === q
                            ? q === 'QOEM'
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-teal-600 text-white border-teal-600'
                            : 'bg-slate-50 text-slate-700 border-line hover:bg-slate-100'
                        }`}
                      >
                        {q === 'QOEM' ? 'QOEM (Estado-Maior)' : 'QOE (Especialistas)'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-ink/70 block mb-1">Nome de Guerra (como chamado na tropa)</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: SILVA, SARGENTO COSTA"
                  value={newNomeGuerra}
                  onChange={(e) => setNewNomeGuerra(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-ink/70 block mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: JOSÉ DA SILVA SANTOS"
                  value={newNomeCompleto}
                  onChange={(e) => setNewNomeCompleto(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-ink/70 block mb-1">Local na Escala / Situação</label>
                <select
                  value={newSituacao}
                  onChange={(e) => {
                    if (e.target.value === '__CUSTOM__') {
                      const custom = prompt('Digite o posto ou local na escala:');
                      if (custom && custom.trim()) setNewSituacao(custom.trim());
                    } else {
                      setNewSituacao(e.target.value);
                    }
                  }}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg font-mono"
                >
                  <optgroup label="Situação Fora da Escala">
                    <option value="À Disposição">À Disposição</option>
                    <option value="LTS">LTS (Licença Saúde)</option>
                    <option value="Férias">Férias</option>
                    <option value="Decisão Judicial">Decisão Judicial</option>
                  </optgroup>
                  <optgroup label="Postos na escala do Batalhão">
                    {!POSTOS_ESCALA_BATALHAO.includes(newSituacao) && !SITUACOES_FORA_ESCALA.includes(newSituacao) && (
                      <option value={newSituacao}>{newSituacao}</option>
                    )}
                    {POSTOS_ESCALA_BATALHAO.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </optgroup>
                  <option value="__CUSTOM__">✏️ Outro Posto / Personalizado...</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Função Principal</label>
                  <input
                    type="text"
                    value={newFuncao}
                    onChange={(e) => setNewFuncao(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>

                <div>
                  <label className="font-bold text-ink/70 block mb-1">Telefone / Contato</label>
                  <input
                    type="text"
                    value={newContato}
                    onChange={(e) => setNewContato(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Tipo de Escala Ordinária</label>
                  <select
                    value={newEscalaTipo}
                    onChange={(e) => setNewEscalaTipo(e.target.value as EscalaTipo)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  >
                    <option value="SOLO">Solo (12h)</option>
                    <option value="FT">Força Tática</option>
                    <option value="24H">24 Horas</option>
                    <option value="ADMIN">Administrativo</option>
                    <option value="EXPEDIENTE">Expediente Batalhão</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Observações</label>
                  <input
                    type="text"
                    placeholder="Opcional"
                    value={newObservacao}
                    onChange={(e) => setNewObservacao(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-line rounded-xl text-ink font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0F2447] text-white rounded-xl font-bold hover:bg-[#173363] cursor-pointer"
                >
                  Salvar Militar no Banco
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Militar */}
      {editingMilitar && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-line space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Edit size={18} className="text-emerald-800" />
                Editar Dados do Militar
              </h3>
              <button 
                onClick={() => setEditingMilitar(null)}
                className="p-1 hover:bg-slate-100 rounded-lg cursor-pointer text-ink/50"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Posto / Graduação</label>
                  <select
                    value={editingMilitar.postoGraduacao}
                    onChange={(e) => {
                      const nextPosto = e.target.value as PostoGraduacao;
                      const isNextOficial = POSTOS_OFICIAIS_SET.has(nextPosto);
                      setEditingMilitar({
                        ...editingMilitar,
                        postoGraduacao: nextPosto,
                        quadroOficial: isNextOficial
                          ? editingMilitar.quadroOficial || 'QOEM'
                          : undefined,
                      });
                    }}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  >
                    {POSTOS_LIST.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-ink/70 block mb-1">Matrícula</label>
                  <input
                    type="text"
                    value={editingMilitar.matricula}
                    onChange={(e) => setEditingMilitar({ ...editingMilitar, matricula: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>
              </div>

              {POSTOS_OFICIAIS_SET.has(editingMilitar.postoGraduacao) && (
                <div>
                  <label className="font-bold text-ink/70 block mb-1">
                    Quadro do Oficial (QOEM / QOE)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['QOEM', 'QOE'] as QuadroOficial[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() =>
                          setEditingMilitar({ ...editingMilitar, quadroOficial: q })
                        }
                        className={`py-2 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                          editingMilitar.quadroOficial === q
                            ? q === 'QOEM'
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-teal-600 text-white border-teal-600'
                            : 'bg-slate-50 text-slate-700 border-line hover:bg-slate-100'
                        }`}
                      >
                        {q === 'QOEM' ? 'QOEM (Estado-Maior)' : 'QOE (Especialistas)'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-ink/70 block mb-1">Nome de Guerra</label>
                <input
                  type="text"
                  required
                  value={editingMilitar.nomeGuerra}
                  onChange={(e) => setEditingMilitar({ ...editingMilitar, nomeGuerra: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-ink/70 block mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={editingMilitar.nomeCompleto}
                  onChange={(e) => setEditingMilitar({ ...editingMilitar, nomeCompleto: e.target.value })}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-ink/70 block mb-1">Local na Escala / Situação</label>
                <select
                  value={editingMilitar.situacao}
                  onChange={(e) => {
                    if (e.target.value === '__CUSTOM__') {
                      const custom = prompt('Digite o posto ou local na escala:', editingMilitar.situacao);
                      if (custom && custom.trim()) {
                        setEditingMilitar({ ...editingMilitar, situacao: custom.trim() });
                      }
                    } else {
                      setEditingMilitar({ ...editingMilitar, situacao: e.target.value });
                    }
                  }}
                  className="w-full p-2 bg-slate-50 border border-line rounded-lg font-mono"
                >
                  <optgroup label="Situação Fora da Escala">
                    <option value="À Disposição">À Disposição</option>
                    <option value="LTS">LTS (Licença Saúde)</option>
                    <option value="Férias">Férias</option>
                    <option value="Decisão Judicial">Decisão Judicial</option>
                  </optgroup>
                  <optgroup label="Postos na escala do Batalhão">
                    {!POSTOS_ESCALA_BATALHAO.includes(editingMilitar.situacao) && !SITUACOES_FORA_ESCALA.includes(editingMilitar.situacao) && (
                      <option value={editingMilitar.situacao}>{editingMilitar.situacao}</option>
                    )}
                    {POSTOS_ESCALA_BATALHAO.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </optgroup>
                  <option value="__CUSTOM__">✏️ Outro Posto / Personalizado...</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-ink/70 block mb-1">Função</label>
                  <input
                    type="text"
                    value={editingMilitar.funcao}
                    onChange={(e) => setEditingMilitar({ ...editingMilitar, funcao: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>

                <div>
                  <label className="font-bold text-ink/70 block mb-1">Contato</label>
                  <input
                    type="text"
                    value={editingMilitar.contato}
                    onChange={(e) => setEditingMilitar({ ...editingMilitar, contato: e.target.value })}
                    className="w-full p-2 bg-slate-50 border border-line rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-line">
                <button
                  type="button"
                  onClick={() => setEditingMilitar(null)}
                  className="px-4 py-2 border border-line rounded-xl text-ink font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0F2447] text-white rounded-xl font-bold hover:bg-[#173363] cursor-pointer"
                >
                  Atualizar Dados
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
