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
  getMilitaresSemClassificacaoVaga,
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
// 1. RELATÓRIO GERAL COMPLETO (VISÃO GERAL — SEM ABA ESCALA EXTRA)
// ============================================================================
export interface RelatorioGeralParams {
  metrics: DashboardMetrics;
  efetivo: EfetivoMilitar[];
  ferias: PrevisaoFerias[];
  dispensas: DispensaMedicaLTS[];
  supervisores: SupervisorOficial[];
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
    quadroVagas,
    afastadosBreakdown,
  } = params;

  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO GERAL DO BATALHÃO (COMPLETO)',
    'Consolidação completa: Visão Geral, Classificações, Efetivo, Férias, Dispensas/LTS e Supervisores',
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

  const semVagaGeral = getMilitaresSemClassificacaoVaga(efetivo);
  if (semVagaGeral.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [['Militar (Situação Excepcional s/ Vaga)', 'Matrícula', 'Quadro Origem', 'Situação', 'Motivo']],
      body: semVagaGeral.map((m) => {
        const autoKey = getMilitarAutoKey(m);
        return [
          `${m.postoGraduacao} ${m.nomeGuerra}`,
          m.matricula,
          DISPLAY_TAG_MAP.get(autoKey) || autoKey,
          m.situacao || '—',
          m.semClassificacaoMotivo?.trim() || 'Não informado',
        ];
      }),
      theme: 'grid',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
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
      head: [['Nº', 'Tipo', 'Posto', 'Militar', 'Matrícula', 'Início', 'Fim Previsto', 'Dias', 'CID', 'Homologação', 'Situação']],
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
        d.homologada ? 'Foi Homologada' : 'Não foi Homologada',
        d.situacao,
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [153, 27, 27], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }
  y = getFinalY(doc, y + 20);

  // SEÇÃO 6: SUPERVISORES E OPERAÇÕES
  y = drawSectionHeading(doc, `6. SUPERVISORES E OPERAÇÕES (${supervisores.length} CONCORRENTES)`, y);

  if (supervisores.length === 0) {
    autoTable(doc, {
      startY: y,
      head: [['Supervisores']],
      body: [['Nenhum supervisor cadastrado.']],
      theme: 'grid',
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: NAVY_RGB, textColor: 255 },
    });
  } else {
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Posto/Grad.', 'Nome de Guerra', 'Matrícula', 'Função', 'Status Escala', 'Última Operação', 'Data', 'Dias s/ Op.', 'Total Op.']],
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
  doc.save(`Relatorio_Geral_Completo_4BPM_${dateFileSuffix()}.pdf`);
}

// ============================================================================
// 1B. RELATÓRIO GERAL RESUMIDO EM 1 PÁGINA (PANORAMA EXECUTIVO COM GRÁFICOS)
// ============================================================================
function drawPieSector(
  doc: jsPDF,
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  rgb: [number, number, number]
) {
  const span = endAngle - startAngle;
  if (span <= 0.001) return;
  const steps = Math.max(4, Math.ceil(span / 0.06));
  doc.setFillColor(...rgb);
  doc.setDrawColor(...rgb);
  for (let i = 0; i < steps; i++) {
    const a1 = startAngle + (span * i) / steps;
    const a2 = startAngle + (span * (i + 1)) / steps;
    doc.triangle(
      cx,
      cy,
      cx + r * Math.cos(a1),
      cy + r * Math.sin(a1),
      cx + r * Math.cos(a2),
      cy + r * Math.sin(a2),
      'F'
    );
  }
}

