import * as XLSX from 'xlsx';
import { SoldierService } from '../types';

const STORAGE_LOCAL_DATA_KEY = 'servicos_extras_local_backup_v1';
const STORAGE_IMPORT_META_KEY = 'servicos_extras_import_meta_v1';

export interface ExtrasImportMeta {
  fileName: string;
  importedAtIso: string;
  sheetsProcessed: string[];
  totalMilitares: number;
  totalDatas: number;
}

export interface ExtrasExcelImportResult {
  soldiers: SoldierService[];
  sheetsProcessed: string[];
  totalDatesParsed: number;
}

const MONTH_NAMES_LONG = [
  'JANEIRO',
  'FEVEREIRO',
  'MARÇO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
];

const MONTH_NAMES_ASCII = [
  'JANEIRO',
  'FEVEREIRO',
  'MARCO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
];

const MONTH_NAMES_SHORT = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
];

const SECTION_DIVIDER_LABELS = new Set([
  'SOLO',
  'FT',
  'FORCA TATICA',
  '24H',
  '24 H',
  '24 HORAS',
  'ADMIN',
  'ADM',
  'ADMINISTRATIVO',
  'EXPEDIENTE',
  'SUBTOTAL',
  'TOTAL',
  'TOTAL GERAL',
  'MOTORISTA',
  'PATRULHEIRO',
  'GRADUADO',
  'OFICIAIS',
  'PRACAS',
]);

const RANK_PREFIX_REGEX =
  /^(CEL|TEN[\s-]*CEL|TC|MAJ|CAP|1[º°O]?\s*TEN|2[º°O]?\s*TEN|ST|SUBTEN|SUB[\s-]*TEN|1[º°O]?\s*SGT|2[º°O]?\s*SGT|3[º°O]?\s*SGT|CB|SD)\b/i;

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function detectMonthFromHeader(headerRaw: unknown): number | null {
  const norm = normalizeText(headerRaw);
  if (!norm) return null;

  for (let i = 0; i < 12; i++) {
    if (norm === MONTH_NAMES_ASCII[i] || norm.startsWith(MONTH_NAMES_ASCII[i])) {
      return i + 1;
    }
    if (norm === MONTH_NAMES_SHORT[i] || new RegExp(`^${MONTH_NAMES_SHORT[i]}\\b`).test(norm)) {
      return i + 1;
    }
  }
  return null;
}

function isValidDayMonth(day: number, month: number): boolean {
  if (!Number.isInteger(day) || !Number.isInteger(month)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const maxDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= maxDays;
}

interface ParsedCellDate {
  day: number;
  month: number;
  year: number;
  original: string;
}

function parseExcelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 90000) return null;
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const dt = new Date(utcMs);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 12, 0, 0);
}

/**
 * Parses date cells following the 4º BPM Excel layout:
 * - "15.01", "01.02", "07.09"
 * - "23,05" (comma as day.month separator without spaces)
 * - "04.06 - 29.06", "08.11 - 15.11"
 * - "09.01 31.01"
 * - "02, 12 E 17.04" (standalone days inheriting month from cell or month column header)
 * - ".05 - 15.05 - 24/05/2026" (ignores broken ".05" while capturing valid dates)
 * - Date objects or Excel serial numbers
 */
