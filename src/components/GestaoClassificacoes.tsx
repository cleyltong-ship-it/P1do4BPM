import React, { useMemo, useState } from 'react';
import {
  Award,
  Search,
  Users,
  Shield,
  ChevronDown,
  ChevronUp,
  UserPlus,
  CheckCircle2,
  CircleDashed,
} from 'lucide-react';
import { EfetivoMilitar, PostoGraduacao } from '../types';

interface GestaoClassificacoesProps {
  efetivo: EfetivoMilitar[];
  onOpenAddMilitar?: () => void;
}

interface RankDefinition {
  posto: PostoGraduacao;
  nomeCompleto: string;
  categoria: 'Oficiais' | 'Praças';
  subgrupo: string;
  ordem: number;
}

const RANK_CATALOG: RankDefinition[] = [
  { posto: 'Cel', nomeCompleto: 'Coronel PM', categoria: 'Oficiais', subgrupo: 'Oficial Superior', ordem: 1 },
  { posto: 'Ten-Cel', nomeCompleto: 'Tenente-Coronel PM', categoria: 'Oficiais', subgrupo: 'Oficial Superior', ordem: 2 },
  { posto: 'Maj', nomeCompleto: 'Major PM', categoria: 'Oficiais', subgrupo: 'Oficial Superior', ordem: 3 },
  { posto: 'Cap', nomeCompleto: 'Capitão PM', categoria: 'Oficiais', subgrupo: 'Oficial Intermediário', ordem: 4 },
  { posto: '1º Ten', nomeCompleto: '1º Tenente PM', categoria: 'Oficiais', subgrupo: 'Oficial Subalterno', ordem: 5 },
  { posto: '2º Ten', nomeCompleto: '2º Tenente PM', categoria: 'Oficiais', subgrupo: 'Oficial Subalterno', ordem: 6 },
  { posto: 'Subten', nomeCompleto: 'Subtenente PM', categoria: 'Praças', subgrupo: 'Praça Especial / Graduado', ordem: 7 },
  { posto: '1º Sgt', nomeCompleto: '1º Sargento PM', categoria: 'Praças', subgrupo: 'Praça Graduado', ordem: 8 },
  { posto: '2º Sgt', nomeCompleto: '2º Sargento PM', categoria: 'Praças', subgrupo: 'Praça Graduado', ordem: 9 },
  { posto: '3º Sgt', nomeCompleto: '3º Sargento PM', categoria: 'Praças', subgrupo: 'Praça Graduado', ordem: 10 },
  { posto: 'Cb', nomeCompleto: 'Cabo PM', categoria: 'Praças', subgrupo: 'Praça', ordem: 11 },
  { posto: 'Sd', nomeCompleto: 'Soldado PM', categoria: 'Praças', subgrupo: 'Praça', ordem: 12 },
];

type FilterTab = 'todos' | 'oficiais' | 'pracas' | 'preenchidos' | 'vazios';

