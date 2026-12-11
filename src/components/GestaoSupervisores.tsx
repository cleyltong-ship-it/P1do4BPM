import React, { useMemo, useState } from 'react';
import {
  Shield,
  Plus,
  Calendar,
  Clock,
  Search,
  RefreshCw,
  CheckCircle2,
  History,
  Trash2,
  Edit3,
  X,
  UserPlus,
  Award,
  AlertCircle,
  Check,
  FileDown,
} from 'lucide-react';
import { EfetivoMilitar, PostoGraduacao, SupervisorOficial } from '../types';
import {
  POSTOS_SUPERVISORES,
  calcularDiasSemOperacao,
  isComandanteOuSubcomandante,
} from '../services/supervisoresDatabase';
import { generateRelatorioSupervisoresPdf } from '../services/pdfReportService';
import { LastUpdatedBadge } from './LastUpdatedBadge';

interface GestaoSupervisoresProps {
  supervisores: SupervisorOficial[];
  efetivo: EfetivoMilitar[];
  lastUpdatedAt?: Date | null;
  onAddOficial: (
    oficial: Omit<SupervisorOficial, 'id' | 'historicoOperacoes' | 'criadoEm'>
  ) => void;
  onUpdateOficial: (id: string, updates: Partial<SupervisorOficial>) => void;
  onDeleteOficial: (id: string) => void;
  onRegistrarOperacao: (
    supervisorIds: string[],
    nomeOperacao: string,
    data: string,
    observacao?: string
  ) => void;
  onRemoverOperacao: (supervisorId: string, operacaoId: string) => void;
  onSyncFromEfetivo: () => void;
}

const OPERACOES_SUGERIDAS = [
  'Operação Saturação',
  'Operação Lei Seca',
  'Operação Impacto',
  'Operação Visibilidade',
  'Operação Fechamento de Bares',
  'Operação Cerco Total',
  'Operação Transporte Seguro',
];

const POSTO_PESO: Record<string, number> = {
  Cel: 1,
  'Ten-Cel': 2,
  Maj: 3,
  Cap: 4,
  '1º Ten': 5,
  '2º Ten': 6,
  Subten: 7,
};