function parseCellDates(
  cellValue: unknown,
  columnMonth: number | undefined,
  defaultYear: number
): ParsedCellDate[] {
  if (cellValue === null || cellValue === undefined || cellValue === '') return [];

  if (cellValue instanceof Date && !Number.isNaN(cellValue.getTime())) {
    const y = cellValue.getFullYear() >= 2000 ? cellValue.getFullYear() : defaultYear;
    const m = cellValue.getMonth() + 1;
    const d = cellValue.getDate();
    return [
      {
        day: d,
        month: m,
        year: y,
        original: `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`,
      },
    ];
  }

  if (typeof cellValue === 'number') {
    const dt = parseExcelSerialToDate(cellValue);
    if (dt) {
      return [
        {
          day: dt.getDate(),
          month: dt.getMonth() + 1,
          year: dt.getFullYear(),
          original: `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}`,
        },
      ];
    }
    // Single integer day inside a month column (e.g. 15 in JANEIRO)
    if (columnMonth && isValidDayMonth(Math.round(cellValue), columnMonth)) {
      const d = Math.round(cellValue);
      return [
        {
          day: d,
          month: columnMonth,
          year: defaultYear,
          original: `${String(d).padStart(2, '0')}.${String(columnMonth).padStart(2, '0')}`,
        },
      ];
    }
    return [];
  }

  const rawText = String(cellValue).trim();
  if (!rawText) return [];

  // Normalize comma used strictly as DD,MM separator (no space after comma, e.g. "23,05" -> "23.05")
  // Leaves "02, 12 E 17.04" untouched for standalone day extraction.
  const preNormalized = rawText
    .toUpperCase()
    .replace(/\b(\d{1,2}),(\d{2})(?!\d)/g, '$1.$2');

  const results: ParsedCellDate[] = [];
  const fullDateRegex = /(?<!\.)\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b/g;

  let remaining = preNormalized;
  let match: RegExpExecArray | null;
  let inferredMonthFromCell: number | undefined;

  while ((match = fullDateRegex.exec(preNormalized)) !== null) {
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    let year = defaultYear;
    if (match[3]) {
      const yNum = parseInt(match[3], 10);
      year = yNum < 100 ? 2000 + yNum : yNum;
    }

    if (isValidDayMonth(day, month)) {
      inferredMonthFromCell = month;
      const original = match[3]
        ? `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`
        : `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}`;
      results.push({ day, month, year, original });
      remaining = remaining.replace(match[0], ' ');
    }
  }

  // Pass 2: Handle standalone day numbers such as "02, 12 E 17.04"
  const fallbackMonth = columnMonth ?? inferredMonthFromCell;
  if (fallbackMonth) {
    // Strip broken ".05" fragments so they aren't parsed as day 05
    const cleanedRemaining = remaining.replace(/(?:^|\s)[./-]\d{1,2}\b/g, ' ');
    const standaloneDayRegex = /\b(\d{1,2})\b/g;
    let dayMatch: RegExpExecArray | null;
    while ((dayMatch = standaloneDayRegex.exec(cleanedRemaining)) !== null) {
      const day = parseInt(dayMatch[1], 10);
      if (isValidDayMonth(day, fallbackMonth)) {
        results.push({
          day,
          month: fallbackMonth,
          year: defaultYear,
          original: `${String(day).padStart(2, '0')}.${String(fallbackMonth).padStart(2, '0')}`,
        });
      }
    }
  }

  return results;
}

interface SheetLayout {
  headerRowIndex: number;
  postoColIdx: number;
  nameColIdx: number;
  columnMonthMap: Record<number, number>;
}

function detectSheetLayout(rows: unknown[][]): SheetLayout | null {
  const scanLimit = Math.min(rows.length, 25);

  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    let postoColIdx = -1;
    let nameColIdx = -1;
    const columnMonthMap: Record<number, number> = {};
    let monthCount = 0;

    row.forEach((cell, colIdx) => {
      const norm = normalizeText(cell);
      if (!norm) return;

      const m = detectMonthFromHeader(norm);
      if (m !== null) {
        columnMonthMap[colIdx] = m;
        monthCount++;
        return;
      }

      if (
        postoColIdx === -1 &&
        (norm.includes('POSTO') || norm.includes('GRAD'))
      ) {
        postoColIdx = colIdx;
        return;
      }

      if (
        nameColIdx === -1 &&
        (norm.includes('NOME') || norm.includes('MILITAR') || norm.includes('POLICIAL'))
      ) {
        nameColIdx = colIdx;
      }
    });

    if (monthCount >= 3 || (nameColIdx !== -1 && monthCount >= 1)) {
      if (nameColIdx === -1) {
        nameColIdx = postoColIdx === 0 ? 1 : 0;
      }
      return {
        headerRowIndex: r,
        postoColIdx,
        nameColIdx,
        columnMonthMap,
      };
    }
  }

  return null;
}

