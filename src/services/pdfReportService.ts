import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DashboardMetrics,
  DispensaMedicaLTS,
  EfetivoMilitar,
  PrevisaoFerias,
  QuadroVagasClassificacao,
  SoldierService,
  SupervisorOficial,
} from '../types';
import { isOficialPostoGraduacao } from './firestoreSyncService';
import {
  DISPLAY_TAG_MAP,
  buildClassificacoesTopics,
  getMilitarAutoKey,
  getMilitarEffectiveKey,
} from './classificacoesUtils';
import { calcularDiasSemOperacao } from './supervisoresDatabase';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

const NAVY_RGB: [number, number, number] = [15, 36, 71];
const SLATE_RGB: [number, number, number] = [71, 85, 105];
const LIGHT_BG_RGB: [number, number, number] = [248, 250, 252];

let cachedBrasaoDataUrl: string | null | undefined;

async function loadBrasaoDataUrl(): Promise<string | null> {
  if (cachedBrasaoDataUrl !== undefined) return cachedBrasaoDataUrl;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const loaded = await new Promise<string | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), 1500);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 120;
          canvas.height = img.naturalHeight || 150;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = '/brasao_4bpm.png';
    });
    cachedBrasaoDataUrl = loaded;
    return loaded;
  } catch {
    cachedBrasaoDataUrl = null;
    return null;
  }
}