export const GestaoSupervisores: React.FC<GestaoSupervisoresProps> = ({
  supervisores,
  efetivo,
  lastUpdatedAt,
  onAddOficial,
  onUpdateOficial,
  onDeleteOficial,
  onRegistrarOperacao,
  onRemoverOperacao,
  onSyncFromEfetivo,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'ativos' | 'inativos' | 'sem_registro'>('todos');
  const [sortBy, setSortBy] = useState<'dias' | 'recente' | 'posto' | 'nome'>('dias');
  const [viewMode, setViewMode] = useState<'quadro' | 'historico'>('quadro');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modal: Registrar Operação
  const [isOpModalOpen, setIsOpModalOpen] = useState(false);
  const [opTargetIds, setOpTargetIds] = useState<string[]>([]);
  const [opNome, setOpNome] = useState('');
  const [opData, setOpData] = useState(() => new Date().toISOString().split('T')[0]);
  const [opObs, setOpObs] = useState('');
  const [opError, setOpError] = useState<string | null>(null);

  // Modal: Cadastrar / Editar Oficial
  const [isOficialModalOpen, setIsOficialModalOpen] = useState(false);
  const [editingOficial, setEditingOficial] = useState<SupervisorOficial | null>(null);
  const [formPosto, setFormPosto] = useState<PostoGraduacao>('1º Ten');
  const [formMatricula, setFormMatricula] = useState('');
  const [formNomeGuerra, setFormNomeGuerra] = useState('');
  const [formNomeCompleto, setFormNomeCompleto] = useState('');
  const [formFuncao, setFormFuncao] = useState('Supervisor de Policiamento');
  const [formContato, setFormContato] = useState('(82) 988');
  const [formAtivo, setFormAtivo] = useState(true);
  const [formUltimaOpNome, setFormUltimaOpNome] = useState('');
  const [formUltimaOpData, setFormUltimaOpData] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Modal: Histórico de um Oficial
  const [historyOficialId, setHistoryOficialId] = useState<string | null>(null);

  // Confirmação inline de remoção
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Modal: Incluir Subtenentes do Efetivo
  const [isSubtenModalOpen, setIsSubtenModalOpen] = useState(false);
  const [subtenSearch, setSubtenSearch] = useState('');

  const subtenentesEfetivo = useMemo(
    () =>
      efetivo
        .filter((m) => m.postoGraduacao === 'Subten')
        .sort((a, b) =>
          (a.nomeGuerra || a.nomeCompleto).localeCompare(b.nomeGuerra || b.nomeCompleto, 'pt-BR')
        ),
    [efetivo]
  );

  const findSupervisorForSubten = (m: EfetivoMilitar): SupervisorOficial | undefined => {
    const mat = (m.matricula || '').trim().toLowerCase();
    const nome = (m.nomeGuerra || '').trim().toUpperCase();
    return supervisores.find(
      (s) =>
        (mat && s.matricula.trim().toLowerCase() === mat) ||
        (s.postoGraduacao === 'Subten' && nome && s.nomeGuerra.trim().toUpperCase() === nome)
    );
  };

  const subtenIncludedCount = useMemo(
    () => subtenentesEfetivo.filter((m) => Boolean(findSupervisorForSubten(m))).length,
    [subtenentesEfetivo, supervisores]
  );

  const filteredSubtenentes = useMemo(() => {
    const q = subtenSearch.trim().toLowerCase();
    if (!q) return subtenentesEfetivo;
    return subtenentesEfetivo.filter(
      (m) =>
        (m.nomeGuerra || '').toLowerCase().includes(q) ||
        (m.nomeCompleto || '').toLowerCase().includes(q) ||
        (m.matricula || '').toLowerCase().includes(q) ||
        (m.funcao || '').toLowerCase().includes(q)
    );
  }, [subtenentesEfetivo, subtenSearch]);

  const handleIncludeSubtenente = (m: EfetivoMilitar) => {
    if (findSupervisorForSubten(m)) return;
    const ativo = ![
      'lts',
      'férias',
      'ferias',
      'à disposição',
      'a disposicao',
      'dispensa',
      'decisão judicial',
      'decisao judicial',
      'licença',
      'licenca',
    ].some((st) => (m.situacao || '').toLowerCase().includes(st));
    onAddOficial({
      matricula: m.matricula || `ST-${Math.floor(10000 + Math.random() * 90000)}`,
      postoGraduacao: 'Subten',
      nomeGuerra: m.nomeGuerra || m.nomeCompleto.split(' ')[0] || 'SUBTENENTE',
      nomeCompleto: m.nomeCompleto || m.nomeGuerra || 'SUBTENENTE',
      funcao: m.funcao || 'Supervisor de Policiamento',
      contato: m.contato || '',
      ativoNaEscala: ativo,
    });
  };

  const historyOficial = useMemo(
    () => supervisores.find((s) => s.id === historyOficialId) || null,
    [supervisores, historyOficialId]
  );

  const formatDateBR = (iso?: string) => {
    if (!iso) return '—';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  const formatDiasLabel = (dias: number | null) => {
    if (dias === null) return 'Sem registro';
    if (dias === 0) return 'Hoje (0 dias)';
    if (dias === 1) return '1 dia';
    if (dias < 0) return `Agendada (em ${Math.abs(dias)}d)`;
    return `${dias} dias`;
  };

  // Ordenação e filtro dos supervisores
  const filteredSupervisores = useMemo(() => {
    const filtered = supervisores.filter((s) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matches =
          s.nomeGuerra.toLowerCase().includes(q) ||
          s.nomeCompleto.toLowerCase().includes(q) ||
          s.matricula.toLowerCase().includes(q) ||
          s.postoGraduacao.toLowerCase().includes(q) ||
          (s.ultimaOperacaoNome || '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      if (statusFilter === 'ativos' && !s.ativoNaEscala) return false;
      if (statusFilter === 'inativos' && s.ativoNaEscala) return false;
      if (statusFilter === 'sem_registro' && s.ultimaOperacaoData) return false;

      return true;
    });

    return [...filtered].sort((a, b) => {
      const diasA = calcularDiasSemOperacao(a.ultimaOperacaoData);
      const diasB = calcularDiasSemOperacao(b.ultimaOperacaoData);

      if (sortBy === 'dias') {
        // Sem registro tem prioridade máxima (nunca foi escalado), seguido de maior nº de dias
        if (diasA === null && diasB === null) {
          return (POSTO_PESO[a.postoGraduacao] || 99) - (POSTO_PESO[b.postoGraduacao] || 99);
        }
        if (diasA === null) return -1;
        if (diasB === null) return 1;
        return diasB - diasA;
      }

      if (sortBy === 'recente') {
        if (!a.ultimaOperacaoData && !b.ultimaOperacaoData) return 0;
        if (!a.ultimaOperacaoData) return 1;
        if (!b.ultimaOperacaoData) return -1;
        return b.ultimaOperacaoData.localeCompare(a.ultimaOperacaoData);
      }

      if (sortBy === 'posto') {
        const diff = (POSTO_PESO[a.postoGraduacao] || 99) - (POSTO_PESO[b.postoGraduacao] || 99);
        if (diff !== 0) return diff;
        return a.nomeGuerra.localeCompare(b.nomeGuerra);
      }

      return a.nomeGuerra.localeCompare(b.nomeGuerra);
    });
  }, [supervisores, searchTerm, statusFilter, sortBy]);

  // Métricas resumidas
  const kpis = useMemo(() => {
    const ativos = supervisores.filter((s) => s.ativoNaEscala);
    const totalOperacoes = supervisores.reduce(
      (acc, s) => acc + (s.historicoOperacoes?.length || (s.ultimaOperacaoData ? 1 : 0)),
      0
    );

    // Maior tempo sem operação entre os ativos
    let maiorEsperaDias: number | null = null;
    let proximoSugerido: SupervisorOficial | null = null;

    const ativosOrdenados = [...ativos].sort((a, b) => {
      const dA = calcularDiasSemOperacao(a.ultimaOperacaoData);
      const dB = calcularDiasSemOperacao(b.ultimaOperacaoData);
      if (dA === null && dB === null) return 0;
      if (dA === null) return -1;
      if (dB === null) return 1;
      return dB - dA;
    });

    if (ativosOrdenados.length > 0) {
      proximoSugerido = ativosOrdenados[0];
      const diasValidos = ativos
        .map((s) => calcularDiasSemOperacao(s.ultimaOperacaoData))
        .filter((d): d is number => d !== null && d >= 0);
      if (diasValidos.length > 0) {
        maiorEsperaDias = Math.max(...diasValidos);
      }
    }

    return {
      totalOficiais: supervisores.length,
      ativosCount: ativos.length,
      totalOperacoes,
      maiorEsperaDias,
      proximoSugerido,
    };
  }, [supervisores]);

  // Linha do tempo consolidada de todas as operações
  const historicoGeral = useMemo(() => {
    const rows: {
      operacaoId: string;
      supervisorId: string;
      posto: string;
      nomeGuerra: string;
      nomeOperacao: string;
      data: string;
      observacao?: string;
    }[] = [];

    supervisores.forEach((s) => {
      (s.historicoOperacoes || []).forEach((op) => {
        rows.push({
          operacaoId: op.id,
          supervisorId: s.id,
          posto: s.postoGraduacao,
          nomeGuerra: s.nomeGuerra,
          nomeOperacao: op.nomeOperacao,
          data: op.data,
          observacao: op.observacao,
        });
      });
    });

    return rows.sort((a, b) => b.data.localeCompare(a.data));
  }, [supervisores]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openOpModalFor = (ids: string[]) => {
    const validIds = ids.length > 0 ? ids : supervisores.filter((s) => s.ativoNaEscala).slice(0, 1).map((s) => s.id);
    setOpTargetIds(validIds);
    setOpNome('');
    setOpData(new Date().toISOString().split('T')[0]);
    setOpObs('');
    setOpError(null);
    setIsOpModalOpen(true);
  };

  const handleSaveOperacao = (e: React.FormEvent) => {
    e.preventDefault();
    if (opTargetIds.length === 0) {
      setOpError('Selecione ao menos um oficial supervisor.');
      return;
    }
    if (!opNome.trim()) {
      setOpError('Informe o nome da operação.');
      return;
    }
    if (!opData) {
      setOpError('Informe a data da operação.');
      return;
    }

    onRegistrarOperacao(opTargetIds, opNome, opData, opObs);
    setIsOpModalOpen(false);
    setSelectedIds([]);
  };

  const openAddOficial = () => {
    setEditingOficial(null);
    setFormPosto('1º Ten');
    setFormMatricula('');
    setFormNomeGuerra('');
    setFormNomeCompleto('');
    setFormFuncao('Supervisor de Policiamento');
    setFormContato('(82) 988');
    setFormAtivo(true);
    setFormUltimaOpNome('');
    setFormUltimaOpData('');
    setFormError(null);
    setIsOficialModalOpen(true);
  };

  const openEditOficial = (of: SupervisorOficial) => {
    setEditingOficial(of);
    setFormPosto(of.postoGraduacao);
    setFormMatricula(of.matricula);
    setFormNomeGuerra(of.nomeGuerra);
    setFormNomeCompleto(of.nomeCompleto);
    setFormFuncao(of.funcao);
    setFormContato(of.contato);
    setFormAtivo(of.ativoNaEscala);
    setFormUltimaOpNome(of.ultimaOperacaoNome || '');
    setFormUltimaOpData(of.ultimaOperacaoData || '');
    setFormError(null);
    setIsOficialModalOpen(true);
  };

  const handleSaveOficial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNomeGuerra.trim() || !formNomeCompleto.trim()) {
      setFormError('Preencha o Nome de Guerra e o Nome Completo.');
      return;
    }

    if (isComandanteOuSubcomandante({ funcao: formFuncao, nomeGuerra: formNomeGuerra })) {
      setFormError(
        'O Comandante e o Subcomandante da unidade não concorrem à escala de Supervisor.'
      );
      return;
    }

    if (editingOficial) {
      onUpdateOficial(editingOficial.id, {
        postoGraduacao: formPosto,
        matricula: formMatricula.trim(),
        nomeGuerra: formNomeGuerra.toUpperCase().trim(),
        nomeCompleto: formNomeCompleto.toUpperCase().trim(),
        funcao: formFuncao.trim(),
        contato: formContato.trim(),
        ativoNaEscala: formAtivo,
      });
    } else {
      onAddOficial({
        matricula:
          formMatricula.trim() ||
          `${Math.floor(10000 + Math.random() * 90000)}-${Math.floor(Math.random() * 9)}`,
        postoGraduacao: formPosto,
        nomeGuerra: formNomeGuerra,
        nomeCompleto: formNomeCompleto,
        funcao: formFuncao.trim() || 'Oficial Supervisor',
        contato: formContato.trim(),
        ativoNaEscala: formAtivo,
        ultimaOperacaoNome: formUltimaOpNome.trim() || undefined,
        ultimaOperacaoData: formUltimaOpData || undefined,
      });
    }

    setIsOficialModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Módulo */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <Shield size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Supervisores &amp; Controle de Operações
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Oficiais e Subtenentes incluídos concorrentes à escala de Supervisor (exceto Comandante e Subcomandante) · Controle de operações e dias sem escalação
            </p>
            <LastUpdatedBadge timestamp={lastUpdatedAt} className="mt-2" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openOpModalFor(selectedIds)}
            className="px-4 py-2 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Calendar size={14} />
            <span>
              Registrar Operação{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={openAddOficial}
            className="px-4 py-2 rounded-xl bg-[#526782] hover:bg-[#43566E] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus size={14} />
            <span>Cadastrar Supervisor</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubtenSearch('');
              setIsSubtenModalOpen(true);
            }}
            title="Selecionar Subtenentes (ST) do efetivo do batalhão para concorrer à escala de Supervisor"
            className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus size={13} />
            <span>
              Incluir Subtenentes (ST)
              {subtenentesEfetivo.length > 0
                ? ` (${subtenIncludedCount}/${subtenentesEfetivo.length})`
                : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onSyncFromEfetivo}
            title="Importar oficiais elegíveis cadastrados na aba Efetivo (exceto Comandante e Subcomandante)"
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw size={13} />
            <span>Sincronizar Efetivo</span>
          </button>

          <button
            type="button"
            disabled={isGeneratingPdf}
            onClick={async () => {
              setIsGeneratingPdf(true);
              try {
                await generateRelatorioSupervisoresPdf(filteredSupervisores, historicoGeral, kpis);
              } finally {
                setIsGeneratingPdf(false);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-[#0F2447] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown size={14} />
            <span>{isGeneratingPdf ? 'Gerando PDF...' : 'Gerar Relatório (PDF)'}</span>
          </button>
        </div>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Supervisores Concorrentes</span>
            <Shield size={15} className="text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.totalOficiais}
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {kpis.ativosCount} ativos na escala
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Maior Tempo Sem Operação</span>
            <Clock size={15} className="text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.maiorEsperaDias !== null ? `${kpis.maiorEsperaDias}d` : '—'}
            </span>
            <span className="text-[11px] text-slate-500">
              {kpis.maiorEsperaDias !== null ? 'desde a última' : 'sem operações ainda'}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Operações Registradas</span>
            <CheckCircle2 size={15} className="text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {kpis.totalOperacoes}
            </span>
            <span className="text-[11px] text-slate-500">escalas acumuladas</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Próximo Sugerido</span>
            <Award size={15} className="text-blue-700" />
          </div>
          <div className="mt-2">
            {kpis.proximoSugerido ? (
              <div className="truncate">
                <span className="text-sm font-bold text-slate-900 uppercase block truncate">
                  {kpis.proximoSugerido.postoGraduacao} {kpis.proximoSugerido.nomeGuerra}
                </span>
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {formatDiasLabel(calcularDiasSemOperacao(kpis.proximoSugerido.ultimaOperacaoData))}
                </span>
              </div>
            ) : (
              <span className="text-sm text-slate-400">Nenhum oficial ativo</span>
            )}
          </div>
        </div>
      </div>

      {/* Barra de Filtros e Alternância de Visualização */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar oficial, matrícula ou operação..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
            />
          </div>

          {viewMode === 'quadro' && (
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 cursor-pointer focus:outline-hidden"
              >
                <option value="todos">Todos os oficiais</option>
                <option value="ativos">Ativos na escala</option>
                <option value="inativos">Temporariamente fora</option>
                <option value="sem_registro">Sem operação registrada</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 cursor-pointer focus:outline-hidden"
              >
                <option value="dias">Ordenar: Mais dias sem operação</option>
                <option value="recente">Ordenar: Operação mais recente</option>
                <option value="posto">Ordenar: Antiguidade (Posto)</option>
                <option value="nome">Ordenar: Nome de Guerra</option>
              </select>
            </div>
          )}
        </div>

        {/* Toggle Quadro vs Histórico */}
        <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80 text-xs font-semibold shrink-0 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('quadro')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'quadro'
                ? 'bg-[#0F2447] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Quadro de Supervisores ({filteredSupervisores.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('historico')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              viewMode === 'historico'
                ? 'bg-[#0F2447] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History size={13} />
            <span>Histórico de Operações ({historicoGeral.length})</span>
          </button>
        </div>
      </div>

      {/* Conteúdo Principal */}
      {viewMode === 'quadro' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {filteredSupervisores.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredSupervisores.length > 0 &&
                          filteredSupervisores.every((s) => selectedIds.includes(s.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(filteredSupervisores.map((s) => s.id));
                          } else {
                            setSelectedIds([]);
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-[#0F2447] cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-3">Fila</th>
                    <th className="py-3 px-4">Oficial Supervisor</th>
                    <th className="py-3 px-4">Última Operação</th>
                    <th className="py-3 px-4">Data da Última</th>
                    <th className="py-3 px-4">Dias Sem Operação</th>
                    <th className="py-3 px-4">Escala</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSupervisores.map((oficial, idx) => {
                    const dias = calcularDiasSemOperacao(oficial.ultimaOperacaoData);
                    const isSelected = selectedIds.includes(oficial.id);

                    return (
                      <tr
                        key={oficial.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          !oficial.ativoNaEscala ? 'opacity-65 bg-slate-50/40' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(oficial.id)}
                            className="w-4 h-4 rounded border-slate-300 text-[#0F2447] cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-3 font-mono font-bold text-slate-500 tabular-nums">
                          {idx + 1}º
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`px-2 py-1 rounded-lg font-mono font-bold text-[11px] shrink-0 ${
                                oficial.postoGraduacao === 'Subten'
                                  ? 'bg-amber-50 text-amber-900 border border-amber-200'
                                  : 'bg-slate-100 text-[#0F2447]'
                              }`}
                            >
                              {oficial.postoGraduacao}
                            </span>
                            <div>
                              <div className="font-bold text-slate-900 uppercase">
                                {oficial.nomeGuerra}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {oficial.nomeCompleto} · Mat. {oficial.matricula}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {oficial.ultimaOperacaoNome ? (
                            <span className="font-semibold text-slate-800">
                              {oficial.ultimaOperacaoNome}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Nenhuma registrada</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                          {formatDateBR(oficial.ultimaOperacaoData)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 font-mono font-bold text-[11px] px-2.5 py-1 rounded-lg tabular-nums ${
                              dias === null
                                ? 'bg-slate-100 text-slate-700'
                                : dias >= 15
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : dias === 0
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-blue-50 text-blue-900 border border-blue-200'
                            }`}
                          >
                            <Clock size={11} />
                            {formatDiasLabel(dias)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOficial(oficial.id, {
                                ativoNaEscala: !oficial.ativoNaEscala,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              oficial.ativoNaEscala
                                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {oficial.ativoNaEscala ? 'Concorrendo' : 'Afastado'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openOpModalFor([oficial.id])}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0F2447] hover:bg-[#173363] text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                              title="Escalar oficial em nova operação"
                            >
                              Escalar
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryOficialId(oficial.id)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                              title={`Histórico (${oficial.historicoOperacoes?.length || 0})`}
                            >
                              <History size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditOficial(oficial)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Editar oficial"
                            >
                              <Edit3 size={14} />
                            </button>
                            {confirmDeleteId === oficial.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteOficial(oficial.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(oficial.id)}
                                className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="Remover da lista de supervisores"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Shield size={24} />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Nenhum oficial supervisor encontrado
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Cadastre os oficiais da unidade que concorrem à escala de supervisor (exceto Comandante e Subcomandante) ou sincronize automaticamente com a aba Efetivo.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onSyncFromEfetivo}
                  className="px-4 py-2 rounded-xl bg-[#0F2447] text-white text-xs font-semibold cursor-pointer"
                >
                  Sincronizar Oficiais do Efetivo
                </button>
                <button
                  type="button"
                  onClick={openAddOficial}
                  className="px-4 py-2 rounded-xl bg-[#526782] text-white text-xs font-semibold cursor-pointer"
                >
                  Cadastrar Oficial
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Modo Histórico Geral de Operações */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {historicoGeral.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-4">Operação</th>
                    <th className="py-3 px-4">Oficial Escalado</th>
                    <th className="py-3 px-4">Observação</th>
                    <th className="py-3 px-4 text-right">Remover</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historicoGeral
                    .filter((row) => {
                      if (!searchTerm.trim()) return true;
                      const q = searchTerm.toLowerCase();
                      return (
                        row.nomeOperacao.toLowerCase().includes(q) ||
                        row.nomeGuerra.toLowerCase().includes(q) ||
                        row.posto.toLowerCase().includes(q)
                      );
                    })
                    .map((row) => (
                      <tr key={row.operacaoId} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-800">
                          {formatDateBR(row.data)}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {row.nomeOperacao}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-800 uppercase">
                            {row.posto} {row.nomeGuerra}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {row.observacao || '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onRemoverOperacao(row.supervisorId, row.operacaoId)}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Excluir registro desta operação"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-slate-500">
              Nenhuma operação registrada para supervisores até o momento. Clique em <strong>Registrar Operação</strong> para lançar a primeira escala.
            </div>
          )}
        </div>
      )}

      {/* Modal: Registrar Operação */}
      {isOpModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#0F2447] text-white flex items-center justify-center">
                  <Calendar size={16} />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Registrar Operação de Supervisor
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsOpModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveOperacao} className="space-y-4 text-xs">
              {opError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-center gap-2">
                  <AlertCircle size={15} />
                  <span>{opError}</span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  Oficiais Escalados ({opTargetIds.length} selecionado(s))
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1 bg-slate-50">
                  {supervisores.map((s) => {
                    const checked = opTargetIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                          checked ? 'bg-blue-50 text-[#0F2447] font-semibold' : 'hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setOpTargetIds((prev) =>
                                prev.includes(s.id)
                                  ? prev.filter((id) => id !== s.id)
                                  : [...prev, s.id]
                              );
                            }}
                            className="w-3.5 h-3.5 rounded text-[#0F2447]"
                          />
                          <span className="uppercase">
                            {s.postoGraduacao} {s.nomeGuerra}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">
                          {formatDiasLabel(calcularDiasSemOperacao(s.ultimaOperacaoData))}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Nome da Operação
                </label>
                <input
                  type="text"
                  required
                  value={opNome}
                  onChange={(e) => setOpNome(e.target.value)}
                  placeholder="Ex: Operação Saturação Centro"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {OPERACOES_SUGERIDAS.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setOpNome(sug)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer ${
                        opNome === sug
                          ? 'bg-[#0F2447] text-white border-[#0F2447]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Data da Operação
                  </label>
                  <input
                    type="date"
                    required
                    value={opData}
                    onChange={(e) => setOpData(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Observação (Opcional)
                  </label>
                  <input
                    type="text"
                    value={opObs}
                    onChange={(e) => setOpObs(e.target.value)}
                    placeholder="Turno, área, etc."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOpModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check size={14} />
                  <span>Salvar Operação</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cadastrar / Editar Oficial Supervisor */}
      {isOficialModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingOficial ? 'Editar Supervisor' : 'Cadastrar Supervisor'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOficialModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveOficial} className="space-y-3.5 text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-center gap-2">
                  <AlertCircle size={15} />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Posto / Graduação</label>
                  <select
                    value={formPosto}
                    onChange={(e) => setFormPosto(e.target.value as PostoGraduacao)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {POSTOS_SUPERVISORES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Matrícula / RE</label>
                  <input
                    type="text"
                    value={formMatricula}
                    onChange={(e) => setFormMatricula(e.target.value)}
                    placeholder="Ex: 10892-0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nome de Guerra</label>
                  <input
                    type="text"
                    required
                    value={formNomeGuerra}
                    onChange={(e) => setFormNomeGuerra(e.target.value)}
                    placeholder="Ex: CAPITÃO MEDEIROS"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Contato</label>
                  <input
                    type="text"
                    value={formContato}
                    onChange={(e) => setFormContato(e.target.value)}
                    placeholder="(82) 98801-0000"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nome Completo</label>
                <input
                  type="text"
                  required
                  value={formNomeCompleto}
                  onChange={(e) => setFormNomeCompleto(e.target.value)}
                  placeholder="Ex: MARCOS VINICIUS MEDEIROS"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Função na Unidade</label>
                <input
                  type="text"
                  value={formFuncao}
                  onChange={(e) => setFormFuncao(e.target.value)}
                  placeholder="Ex: Supervisor / Comandante de Cia"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              {!editingOficial && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <span className="font-bold text-slate-700 block">
                    Última Operação Realizada (Opcional)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={formUltimaOpNome}
                      onChange={(e) => setFormUltimaOpNome(e.target.value)}
                      placeholder="Nome da operação"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
                    />
                    <input
                      type="date"
                      value={formUltimaOpData}
                      onChange={(e) => setFormUltimaOpData(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAtivo}
                  onChange={(e) => setFormAtivo(e.target.checked)}
                  className="w-4 h-4 rounded text-[#0F2447]"
                />
                <span className="font-semibold text-slate-700">
                  Militar ativo e concorrendo à escala de Supervisor
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOficialModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white font-semibold cursor-pointer"
                >
                  {editingOficial ? 'Salvar Alterações' : 'Cadastrar Supervisor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Incluir Subtenentes (ST) do Efetivo */}
      {isSubtenModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <span>Incluir Subtenentes (ST) como Supervisores</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-mono font-bold">
                    {subtenIncludedCount} / {subtenentesEfetivo.length} incluídos
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Escolha manualmente quais Subtenentes do efetivo do 4º BPM devem concorrer à escala de Supervisor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSubtenModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={subtenSearch}
                onChange={(e) => setSubtenSearch(e.target.value)}
                placeholder="Buscar Subtenente por nome, matrícula ou função..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
              />
            </div>

            {subtenentesEfetivo.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Nenhum Subtenente (Subten) localizado no efetivo cadastrado.
                </p>
                <p className="text-[11px] text-slate-500">
                  Importe ou cadastre Subtenentes na aba Efetivo ou utilize o botão &quot;Cadastrar Supervisor&quot; selecionando a graduação Subten.
                </p>
              </div>
            ) : filteredSubtenentes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Nenhum Subtenente encontrado para &quot;{subtenSearch}&quot;.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto border border-slate-200 rounded-xl">
                {filteredSubtenentes.map((m) => {
                  const existingSup = findSupervisorForSubten(m);
                  const isIncluded = Boolean(existingSup);

                  return (
                    <div
                      key={m.id}
                      className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                        isIncluded ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-mono font-bold text-[11px] shrink-0">
                          Subten
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 uppercase truncate">
                            {m.nomeGuerra || m.nomeCompleto}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {m.nomeCompleto} · Mat. {m.matricula}
                            {m.funcao ? ` · ${m.funcao}` : ''}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Situação no Efetivo: {m.situacao || 'Pronto'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {isIncluded && existingSup ? (
                          <>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-semibold text-[11px]">
                              <Check size={12} />
                              Incluído
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteOficial(existingSup.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-[11px] cursor-pointer transition-colors"
                            >
                              Remover
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleIncludeSubtenente(m)}
                            className="px-3 py-1.5 rounded-lg bg-[#0F2447] hover:bg-[#173363] text-white font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Plus size={12} />
                            <span>Incluir como Supervisor</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsSubtenModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Histórico de Operações do Oficial */}
      {historyOficial && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 uppercase">
                  {historyOficial.postoGraduacao} {historyOficial.nomeGuerra}
                </h3>
                <p className="text-xs text-slate-500">
                  Histórico de operações como Supervisor · Mat. {historyOficial.matricula}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOficialId(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {historyOficial.historicoOperacoes.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {historyOficial.historicoOperacoes.map((op) => (
                  <div
                    key={op.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{op.nomeOperacao}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatDateBR(op.data)}
                        {op.observacao ? ` · ${op.observacao}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoverOperacao(historyOficial.id, op.id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      title="Remover operação"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhuma operação registrada ainda para este oficial.
              </p>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => {
                  const id = historyOficial.id;
                  setHistoryOficialId(null);
                  openOpModalFor([id]);
                }}
                className="px-4 py-2 rounded-xl bg-[#0F2447] text-white font-semibold cursor-pointer"
              >
                Registrar Nova Operação
              </button>
              <button
                type="button"
                onClick={() => setHistoryOficialId(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