export async function parseExtrasExcelFile(
  file: File,
  targetYear = new Date().getFullYear()
): Promise<ExtrasExcelImportResult> {
  const arrayBuffer = await file.arrayBuffer();
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);

  // Deduplicated soldiers map (merged across valid workbook tabs)
  const mergedMap = new Map<
    string,
    {
      name: string;
      datesMap: Map<string, ParsedCellDate>;
    }
  >();

  const sheetsProcessed: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const normSheet = normalizeText(sheetName);
    if (normSheet.includes('INSTRU') || normSheet === 'AJUDA' || normSheet === 'LEGENDA') {
      continue;
    }

    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as unknown[][];
    if (!rows || rows.length === 0) continue;

    const layout = detectSheetLayout(rows);
    if (!layout) {
      // Fallback only if first sheet has standard col layout without header row
      if (wb.SheetNames.length === 1 && rows.length > 0) {
        const fallbackMap: Record<number, number> = {};
        for (let m = 1; m <= 12; m++) fallbackMap[m + 1] = m;
        sheetsProcessed.push(sheetName);
        parseRowsWithLayout(rows, {
          headerRowIndex: -1,
          postoColIdx: 0,
          nameColIdx: 1,
          columnMonthMap: fallbackMap,
        }, targetYear, mergedMap);
      }
      continue;
    }

    sheetsProcessed.push(sheetName);
    parseRowsWithLayout(rows, layout, targetYear, mergedMap);
  }

  if (sheetsProcessed.length === 0) {
    throw new Error(
      'Nenhuma aba válida encontrada na planilha. Verifique se existe uma aba (como "Efetivo") com as colunas "Posto / Graduação", "Nome Completo" e os meses ("JANEIRO" a "DEZEMBRO").'
    );
  }

  let totalDatesParsed = 0;
  const soldiers: SoldierService[] = Array.from(mergedMap.values()).map((entry) => {
    const parsedDates = Array.from(entry.datesMap.values());
    totalDatesParsed += parsedDates.length;

    const allServices: Date[] = [];
    const history: SoldierService['history'] = [];
    const futureExtras: NonNullable<SoldierService['futureExtras']> = [];

    parsedDates
      .map((item) => ({
        ...item,
        dateObj: new Date(item.year, item.month - 1, item.day, 12, 0, 0),
      }))
      .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime())
      .forEach((item) => {
        if (Number.isNaN(item.dateObj.getTime())) return;
        const isFuture = item.dateObj.getTime() > todayEnd.getTime();
        allServices.push(item.dateObj);
        history.push({
          day: item.day,
          month: item.month,
          year: item.year,
          original: item.original,
          isFuture,
        });
        if (isFuture) {
          futureExtras.push({
            date: item.dateObj,
            original: `${String(item.day).padStart(2, '0')}/${String(item.month).padStart(2, '0')}/${item.year}`,
            note: 'Extra Agendado (Planilha)',
          });
        }
      });

    const pastServices = allServices.filter((d) => d.getTime() <= todayEnd.getTime());
    const lastService =
      pastServices.length > 0
        ? new Date(Math.max(...pastServices.map((d) => d.getTime())))
        : null;

    return {
      name: entry.name,
      lastService,
      history,
      allServices,
      futureExtras,
    };
  });

  if (soldiers.length === 0) {
    throw new Error(
      'Nenhum militar encontrado nas linhas abaixo do cabeçalho. Confira o preenchimento das colunas "Posto / Graduação" e "Nome Completo".'
    );
  }

  return {
    soldiers,
    sheetsProcessed,
    totalDatesParsed,
  };
}