const getSituacaoBadgeClass = (situacao: string) => {
  const s = (situacao || '').toLowerCase();
  if (s.includes('lts') || s.includes('dispensa') || s.includes('licença') || s.includes('licenca')) {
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

export const GestaoClassificacoes: React.FC<GestaoClassificacoesProps> = ({
  efetivo,
  onOpenAddMilitar,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('todos');
  const [collapsedRanks, setCollapsedRanks] = useState<Record<string, boolean>>({});

  // Agrupa automaticamente todo o efetivo cadastrado dentro de cada patente/graduação prevista
  const classificacoes = useMemo(() => {
    const grouped: Record<string, EfetivoMilitar[]> = {};
    RANK_CATALOG.forEach((rank) => {
      grouped[rank.posto] = [];
    });

    efetivo.forEach((militar) => {
      const key = militar.postoGraduacao;
      if (grouped[key]) {
        grouped[key].push(militar);
      } else {
        grouped['Sd'].push(militar);
      }
    });

    return RANK_CATALOG.map((rank) => {
      const militares = [...grouped[rank.posto]].sort((a, b) =>
        (a.nomeGuerra || a.nomeCompleto).localeCompare(b.nomeGuerra || b.nomeCompleto, 'pt-BR')
      );
      return {
        ...rank,
        militares,
        quantidade: militares.length,
      };
    });
  }, [efetivo]);

  const metrics = useMemo(() => {
    const totalPrevistos = classificacoes.length;
    const comEfetivo = classificacoes.filter((c) => c.quantidade > 0).length;
    const semEfetivo = totalPrevistos - comEfetivo;
    const oficiaisCount = classificacoes
      .filter((c) => c.categoria === 'Oficiais')
      .reduce((acc, c) => acc + c.quantidade, 0);
    const pracasCount = classificacoes
      .filter((c) => c.categoria === 'Praças')
      .reduce((acc, c) => acc + c.quantidade, 0);

    return {
      totalPrevistos,
      totalMilitares: efetivo.length,
      comEfetivo,
      semEfetivo,
      oficiaisCount,
      pracasCount,
    };
  }, [classificacoes, efetivo.length]);

  const filteredClassificacoes = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return classificacoes
      .filter((item) => {
        if (activeFilter === 'oficiais' && item.categoria !== 'Oficiais') return false;
        if (activeFilter === 'pracas' && item.categoria !== 'Praças') return false;
        if (activeFilter === 'preenchidos' && item.quantidade === 0) return false;
        if (activeFilter === 'vazios' && item.quantidade > 0) return false;
        return true;
      })
      .map((item) => {
        if (!query) return item;

        const rankMatches =
          item.posto.toLowerCase().includes(query) ||
          item.nomeCompleto.toLowerCase().includes(query) ||
          item.categoria.toLowerCase().includes(query) ||
          item.subgrupo.toLowerCase().includes(query);

        if (rankMatches) return item;

        const matchedMilitares = item.militares.filter(
          (m) =>
            m.nomeGuerra.toLowerCase().includes(query) ||
            m.nomeCompleto.toLowerCase().includes(query) ||
            m.matricula.toLowerCase().includes(query) ||
            m.funcao.toLowerCase().includes(query) ||
            m.situacao.toLowerCase().includes(query)
        );

        return {
          ...item,
          militares: matchedMilitares,
          _matchedByMilitar: matchedMilitares.length > 0,
        };
      })
      .filter((item) => {
        if (!query) return true;
        const rankMatches =
          item.posto.toLowerCase().includes(query) ||
          item.nomeCompleto.toLowerCase().includes(query) ||
          item.categoria.toLowerCase().includes(query) ||
          item.subgrupo.toLowerCase().includes(query);
        return rankMatches || item.militares.length > 0;
      });
  }, [classificacoes, activeFilter, searchTerm]);

  const toggleCollapse = (posto: string) => {
    setCollapsedRanks((prev) => ({
      ...prev,
      [posto]: !prev[posto],
    }));
  };

  const filterButtons: { id: FilterTab; label: string; count: number }[] = [
    { id: 'todos', label: 'Todas as Patentes', count: metrics.totalPrevistos },
    { id: 'oficiais', label: 'Oficiais', count: 6 },
    { id: 'pracas', label: 'Praças', count: 6 },
    { id: 'preenchidos', label: 'Com Efetivo', count: metrics.comEfetivo },
    { id: 'vazios', label: 'Sem Efetivo (0)', count: metrics.semEfetivo },
  ];

  return (
    <div className="space-y-5">
      {/* Cabeçalho do Módulo */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <Award size={19} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Classificações por Posto e Graduação</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todas as {metrics.totalPrevistos} patentes e graduações estão previstas no quadro. Cada
              militar cadastrado em Efetivo ocupa automaticamente uma vaga em sua classificação.
            </p>
          </div>
        </div>

        {onOpenAddMilitar && (
          <button
            type="button"
            onClick={onOpenAddMilitar}
            className="h-9 px-3.5 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer shrink-0"
          >
            <UserPlus size={14} />
            <span>Cadastrar Militar</span>
          </button>
        )}
      </div>

      {/* KPIs Resumidos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Classificações Previstas</span>
            <Shield size={15} className="text-[#0F2447]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalPrevistos}
            </span>
            <span className="text-[11px] text-slate-400">6 Oficiais • 6 Praças</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Vagas Preenchidas</span>
            <Users size={15} className="text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#0F2447] tabular-nums">
              {metrics.totalMilitares}
            </span>
            <span className="text-[11px] text-slate-400">
              {metrics.oficiaisCount} Of • {metrics.pracasCount} Pr
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Patentes com Efetivo</span>
            <CheckCircle2 size={15} className="text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-emerald-700 tabular-nums">
              {metrics.comEfetivo}
            </span>
            <span className="text-[11px] text-slate-400">de {metrics.totalPrevistos}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Sem Militares (0)</span>
            <CircleDashed size={15} className="text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-700 tabular-nums">
              {metrics.semEfetivo}
            </span>
            <span className="text-[11px] text-slate-400">aguardando cadastro</span>
          </div>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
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
            placeholder="Buscar por patente, nome de guerra, nome completo, matrícula ou função..."
            className="w-full h-10 pl-9 pr-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/15"
          />
        </div>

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
      </div>

      {/* Lista Completa de Classificações (Todas as 12 Patentes/Graduações Previstas) */}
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
          {filteredClassificacoes.map((rank) => {
            const isEmpty = rank.militares.length === 0;
            const isCollapsed = Boolean(collapsedRanks[rank.posto]);

            return (
              <div
                key={rank.posto}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden"
              >
                {/* Cabeçalho da Patente / Graduação */}
                <div className="px-4 py-3.5 flex items-center justify-between gap-3 bg-slate-50/60 border-b border-slate-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center min-w-[68px] h-8 px-2.5 rounded-lg text-xs font-bold tracking-tight shrink-0 ${
                        isEmpty
                          ? 'bg-slate-100 text-slate-500 border border-slate-200'
                          : rank.categoria === 'Oficiais'
                          ? 'bg-[#0F2447] text-white'
                          : 'bg-slate-800 text-white'
                      }`}
                    >
                      {rank.posto}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {rank.nomeCompleto}
                        </h3>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                            rank.categoria === 'Oficiais'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200/70'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {rank.categoria}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{rank.subgrupo}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border ${
                        isEmpty
                          ? 'bg-slate-50 text-slate-500 border-slate-200'
                          : 'bg-blue-50 text-[#0F2447] border-blue-200'
                      }`}
                    >
                      {rank.militares.length}{' '}
                      {rank.militares.length === 1 ? 'militar' : 'militares'}
                    </span>

                    {!isEmpty && (
                      <button
                        type="button"
                        onClick={() => toggleCollapse(rank.posto)}
                        aria-label={isCollapsed ? 'Expandir vagas' : 'Recolher vagas'}
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Corpo da Classificação: Vagas Preenchidas ou Previsão com 0 Militares */}
                {isEmpty ? (
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <CircleDashed size={14} className="text-slate-400 shrink-0" />
                      <span>
                        Classificação prevista no quadro — nenhum militar cadastrado em{' '}
                        <strong className="font-semibold text-slate-700">{rank.posto}</strong> até o
                        momento.
                      </span>
                    </div>
                    <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400 shrink-0">
                      00 vagas ocupadas
                    </span>
                  </div>
                ) : (
                  !isCollapsed && (
                    <div className="divide-y divide-slate-100">
                      {rank.militares.map((militar, idx) => {
                        const vagaNumero = String(idx + 1).padStart(2, '0');
                        return (
                          <div
                            key={militar.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                          >
                            <div className="flex items-start sm:items-center gap-3 min-w-0">
                              <span className="inline-flex items-center justify-center px-2 py-1 rounded-md bg-slate-100 text-slate-600 font-mono text-[11px] font-semibold tabular-nums shrink-0">
                                Vaga {vagaNumero}
                              </span>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-extrabold text-[#0F2447]">
                                    {militar.postoGraduacao} {militar.nomeGuerra}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                    Mat. {militar.matricula}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {militar.nomeCompleto}
                                  {militar.funcao ? ` • ${militar.funcao}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                                {militar.escalaTipo}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${getSituacaoBadgeClass(
                                  militar.situacao
                                )}`}
                              >
                                {militar.situacao || 'Pronto'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
