import React, { useMemo, useState } from 'react';
import {
  UserCheck,
  FileText,
  FileCheck2,
  UserX,
  Upload,
  Plus,
  TrendingUp,
  FileDown,
  LayoutDashboard,
  PieChart,
} from 'lucide-react';
import {
  EfetivoMilitar,
  DashboardMetrics,
  PrevisaoFerias,
  DispensaMedicaLTS,
  SupervisorOficial,
  QuadroVagasClassificacao,
} from '../types';
import { MESES_DO_ANO } from '../services/feriasFileParser';
import { DEFAULT_QUADRO_VAGAS } from '../services/firestoreSyncService';
import {
  generateRelatorioGeralPdf,
  generateRelatorioResumidoPdf,
} from '../services/pdfReportService';
import { LastUpdatedBadge } from './LastUpdatedBadge';

interface DashboardProps {
  metrics: DashboardMetrics;
  efetivo: EfetivoMilitar[];
  ferias?: PrevisaoFerias[];
  dispensas?: DispensaMedicaLTS[];
  supervisores?: SupervisorOficial[];
  quadroVagas?: QuadroVagasClassificacao;
  lastUpdatedAt?: Date | null;
  onNavigateToExtras: () => void;
  onNavigateToEfetivo: () => void;
  onNavigateToFerias: () => void;
  onNavigateToDispensas: () => void;
  onOpenAddModal: () => void;
  onOpenImportModal: () => void;
  onOpenImportPdfModal?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  metrics,
  efetivo,
  ferias = [],
  dispensas = [],
  supervisores = [],
  quadroVagas = DEFAULT_QUADRO_VAGAS,
  lastUpdatedAt,
  onNavigateToEfetivo,
  onNavigateToFerias,
  onNavigateToDispensas,
  onOpenAddModal,
  onOpenImportModal,
}) => {
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [generatingType, setGeneratingType] = useState<'resumido' | 'completo' | null>(null);

  const currentMonthIndex = new Date().getMonth();
  const currentMonthName = MESES_DO_ANO[currentMonthIndex];
  const currentYear = new Date().getFullYear();

  // Contagens consolidadas para o card Controle de Férias & Licenças (Afastados)
  const afastadosBreakdown = useMemo(() => {
    // 1. Férias (mês atual / Em Gozo na lista de férias, ou fallback para situação Férias no efetivo)
    const feriasAtivasList = (ferias || []).filter((f) => {
      if (f.ano && f.ano !== currentYear) return false;
      const normMes = (f.mesPrevisto || '').toString().trim().toLowerCase();
      const isCurrentMonth =
        normMes === currentMonthName.toLowerCase() ||
        normMes.startsWith(currentMonthName.slice(0, 3).toLowerCase()) ||
        normMes === String(currentMonthIndex + 1) ||
        normMes === String(currentMonthIndex + 1).padStart(2, '0');
      return isCurrentMonth || f.situacao === 'Em Gozo';
    });

    const feriasCount =
      feriasAtivasList.length > 0 ? feriasAtivasList.length : metrics.feriasCount;

    // 2. Dispensas Médicas & LTS vigentes ('Em Andamento')
    const dispensasAtivas = (dispensas || []).filter((d) => d.situacao === 'Em Andamento');

    const ltsMatriculas = new Set(
      dispensasAtivas
        .filter((d) => d.tipo === 'LTS')
        .map((d) => (d.matricula || '').trim())
        .filter(Boolean)
    );
    let ltsCount = dispensasAtivas.filter((d) => d.tipo === 'LTS').length;
    efetivo.forEach((m) => {
      const s = (m.situacao || '').toLowerCase();
      const mat = (m.matricula || '').trim();
      if ((s.includes('lts') || s.includes('saúde') || s.includes('saude')) && (!mat || !ltsMatriculas.has(mat))) {
        ltsCount++;
      }
    });

    const dispMatriculas = new Set(
      dispensasAtivas
        .filter((d) => d.tipo === 'Dispensa Médica')
        .map((d) => (d.matricula || '').trim())
        .filter(Boolean)
    );
    let dispensasVigentesCount = dispensasAtivas.filter(
      (d) => d.tipo === 'Dispensa Médica'
    ).length;
    efetivo.forEach((m) => {
      const s = (m.situacao || '').toLowerCase();
      const mat = (m.matricula || '').trim();
      if (s.includes('dispensa') && (!mat || !dispMatriculas.has(mat))) {
        dispensasVigentesCount++;
      }
    });

    const licMatriculas = new Set(
      dispensasAtivas
        .filter((d) => d.tipo === 'Licença Médica' || d.tipo === 'Outro')
        .map((d) => (d.matricula || '').trim())
        .filter(Boolean)
    );
    let licencasEspeciaisCount = dispensasAtivas.filter(
      (d) => d.tipo === 'Licença Médica' || d.tipo === 'Outro'
    ).length;
    efetivo.forEach((m) => {
      const s = (m.situacao || '').toLowerCase();
      const mat = (m.matricula || '').trim();
      if (
        (s.includes('licença') ||
          s.includes('licenca') ||
          s.includes('especial') ||
          s.includes('curso') ||
          s.includes('missão') ||
          s.includes('missao') ||
          s.includes('decisão judicial') ||
          s.includes('decisao judicial')) &&
        !s.includes('lts') &&
        (!mat || !licMatriculas.has(mat))
      ) {
        licencasEspeciaisCount++;
      }
    });

    return {
      ferias: feriasCount,
      lts: ltsCount,
      dispensasVigentes: dispensasVigentesCount,
      licencasEspeciais: licencasEspeciaisCount,
    };
  }, [ferias, dispensas, efetivo, currentMonthIndex, currentMonthName, currentYear, metrics.feriasCount]);

  // Dados para o gráfico de rosca: Atividade Fim, Atividade Meio, Em Férias
  const distributionData = useMemo(() => {
    return [
      {
        key: 'fim',
        label: 'Atividade Fim',
        value: metrics.atividadeFimGeral,
        color: '#2563EB',
      },
      {
        key: 'meio',
        label: 'Atividade Meio',
        value: metrics.atividadeMeio,
        color: '#1E3A8A',
      },
      {
        key: 'ferias',
        label: 'Em Férias',
        value: metrics.feriasCount,
        color: '#F59E0B',
      },
    ];
  }, [metrics]);

  const totalDonut = distributionData.reduce((acc, item) => acc + item.value, 0);

  // Cálculo dos arcos do gráfico de rosca SVG
  const donutSegments = useMemo(() => {
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    const activeItems = distributionData.filter((d) => d.value > 0);

    if (totalDonut === 0 || activeItems.length === 0) {
      return [];
    }

    const gapLength = activeItems.length > 1 ? 3.5 : 0;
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

  const formatTwoDigits = (val: number) => String(val).padStart(2, '0');

  const hoveredItem = distributionData.find((d) => d.key === hoveredSlice);

  const handleGenerateGeneralPdf = async () => {
    setGeneratingType('completo');
    try {
      await generateRelatorioGeralPdf({
        metrics,
        efetivo,
        ferias,
        dispensas,
        supervisores,
        quadroVagas,
        afastadosBreakdown,
      });
    } finally {
      setGeneratingType(null);
    }
  };

  const handleGenerateResumidoPdf = async () => {
    setGeneratingType('resumido');
    try {
      await generateRelatorioResumidoPdf({
        metrics,
        efetivo,
        ferias,
        dispensas,
        supervisores,
        quadroVagas,
        afastadosBreakdown,
      });
    } finally {
      setGeneratingType(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Visão Geral com opções de Relatório Resumido (1 pág.) e Completo */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <LayoutDashboard size={19} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Visão Geral Operacional — 4º BPM
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Indicadores consolidados do efetivo, distribuição operacional, afastamentos e supervisores do batalhão.
            </p>
            <LastUpdatedBadge timestamp={lastUpdatedAt} className="mt-2" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={generatingType !== null}
            onClick={handleGenerateResumidoPdf}
            title="Gerar panorama executivo resumido em 1 única página com gráficos (sem Escala Extra)"
            className="h-9 px-3.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-[#0F2447] text-xs font-semibold flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <PieChart size={15} className="text-blue-600" />
            <span>
              {generatingType === 'resumido' ? 'Gerando...' : 'Relatório Resumido (1 Pág.)'}
            </span>
          </button>

          <button
            type="button"
            disabled={generatingType !== null}
            onClick={handleGenerateGeneralPdf}
            title="Gerar relatório completo detalhado em PDF (sem Escala Extra)"
            className="h-9 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown size={15} />
            <span>
              {generatingType === 'completo' ? 'Gerando PDF...' : 'Relatório Completo (PDF)'}
            </span>
          </button>
        </div>
      </div>

      {/* Linha Superior (Desktop: 2x2 KPIs à esquerda + Gráfico de Rosca à direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Grade 2x2 de KPIs */}
        <div className="lg:col-span-6 grid grid-cols-2 gap-3.5">
          {/* KPI 1: Efetivo Previsto */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <UserCheck size={18} />
              </div>
              <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                Efetivo Previsto
              </span>
            </div>
            <div className="mt-4 flex items-center gap-2.5">
              <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {metrics.efetivoTotalPrevisto}
              </span>
              <span
                className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                title="Quadro Organizacional Fixado"
              >
                <TrendingUp size={13} />
              </span>
            </div>
          </div>

          {/* KPI 2: Efetivo Existente */}
          <button
            type="button"
            onClick={onNavigateToEfetivo}
            className="bg-white rounded-2xl border border-slate-200/80 hover:border-blue-300 shadow-xs p-4 sm:p-5 flex flex-col justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <FileText size={18} />
              </div>
              <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                Efetivo Existente
              </span>
            </div>
            <div className="mt-4">
              <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {metrics.efetivoExistente}
              </span>
            </div>
          </button>

          {/* KPI 3: Efetivo Disponível */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <FileCheck2 size={18} />
              </div>
              <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                Efetivo Disponível
              </span>
            </div>
            <div className="mt-4">
              <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {metrics.efetivoDisponivel}
              </span>
            </div>
          </div>

          {/* KPI 4: Efetivo Indisponível */}
          <button
            type="button"
            onClick={onNavigateToDispensas}
            className="bg-white rounded-2xl border border-slate-200/80 hover:border-amber-300 shadow-xs p-4 sm:p-5 flex flex-col justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <UserX size={18} />
              </div>
              <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                Efetivo Indisponível
              </span>
            </div>
            <div className="mt-4">
              <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                {metrics.afastados}
              </span>
            </div>
          </button>
        </div>

        {/* Card: Distribuição Geral do Efetivo */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Distribuição Geral do Efetivo
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {metrics.efetivoExistente} militares
            </span>
          </div>

          <div className="flex items-center justify-center sm:justify-around gap-6 my-auto py-3">
            {/* Gráfico de Rosca Compacto */}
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
                    />
                  ))
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
                <span className="text-xl font-extrabold text-slate-900 tabular-nums leading-none">
                  {hoveredItem ? hoveredItem.value : metrics.efetivoExistente}
                </span>
                <span className="text-[10px] font-medium text-slate-500 mt-0.5 truncate max-w-[74px]">
                  {hoveredItem ? hoveredItem.label : 'Existente'}
                </span>
              </div>
            </div>

            {/* Legenda Lateral */}
            <div className="space-y-2.5 min-w-[140px]">
              {distributionData.map((item) => (
                <div
                  key={item.key}
                  onMouseEnter={() => setHoveredSlice(item.key)}
                  onMouseLeave={() => setHoveredSlice(null)}
                  className="flex items-center justify-between gap-4 text-xs cursor-default"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-700 font-medium whitespace-nowrap">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Card: Controle de Férias & Licenças (Afastados) - Exclusivamente os 4 tópicos */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Controle de Férias &amp; Licenças (Afastados)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">Serviço Ativo</p>
          </div>
          <button
            type="button"
            onClick={onNavigateToFerias}
            className="text-xs font-semibold text-[#0F2447] hover:underline whitespace-nowrap cursor-pointer"
          >
            Ver detalhes
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Férias */}
          <button
            type="button"
            onClick={onNavigateToFerias}
            className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Férias</span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 tabular-nums">
                {formatTwoDigits(afastadosBreakdown.ferias)}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
              {formatTwoDigits(afastadosBreakdown.ferias)}
            </div>
          </button>

          {/* 2. LTS */}
          <button
            type="button"
            onClick={onNavigateToDispensas}
            className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">LTS</span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 tabular-nums">
                {formatTwoDigits(afastadosBreakdown.lts)}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
              {formatTwoDigits(afastadosBreakdown.lts)}
            </div>
          </button>

          {/* 3. Dispensas Vigentes */}
          <button
            type="button"
            onClick={onNavigateToDispensas}
            className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 truncate">Dispensas Vigentes</span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums shrink-0">
                {formatTwoDigits(afastadosBreakdown.dispensasVigentes)}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
              {formatTwoDigits(afastadosBreakdown.dispensasVigentes)}
            </div>
          </button>

          {/* 4. Licenças Especiais */}
          <button
            type="button"
            onClick={onNavigateToDispensas}
            className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 truncate">Licenças Especiais</span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 tabular-nums shrink-0">
                {formatTwoDigits(afastadosBreakdown.licencasEspeciais)}
              </span>
            </div>
            <div className="mt-1.5 text-xl font-extrabold text-slate-900 tabular-nums">
              {formatTwoDigits(afastadosBreakdown.licencasEspeciais)}
            </div>
          </button>
        </div>
      </div>

      {/* Botões de Ação Rápida na Base */}
      <div className="grid grid-cols-2 gap-3.5 pt-1">
        <button
          type="button"
          onClick={onOpenImportModal}
          className="h-12 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload size={16} />
          <span>Importar Planilha</span>
        </button>

        <button
          type="button"
          onClick={onOpenAddModal}
          className="h-12 px-4 rounded-xl bg-[#526782] hover:bg-[#43566E] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus size={16} />
          <span>Cadastrar Militar</span>
        </button>
      </div>
    </div>
  );
};