function parseRowsWithLayout(
  rows: unknown[][],
  layout: SheetLayout,
  targetYear: number,
  mergedMap: Map<string, { name: string; datesMap: Map<string, ParsedCellDate> }>
) {
  const monthCols = Object.keys(layout.columnMonthMap).map(Number);
  const minMonthCol = monthCols.length > 0 ? Math.min(...monthCols) : layout.nameColIdx + 1;

  for (let r = layout.headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    const postoRaw =
      layout.postoColIdx >= 0 ? String(row[layout.postoColIdx] ?? '').trim() : '';
    const nomeRaw = String(row[layout.nameColIdx] ?? '').trim();

    if (!nomeRaw && !postoRaw) continue;

    const normNome = normalizeText(nomeRaw);
    const normPosto = normalizeText(postoRaw);

    // Skip repeated headers
    if (
      normNome === 'NOME' ||
      normNome === 'NOME COMPLETO' ||
      normPosto.includes('POSTO / GRAD') ||
      normPosto === 'POSTO'
    ) {
      continue;
    }

    // Parse all month/date columns on this row
    const rowDates: ParsedCellDate[] = [];
    const maxCol = Math.max(row.length, ...monthCols.map((c) => c + 1));
    for (let c = minMonthCol; c < maxCol; c++) {
      if (c === layout.postoColIdx || c === layout.nameColIdx) continue;
      const cellVal = row[c];
      if (cellVal === undefined || cellVal === null || cellVal === '') continue;
      const colMonth = layout.columnMonthMap[c];
      const extracted = parseCellDates(cellVal, colMonth, targetYear);
      rowDates.push(...extracted);
    }

    // Skip section separator rows (e.g., Row 6 "SOLO", "FT", "24H", "ADMIN", "TOTAL")
    if (!postoRaw && rowDates.length === 0) {
      if (!nomeRaw || SECTION_DIVIDER_LABELS.has(normNome) || layout.postoColIdx >= 0) {
        continue;
      }
    }
    if (!nomeRaw) continue;
    if (SECTION_DIVIDER_LABELS.has(normNome) && rowDates.length === 0) continue;

    // Combine Posto/Grad + Nome Completo cleanly without duplicating rank
    let displayName = nomeRaw.replace(/\s+/g, ' ').trim();
    if (postoRaw) {
      const cleanPosto = postoRaw.replace(/\s+/g, ' ').trim();
      const upperDisplay = displayName.toUpperCase();
      const upperPosto = cleanPosto.toUpperCase();
      if (!upperDisplay.startsWith(upperPosto)) {
        displayName = `${cleanPosto} ${displayName}`;
      }
    }

    const key = normalizeText(displayName);
    if (!mergedMap.has(key)) {
      mergedMap.set(key, {
        name: displayName,
        datesMap: new Map<string, ParsedCellDate>(),
      });
    }

    const bucket = mergedMap.get(key)!;
    rowDates.forEach((dt) => {
      const dateKey = `${dt.year}-${String(dt.month).padStart(2, '0')}-${String(dt.day).padStart(2, '0')}`;
      if (!bucket.datesMap.has(dateKey)) {
        bucket.datesMap.set(dateKey, dt);
      }
    });
  }
}