function formatDateTimeNowBR(): string {
  return new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateIsoToBR(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return iso;
}

function formatDateObjToBR(dt?: Date | null): string {
  if (!dt || Number.isNaN(dt.getTime())) return 'Sem registro';
  return dt.toLocaleDateString('pt-BR');
}

function drawDocumentHeader(
  doc: JsPdfWithAutoTable,
  title: string,
  subtitle: string,
  brasaoDataUrl: string | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...NAVY_RGB);
  doc.rect(0, 0, pageWidth, 28, 'F');

  let textX = 14;
  if (brasaoDataUrl) {
    try {
      doc.addImage(brasaoDataUrl, 'PNG', 12, 3.5, 16, 21);
      textX = 32;
    } catch {
      textX = 14;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('POLÍCIA MILITAR DE ALAGOAS — 4º BATALHÃO DE POLÍCIA MILITAR', textX, 10);

  doc.setFontSize(13.5);
  doc.text(title, textX, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(219, 234, 254);
  doc.text(subtitle, textX, 23.5);

  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Emitido em: ${formatDateTimeNowBR()}`, pageWidth - 14, 10, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  return 35;
}

function drawSectionHeading(doc: JsPdfWithAutoTable, title: string, y: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let nextY = y;

  if (nextY > pageHeight - 36) {
    doc.addPage();
    nextY = 16;
  }

  doc.setFillColor(241, 245, 249);
  doc.rect(14, nextY, pageWidth - 28, 8, 'F');
  doc.setFillColor(...NAVY_RGB);
  doc.rect(14, nextY, 2.5, 8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY_RGB);
  doc.text(title, 19, nextY + 5.5);
  doc.setTextColor(15, 23, 42);

  return nextY + 11;
}

function addPageFooters(doc: JsPdfWithAutoTable, reportLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_RGB);
    doc.text(`4º BPM - Gestão de Efetivo • ${reportLabel}`, 14, pageHeight - 7);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
  }
}

function getFinalY(doc: JsPdfWithAutoTable, fallback: number): number {
  return (doc.lastAutoTable?.finalY ?? fallback) + 8;
}

function dateFileSuffix(): string {
  return new Date().toISOString().split('T')[0];
}

// ============================================================================
// 1. RELATÓRIO GERAL (VISÃO GERAL — TODO O CONTEÚDO DO APP)
// ============================================================================
export interface RelatorioGeralParams {
  metrics: DashboardMetrics;
  efetivo: EfetivoMilitar[];
  ferias: PrevisaoFerias[];
  dispensas: DispensaMedicaLTS[];
  supervisores: SupervisorOficial[];
  extras: SoldierService[];
  quadroVagas: QuadroVagasClassificacao;
  afastadosBreakdown: {
    ferias: number;
    lts: number;
    dispensasVigentes: number;
    licencasEspeciais: number;
  };
}

export async function generateRelatorioGeralPdf(params: RelatorioGeralParams): Promise<void> {
  const {
    metrics,
    efetivo,
    ferias,
    dispensas,
    supervisores,
    extras,
    quadroVagas,
    afastadosBreakdown,
  } = params;

  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO GERAL DO BATALHÃO',
    'Consolidação completa: Visão Geral, Classificações, Efetivo, Férias, Dispensas/LTS, Serviços Extras e Supervisores',
    brasao
  );

  // SEÇÃO 1: VISÃO GERAL & INDICADORES
  y = drawSectionHeading(doc, '1. VISÃO GERAL E INDICADORES DE PRONTIDÃO', y);

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Efetivo Previsto',
        'Efetivo Existente',
        'Efetivo Disponível',
        'Efetivo Indisponível',
        'Atividade Fim',
        'Atividade Meio',
        'Em Férias (Efetivo)',
      ],
    ],
    body: [
      [
        String(metrics.efetivoTotalPrevisto),
        String(metrics.efetivoExistente),
        String(metrics.efetivoDisponivel),
        String(metrics.afastados),
        String(metrics.atividadeFimGeral),
        String(metrics.atividadeMeio),
        String(metrics.feriasCount),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, halign: 'center', cellPadding: 2.5 },
    headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
  });
  y = getFinalY(doc, y + 18);

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Controle de Afastamentos — Férias',
        'LTS (Junta Médica)',
        'Dispensas Médicas Vigentes',
        'Licenças Especiais / Outros',
      ],
    ],
    body: [
      [
        String(afastadosBreakdown.ferias).padStart(2, '0'),
        String(afastadosBreakdown.lts).padStart(2, '0'),
        String(afastadosBreakdown.dispensasVigentes).padStart(2, '0'),
        String(afastadosBreakdown.licencasEspeciais).padStart(2, '0'),
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 8.5, halign: 'center', cellPadding: 2.5 },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
  });
  y = getFinalY(doc, y + 18);

  // SEÇÃO 2: CLASSIFICAÇÕES & QUADRO DE VAGAS
  const topics = buildClassificacoesTopics(efetivo, quadroVagas);
  const activeTopics = topics.filter((t) => t.previstas > 0 || t.militares.length > 0);

  y = drawSectionHeading(doc, '2. CLASSIFICAÇÕES, QUADRO DE VAGAS E FUNÇÕES DOS OFICIAIS', y);

  autoTable(doc, {
    startY: y,
    head: [['Posto / Graduação', 'Categoria', 'Vagas Previstas', 'Preenchidas', 'Restantes', 'Excedente', 'Em Outra Vaga']],
    body: activeTopics.map((t) => [
      `${t.displayTag} (${t.nomeCompleto})`,
      t.categoria,
      String(t.previstas),
      String(t.preenchidas),
      String(t.restantes),
      String(t.excedente),
      String(t.reclassificadosNaVaga),
    ]),
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });
  y = getFinalY(doc, y + 25);

  const officerSlotRows: string[][] = [];
  activeTopics.forEach((t) => {
    t.namedSlots.forEach((slot) => {
      const m = slot.militar;
      const autoKey = m ? getMilitarAutoKey(m) : null;
      const effectiveKey = m ? getMilitarEffectiveKey(m) : null;
      const isReclass = Boolean(m && autoKey && effectiveKey && autoKey !== effectiveKey);
      officerSlotRows.push([
        t.displayTag,
        `Vaga ${String(slot.index + 1).padStart(2, '0')}`,
        slot.funcaoNome,
        m ? `${m.postoGraduacao} ${m.nomeGuerra}` : 'VAGA EM ABERTO',
        m ? m.matricula : '—',
        m ? (isReclass ? `Reclassificado (Origem: ${DISPLAY_TAG_MAP.get(autoKey!) || autoKey})` : m.situacao || 'Pronto') : 'Em aberto',
      ]);
    });
  });

  if (officerSlotRows.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['Posto / Quadro', 'Vaga', 'Função Nominal do Oficial', 'Militar Ocupante', 'Matrícula', 'Situação / Origem']],
      body: officerSlotRows,
      theme: 'grid',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
    y = getFinalY(doc, y + 25);
  }

  // SEÇÃO 3: EFETIVO COMPLETO
  y = drawSectionHeading(doc, `3. RELAÇÃO GERAL DO EFETIVO (${efetivo.length} MILITARES)`, y);

  if (efetivo.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Efetivo']],
      body: [['Nenhum militar cadastrado no efetivo até o momento.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Posto/Grad', 'Quadro', 'Nome de Guerra', 'Nome Completo', 'Matrícula', 'Situação', 'Função', 'Escala/Grupo', 'Contato']],
      body: efetivo.map((m, idx) => [
        String(idx + 1),
        m.postoGraduacao,
        isOficialPostoGraduacao(m.postoGraduacao) ? m.quadroOficial || 'QOEM' : 'QPC',
        m.nomeGuerra,
        m.nomeCompleto,
        m.matricula,
        m.situacao || '—',
        m.funcao || '—',
        m.grupoEscala ? `${m.escalaTipo} (${m.grupoEscala})` : m.escalaTipo || '—',
        m.contato || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }
  y = getFinalY(doc, y + 20);

  // SEÇÃO 4: PREVISÃO DE FÉRIAS
  y = drawSectionHeading(doc, `4. PREVISÃO DE FÉRIAS (${ferias.length} REGISTROS)`, y);

  if (ferias.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Férias']],
      body: [['Nenhum registro de férias cadastrado.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Ano', 'Mês Previsto', 'Posto', 'Militar', 'Matrícula', 'Categoria', 'Dias', 'Situação', 'Observação']],
      body: ferias.map((f, idx) => [
        String(idx + 1),
        String(f.ano),
        f.mesPrevisto,
        f.posto,
        f.nome,
        f.matricula,
        f.categoria || 'Operacional',
        `${f.periodoDias || 30}d`,
        f.situacao,
        f.observacao || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [6, 78, 59], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }
  y = getFinalY(doc, y + 20);

  // SEÇÃO 5: DISPENSAS MÉDICAS & LTS
  y = drawSectionHeading(doc, `5. DISPENSAS MÉDICAS & LTS (${dispensas.length} REGISTROS)`, y);

  if (dispensas.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Dispensas Médicas & LTS']],
      body: [['Nenhum afastamento médico registrado.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Tipo', 'Posto', 'Militar', 'Matrícula', 'Início', 'Fim Previsto', 'Dias', 'CID', 'Situação']],
      body: dispensas.map((d, idx) => [
        String(idx + 1),
        d.tipo,
        d.postoGraduacao,
        d.nomeGuerra || d.nome,
        d.matricula,
        formatDateIsoToBR(d.dataInicio),
        formatDateIsoToBR(d.dataFimPrevista),
        String(d.diasAfastamento),
        d.cid || '—',
        d.situacao,
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [153, 27, 27], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }
  y = getFinalY(doc, y + 20);

  // SEÇÃO 6: SERVIÇOS EXTRAS
  y = drawSectionHeading(doc, `6. SERVIÇOS EXTRAS (${extras.length} MILITARES NA FILA)`, y);

  if (extras.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Serviços Extras']],
      body: [['Nenhum registro de serviço extra encontrado.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    const sortedExtras = [...extras].sort((a, b) => {
      if (!a.lastService && !b.lastService) return a.name.localeCompare(b.name, 'pt-BR');
      if (!a.lastService) return -1;
      if (!b.lastService) return 1;
      return a.lastService.getTime() - b.lastService.getTime();
    });
    autoTable(doc, {
      startY: y,
      head: [['Ordem', 'Militar', 'Último Serviço Extra', 'Total Realizados', 'Extras Futuros Agendados']],
      body: sortedExtras.map((s, idx) => [
        String(idx + 1),
        s.name,
        formatDateObjToBR(s.lastService),
        String(s.allServices?.length || 0),
        s.futureExtras && s.futureExtras.length > 0
          ? s.futureExtras.map((f) => f.original).join(', ')
          : 'Nenhum',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }
  y = getFinalY(doc, y + 20);

  // SEÇÃO 7: OFICIAIS SUPERVISORES
  y = drawSectionHeading(doc, `7. OFICIAIS SUPERVISORES E OPERAÇÕES (${supervisores.length} OFICIAIS)`, y);

  if (supervisores.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Supervisores']],
      body: [['Nenhum oficial supervisor cadastrado.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Posto', 'Nome de Guerra', 'Matrícula', 'Função', 'Status Escala', 'Última Operação', 'Data', 'Dias s/ Op.', 'Total Op.']],
      body: supervisores.map((s, idx) => {
        const dias = calcularDiasSemOperacao(s.ultimaOperacaoData);
        return [
          String(idx + 1),
          s.postoGraduacao,
          s.nomeGuerra,
          s.matricula,
          s.funcao,
          s.ativoNaEscala ? 'Ativo' : 'Inativo',
          s.ultimaOperacaoNome || 'Sem registro',
          formatDateIsoToBR(s.ultimaOperacaoData),
          dias === null ? 'Sem registro' : `${dias}d`,
          String(s.historicoOperacoes?.length || (s.ultimaOperacaoData ? 1 : 0)),
        ];
      }),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }

  addPageFooters(doc, 'Relatório Geral Completo');
  doc.save(`Relatorio_Geral_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 2. RELATÓRIO ISOLADO — ABA EFETIVO
// ============================================================================
export async function generateRelatorioEfetivoPdf(
  efetivoList: EfetivoMilitar[],
  totalEfetivo: number,
  filtroLabel: string
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE EFETIVO',
    `Filtro aplicado: ${filtroLabel} • Exibindo ${efetivoList.length} de ${totalEfetivo} militares cadastrados`,
    brasao
  );

  if (efetivoList.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Efetivo']],
      body: [['Nenhum militar encontrado para o filtro selecionado.']],
      theme: 'grid',
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Posto/Grad', 'Quadro', 'Nome de Guerra', 'Nome Completo', 'Matrícula', 'Situação', 'Função', 'Escala/Grupo', 'Contato']],
      body: efetivoList.map((m, idx) => [
        String(idx + 1),
        m.postoGraduacao,
        isOficialPostoGraduacao(m.postoGraduacao) ? m.quadroOficial || 'QOEM' : 'QPC',
        m.nomeGuerra,
        m.nomeCompleto,
        m.matricula,
        m.situacao || '—',
        m.funcao || '—',
        m.grupoEscala ? `${m.escalaTipo} (${m.grupoEscala})` : m.escalaTipo || '—',
        m.contato || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }

  addPageFooters(doc, 'Relatório de Efetivo');
  doc.save(`Relatorio_Efetivo_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 3. RELATÓRIO ISOLADO — ABA FÉRIAS
// ============================================================================
export async function generateRelatorioFeriasPdf(
  feriasList: PrevisaoFerias[],
  selectedYear: number,
  selectedMonth: string,
  impactoOperacional: number,
  descontadosCount: number,
  getCategoria: (item: PrevisaoFerias) => string
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  const y = drawDocumentHeader(
    doc,
    `RELATÓRIO DO PLANO DE FÉRIAS — ${selectedYear}`,
    `Filtro: ${selectedMonth === 'TODOS' ? 'Todos os Meses' : selectedMonth} • Total: ${feriasList.length} militares • Impacto Operacional: ${impactoOperacional} (Descontados: ${descontadosCount})`,
    brasao
  );

  autoTable(doc, {
    startY: y,
    head: [['Nº', 'Mês', 'Posto', 'Nome Completo', 'Matrícula', 'Classificação', 'Impacto', 'Período', 'Situação']],
    body:
      feriasList.length > 0
        ? feriasList.map((f, i) => {
            const cat = getCategoria(f);
            return [
              String(i + 1),
              f.mesPrevisto,
              f.posto,
              f.nome,
              f.matricula,
              cat,
              cat === 'Operacional' ? 'Operacional (Rua)' : `Desc. (${cat})`,
              `${f.periodoDias || 30} dias`,
              f.situacao,
            ];
          })
        : [['—', '—', '—', 'Nenhum registro de férias encontrado para o filtro.', '—', '—', '—', '—', '—']],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [6, 78, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });

  addPageFooters(doc, `Plano de Férias ${selectedYear}`);
  doc.save(`Relatorio_Ferias_${selectedYear}_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 4. RELATÓRIO ISOLADO — ABA DISPENSAS MÉDICAS & LTS
// ============================================================================
export async function generateRelatorioDispensasPdf(
  dispensasList: DispensaMedicaLTS[],
  metrics: {
    totalAtivos: number;
    totalLTS: number;
    totalDispensa: number;
    proximosRetornos: number;
  }
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE DISPENSAS MÉDICAS & LTS',
    `Afastados atualmente: ${metrics.totalAtivos} • Em LTS: ${metrics.totalLTS} • Em Dispensa Médica: ${metrics.totalDispensa} • Retornos em 7 dias: ${metrics.proximosRetornos}`,
    brasao
  );

  autoTable(doc, {
    startY: y,
    head: [['Nº', 'Tipo', 'Posto', 'Militar', 'Matrícula', 'Início', 'Fim Previsto', 'Dias', 'CID', 'Situação', 'Observação']],
    body:
      dispensasList.length > 0
        ? dispensasList.map((d, idx) => [
            String(idx + 1),
            d.tipo,
            d.postoGraduacao,
            d.nomeGuerra || d.nome,
            d.matricula,
            formatDateIsoToBR(d.dataInicio),
            formatDateIsoToBR(d.dataFimPrevista),
            String(d.diasAfastamento),
            d.cid || '—',
            d.situacao,
            d.observacoes || '—',
          ])
        : [['—', '—', '—', 'Nenhum registro de dispensa/LTS encontrado.', '—', '—', '—', '—', '—', '—', '—']],
    theme: 'striped',
    styles: { fontSize: 7.8, cellPadding: 2 },
    headStyles: { fillColor: [153, 27, 27], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });

  addPageFooters(doc, 'Dispensas Médicas & LTS');
  doc.save(`Relatorio_Dispensas_LTS_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 5. RELATÓRIO ISOLADO — ABA SERVIÇOS EXTRAS (COM SUPORTE AO BRASÃO)
// ============================================================================
export async function generateRelatorioExtrasPdf(
  soldiers: SoldierService[],
  subtitle: string
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  const y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE SERVIÇOS EXTRAS',
    subtitle,
    brasao
  );

  autoTable(doc, {
    startY: y,
    head: [['Ordem', 'Militar', 'Último Serviço Extra', 'Total Realizados', 'Extra Agendado']],
    body:
      soldiers.length > 0
        ? soldiers.map((s, idx) => [
            String(idx + 1),
            s.name,
            formatDateObjToBR(s.lastService),
            String(s.allServices?.length || 0),
            s.futureExtras && s.futureExtras.length > 0
              ? s.futureExtras.map((f) => f.original).join(', ')
              : 'Nenhum',
          ])
        : [['—', 'Nenhum registro encontrado.', '—', '0', '—']],
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });

  addPageFooters(doc, 'Serviços Extras');
  doc.save(`Relatorio_Servicos_Extras_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 6. RELATÓRIO ISOLADO — ABA SUPERVISORES
// ============================================================================
export async function generateRelatorioSupervisoresPdf(
  supervisoresList: SupervisorOficial[],
  historicoGeral: {
    posto: string;
    nomeGuerra: string;
    nomeOperacao: string;
    data: string;
    observacao?: string;
  }[],
  kpis: {
    totalOficiais: number;
    ativosCount: number;
    totalOperacoes: number;
    maiorEsperaDias: number | null;
  }
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE OFICIAIS SUPERVISORES E OPERAÇÕES',
    `Concorrentes: ${kpis.totalOficiais} (${kpis.ativosCount} ativos) • Operações registradas: ${kpis.totalOperacoes} • Maior espera: ${kpis.maiorEsperaDias !== null ? `${kpis.maiorEsperaDias} dias` : '—'}`,
    brasao
  );

  y = drawSectionHeading(doc, 'QUADRO DE OFICIAIS SUPERVISORES', y);

  autoTable(doc, {
    startY: y,
    head: [['Nº', 'Posto', 'Nome de Guerra', 'Nome Completo', 'Matrícula', 'Função', 'Status', 'Última Operação', 'Data', 'Dias s/ Op.', 'Total Op.']],
    body:
      supervisoresList.length > 0
        ? supervisoresList.map((s, idx) => {
            const dias = calcularDiasSemOperacao(s.ultimaOperacaoData);
            return [
              String(idx + 1),
              s.postoGraduacao,
              s.nomeGuerra,
              s.nomeCompleto,
              s.matricula,
              s.funcao,
              s.ativoNaEscala ? 'Ativo' : 'Inativo',
              s.ultimaOperacaoNome || 'Sem registro',
              formatDateIsoToBR(s.ultimaOperacaoData),
              dias === null ? 'Sem registro' : `${dias}d`,
              String(s.historicoOperacoes?.length || (s.ultimaOperacaoData ? 1 : 0)),
            ];
          })
        : [['—', '—', 'Nenhum oficial supervisor encontrado.', '—', '—', '—', '—', '—', '—', '—', '—']],
    theme: 'striped',
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });
  y = getFinalY(doc, y + 20);

  if (historicoGeral.length > 0) {
    y = drawSectionHeading(doc, `HISTÓRICO DE OPERAÇÕES (${historicoGeral.length} REGISTROS)`, y);
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Data', 'Operação', 'Oficial Supervisor', 'Observação']],
      body: historicoGeral.map((h, idx) => [
        String(idx + 1),
        formatDateIsoToBR(h.data),
        h.nomeOperacao,
        `${h.posto} ${h.nomeGuerra}`,
        h.observacao || '—',
      ]),
      theme: 'striped',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }

  addPageFooters(doc, 'Oficiais Supervisores');
  doc.save(`Relatorio_Supervisores_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 7. RELATÓRIO ISOLADO — ABA CLASSIFICAÇÕES
// ============================================================================
export async function generateRelatorioClassificacoesPdf(
  efetivo: EfetivoMilitar[],
  quadroVagas: QuadroVagasClassificacao
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  const topics = buildClassificacoesTopics(efetivo, quadroVagas);
  const activeTopics = topics.filter((t) => t.previstas > 0 || t.militares.length > 0);
  const totalPrevistas = activeTopics.reduce((acc, t) => acc + t.previstas, 0);
  const totalPreenchidas = efetivo.length;
  const totalRestantes = activeTopics.reduce((acc, t) => acc + t.restantes, 0);

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE CLASSIFICAÇÕES E QUADRO DE VAGAS',
    `Previstas: ${totalPrevistas} • Preenchidas: ${totalPreenchidas} • Restantes: ${totalRestantes}`,
    brasao
  );

  y = drawSectionHeading(doc, '1. RESUMO POR POSTO / GRADUAÇÃO (QUADRO ATIVO)', y);

  autoTable(doc, {
    startY: y,
    head: [['Posto / Quadro', 'Descrição', 'Categoria', 'Previstas', 'Preenchidas', 'Restantes', 'Excedente', 'Fora da Origem']],
    body: activeTopics.map((t) => [
      t.displayTag,
      t.nomeCompleto,
      t.categoria,
      String(t.previstas),
      String(t.preenchidas),
      String(t.restantes),
      String(t.excedente),
      String(t.reclassificadosNaVaga),
    ]),
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LIGHT_BG_RGB },
  });
  y = getFinalY(doc, y + 22);

  // Funções nominais dos oficiais
  const officerSlotRows: string[][] = [];
  activeTopics.forEach((t) => {
    t.namedSlots.forEach((slot) => {
      const m = slot.militar;
      const autoKey = m ? getMilitarAutoKey(m) : null;
      const effectiveKey = m ? getMilitarEffectiveKey(m) : null;
      const isReclass = Boolean(m && autoKey && effectiveKey && autoKey !== effectiveKey);
      officerSlotRows.push([
        t.displayTag,
        `Vaga ${String(slot.index + 1).padStart(2, '0')}`,
        slot.funcaoNome,
        m ? `${m.postoGraduacao} ${m.nomeGuerra}` : 'VAGA EM ABERTO',
        m ? m.matricula : '—',
        m ? (isReclass ? `Reclassificado (Origem: ${DISPLAY_TAG_MAP.get(autoKey!) || autoKey})` : m.situacao || 'Pronto') : 'Em aberto',
      ]);
    });
  });

  if (officerSlotRows.length > 0) {
    y = drawSectionHeading(doc, '2. DISTRIBUIÇÃO NOMINAL DAS FUNÇÕES DOS OFICIAIS', y);
    autoTable(doc, {
      startY: y,
      head: [['Posto / Quadro', 'Vaga', 'Função Nominal', 'Militar Ocupante', 'Matrícula', 'Situação / Origem']],
      body: officerSlotRows,
      theme: 'striped',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
    y = getFinalY(doc, y + 22);
  }

  // Relação nominal completa por classificação (Praças e eventuais excedentes)
  const militaresAlocadosRows: string[][] = [];
  activeTopics.forEach((t) => {
    t.unslottedMilitares.forEach((m, idx) => {
      const autoKey = getMilitarAutoKey(m);
      const effectiveKey = getMilitarEffectiveKey(m);
      const isReclass = autoKey !== effectiveKey;
      militaresAlocadosRows.push([
        t.displayTag,
        t.namedSlots.length > 0 ? `Exced. ${String(idx + 1).padStart(2, '0')}` : `Vaga ${String(idx + 1).padStart(2, '0')}`,
        `${m.postoGraduacao} ${m.nomeGuerra}`,
        m.nomeCompleto,
        m.matricula,
        m.situacao || 'Pronto',
        isReclass ? `Origem: ${DISPLAY_TAG_MAP.get(autoKey) || autoKey} -> ${t.displayTag}` : 'Graduação de origem',
      ]);
    });
  });

  if (militaresAlocadosRows.length > 0) {
    y = drawSectionHeading(doc, '3. PRAÇAS (QPC) E MILITARES ALOCADOS POR GRADUAÇÃO', y);
    autoTable(doc, {
      startY: y,
      head: [['Classificação', 'Vaga', 'Militar', 'Nome Completo', 'Matrícula', 'Situação', 'Observação de Origem']],
      body: militaresAlocadosRows,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }

  addPageFooters(doc, 'Classificações e Quadro de Vagas');
  doc.save(`Relatorio_Classificacoes_4BPM_${dateFileSuffix()}.pdf`);
}