export async function generateRelatorioResumidoPdf(params: RelatorioGeralParams): Promise<void> {
  const {
    metrics,
    efetivo,
    ferias,
    dispensas,
    supervisores,
    quadroVagas,
    afastadosBreakdown,
  } = params;

  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth(); // 297
  const pageHeight = doc.internal.pageSize.getHeight(); // 210

  // Compact Top Header (y: 0..22)
  doc.setFillColor(...NAVY_RGB);
  doc.rect(0, 0, pageWidth, 22, 'F');
  let headerTextX = 12;
  if (brasao) {
    try {
      doc.addImage(brasao, 'PNG', 10, 2.5, 13, 17);
      headerTextX = 27;
    } catch {
      headerTextX = 12;
    }
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('POLÍCIA MILITAR DE ALAGOAS — 4º BATALHÃO DE POLÍCIA MILITAR', headerTextX, 8);
  doc.setFontSize(12.5);
  doc.text('PANORAMA GERAL DO BATALHÃO — RELATÓRIO RESUMIDO', headerTextX, 14.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(219, 234, 254);
  doc.text(
    'Síntese Executiva em Página Única: Efetivo, Distribuição, Quadro de Vagas, Saúde/Férias e Supervisores',
    headerTextX,
    19.2
  );
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Emitido em: ${formatDateTimeNowBR()}`, pageWidth - 12, 8.5, { align: 'right' });

  // Cálculos consolidados
  const topics = buildClassificacoesTopics(efetivo, quadroVagas);
  const activeTopics = topics.filter((t) => t.previstas > 0 || t.militares.length > 0);
  const oficiaisTopics = activeTopics.filter((t) => t.categoria.startsWith('Oficiais'));
  const pracasTopics = activeTopics.filter((t) => t.categoria === 'Praças');
  const ofPrev = oficiaisTopics.reduce((s, t) => s + t.previstas, 0);
  const ofPreen = oficiaisTopics.reduce((s, t) => s + t.preenchidas, 0);
  const prPrev = pracasTopics.reduce((s, t) => s + t.previstas, 0);
  const prPreen = pracasTopics.reduce((s, t) => s + t.preenchidas, 0);
  const totalPrev = ofPrev + prPrev;
  const totalPreen = ofPreen + prPreen;
  const totalRest = activeTopics.reduce((s, t) => s + t.restantes, 0);

  const pctOcupacao =
    metrics.efetivoTotalPrevisto > 0
      ? Math.round((metrics.efetivoExistente / metrics.efetivoTotalPrevisto) * 100)
      : 0;
  const pctProntidao =
    metrics.efetivoExistente > 0
      ? Math.round((metrics.efetivoDisponivel / metrics.efetivoExistente) * 100)
      : 0;

  const ativosSup = supervisores.filter((s) => s.ativoNaEscala);
  const subtenSupCount = supervisores.filter((s) => s.postoGraduacao === 'Subten').length;
  const totalOpsCount = supervisores.reduce(
    (acc, s) => acc + (s.historicoOperacoes?.length || (s.ultimaOperacaoData ? 1 : 0)),
    0
  );

  // Row 1: 6 KPI Cards (y: 25..42)
  const kpiCards: {
    label: string;
    value: string;
    sub: string;
    accent: [number, number, number];
  }[] = [
    {
      label: 'EFETIVO PREVISTO',
      value: String(metrics.efetivoTotalPrevisto),
      sub: `QO: ${ofPrev} | QPC: ${prPrev}`,
      accent: [30, 58, 138],
    },
    {
      label: 'EFETIVO EXISTENTE',
      value: String(metrics.efetivoExistente),
      sub: `${pctOcupacao}% do previsto`,
      accent: [15, 36, 71],
    },
    {
      label: 'EFETIVO DISPONÍVEL',
      value: String(metrics.efetivoDisponivel),
      sub: `${pctProntidao}% pronto p/ serviço`,
      accent: [5, 150, 105],
    },
    {
      label: 'INDISPONÍVEL',
      value: String(metrics.afastados),
      sub: `Férias, LTS, Dispensas`,
      accent: [217, 119, 6],
    },
    {
      label: 'ATIV. FIM / MEIO',
      value: `${metrics.atividadeFimGeral} / ${metrics.atividadeMeio}`,
      sub: 'Operacional / Adm.',
      accent: [37, 99, 235],
    },
    {
      label: 'SUPERVISORES ATIVOS',
      value: `${ativosSup.length}/${supervisores.length}`,
      sub: `${totalOpsCount} op. • ${subtenSupCount} ST`,
      accent: [79, 70, 229],
    },
  ];

  const cardGap = 2.6;
  const marginX = 12;
  const cardW = (pageWidth - marginX * 2 - cardGap * 5) / 6;
  const cardY = 25;
  const cardH = 17.5;

  kpiCards.forEach((c, idx) => {
    const cx = marginX + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFillColor(...c.accent);
    doc.rect(cx, cardY, 1.8, cardH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 4, cardY + 4.8);

    doc.setFontSize(12.5);
    doc.setTextColor(15, 23, 42);
    doc.text(c.value, cx + 4, cardY + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(71, 85, 105);
    doc.text(c.sub, cx + 4, cardY + 15.5);
  });

  // Helper to draw Card Panels
  const drawPanelBox = (x: number, y: number, w: number, h: number, title: string, badge?: string) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, y, w, h, 2, 2, 'FD');

    doc.setFillColor(241, 245, 249);
    doc.rect(x + 0.3, y + 0.3, w - 0.6, 7, 'F');
    doc.setFillColor(...NAVY_RGB);
    doc.rect(x + 0.3, y + 0.3, 2, 7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY_RGB);
    doc.text(title, x + 4.5, y + 5);

    if (badge) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text(badge, x + w - 3, y + 5, { align: 'right' });
    }
  };

  // Layout Columns: Left (x=12, w=134), Right (x=151, w=134)
  const leftX = 12;
  const rightX = 151;
  const colW = 134;

  // --------------------------------------------------------------------------
  // PAINEL 1 (Top-Left): DISTRIBUIÇÃO GERAL DO EFETIVO (GRÁFICO DE ROSCA)
  // --------------------------------------------------------------------------
  const p1Y = 45.5;
  const p1H = 63;
  drawPanelBox(leftX, p1Y, colW, p1H, '1. DISTRIBUIÇÃO GERAL DO EFETIVO', `${metrics.efetivoExistente} Militares`);

  const donutData: { label: string; value: number; rgb: [number, number, number] }[] = [
    { label: 'Atividade Fim', value: metrics.atividadeFimGeral, rgb: [37, 99, 235] },
    { label: 'Atividade Meio', value: metrics.atividadeMeio, rgb: [15, 36, 71] },
    { label: 'À Disposição', value: metrics.aDisposicaoCount, rgb: [100, 116, 139] },
    { label: 'Em Férias', value: metrics.feriasCount, rgb: [245, 158, 11] },
    { label: 'LTS / Dispensas', value: metrics.ltsDispensasCount, rgb: [220, 38, 38] },
    { label: 'Decisão Judicial', value: metrics.decisaoJudicialCount, rgb: [124, 58, 237] },
  ];
  const donutTotal = donutData.reduce((acc, d) => acc + d.value, 0);
  const donutCx = leftX + 29;
  const donutCy = p1Y + 36.5;
  const donutROuter = 19.5;
  const donutRInner = 10.5;

  if (donutTotal <= 0) {
    drawPieSector(doc, donutCx, donutCy, donutROuter, 0, Math.PI * 2, [226, 232, 240]);
  } else {
    let angle = -Math.PI / 2;
    donutData.forEach((seg) => {
      if (seg.value <= 0) return;
      const sliceAngle = (seg.value / donutTotal) * Math.PI * 2;
      drawPieSector(doc, donutCx, donutCy, donutROuter, angle, angle + sliceAngle, seg.rgb);
      angle += sliceAngle;
    });
  }
  // White inner cutout for Donut
  doc.setFillColor(255, 255, 255);
  doc.circle(donutCx, donutCy, donutRInner, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(String(metrics.efetivoExistente), donutCx, donutCy + 1, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.setTextColor(100, 116, 139);
  doc.text('EXISTENTE', donutCx, donutCy + 4.8, { align: 'center' });

  // Legend & horizontal percent bars beside donut (6 categories fitting cleanly above p1Y + 51.5)
  const legX = leftX + 56;
  const legW = colW - 60;
  donutData.forEach((item, idx) => {
    const iy = p1Y + 9.6 + idx * 6.8;
    const pct = donutTotal > 0 ? Math.round((item.value / donutTotal) * 100) : 0;

    doc.setFillColor(...item.rgb);
    doc.roundedRect(legX, iy, 2.5, 2.5, 0.5, 0.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(30, 41, 59);
    doc.text(item.label, legX + 4.2, iy + 2.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(15, 23, 42);
    doc.text(`${item.value} (${pct}%)`, legX + legW, iy + 2.2, { align: 'right' });

    // Mini bar track
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(legX, iy + 3.1, legW, 2.0, 0.6, 0.6, 'F');
    const fillW = Math.max(pct > 0 ? 1.5 : 0, (legW * pct) / 100);
    if (fillW > 0) {
      doc.setFillColor(...item.rgb);
      doc.roundedRect(legX, iy + 3.1, fillW, 2.0, 0.6, 0.6, 'F');
    }
  });

  // Bottom mini metrics inside Panel 1
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(legX, p1Y + 51.5, legW, 8.5, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(5, 150, 105);
  doc.text(`Prontidão: ${pctProntidao}%`, legX + 3, p1Y + 56.8);
  doc.setTextColor(30, 58, 138);
  doc.text(`Ocupação do Quadro: ${pctOcupacao}%`, legX + legW - 3, p1Y + 56.8, { align: 'right' });

  // --------------------------------------------------------------------------
  // PAINEL 2 (Bottom-Left): QUADRO DE VAGAS POR POSTO / GRADUAÇÃO
  // --------------------------------------------------------------------------
  const p2Y = 111.5;
  const p2H = 84;
  drawPanelBox(
    leftX,
    p2Y,
    colW,
    p2H,
    '2. QUADRO DE VAGAS POR POSTO / GRADUAÇÃO',
    `Prev: ${totalPrev} • Preen: ${totalPreen} • Vagas: ${totalRest}`
  );

  // Two summary pills: Oficiais (QO) vs Praças (QPC)
  const qSumY = p2Y + 9.5;
  const halfSumW = (colW - 10) / 2;

  const renderGroupProgress = (
    x: number,
    title: string,
    filled: number,
    planned: number,
    barRgb: [number, number, number]
  ) => {
    const pct = planned > 0 ? Math.min(100, Math.round((filled / planned) * 100)) : 0;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, qSumY, halfSumW, 9.5, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(title, x + 2.5, qSumY + 3.8);
    doc.text(`${filled}/${planned} (${pct}%)`, x + halfSumW - 2.5, qSumY + 3.8, { align: 'right' });

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(x + 2.5, qSumY + 5.5, halfSumW - 5, 2.3, 0.7, 0.7, 'F');
    const fw = ((halfSumW - 5) * pct) / 100;
    if (fw > 0) {
      doc.setFillColor(...barRgb);
      doc.roundedRect(x + 2.5, qSumY + 5.5, fw, 2.3, 0.7, 0.7, 'F');
    }
  };

  renderGroupProgress(leftX + 3.5, 'OFICIAIS (QOEM / QOE)', ofPreen, ofPrev, [37, 99, 235]);
  renderGroupProgress(leftX + 6.5 + halfSumW, 'PRAÇAS (QPC)', prPreen, prPrev, [15, 36, 71]);

  // Horizontal bars for each active rank
  const maxRankRows = 14;
  const visibleTopics = activeTopics.slice(0, maxRankRows);
  const rankStartY = p2Y + 21.5;
  const availableRankH = p2H - 23.5;
  const rowStep = Math.min(4.6, availableRankH / Math.max(1, visibleTopics.length));

  visibleTopics.forEach((t, idx) => {
    const ry = rankStartY + idx * rowStep;
    const labelX = leftX + 4;
    const barX = leftX + 32;
    const barW = colW - 60;
    const ratio = t.previstas > 0 ? Math.min(1, t.preenchidas / t.previstas) : t.preenchidas > 0 ? 1 : 0;
    const barColor: [number, number, number] =
      t.excedente > 0
        ? [217, 119, 6]
        : t.restantes === 0 && t.previstas > 0
        ? [5, 150, 105]
        : t.categoria.startsWith('Oficiais')
        ? [37, 99, 235]
        : [30, 58, 138];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(30, 41, 59);
    doc.text(t.displayTag, labelX, ry + 2.6);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(barX, ry + 0.4, barW, 2.7, 0.6, 0.6, 'F');
    if (ratio > 0) {
      doc.setFillColor(...barColor);
      doc.roundedRect(barX, ry + 0.4, Math.max(1.5, barW * ratio), 2.7, 0.6, 0.6, 'F');
    }

    const statusText =
      t.excedente > 0
        ? `+${t.excedente} exc.`
        : t.restantes > 0
        ? `-${t.restantes} ab.`
        : 'OK';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(15, 23, 42);
    doc.text(`${t.preenchidas}/${t.previstas}`, barX + barW + 2, ry + 2.6);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(
      t.excedente > 0 ? 180 : t.restantes > 0 ? 100 : 5,
      t.excedente > 0 ? 83 : t.restantes > 0 ? 116 : 150,
      t.excedente > 0 ? 9 : t.restantes > 0 ? 139 : 105
    );
    doc.text(statusText, leftX + colW - 3.5, ry + 2.6, { align: 'right' });
  });

  // --------------------------------------------------------------------------
  // PAINEL 3 (Top-Right): AFASTAMENTOS, SAÚDE, HOMOLOGAÇÃO E FÉRIAS
  // --------------------------------------------------------------------------
  const p3Y = 45.5;
  const p3H = 63;
  const totalAfastadosCat =
    afastadosBreakdown.ferias +
    afastadosBreakdown.lts +
    afastadosBreakdown.dispensasVigentes +
    afastadosBreakdown.licencasEspeciais;

  drawPanelBox(
    rightX,
    p3Y,
    colW,
    p3H,
    '3. AFASTAMENTOS, SAÚDE & HOMOLOGAÇÃO',
    `Total Afastados: ${totalAfastadosCat}`
  );

  const afastBars: { label: string; value: number; rgb: [number, number, number] }[] = [
    { label: 'Férias (Mês/Gozo)', value: afastadosBreakdown.ferias, rgb: [16, 185, 129] },
    { label: 'LTS (Junta Médica)', value: afastadosBreakdown.lts, rgb: [13, 148, 136] },
    { label: 'Dispensas Médicas', value: afastadosBreakdown.dispensasVigentes, rgb: [220, 38, 38] },
    { label: 'Licenças Especiais', value: afastadosBreakdown.licencasEspeciais, rgb: [79, 70, 229] },
  ];
  const maxAfastVal = Math.max(1, ...afastBars.map((b) => b.value));

  afastBars.forEach((b, idx) => {
    const by = p3Y + 10.5 + idx * 7.8;
    const bTrackX = rightX + 44;
    const bTrackW = colW - 58;
    const bw = b.value > 0 ? Math.max(2, (bTrackW * b.value) / maxAfastVal) : 0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(b.label, rightX + 4, by + 3.2);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(bTrackX, by + 0.6, bTrackW, 3.6, 0.8, 0.8, 'F');
    if (bw > 0) {
      doc.setFillColor(...b.rgb);
      doc.roundedRect(bTrackX, by + 0.6, bw, 3.6, 0.8, 0.8, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(String(b.value).padStart(2, '0'), rightX + colW - 4, by + 3.4, { align: 'right' });
  });

  // Homologação & Férias Breakdown cards inside bottom of Panel 3
  const dispensasHomologadas = dispensas.filter((d) => d.homologada).length;
  const dispensasNaoHomologadas = dispensas.length - dispensasHomologadas;
  const feriasEmGozo = ferias.filter((f) => f.situacao === 'Em Gozo').length;
  const feriasPrevistas = ferias.filter((f) => f.situacao === 'Prevista').length;

  const box3Y = p3Y + 43.5;
  const box3W = (colW - 10) / 2;

  // Box Homologação
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(254, 202, 202);
  doc.roundedRect(rightX + 3.5, box3Y, box3W, 16.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(153, 27, 27);
  doc.text('STATUS DE HOMOLOGAÇÃO (LTS/DISP.)', rightX + 6, box3Y + 4.8);
  doc.setFontSize(7.2);
  doc.setTextColor(5, 150, 105);
  doc.text(`Homologadas: ${dispensasHomologadas}`, rightX + 6, box3Y + 10);
  doc.setTextColor(185, 28, 28);
  doc.text(`Não Homologadas: ${dispensasNaoHomologadas}`, rightX + 6, box3Y + 14.3);

  // Box Férias Anuais
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(rightX + 6.5 + box3W, box3Y, box3W, 16.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(6, 78, 59);
  doc.text(`PLANO DE FÉRIAS (${ferias.length} REG.)`, rightX + 9 + box3W, box3Y + 4.8);
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Em Gozo: ${feriasEmGozo}  |  Previstas: ${feriasPrevistas}`, rightX + 9 + box3W, box3Y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Concluídas: ${ferias.filter((f) => f.situacao === 'Concluída').length} • Interr.: ${ferias.filter((f) => f.situacao === 'Interrompida').length}`,
    rightX + 9 + box3W,
    box3Y + 14.3
  );

  // --------------------------------------------------------------------------
  // PAINEL 4 (Bottom-Right): SUPERVISORES & RESUMO OPERACIONAL
  // --------------------------------------------------------------------------
  const p4Y = 111.5;
  const p4H = 84;
  drawPanelBox(
    rightX,
    p4Y,
    colW,
    p4H,
    '4. SUPERVISORES & RESUMO OPERACIONAL',
    `${ativosSup.length} Ativos • ${totalOpsCount} Operações`
  );

  // Top summary strip inside Panel 4
  const supSummaryY = p4Y + 9.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX + 3.5, supSummaryY, colW - 7, 9, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Concorrentes: ${supervisores.length}   |   Ativos: ${ativosSup.length}   |   Subtenentes Incluídos: ${subtenSupCount}   |   Operações: ${totalOpsCount}`,
    rightX + colW / 2,
    supSummaryY + 5.7,
    { align: 'center' }
  );

  // Subheading for Top Waiting Supervisors
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('ESCALA DE SUPERVISÃO — MAIOR TEMPO SEM OPERAÇÃO (TOP 6 ATIVOS)', rightX + 4, p4Y + 23);

  const rankedSupervisores = [...ativosSup]
    .map((s) => ({
      sup: s,
      dias: calcularDiasSemOperacao(s.ultimaOperacaoData),
    }))
    .sort((a, b) => {
      if (a.dias === null && b.dias === null) return a.sup.nomeGuerra.localeCompare(b.sup.nomeGuerra);
      if (a.dias === null) return -1;
      if (b.dias === null) return 1;
      return b.dias - a.dias;
    })
    .slice(0, 6);

  const maxDias = Math.max(
    1,
    ...rankedSupervisores.map((r) => (r.dias === null ? 60 : r.dias))
  );

  if (rankedSupervisores.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Nenhum supervisor ativo cadastrado no momento.', rightX + colW / 2, p4Y + 42, { align: 'center' });
  } else {
    rankedSupervisores.forEach((item, idx) => {
      const sy = p4Y + 26.5 + idx * 7.6;
      const nameStr = `${item.sup.postoGraduacao} ${item.sup.nomeGuerra}`.slice(0, 22);
      const opStr = item.sup.ultimaOperacaoData
        ? `${formatDateIsoToBR(item.sup.ultimaOperacaoData)}`
        : 'Sem registro';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(`${idx + 1}. ${nameStr}`, rightX + 4, sy + 3.2);

      const barX = rightX + 52;
      const barW = colW - 84;
      const barVal = item.dias === null ? maxDias : item.dias;
      const fillW = Math.max(2, (barW * barVal) / maxDias);
      const barRgb: [number, number, number] =
        item.dias === null ? [217, 119, 6] : item.dias >= 15 ? [220, 38, 38] : [37, 99, 235];

      doc.setFillColor(241, 245, 249);
      doc.roundedRect(barX, sy + 0.7, barW, 3.2, 0.7, 0.7, 'F');
      doc.setFillColor(...barRgb);
      doc.roundedRect(barX, sy + 0.7, fillW, 3.2, 0.7, 0.7, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...barRgb);
      doc.text(
        item.dias === null ? 'S/ Reg.' : `${item.dias}d (${opStr})`,
        rightX + colW - 4,
        sy + 3.2,
        { align: 'right' }
      );
    });
  }

  // Bottom Executive Callout inside Panel 4
  const calloutY = p4Y + 73;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(rightX + 3.5, calloutY, colW - 7, 8.5, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(30, 58, 138);
  const alertSummary =
    dispensasNaoHomologadas > 0
      ? `Atenção: ${dispensasNaoHomologadas} dispensa(s)/LTS aguardando homologação • ${totalRest} vaga(s) em aberto no quadro.`
      : `Situação Regular: Todas as dispensas/LTS homologadas • ${totalRest} vaga(s) em aberto no quadro.`;
  doc.text(alertSummary, rightX + 6, calloutY + 5.4);

  // Page Footer (1 page only)
  doc.setDrawColor(226, 232, 240);
  doc.line(12, pageHeight - 10.5, pageWidth - 12, pageHeight - 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_RGB);
  doc.text('4º BPM - Gestão de Efetivo • Relatório Executivo Resumido (Panorama em 1 Página)', 12, pageHeight - 5.5);
  doc.text('Página 1 de 1', pageWidth - 12, pageHeight - 5.5, { align: 'right' });

  doc.save(`Relatorio_Resumido_4BPM_${dateFileSuffix()}.pdf`);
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
  selectedYear: number | string,
  selectedMonth: string,
  impactoOperacional: number,
  descontadosCount: number,
  getCategoria: (item: PrevisaoFerias) => string
): Promise<void> {
  const brasao = await loadBrasaoDataUrl();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const yearLabel = String(selectedYear);

  const y = drawDocumentHeader(
    doc,
    `RELATÓRIO DO PLANO DE FÉRIAS — ${yearLabel}`,
    `Filtro: ${selectedMonth === 'TODOS' ? 'Todos os Meses' : selectedMonth} • Total: ${feriasList.length} militares • Impacto Operacional: ${impactoOperacional} (Descontados: ${descontadosCount})`,
    brasao
  );

  autoTable(doc, {
    startY: y,
    head: [['Nº', 'Mês / Ano', 'Posto', 'Nome Completo', 'Matrícula', 'Classificação', 'Impacto', 'Período', 'Situação']],
    body:
      feriasList.length > 0
        ? feriasList.map((f, i) => {
            const cat = getCategoria(f);
            return [
              String(i + 1),
              `${f.mesPrevisto}/${f.ano}`,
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

  addPageFooters(doc, `Plano de Férias ${yearLabel}`);
  const safeYearFile = yearLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Relatorio_Ferias_${safeYearFile}_4BPM_${dateFileSuffix()}.pdf`);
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
    head: [['Nº', 'Tipo', 'Posto', 'Militar', 'Matrícula', 'Início', 'Fim Previsto', 'Dias', 'CID', 'Homologação', 'Situação', 'Observação']],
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
            d.homologada ? 'Foi Homologada' : 'Não foi Homologada',
            d.situacao,
            d.observacoes || '—',
          ])
        : [['—', '—', '—', 'Nenhum registro de dispensa/LTS encontrado.', '—', '—', '—', '—', '—', '—', '—', '—']],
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
  const militaresSemVaga = getMilitaresSemClassificacaoVaga(efetivo);
  const activeTopics = topics.filter((t) => t.previstas > 0 || t.militares.length > 0);
  const totalPrevistas = activeTopics.reduce((acc, t) => acc + t.previstas, 0);
  const totalPreenchidas = activeTopics.reduce((acc, t) => acc + t.preenchidas, 0);
  const totalRestantes = activeTopics.reduce((acc, t) => acc + t.restantes, 0);

  let y = drawDocumentHeader(
    doc,
    'RELATÓRIO DE CLASSIFICAÇÕES E QUADRO DE VAGAS',
    `Previstas: ${totalPrevistas} • Preenchidas: ${totalPreenchidas} • Restantes: ${totalRestantes}${
      militaresSemVaga.length > 0 ? ` • Sem Ocupar Vaga: ${militaresSemVaga.length}` : ''
    }`,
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
    y = getFinalY(doc, y + 22);
  }

  if (militaresSemVaga.length > 0) {
    y = drawSectionHeading(
      doc,
      `4. SITUAÇÕES EXCEPCIONAIS — SEM OCUPAÇÃO DE VAGA (${militaresSemVaga.length})`,
      y
    );
    autoTable(doc, {
      startY: y,
      head: [['Nº', 'Militar', 'Nome Completo', 'Matrícula', 'Origem (Quadro)', 'Situação', 'Motivo']],
      body: militaresSemVaga.map((m, idx) => {
        const autoKey = getMilitarAutoKey(m);
        return [
          String(idx + 1),
          `${m.postoGraduacao} ${m.nomeGuerra}`,
          m.nomeCompleto,
          m.matricula,
          DISPLAY_TAG_MAP.get(autoKey) || autoKey,
          m.situacao || '—',
          m.semClassificacaoMotivo?.trim() || 'Não informado',
        ];
      }),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: LIGHT_BG_RGB },
    });
  }

  addPageFooters(doc, 'Classificações e Quadro de Vagas');
  doc.save(`Relatorio_Classificacoes_4BPM_${dateFileSuffix()}.pdf`);
}