export function downloadExtrasTemplateExcel(): void {
  const wb = XLSX.utils.book_new();

  const headerRow = [
    'Posto / Graduação',
    'Nome Completo',
    ...MONTH_NAMES_LONG,
  ];

  const aoa: (string | number)[][] = [
    ['4º BATALHÃO DE POLÍCIA MILITAR — ESCALA DE SERVIÇOS EXTRAS'],
    ['Modelo Oficial de Importação (Mantenha o cabeçalho na linha 5)'],
    [''],
    [''],
    headerRow,
    ['', 'SOLO'],
    ['1º SGT QOE', 'JOSÉ MAURO ALVES DOS SANTOS', '15.01', '', '', '', '', '04.06 - 29.06', '', '', '07.09', '', '', ''],
    ['2º SGT QOE', 'CRISTIANO FERREIRA DA SILVA', '', '07.02', '', '', '23,05', '22.06', '', '', '20.09', '', '', ''],
    ['3º SGT QOE', 'SIMONE DE JESUS GONSALVES', '', '06.02 - 09.02', '07.03', '02, 12 E 17.04', '15.05', '30.06', '', '01.08', '27.09', '', '08.11 - 15.11', ''],
    ['CB QOE', 'DIMISON ALVES MUNIZ', '14.01', '08.02', '', '', '', '24.06', '', '26.08', '', '', '', ''],
  ];

  const wsEfetivo = XLSX.utils.aoa_to_sheet(aoa);
  wsEfetivo['!cols'] = [
    { wch: 18 },
    { wch: 36 },
    ...Array.from({ length: 12 }, () => ({ wch: 16 })),
  ];
  XLSX.utils.book_append_sheet(wb, wsEfetivo, 'Efetivo');

  const instrucoesAoa = [
    ['INSTRUÇÕES DE PREENCHIMENTO E DISTRIBUIÇÃO DAS ABAS'],
    [''],
    ['1. Distribuição das Abas da Planilha:'],
    ['   - Aba principal recomendada: "Efetivo" (contendo todo o efetivo e divisões como SOLO, FT, 24H, ADMIN).'],
    ['   - Caso prefira separar por modalidade em múltiplas abas (ex: "SOLO", "FT", "24H", "ADMIN"), utilize a MESMA estrutura de colunas em cada aba; o sistema lerá e consolidará todas as abas automaticamente.'],
    [''],
    ['2. Estrutura Obrigatória das Colunas (Linha 5):'],
    ['   - Coluna A: Posto / Graduação (Ex: 1º SGT QOE, 2º SGT QOE, 3º SGT QOE, CB QOE, SD QPC)'],
    ['   - Coluna B: Nome Completo (ou Nome de Guerra)'],
    ['   - Colunas C a N: JANEIRO, FEVEREIRO, MARÇO, ABRIL, MAIO, JUNHO, JULHO, AGOSTO, SETEMBRO, OUTUBRO, NOVEMBRO, DEZEMBRO'],
    [''],
    ['3. Linhas Divisórias de Modalidade (Opcional):'],
    ['   - Linhas apenas com o rótulo da escala (ex: "SOLO", "FT", "24H", "ADMIN") são reconhecidas como separadores e ignoradas na fila de militares.'],
    [''],
    ['4. Formatos de Datas Aceitos nos Meses:'],
    ['   - Data simples: 15.01 ou 15/01 ou 23,05'],
    ['   - Múltiplas datas na célula: 04.06 - 29.06  |  09.01 31.01  |  02, 12 E 17.04'],
    ['   - Data completa: 24/05/2026'],
  ];
  const wsInst = XLSX.utils.aoa_to_sheet(instrucoesAoa);
  wsInst['!cols'] = [{ wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instrucoes');

  XLSX.writeFile(wb, 'Modelo_Escala_Extra_4BPM.xlsx');
}

function splitRankAndName(fullName: string): { posto: string; nome: string } {
  const trimmed = fullName.trim();
  const match = trimmed.match(RANK_PREFIX_REGEX);
  if (!match) return { posto: '', nome: trimmed };

  // Check if followed by QOE / QOEM / QPC
  const restAfterRank = trimmed.slice(match[0].length).trim();
  const quadroMatch = restAfterRank.match(/^(QOEM|QOE|QPC)\b/i);
  if (quadroMatch) {
    const posto = `${match[0].toUpperCase()} ${quadroMatch[0].toUpperCase()}`;
    const nome = restAfterRank.slice(quadroMatch[0].length).trim();
    return { posto, nome: nome || trimmed };
  }

  return {
    posto: match[0].toUpperCase(),
    nome: restAfterRank || trimmed,
  };
}

export function exportExtrasToExcel(soldiers: SoldierService[]): void {
  const wb = XLSX.utils.book_new();
  const headerRow = [
    'Posto / Graduação',
    'Nome Completo',
    ...MONTH_NAMES_LONG,
  ];

  const rows: string[][] = [
    ['4º BATALHÃO DE POLÍCIA MILITAR — ESCALA DE SERVIÇOS EXTRAS'],
    [`Exportado em ${new Date().toLocaleDateString('pt-BR')}`],
    [''],
    [''],
    headerRow,
  ];

  soldiers.forEach((s) => {
    const { posto, nome } = splitRankAndName(s.name);
    const monthsCells: string[] = Array.from({ length: 12 }, () => '');

    const groupedByMonth = new Map<number, string[]>();
    (s.history || []).forEach((h) => {
      if (h.month >= 1 && h.month <= 12) {
        const list = groupedByMonth.get(h.month) || [];
        const formatted = `${String(h.day).padStart(2, '0')}.${String(h.month).padStart(2, '0')}`;
        if (!list.includes(formatted)) list.push(formatted);
        groupedByMonth.set(h.month, list);
      }
    });

    groupedByMonth.forEach((dates, monthNum) => {
      monthsCells[monthNum - 1] = dates.join(' - ');
    });

    rows.push([posto, nome, ...monthsCells]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 36 },
    ...Array.from({ length: 12 }, () => ({ wch: 16 })),
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Efetivo');
  XLSX.writeFile(
    wb,
    `Escala_Extras_4BPM_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

export function loadLocalExtrasData(): SoldierService[] {
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_DATA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.map((item: any) => ({
      ...item,
      lastService: item.lastService ? new Date(item.lastService) : null,
      allServices: (item.allServices || []).map((d: string) => new Date(d)),
      futureExtras: (item.futureExtras || []).map((f: any) => ({
        ...f,
        date: new Date(f.date),
      })),
    }));
  } catch {
    return [];
  }
}

export function saveLocalExtrasData(data: SoldierService[]): void {
  try {
    localStorage.setItem(STORAGE_LOCAL_DATA_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('saveLocalExtrasData failed:', err);
  }
}

export function clearLocalExtrasData(): void {
  try {
    localStorage.removeItem(STORAGE_LOCAL_DATA_KEY);
    localStorage.removeItem(STORAGE_IMPORT_META_KEY);
  } catch (err) {
    console.error('clearLocalExtrasData failed:', err);
  }
}

export function loadLastImportMeta(): ExtrasImportMeta | null {
  try {
    const raw = localStorage.getItem(STORAGE_IMPORT_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ExtrasImportMeta;
  } catch {
    return null;
  }
}

export function saveLastImportMeta(meta: ExtrasImportMeta): void {
  try {
    localStorage.setItem(STORAGE_IMPORT_META_KEY, JSON.stringify(meta));
  } catch (err) {
    console.error('saveLastImportMeta failed:', err);
  }
}

export function recordFutureExtraLocal(
  currentData: SoldierService[],
  soldierNames: string[],
  futureDate: Date,
  note = 'Serviço Extra Agendado'
): SoldierService[] {
  const day = futureDate.getDate();
  const month = futureDate.getMonth() + 1;
  const year = futureDate.getFullYear();
  const formattedStr = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;

  const cleanNamesSet = new Set(soldierNames.map((n) => n.toUpperCase().trim()));

  const updated = currentData.map((soldier) => {
    const cleanS = soldier.name.toUpperCase().trim();
    const isTarget =
      cleanNamesSet.has(cleanS) ||
      Array.from(cleanNamesSet).some(
        (target) => cleanS.includes(target) || target.includes(cleanS)
      );

    if (!isTarget) return soldier;

    const existingFuture = soldier.futureExtras || [];
    const alreadyHasDate = existingFuture.some(
      (f) =>
        f.original === formattedStr ||
        (f.date.getFullYear() === year &&
          f.date.getMonth() + 1 === month &&
          f.date.getDate() === day)
    );

    const newFutureList = alreadyHasDate
      ? existingFuture
      : [...existingFuture, { date: futureDate, original: formattedStr, note }];

    const existingHistory = soldier.history || [];
    const newHistory = existingHistory.some(
      (h) => h.original === formattedStr || (h.day === day && h.month === month)
    )
      ? existingHistory
      : [...existingHistory, { day, month, year, original: formattedStr, isFuture: true }];

    const allServices = [...(soldier.allServices || [])];
    if (
      !allServices.some(
        (d) => d.getFullYear() === year && d.getMonth() + 1 === month && d.getDate() === day
      )
    ) {
      allServices.push(futureDate);
      allServices.sort((a, b) => a.getTime() - b.getTime());
    }

    return {
      ...soldier,
      history: newHistory,
      allServices,
      futureExtras: newFutureList.sort((a, b) => a.date.getTime() - b.date.getTime()),
    };
  });

  saveLocalExtrasData(updated);
  return updated;
}
