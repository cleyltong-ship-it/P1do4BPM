import React, { useState, useEffect, useRef } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FileUp,
  Users,
  Calendar,
  Clock,
  Search,
  AlertCircle,
  ShieldCheck,
  ArrowUpDown,
  FileDown,
  Brain,
  FileText,
  CalendarCheck,
  Copy,
  Trash2,
  CheckSquare,
  ListOrdered,
  Check,
  CalendarPlus,
  FileSpreadsheet,
  Download,
  ChevronDown,
  ChevronUp,
  Layers,
  Info,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { parseEscalaPDF } from '../lib/pdfParser';
import { SoldierService, ScaleData } from '../types';
import {
  parseExtrasExcelFile,
  downloadExtrasTemplateExcel,
  exportExtrasToExcel,
  loadLocalExtrasData,
  saveLocalExtrasData,
  clearLocalExtrasData,
  loadLastImportMeta,
  saveLastImportMeta,
  recordFutureExtraLocal,
  ExtrasImportMeta,
} from '../services/extrasExcelService';
import {
  subscribeExtrasRegistros,
  fsSyncExtrasRegistros,
  fsReplaceExtrasRegistros,
} from '../services/firestoreSyncService';
import { uploadFileToFirebaseStorage } from '../services/firebaseStorageService';
import { generateRelatorioExtrasPdf } from '../services/pdfReportService';
import { AtribuirExtraFuturoModal } from './AtribuirExtraFuturoModal';

const cleanName = (name: string): string => {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, ' ');
};

interface GestaoServicosExtrasProps {
  initialData?: SoldierService[];
  firebaseUserId?: string;
}

export const GestaoServicosExtras: React.FC<GestaoServicosExtrasProps> = ({
  initialData = [],
  firebaseUserId,
}) => {
  const [data, setData] = useState<SoldierService[]>(initialData);
  const [importMeta, setImportMeta] = useState<ExtrasImportMeta | null>(() => loadLastImportMeta());
  const [importYear, setImportYear] = useState<number>(new Date().getFullYear());
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [showImportGuidePanel, setShowImportGuidePanel] = useState(false);
  const [confirmClearData, setConfirmClearData] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterExtraStatus, setFilterExtraStatus] = useState<
    'todos' | 'com_futuro' | 'sem_futuro' | 'sem_registro'
  >('todos');
  const [activeTab, setActiveTab] = useState<'ranking' | 'data' | 'pdf' | 'organizador'>('ranking');
  const [isHovering, setIsHovering] = useState(false);
  const [selectedSoldierNames, setSelectedSoldierNames] = useState<string[]>([]);
  const [copiedNotification, setCopiedNotification] = useState(false);

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isSubmittingExtra, setIsSubmittingExtra] = useState(false);
  const [toastNotification, setToastNotification] = useState<{
    message: string;
    type: 'success' | 'warning' | 'error';
  } | null>(null);

  // PDF Scale States
  const [pdfData, setPdfData] = useState<ScaleData | null>(null);
  const [pdfSubTab, setPdfSubTab] = useState<'SOLO' | 'FT' | '24H' | 'ADMIN' | 'GERAL'>('GERAL');
  const [targetDate, setTargetDate] = useState<number>(new Date().getDate());
  const [isAnalyzingPdf, setIsAnalyzingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // Carrega backup local ao montar (sem seed automático ou API externa)
  useEffect(() => {
    const cached = loadLocalExtrasData();
    if (cached && cached.length > 0) {
      setData(cached);
    } else if (initialData && initialData.length > 0) {
      setData(initialData);
    }
  }, []);

  // Sincronização em tempo real com Firestore (extras_registros)
  useEffect(() => {
    if (!firebaseUserId) return;
    const unsub = subscribeExtrasRegistros(firebaseUserId, (cloudItems) => {
      if (cloudItems.length === 0) return;
      setData((prev) => {
        if (prev.length === 0) {
          saveLocalExtrasData(cloudItems);
          return cloudItems;
        }
        const mergedMap = new Map<string, SoldierService>();
        prev.forEach((s) => mergedMap.set(cleanName(s.name), s));
        cloudItems.forEach((c) => {
          const key = cleanName(c.name);
          const existing = mergedMap.get(key);
          if (!existing) {
            mergedMap.set(key, c);
          } else {
            const allD = [...existing.allServices];
            c.allServices.forEach((d) => {
              if (!allD.some((x) => x.getTime() === d.getTime())) allD.push(d);
            });
            allD.sort((a, b) => a.getTime() - b.getTime());
            const mergedHistory = [...existing.history];
            c.history.forEach((h) => {
              if (!mergedHistory.some((mh) => mh.original === h.original && mh.month === h.month && mh.day === h.day)) {
                mergedHistory.push(h);
              }
            });
            const mergedFuture = [...(existing.futureExtras || [])];
            (c.futureExtras || []).forEach((f) => {
              if (!mergedFuture.some((mf) => mf.original === f.original)) {
                mergedFuture.push(f);
              }
            });
            mergedMap.set(key, {
              ...existing,
              allServices: allD,
              lastService:
                c.lastService && (!existing.lastService || c.lastService > existing.lastService)
                  ? c.lastService
                  : existing.lastService,
              history: mergedHistory,
              futureExtras: mergedFuture,
            });
          }
        });
        const merged = Array.from(mergedMap.values());
        saveLocalExtrasData(merged);
        return merged;
      });
    });
    return () => unsub();
  }, [firebaseUserId]);

  const showToast = (message: string, type: 'success' | 'warning' | 'error' = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => {
      setToastNotification(null);
    }, 4500);
  };

  // Toggle selection of military person
  const toggleSelectSoldier = (name: string) => {
    setSelectedSoldierNames((prev) => {
      const clean = cleanName(name);
      const exists = prev.some((p) => cleanName(p) === clean);
      if (exists) {
        return prev.filter((p) => cleanName(p) !== clean);
      }
      return [...prev, name];
    });
  };

  const handleSelectAllVisible = () => {
    if (activeTab === 'ranking' || activeTab === 'data') {
      const list = activeTab === 'ranking' ? rankingData : filteredData;
      const allNames = list.map((s) => s.name);
      setSelectedSoldierNames((prev) => {
        const merged = [...prev];
        allNames.forEach((n) => {
          if (!merged.some((m) => cleanName(m) === cleanName(n))) {
            merged.push(n);
          }
        });
        return merged;
      });
    } else if (activeTab === 'pdf') {
      const available = getAvailableSoldiers();
      const allNames = available.map((s) => s.name);
      setSelectedSoldierNames((prev) => {
        const merged = [...prev];
        allNames.forEach((n) => {
          if (!merged.some((m) => cleanName(m) === cleanName(n))) {
            merged.push(n);
          }
        });
        return merged;
      });
    }
  };

  const handleDeselectAllVisible = () => {
    if (activeTab === 'ranking' || activeTab === 'data') {
      const list = activeTab === 'ranking' ? rankingData : filteredData;
      const cleanList = list.map((s) => cleanName(s.name));
      setSelectedSoldierNames((prev) => prev.filter((p) => !cleanList.includes(cleanName(p))));
    } else if (activeTab === 'pdf') {
      const available = getAvailableSoldiers();
      const cleanList = available.map((s) => cleanName(s.name));
      setSelectedSoldierNames((prev) => prev.filter((p) => !cleanList.includes(cleanName(p))));
    } else {
      setSelectedSoldierNames([]);
    }
  };

  const getSelectedSoldiersOrdered = () => {
    const allNamesMap = new Map<
      string,
      {
        name: string;
        lastService: Date | null;
        history: SoldierService['history'];
        futureExtras?: SoldierService['futureExtras'];
        rawName: string;
      }
    >();

    data.forEach((s) => {
      const clean = cleanName(s.name);
      allNamesMap.set(clean, {
        name: s.name,
        lastService: s.lastService,
        history: s.history,
        futureExtras: s.futureExtras,
        rawName: s.name,
      });
    });

    if (pdfData) {
      pdfData.soldiers.forEach((s) => {
        const clean = cleanName(s.name);
        if (!allNamesMap.has(clean)) {
          const excelInfo = data.find((ed) => {
            const normalizedExcelName = cleanName(ed.name);
            if (
              normalizedExcelName === clean ||
              normalizedExcelName.includes(clean) ||
              clean.includes(normalizedExcelName)
            ) {
              return true;
            }
            const pdfWords = clean.split(/[\s\.]+/).filter((w) => w.length >= 2);
            const excelWords = normalizedExcelName.split(/[\s\.]+/).filter((w) => w.length >= 2);
            if (pdfWords.length === 0 || excelWords.length === 0) return false;
            const common = pdfWords.filter((w) => excelWords.includes(w));
            if (common.length >= 2) return true;
            if (common.length === 1 && common[0].length >= 4 && (pdfWords.length === 1 || excelWords.length === 1)) {
              return true;
            }
            return false;
          });

          allNamesMap.set(clean, {
            name: `${s.rank} ${s.name}`,
            lastService: excelInfo?.lastService || null,
            history: excelInfo?.history || [],
            futureExtras: excelInfo?.futureExtras || [],
            rawName: s.name,
          });
        } else {
          const existing = allNamesMap.get(clean)!;
          if (!existing.name.startsWith(s.rank)) {
            existing.name = `${s.rank} ${existing.name}`;
          }
        }
      });
    }

    const selectedList = selectedSoldierNames.map((selName) => {
      const cleanSel = cleanName(selName);
      return (
        allNamesMap.get(cleanSel) || {
          name: selName,
          lastService: null,
          history: [],
          futureExtras: [],
          rawName: selName,
        }
      );
    });

    return selectedList.sort((a, b) => {
      if (a.lastService === null && b.lastService === null) return a.name.localeCompare(b.name);
      if (a.lastService === null) return -1;
      if (b.lastService === null) return 1;
      return a.lastService.getTime() - b.lastService.getTime();
    });
  };

  const getTargetSoldiersForAssignment = (): { name: string; rank?: string }[] => {
    if (selectedSoldierNames.length > 0) {
      return selectedSoldierNames.map((name) => ({ name }));
    }
    if (activeTab === 'organizador') {
      return getSelectedSoldiersOrdered().map((s) => ({ name: s.name }));
    }
    if (activeTab === 'pdf') {
      return getAvailableSoldiers().map((s) => ({ name: s.name, rank: s.rank }));
    }
    if (activeTab === 'ranking') {
      return rankingData.map((s) => ({ name: s.name }));
    }
    return filteredData.map((s) => ({ name: s.name }));
  };

  // Atribuir extra futuro: grava localmente + sincroniza no Firestore
  const handleAssignFutureExtra = async (futureDate: Date, note: string) => {
    setIsSubmittingExtra(true);
    try {
      const targetSoldiers = getTargetSoldiersForAssignment();
      if (targetSoldiers.length === 0) {
        throw new Error('Nenhum militar selecionado ou filtrado para receber a data de extra.');
      }

      const soldierNames = targetSoldiers.map((s) => s.name);
      const updated = recordFutureExtraLocal(data, soldierNames, futureDate, note);
      setData(updated);

      if (firebaseUserId) {
        const cleanSet = new Set(soldierNames.map(cleanName));
        const affected = updated.filter((s) => cleanSet.has(cleanName(s.name)));
        await fsSyncExtrasRegistros(firebaseUserId, affected);
      }

      const formattedDate = futureDate.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      showToast(
        `Data ${formattedDate} atribuída a ${targetSoldiers.length} militar(es) e salva na nuvem!`,
        'success'
      );
    } catch (err: any) {
      console.error('Error in handleAssignFutureExtra:', err);
      showToast(err.message || 'Erro ao atribuir data futura de extra.', 'error');
    } finally {
      setIsSubmittingExtra(false);
    }
  };

  const copySelectedListToClipboard = () => {
    const list = getSelectedSoldiersOrdered();
    if (list.length === 0) return;

    const header = `📋 *ESCALA EXTRA - LISTA DE MILITARES SELECIONADOS*\n*Ordenados por maior tempo sem serviço extra:*\n\n`;
    const body = list
      .map((s, index) => {
        const daysText = getTimeAgo(s.lastService);
        const dateText = formatDate(s.lastService);
        const futureText =
          s.futureExtras && s.futureExtras.length > 0
            ? `\n   📅 Extra Agendado: ${s.futureExtras[0].original}`
            : '';
        return `*${index + 1}º* - ${s.name}\n   ⏱️ Tempo: ${daysText} | Último extra: ${dateText}${futureText}`;
      })
      .join('\n\n');

    const fullText = `${header}${body}\n\n_Gerado pelo Sistema de Escala 4º BPM_`;
    navigator.clipboard.writeText(fullText);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 3000);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processExcelFile(file);
  };

  const processExcelFile = async (file: File) => {
    setIsImportingExcel(true);
    setExcelError(null);
    try {
      const result = await parseExtrasExcelFile(file, importYear);
      setData(result.soldiers);
      saveLocalExtrasData(result.soldiers);

      const meta: ExtrasImportMeta = {
        fileName: file.name,
        importedAtIso: new Date().toISOString(),
        sheetsProcessed: result.sheetsProcessed,
        totalMilitares: result.soldiers.length,
        totalDatas: result.totalDatesParsed,
      };
      setImportMeta(meta);
      saveLastImportMeta(meta);
      setSelectedSoldierNames([]);
      setShowImportGuidePanel(false);

      if (firebaseUserId) {
        uploadFileToFirebaseStorage(file, 'extras').catch((err) =>
          console.warn('Storage upload extras:', err)
        );
        await fsReplaceExtrasRegistros(firebaseUserId, result.soldiers);
      }

      showToast(
        `${result.soldiers.length} militares e ${result.totalDatesParsed} registros importados de ${result.sheetsProcessed.join(', ')}!`,
        'success'
      );
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar a planilha Excel.';
      setExcelError(msg);
      showToast(msg, 'error');
    } finally {
      setIsImportingExcel(false);
    }
  };

  const handleClearExtrasData = async () => {
    setData([]);
    setImportMeta(null);
    setSelectedSoldierNames([]);
    setConfirmClearData(false);
    clearLocalExtrasData();
    if (firebaseUserId) {
      try {
        await fsReplaceExtrasRegistros(firebaseUserId, []);
      } catch (err) {
        console.warn('Erro ao limpar extras no Firestore:', err);
      }
    }
    showToast('Dados da Escala Extra removidos. Importe uma nova planilha Excel quando desejar.', 'success');
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsAnalyzingPdf(true);
    setPdfError(null);
    const storagePromise = firebaseUserId
      ? uploadFileToFirebaseStorage(file, 'extras')
      : Promise.resolve(null);
    try {
      const result = await parseEscalaPDF(file);
      if (!result || !result.soldiers || result.soldiers.length === 0) {
        throw new Error(
          'Nenhum dado militar encontrado no PDF. Verifique se o arquivo contém as informações dos militares e se está no formato correto da escala mensal.'
        );
      }
      setPdfData(result);
      setPdfError(null);
      setActiveTab('pdf');
      setTargetDate(new Date().getDate());

      const uploadRes = await storagePromise;
      if (uploadRes) {
        if (uploadRes.success) {
          showToast(`Escala PDF analisada e salva no Firebase Storage (${file.name}).`, 'success');
        } else if (uploadRes.error) {
          showToast(`Escala PDF lida, mas o Firebase Storage informou: ${uploadRes.error}`, 'warning');
        }
      }
    } catch (error) {
      console.error('PDF Parsing error:', error);
      const msg = error instanceof Error ? error.message : 'Erro desconhecido ao ler o PDF.';
      setPdfError(msg);
      showToast(`Erro ao processar PDF: ${msg}`, 'error');
    } finally {
      setIsAnalyzingPdf(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsHovering(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.pdf')) {
      const mockEvent = { target: { files: [file], value: '' } } as unknown as React.ChangeEvent<HTMLInputElement>;
      handlePdfUpload(mockEvent);
    } else if (/\.(xlsx|xls|xlsm)$/i.test(file.name)) {
      processExcelFile(file);
    } else {
      showToast('Formato não suportado. Envie uma planilha Excel (.xlsx / .xls) ou escala em PDF.', 'error');
    }
  };

  // Filtros
  const filteredData = data.filter((s) => {
    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;

    if (filterExtraStatus === 'com_futuro') {
      return (
        (s.futureExtras && s.futureExtras.length > 0) ||
        (s.history && s.history.some((h) => h.isFuture))
      );
    }
    if (filterExtraStatus === 'sem_futuro') {
      return (
        (!s.futureExtras || s.futureExtras.length === 0) &&
        (!s.history || !s.history.some((h) => h.isFuture))
      );
    }
    if (filterExtraStatus === 'sem_registro') {
      return !s.lastService && (!s.history || s.history.length === 0);
    }
    return true;
  });

  const rankingData = [...filteredData].sort((a, b) => {
    if (a.lastService === null && b.lastService === null) return a.name.localeCompare(b.name);
    if (a.lastService === null) return -1;
    if (b.lastService === null) return 1;
    return a.lastService.getTime() - b.lastService.getTime();
  });

  const formatDate = (date: Date | null) => {
    if (!date) return 'Nunca';
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const getTimeAgo = (date: Date | null) => {
    if (!date) return 'S/ Registro';
    const diff = new Date().getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days < 0) return 'Futuro';
    if (days === 0) return 'Hoje';
    if (days === 1) return 'Ontem';
    return `há ${days} dias`;
  };

  const exportToPDF = async () => {
    let tableData: SoldierService[] = [];

    if (activeTab === 'ranking') tableData = rankingData;
    else if (activeTab === 'data') {
      tableData = [...filteredData].sort((a, b) => a.name.localeCompare(b.name));
    } else if (activeTab === 'organizador') {
      const selectedList = getSelectedSoldiersOrdered();
      if (selectedList.length > 0) {
        const doc = new jsPDF();
        doc.setFontSize(18);
        doc.text('Relatorio de Escala Extra - Selecao Organizada', 14, 22);
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, 14, 30);
        doc.text(`Total de Militares Selecionados: ${selectedList.length}`, 14, 35);

        const rows = selectedList.map((s, index) => {
          const futureStr =
            s.futureExtras && s.futureExtras.length > 0
              ? s.futureExtras.map((f) => f.original).join(', ')
              : 'Nenhum';
          return [index + 1, s.name, formatDate(s.lastService), getTimeAgo(s.lastService), futureStr];
        });

        autoTable(doc, {
          startY: 45,
          head: [['Ordem', 'Militar', 'Ultimo Servico Extra', 'Tempo Decorrido', 'Extra Agendado']],
          body: rows,
          theme: 'striped',
          headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: 'bold' },
        });

        doc.save('Fila_Extras_Militar.pdf');
        return;
      }
      tableData = rankingData;
    } else if (activeTab === 'pdf' && pdfData) {
      const available = getAvailableSoldiers();
      const doc2 = new jsPDF();
      doc2.setFontSize(18);
      doc2.text(`Disponibilidade para Extra - Dia ${targetDate}`, 14, 22);
      doc2.setFontSize(10);
      doc2.text(`Escala Analisada: ${pdfData.monthYear}`, 14, 30);

      const rows = available.map((s) => [s.rank, s.name, `Grupo ${s.group}`]);
      autoTable(doc2, {
        startY: 35,
        head: [['Posto/Grad', 'Militar', 'Grupo']],
        body: rows,
        theme: 'striped',
        headStyles: { fillColor: [20, 40, 20] },
      });
      doc2.save(`Disponibilidade_Extra_Dia_${targetDate}.pdf`);
      return;
    }

    if (tableData.length === 0) tableData = rankingData;
    if (tableData.length === 0 && !pdfData) return;

    await generateRelatorioExtrasPdf(
      tableData,
      `Visão: ${activeTab === 'ranking' ? 'Ranking de Antiguidade' : 'Lista Completa'} • Planilha: ${importMeta?.fileName || 'Escala Extra'} • Total: ${tableData.length} militares`
    );
  };

  const getAvailableSoldiers = () => {
    if (!pdfData) return [];

    const busySoloGroups = new Set(
      [
        pdfData.assignments.find((a) => a.day === targetDate && a.type === 'SOLO')?.dayShift,
        pdfData.assignments.find((a) => a.day === targetDate && a.type === 'SOLO')?.nightShift,
        pdfData.assignments.find((a) => a.day === targetDate - 1 && a.type === 'SOLO')?.nightShift,
      ].filter(Boolean)
    );

    const busyFTGroups = new Set(
      [
        pdfData.assignments.find((a) => a.day === targetDate && a.type === 'FT')?.dayShift,
        pdfData.assignments.find((a) => a.day === targetDate - 1 && a.type === 'FT')?.dayShift,
      ].filter(Boolean)
    );

    const busy24HGroups = new Set(
      [
        pdfData.assignments.find((a) => a.day === targetDate && a.type === '24H')?.dayShift,
        pdfData.assignments.find((a) => a.day === targetDate - 1 && a.type === '24H')?.dayShift,
      ].filter(Boolean)
    );

    const available = pdfData.soldiers
      .filter((s) => (pdfSubTab === 'GERAL' ? true : s.type === pdfSubTab))
      .filter((s) => {
        if (s.type === 'SOLO') return !busySoloGroups.has(s.group);
        if (s.type === 'FT') return !busyFTGroups.has(s.group);
        if (s.type === '24H') return !busy24HGroups.has(s.group);
        if (s.type === 'ADMIN') return true;
        return true;
      })
      .map((s) => {
        let isApto = false;
        if (s.type === 'SOLO') {
          isApto =
            pdfData.assignments.find((a) => a.day === targetDate - 1 && a.type === 'SOLO')
              ?.dayShift === s.group;
        } else if (s.type === 'FT') {
          isApto =
            pdfData.assignments.find((a) => a.day === targetDate - 2 && a.type === 'FT')
              ?.dayShift === s.group;
        } else if (s.type === '24H') {
          isApto =
            pdfData.assignments.find((a) => a.day === targetDate - 2 && a.type === '24H')
              ?.dayShift === s.group;
        } else if (s.type === 'ADMIN') {
          isApto = true;
        }

        const normalizedPdfName = cleanName(s.name);
        const excelInfo = data.find((ed) => {
          const normalizedExcelName = cleanName(ed.name);
          if (
            normalizedExcelName === normalizedPdfName ||
            normalizedExcelName.includes(normalizedPdfName) ||
            normalizedPdfName.includes(normalizedExcelName)
          ) {
            return true;
          }

          const pdfWords = normalizedPdfName.split(/[\s\.]+/).filter((w) => w.length >= 2);
          const excelWords = normalizedExcelName.split(/[\s\.]+/).filter((w) => w.length >= 2);
          if (pdfWords.length === 0 || excelWords.length === 0) return false;

          const common = pdfWords.filter((w) => excelWords.includes(w));
          if (common.length >= 2) return true;
          if (common.length === 1) {
            const isSignificantMatch = common[0].length >= 4;
            const isSoleWord = pdfWords.length === 1 || excelWords.length === 1;
            if (isSignificantMatch && isSoleWord) return true;
            if (common[0].length >= 5) return true;
          }
          return false;
        });

        return {
          ...s,
          workedDayYesterday: isApto,
          lastExtra: excelInfo?.lastService || null,
          history: excelInfo?.history || [],
          futureExtras: excelInfo?.futureExtras || [],
        };
      });

    return available.sort((a, b) => {
      if (a.workedDayYesterday && !b.workedDayYesterday) return -1;
      if (!a.workedDayYesterday && b.workedDayYesterday) return 1;

      if (!a.lastExtra && !b.lastExtra) return a.name.localeCompare(b.name);
      if (!a.lastExtra) return -1;
      if (!b.lastExtra) return 1;
      return a.lastExtra.getTime() - b.lastExtra.getTime();
    });
  };

  // Painel reutilizável de Importação Excel + Guia Oficial de Distribuição das Abas
  const renderExcelImportAndGuidePanel = (isEmbeddedToggle = false) => (
    <div
      className={cn(
        'bg-white rounded-2xl border shadow-xs overflow-hidden transition-all',
        isHovering ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200/80'
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setIsHovering(true);
      }}
      onDragLeave={() => setIsHovering(false)}
      onDrop={onDrop}
    >
      {/* Dropzone & Upload Controls */}
      <div className="p-6 sm:p-8 border-b border-slate-200/80 bg-gradient-to-br from-slate-50/70 via-white to-emerald-50/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-950 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileSpreadsheet size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Importar Planilha Excel da Escala Extra
                </h3>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                  .xlsx / .xls
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                Envie ou arraste sua planilha Excel para alimentar a fila de prioridades e o histórico mensal de extras.
                Confira abaixo como as <strong>abas e colunas</strong> da tabela devem ser distribuídas conforme o modelo do 4º BPM.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
              <span className="text-slate-500 font-medium">Ano ref.:</span>
              <select
                value={importYear}
                onChange={(e) => setImportYear(Number(e.target.value))}
                className="font-bold text-slate-800 bg-transparent focus:outline-hidden cursor-pointer"
                title="Ano de referência para datas no formato DD.MM"
              >
                {[importYear - 1, importYear, importYear + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={downloadExtrasTemplateExcel}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
            >
              <Download size={14} className="text-emerald-700" />
              <span>Baixar Planilha Modelo (.xlsx)</span>
            </button>

            <button
              type="button"
              disabled={isImportingExcel}
              onClick={() => excelInputRef.current?.click()}
              className="flex items-center gap-2 px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              <FileUp size={15} />
              <span>{isImportingExcel ? 'Processando Planilha...' : 'Selecionar Arquivo Excel'}</span>
            </button>

            {isEmbeddedToggle && (
              <button
                type="button"
                onClick={() => setShowImportGuidePanel(false)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                title="Fechar painel de importação"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Guia Completo de Distribuição das Abas e Colunas */}
      <div className="p-5 sm:p-6 space-y-5 bg-white">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-[#0F2447]" />
            <h4 className="text-sm font-bold text-slate-900">
              Como distribuir as abas e colunas da planilha Excel (Modelo 4º BPM)
            </h4>
          </div>
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <Info size={13} className="text-blue-600" />
            Cabeçalho na Linha 5 • Guias no rodapé do Excel
          </span>
        </div>

        {/* 3 Cards explicando Abas, Colunas e Formatos */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-blue-200/80 bg-blue-50/40 space-y-2">
            <div className="flex items-center gap-2 font-bold text-[#0F2447]">
              <span className="w-5 h-5 rounded-md bg-[#0F2447] text-white text-[11px] flex items-center justify-center">
                1
              </span>
              <span>Distribuição das Abas (Rodapé)</span>
            </div>
            <ul className="space-y-1.5 text-slate-700 leading-relaxed text-[11.5px]">
              <li>
                • <strong>Aba principal <code className="px-1 py-0.5 bg-white rounded border border-blue-200 font-bold">Efetivo</code>:</strong> reúne todos os militares na mesma guia, podendo separar modalidades por linhas divisórias (ex: <strong>SOLO</strong>, <strong>FT</strong>, <strong>24H</strong>).
              </li>
              <li>
                • <strong>Abas por Modalidade (opcional):</strong> se desejar dividir em abas como <code className="px-1 py-0.5 bg-white rounded border border-blue-200">SOLO</code>, <code className="px-1 py-0.5 bg-white rounded border border-blue-200">FT</code>, <code className="px-1 py-0.5 bg-white rounded border border-blue-200">24H</code> ou <code className="px-1 py-0.5 bg-white rounded border border-blue-200">ADMIN</code>, mantenha as mesmas colunas em cada aba que o app consolida todas.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <span className="w-5 h-5 rounded-md bg-slate-800 text-white text-[11px] flex items-center justify-center">
                2
              </span>
              <span>Colunas Obrigatórias (Linha 5)</span>
            </div>
            <ul className="space-y-1.5 text-slate-700 leading-relaxed text-[11.5px]">
              <li>
                • <strong>Coluna A:</strong> <code className="font-semibold text-slate-900">Posto / Graduação</code> <em>(ex: 1º SGT QOE, 2º SGT QOE, 3º SGT QOE, CB QOE)</em>
              </li>
              <li>
                • <strong>Coluna B:</strong> <code className="font-semibold text-slate-900">Nome Completo</code> <em>(ou Nome de Guerra)</em>
              </li>
              <li>
                • <strong>Colunas C a N:</strong> meses de <code className="font-semibold text-slate-900">JANEIRO</code> até <code className="font-semibold text-slate-900">DEZEMBRO</code>
              </li>
              <li>
                • <strong>Linha 6 (Divisória):</strong> linha com <strong>SOLO</strong> (ou outro grupo) é reconhecida como separador e não entra como militar.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-xl border border-emerald-200/80 bg-emerald-50/40 space-y-2">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <span className="w-5 h-5 rounded-md bg-emerald-700 text-white text-[11px] flex items-center justify-center">
                3
              </span>
              <span>Formatos de Datas nos Meses</span>
            </div>
            <ul className="space-y-1.5 text-slate-700 leading-relaxed text-[11.5px]">
              <li>
                • <strong>Data única:</strong> <code className="bg-white px-1 rounded border border-emerald-200">15.01</code>, <code className="bg-white px-1 rounded border border-emerald-200">23,05</code> ou <code className="bg-white px-1 rounded border border-emerald-200">15/01</code>
              </li>
              <li>
                • <strong>Várias datas na célula:</strong> <code className="bg-white px-1 rounded border border-emerald-200">04.06 - 29.06</code> ou <code className="bg-white px-1 rounded border border-emerald-200">09.01 31.01</code>
              </li>
              <li>
                • <strong>Dias no mesmo mês:</strong> <code className="bg-white px-1 rounded border border-emerald-200">02, 12 E 17.04</code> (em ABRIL)
              </li>
              <li>
                • <strong>Com ano completo:</strong> <code className="bg-white px-1 rounded border border-emerald-200">24/05/2026</code>
              </li>
            </ul>
          </div>
        </div>

        {/* Mini Espelho Visual da Tabela Modelo (fiel à planilha anexada) */}
        <div className="rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
          <div className="bg-slate-800 text-slate-200 px-3 py-1.5 text-[10px] font-mono flex items-center justify-between">
            <span>Pré-visualização do Modelo Esperado (Aba: Efetivo)</span>
            <span className="text-slate-400">Linhas 1–4: Cabeçalho Institucional • Linha 5: Títulos das Colunas</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-[#1D4ED8] text-white font-bold">
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center w-10 bg-slate-700 text-slate-200 font-mono">
                    5
                  </th>
                  <th className="px-3 py-1.5 border-r border-blue-500/50 text-left whitespace-nowrap">
                    A: Posto / Graduação
                  </th>
                  <th className="px-3 py-1.5 border-r border-blue-500/50 text-left whitespace-nowrap">
                    B: Nome Completo
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    C: JANEIRO
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    D: FEVEREIRO
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    E: MARÇO
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    F: ABRIL
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    G: MAIO
                  </th>
                  <th className="px-2.5 py-1.5 border-r border-blue-500/50 text-center whitespace-nowrap">
                    H: JUNHO
                  </th>
                  <th className="px-2.5 py-1.5 text-center whitespace-nowrap">
                    I..N: JULHO → DEZEMBRO
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono text-[10.5px]">
                <tr className="bg-slate-200/90 text-slate-800 font-bold">
                  <td className="px-2.5 py-1 border-r border-slate-300 text-center bg-slate-100 text-slate-500">
                    6
                  </td>
                  <td className="px-3 py-1 border-r border-slate-300 text-slate-500"></td>
                  <td colSpan={8} className="px-3 py-1 text-center tracking-widest">
                    SOLO
                  </td>
                </tr>
                <tr className="bg-white border-t border-slate-200 text-slate-800">
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center bg-slate-50 text-slate-500">
                    7
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 whitespace-nowrap">1º SGT QOE</td>
                  <td className="px-3 py-1.5 border-r border-slate-200 whitespace-nowrap font-sans font-semibold">
                    JOSÉ MAURO ALVES DOS SANTOS
                  </td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center">15.01</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center whitespace-nowrap">
                    04.06 - 29.06
                  </td>
                  <td className="px-2.5 py-1.5 text-center whitespace-nowrap text-slate-500">
                    07.09 (Setembro)
                  </td>
                </tr>
                <tr className="bg-slate-50/70 border-t border-slate-200 text-slate-800">
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center bg-slate-50 text-slate-500">
                    8
                  </td>
                  <td className="px-3 py-1.5 border-r border-slate-200 whitespace-nowrap">2º SGT QOE</td>
                  <td className="px-3 py-1.5 border-r border-slate-200 whitespace-nowrap font-sans font-semibold">
                    CRISTIANO FERREIRA DA SILVA
                  </td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center">07.02</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center text-slate-300">—</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center whitespace-nowrap">
                    02, 12 E 17.04
                  </td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center">23,05</td>
                  <td className="px-2.5 py-1.5 border-r border-slate-200 text-center">22.06</td>
                  <td className="px-2.5 py-1.5 text-center whitespace-nowrap text-slate-500">
                    20.09 (Setembro)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {/* Barra inferior simulando as abas do Excel */}
          <div className="bg-slate-100 border-t border-slate-300 px-3 py-1.5 flex items-center gap-2 text-[11px]">
            <span className="text-slate-500 font-medium">Abas da planilha:</span>
            <span className="px-3 py-0.5 rounded-t-md bg-white border border-slate-300 border-b-2 border-b-emerald-600 font-bold text-emerald-700">
              Efetivo
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-slate-200/70 text-slate-600 text-[10px]">
              + Abas opcionais por escala (SOLO, FT, 24H, ADMIN)
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Hidden global file input for Excel */}
      <input
        ref={excelInputRef}
        type="file"
        className="hidden"
        accept=".xlsx, .xls, .xlsm"
        onChange={handleFileUpload}
      />

      {/* Module Title Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <CalendarCheck size={19} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Gestão de Escala Extra</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Alimentação por planilha Excel (.xlsx/.xls), fila de antiguidade, análise de escala PDF e agendamento de extras futuros.
            </p>
            {importMeta && data.length > 0 && (
              <p className="text-[11px] text-emerald-700 font-medium mt-1 flex items-center gap-1.5 flex-wrap">
                <FileSpreadsheet size={12} />
                <span>
                  Planilha ativa: <strong>{importMeta.fileName}</strong> • Abas: {importMeta.sheetsProcessed.join(', ')} ({data.length} militares)
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Import & Tab Guide Panel */}
          <button
            type="button"
            onClick={() => setShowImportGuidePanel((prev) => !prev)}
            className={cn(
              'flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
              showImportGuidePanel
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            )}
          >
            <FileSpreadsheet size={14} className="text-emerald-700" />
            <span>Importar Excel / Modelo de Abas</span>
            {showImportGuidePanel ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {data.length > 0 && (
            <button
              type="button"
              onClick={() => exportExtrasToExcel(data)}
              title="Exportar dados atuais no formato modelo Excel (.xlsx)"
              className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download size={14} className="text-emerald-700" />
              <span>Exportar Excel</span>
            </button>
          )}

          {/* Atribuir Extra Futuro */}
          <button
            onClick={() => setIsAssignModalOpen(true)}
            disabled={getTargetSoldiersForAssignment().length === 0}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#0F2447] hover:bg-[#173363] text-white rounded-xl text-xs font-semibold transition-colors shadow-2xs cursor-pointer disabled:opacity-40"
          >
            <CalendarPlus size={14} />
            <span>Atribuir Extra Futuro</span>
            <span className="bg-white/20 text-white text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums">
              {selectedSoldierNames.length > 0
                ? `${selectedSoldierNames.length} sel.`
                : activeTab === 'pdf'
                ? `${getAvailableSoldiers().length} aptos`
                : `${filteredData.length} filt.`}
            </span>
          </button>

          <label
            className={cn(
              'flex items-center gap-1.5 px-3.5 py-2 bg-[#526782] text-white rounded-xl text-xs font-semibold hover:bg-[#43566E] transition-colors cursor-pointer shadow-2xs',
              isAnalyzingPdf && 'opacity-50 cursor-not-allowed'
            )}
          >
            <FileText size={14} />
            {isAnalyzingPdf ? 'Analisando...' : 'Escala PDF'}
            <input
              type="file"
              className="hidden"
              accept=".pdf"
              onChange={handlePdfUpload}
              disabled={isAnalyzingPdf}
            />
          </label>

          <button
            type="button"
            onClick={exportToPDF}
            disabled={data.length === 0 && !pdfData}
            title="Gerar relatório isolado da Escala Extra em PDF"
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0F2447] hover:bg-[#173363] disabled:opacity-40 text-white rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <FileDown size={14} />
            Gerar Relatório (PDF)
          </button>

          {data.length > 0 && !confirmClearData && (
            <button
              type="button"
              onClick={() => setConfirmClearData(true)}
              title="Limpar planilha importada"
              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl border border-transparent hover:border-red-200 transition-colors cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Inline Clear Confirmation */}
      {confirmClearData && (
        <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs text-red-900">
            <AlertCircle size={18} className="text-red-600 shrink-0" />
            <span>
              Deseja limpar todos os <strong>{data.length}</strong> registros da Escala Extra para importar uma nova planilha?
            </span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setConfirmClearData(false)}
              className="px-3 py-1.5 bg-white border border-red-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleClearExtrasData}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Confirmar Limpeza
            </button>
          </div>
        </div>
      )}

      {/* Excel Import Error Banner */}
      {excelError && (
        <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-start gap-3 shadow-xs">
          <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={18} />
          <div className="flex-1">
            <h4 className="text-sm font-semibold text-red-800">Falha ao Importar Planilha Excel</h4>
            <p className="text-xs text-red-700 mt-1 whitespace-pre-line">{excelError}</p>
            <button
              onClick={() => setExcelError(null)}
              className="text-xs font-semibold text-red-900 underline mt-2 hover:text-red-950 block cursor-pointer"
            >
              Dispensar aviso
            </button>
          </div>
        </div>
      )}

      {pdfError && (
        <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-start gap-3 shadow-xs">
          <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={18} />
          <div className="flex-1">
            <h4 className="text-sm font-semibold text-red-800">Falha ao Analisar a Escala PDF</h4>
            <p className="text-xs text-red-700 mt-1 whitespace-pre-line">{pdfError}</p>
            <button
              onClick={() => setPdfError(null)}
              className="text-xs font-semibold text-red-900 underline mt-3 hover:text-red-950 block cursor-pointer"
            >
              Dispensar aviso
            </button>
          </div>
        </div>
      )}

      {/* Expandable Import & Tab Guide when data already exists */}
      {data.length > 0 && showImportGuidePanel && renderExcelImportAndGuidePanel(true)}

      {!data.length && !pdfData ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          {renderExcelImportAndGuidePanel(false)}
        </motion.div>
      ) : (
        <div className="space-y-6">
          {/* Main Navigation Tabs */}
          <div className="flex flex-col md:flex-row gap-4 justify-between items-center">
            <div className="flex bg-white p-1 rounded-xl border border-line w-full md:w-auto overflow-x-auto gap-1 shadow-xs">
              <button
                onClick={() => setActiveTab('ranking')}
                className={cn(
                  'px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
                  activeTab === 'ranking'
                    ? 'bg-[#0F2447] text-white shadow-xs'
                    : 'text-ink/60 hover:text-ink hover:bg-slate-50'
                )}
              >
                <ArrowUpDown size={14} />
                Antiguidade (Mais tempo sem extra)
              </button>
              <button
                onClick={() => setActiveTab('pdf')}
                className={cn(
                  'px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
                  activeTab === 'pdf'
                    ? 'bg-[#0F2447] text-white shadow-xs'
                    : 'text-ink/60 hover:text-ink hover:bg-slate-50'
                )}
              >
                <Brain size={14} />
                Disponibilidade (PDF)
              </button>
              <button
                onClick={() => setActiveTab('data')}
                className={cn(
                  'px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer',
                  activeTab === 'data'
                    ? 'bg-[#0F2447] text-white shadow-xs'
                    : 'text-ink/60 hover:text-ink hover:bg-slate-50'
                )}
              >
                <Users size={14} />
                Alfabética
              </button>
              <button
                onClick={() => setActiveTab('organizador')}
                className={cn(
                  'px-4 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer relative',
                  activeTab === 'organizador'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-800 bg-amber-500/10 hover:bg-amber-500/20'
                )}
              >
                <CalendarCheck size={14} />
                Organizador de Fila
                {selectedSoldierNames.length > 0 && (
                  <span className="ml-1 bg-amber-900 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                    {selectedSoldierNames.length}
                  </span>
                )}
              </button>
            </div>

            {activeTab !== 'pdf' && activeTab !== 'organizador' && (
              <div className="relative w-full md:w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" size={16} />
                <input
                  type="text"
                  placeholder="Pesquisar militar no filtro..."
                  className="w-full pl-9 pr-4 py-2 bg-white border border-line rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20 text-xs shadow-xs"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Filter Status Bar */}
          {activeTab !== 'pdf' && activeTab !== 'organizador' && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-line shadow-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-ink/50 uppercase mr-1">
                  Filtro de Extra:
                </span>
                <button
                  onClick={() => setFilterExtraStatus('todos')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                    filterExtraStatus === 'todos'
                      ? 'bg-[#0F2447] text-white shadow-xs'
                      : 'bg-slate-100 text-ink/70 hover:bg-slate-200'
                  )}
                >
                  Todos ({data.length})
                </button>
                <button
                  onClick={() => setFilterExtraStatus('com_futuro')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1',
                    filterExtraStatus === 'com_futuro'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200'
                  )}
                >
                  <CalendarPlus size={12} />
                  Com Extra Futuro (
                  {
                    data.filter(
                      (s) =>
                        (s.futureExtras && s.futureExtras.length > 0) ||
                        (s.history && s.history.some((h) => h.isFuture))
                    ).length
                  }
                  )
                </button>
                <button
                  onClick={() => setFilterExtraStatus('sem_futuro')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                    filterExtraStatus === 'sem_futuro'
                      ? 'bg-[#0F2447] text-white shadow-xs'
                      : 'bg-slate-100 text-ink/70 hover:bg-slate-200'
                  )}
                >
                  Sem Extra Futuro (
                  {
                    data.filter(
                      (s) =>
                        (!s.futureExtras || s.futureExtras.length === 0) &&
                        (!s.history || !s.history.some((h) => h.isFuture))
                    ).length
                  }
                  )
                </button>
                <button
                  onClick={() => setFilterExtraStatus('sem_registro')}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer',
                    filterExtraStatus === 'sem_registro'
                      ? 'bg-[#0F2447] text-white shadow-xs'
                      : 'bg-slate-100 text-ink/70 hover:bg-slate-200'
                  )}
                >
                  Sem Registro (
                  {
                    data.filter(
                      (s) => !s.lastService && (!s.history || s.history.length === 0)
                    ).length
                  }
                  )
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsAssignModalOpen(true)}
                  disabled={getTargetSoldiersForAssignment().length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-40"
                >
                  <CalendarPlus size={14} />
                  <span>Atribuir Extra Futuro</span>
                  <span className="bg-amber-900/60 text-amber-100 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                    {selectedSoldierNames.length > 0
                      ? `${selectedSoldierNames.length} sel.`
                      : `${filteredData.length} filtrados`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'pdf' ? (
            <div className="space-y-6">
              {isAnalyzingPdf ? (
                <div className="p-16 border border-dashed border-line rounded-2xl flex flex-col items-center justify-center bg-white shadow-xs">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                    className="mb-4 text-emerald-950"
                  >
                    <Brain size={44} />
                  </motion.div>
                  <p className="text-ink font-bold text-sm">Analisando Escala PDF...</p>
                  <p className="text-xs opacity-50 mt-1">Extraindo escalas Solo, FT e 24h</p>
                </div>
              ) : !pdfData ? (
                <div className="p-12 border border-dashed border-line rounded-2xl flex flex-col items-center justify-center bg-white shadow-xs">
                  <FileText size={44} className="text-emerald-950/30 mb-3" />
                  <p className="text-ink font-bold text-sm">Nenhuma escala PDF carregada.</p>
                  <p className="text-xs text-ink/50 mt-1 text-center max-w-sm">
                    Arraste o arquivo da escala mensal em PDF ou use o botão "Escala PDF" no topo para analisar.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="md:col-span-1 space-y-6">
                    <div className="bg-white p-6 rounded-2xl shadow-xs border border-line">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-950 mb-4 flex items-center gap-2">
                        <Calendar size={15} />
                        Calendário {pdfData.monthYear}
                      </h3>
                      <div className="grid grid-cols-7 gap-1 text-center mb-2">
                        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
                          <span key={i} className="text-[10px] font-bold opacity-30">
                            {d}
                          </span>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <div key={`empty-${i}`} className="h-9" />
                        ))}
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                          <button
                            key={d}
                            onClick={() => setTargetDate(d)}
                            className={cn(
                              'h-9 rounded-lg text-xs font-mono transition-all relative overflow-hidden cursor-pointer',
                              targetDate === d
                                ? 'bg-emerald-950 text-white shadow-md z-10 scale-105 font-bold'
                                : 'hover:bg-slate-100',
                              (d + 5) % 7 === 0 || (d + 5) % 7 === 1 ? 'opacity-90 font-bold' : ''
                            )}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                      <div className="mt-6 pt-5 border-t border-line">
                        <div className="flex justify-between items-center text-xs mb-2">
                          <span className="opacity-60">Status do Dia {targetDate}:</span>
                          <span className="font-bold text-emerald-950">{pdfData.monthYear}</span>
                        </div>
                        <div className="space-y-2">
                          <div className="flex justify-between bg-emerald-50 p-2 rounded-lg border border-emerald-100">
                            <span className="text-[10px] font-bold uppercase text-emerald-800">
                              Serviço Dia:
                            </span>
                            <span className="font-mono font-bold text-emerald-900">
                              Grupo {pdfData.assignments.find((a) => a.day === targetDate)?.dayShift || '?'}
                            </span>
                          </div>
                          <div className="flex justify-between bg-blue-50 p-2 rounded-lg border border-blue-100">
                            <span className="text-[10px] font-bold uppercase text-blue-800">
                              Serviço Noite:
                            </span>
                            <span className="font-mono font-bold text-blue-900">
                              Grupo{' '}
                              {pdfData.assignments.find((a) => a.day === targetDate)?.nightShift || '?'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-2 space-y-4">
                    <div className="bg-emerald-950/5 border border-emerald-950/10 p-4 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="text-emerald-900 shrink-0" size={20} />
                        <div>
                          <p className="text-xs font-bold text-emerald-950 uppercase">
                            Aptos para o Serviço Extra — Dia {targetDate}
                          </p>
                          <p className="text-[10px] opacity-60">
                            Militares que cumpriram o descanso regulamentar.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-end md:self-auto">
                        <button
                          onClick={handleSelectAllVisible}
                          className="px-3 py-1.5 bg-white border border-emerald-900/20 text-emerald-900 rounded-lg text-xs font-semibold hover:bg-emerald-50 transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <CheckSquare size={13} />
                          Selecionar Todos Aptos
                        </button>
                        <button
                          onClick={() => setIsAssignModalOpen(true)}
                          className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-semibold hover:bg-amber-700 transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <CalendarPlus size={13} />
                          Atribuir Extra Futuro (
                          {selectedSoldierNames.length > 0
                            ? selectedSoldierNames.length
                            : getAvailableSoldiers().length}
                          )
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-line shadow-xs">
                      <div className="flex gap-1 overflow-x-auto">
                        {(['GERAL', 'SOLO', 'FT', '24H', 'ADMIN'] as const).map((tab) => (
                          <button
                            key={tab}
                            onClick={() => setPdfSubTab(tab)}
                            className={cn(
                              'px-3 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer',
                              pdfSubTab === tab
                                ? 'bg-emerald-950 text-white shadow-xs'
                                : 'opacity-60 hover:opacity-100'
                            )}
                          >
                            {tab === 'GERAL'
                              ? 'VISÃO GERAL'
                              : tab === 'SOLO'
                              ? 'ESCALA SOLO (12H)'
                              : tab === 'FT'
                              ? 'FORÇA TÁTICA'
                              : tab === '24H'
                              ? 'SERVIÇO (24H)'
                              : 'ADM BATALHÃO'}
                          </button>
                        ))}
                      </div>
                      <span className="px-2.5 py-0.5 bg-emerald-950 text-white rounded-full text-[11px] font-mono">
                        {getAvailableSoldiers().length} pronto(s)
                      </span>
                    </div>

                    <div className="grid gap-2">
                      {getAvailableSoldiers().map((s, i) => {
                        const isSelected = selectedSoldierNames.some(
                          (p) => cleanName(p) === cleanName(s.name)
                        );
                        const hasFuture = s.futureExtras && s.futureExtras.length > 0;
                        return (
                          <div
                            key={i}
                            onClick={() => toggleSelectSoldier(s.name)}
                            className={cn(
                              'flex items-center justify-between p-3.5 rounded-xl border transition-all cursor-pointer shadow-xs',
                              isSelected
                                ? 'border-amber-400 bg-amber-50/80 hover:bg-amber-100/90'
                                : 'bg-white border-line/60 hover:border-emerald-900/60 hover:bg-slate-50/70 group'
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  toggleSelectSoldier(s.name);
                                }}
                                className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500/20 border-line cursor-pointer"
                              />
                              <div
                                className={cn(
                                  'w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold font-mono transition-colors',
                                  isSelected
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-emerald-50 text-emerald-900 group-hover:bg-emerald-950 group-hover:text-white'
                                )}
                              >
                                {s.group}
                              </div>
                              <div>
                                <p className="text-xs font-bold leading-none capitalize text-ink">
                                  {s.rank} {s.name.toLowerCase()}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {s.workedDayYesterday && (
                                    <span className="px-1.5 py-0.5 bg-emerald-950 text-white rounded text-[8px] font-bold">
                                      APTO EXTRA
                                    </span>
                                  )}
                                  <p className="text-[10px] opacity-50 font-mono">
                                    {s.type === 'FT'
                                      ? 'Força Tática'
                                      : s.type === '24H'
                                      ? 'Serviço 24h'
                                      : s.type === 'ADMIN'
                                      ? 'Adm Batalhão'
                                      : 'Escala Solo'}
                                  </p>
                                  {hasFuture && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 bg-amber-100 text-amber-900 rounded text-[9px] font-bold border border-amber-300">
                                      <CalendarPlus size={9} />
                                      Agendado: {s.futureExtras![0].original}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              {s.lastExtra ? (
                                <span
                                  className={cn(
                                    'text-[9px] font-mono px-2 py-0.5 rounded-full border',
                                    isSelected
                                      ? 'text-amber-800 bg-amber-100 border-amber-200'
                                      : 'text-amber-700 bg-amber-50 border-amber-100'
                                  )}
                                >
                                  Último: {formatDate(s.lastExtra)}
                                </span>
                              ) : (
                                <span className="text-[9px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                                  Sem Extra Registrado
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'organizador' ? (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-line shadow-xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-amber-600/10 flex items-center justify-center text-amber-600">
                        <ListOrdered size={18} />
                      </div>
                      <h3 className="text-lg font-bold text-amber-950">
                        Fila de Extra Selecionada & Prioridades
                      </h3>
                    </div>
                    <p className="text-xs text-ink/70 mt-1">
                      Militares organizados automaticamente por tempo decorrido do último extra —{' '}
                      <strong>do maior tempo (maior prioridade) para o menor</strong>.
                    </p>
                  </div>

                  {getSelectedSoldiersOrdered().length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => setIsAssignModalOpen(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-xl text-xs font-bold hover:bg-amber-700 transition-all shadow-xs cursor-pointer"
                      >
                        <CalendarPlus size={14} />
                        Atribuir Data Futura ({getSelectedSoldiersOrdered().length})
                      </button>
                      <button
                        onClick={copySelectedListToClipboard}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-ink rounded-xl text-xs font-semibold hover:bg-slate-200 transition-all shadow-2xs cursor-pointer"
                      >
                        <Copy size={14} />
                        Copiar Lista
                      </button>
                      <button
                        onClick={exportToPDF}
                        className="flex items-center gap-2 px-4 py-2 bg-emerald-950 text-white rounded-xl text-xs font-semibold hover:bg-emerald-900 transition-all shadow-xs cursor-pointer"
                      >
                        <FileDown size={14} />
                        Exportar PDF
                      </button>
                      <button
                        onClick={() => setSelectedSoldierNames([])}
                        className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-medium hover:bg-red-100 transition-all shadow-xs cursor-pointer"
                      >
                        <Trash2 size={14} />
                        Limpar Seleção
                      </button>
                    </div>
                  )}
                </div>

                {getSelectedSoldiersOrdered().length > 0 ? (
                  <div className="mt-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-amber-50/50 rounded-xl border border-amber-200/60 text-xs">
                      <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                        <span className="text-ink/60 font-medium">Total Selecionados:</span>
                        <span className="font-bold text-amber-900 font-mono">
                          {getSelectedSoldiersOrdered().length}
                        </span>
                      </div>
                      <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                        <span className="text-ink/60 font-medium">Sem Extra (Prioridade 1):</span>
                        <span className="font-bold text-emerald-800 font-mono">
                          {getSelectedSoldiersOrdered().filter((s) => s.lastService === null).length}
                        </span>
                      </div>
                      <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                        <span className="text-ink/60 font-medium">Com Histórico de Extra:</span>
                        <span className="font-bold text-amber-800 font-mono">
                          {getSelectedSoldiersOrdered().filter((s) => s.lastService !== null).length}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-3 text-[11px] font-bold text-ink/50 uppercase tracking-wider">
                      <span>Ordem & Militar</span>
                      <span className="text-right">Tempo Decorrido / Extra Agendado</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {getSelectedSoldiersOrdered().map((soldier, idx) => {
                        const hasFuture = soldier.futureExtras && soldier.futureExtras.length > 0;
                        return (
                          <div
                            key={soldier.name}
                            className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border border-amber-200 bg-amber-500/5 hover:bg-amber-500/10 transition-all shadow-xs gap-3"
                          >
                            <div className="flex items-center gap-3.5">
                              <span className="w-8 h-8 rounded-full bg-amber-600 text-white text-xs font-black flex items-center justify-center font-mono shrink-0 shadow-2xs">
                                {idx + 1}º
                              </span>
                              <div>
                                <h4 className="font-bold text-ink text-sm uppercase leading-tight">
                                  {soldier.name}
                                </h4>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  {soldier.history && soldier.history.length > 0 ? (
                                    <span className="text-[10px] text-ink/50 font-mono">
                                      Escalas:{' '}
                                      {soldier.history
                                        .map((h) => h.original)
                                        .slice(-3)
                                        .join(', ')}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-emerald-700 font-medium">
                                      Prioridade Máxima na Fila
                                    </span>
                                  )}
                                  {hasFuture && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200/80 text-amber-950 border border-amber-300">
                                      <CalendarPlus size={11} className="text-amber-800" />
                                      Extra Futuro: {soldier.futureExtras![0].original}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-4 border-t sm:border-t-0 pt-2 sm:pt-0 border-amber-200/50">
                              <div className="text-left sm:text-right">
                                <div
                                  className={cn(
                                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-bold tracking-tight',
                                    !soldier.lastService
                                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                      : 'bg-amber-100 text-amber-950 border border-amber-300'
                                  )}
                                >
                                  <Clock
                                    size={13}
                                    className={!soldier.lastService ? 'text-emerald-700' : 'text-amber-700'}
                                  />
                                  {getTimeAgo(soldier.lastService)}
                                </div>
                                <p className="text-[10px] text-ink/50 mt-1 font-mono">
                                  Data do último extra:{' '}
                                  <strong className="text-ink/80">
                                    {formatDate(soldier.lastService)}
                                  </strong>
                                </p>
                              </div>

                              <button
                                onClick={() => toggleSelectSoldier(soldier.rawName)}
                                title="Remover militar da lista"
                                className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-all cursor-pointer shrink-0"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-12 text-center rounded-xl bg-amber-500/5 border border-dashed border-amber-300 mt-4">
                    <CalendarCheck size={44} className="mx-auto text-amber-600/40 mb-3" />
                    <h4 className="text-base font-bold text-amber-950">Nenhum militar selecionado</h4>
                    <p className="text-xs text-amber-900/70 max-w-md mx-auto mt-2 leading-relaxed">
                      Navegue pelas abas <strong>"Antiguidade"</strong>, <strong>"Alfabética"</strong> ou{' '}
                      <strong>"Disponibilidade (PDF)"</strong> e marque os militares que deseja organizar ou atribuir datas futuras de escala extra.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              {/* Select All / Batch Control Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white p-3 rounded-xl border border-line shadow-xs gap-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={
                      selectedSoldierNames.length ===
                        (activeTab === 'ranking' ? rankingData.length : filteredData.length) &&
                      rankingData.length > 0
                        ? handleDeselectAllVisible
                        : handleSelectAllVisible
                    }
                    className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-line rounded-lg text-xs font-semibold text-ink hover:bg-slate-100 transition-all cursor-pointer"
                  >
                    <CheckSquare size={14} className="text-emerald-900" />
                    {selectedSoldierNames.length > 0
                      ? 'Selecionar Todos'
                      : 'Selecionar Todos Visíveis'}
                  </button>

                  {selectedSoldierNames.length > 0 && (
                    <button
                      onClick={handleDeselectAllVisible}
                      className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 transition-colors cursor-pointer"
                    >
                      Limpar Seleção
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <span className="text-xs text-ink/60 font-mono">
                    <strong>{selectedSoldierNames.length}</strong> selecionado(s) de{' '}
                    <strong>{filteredData.length}</strong> no filtro
                  </span>

                  <button
                    onClick={() => setIsAssignModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition-all shadow-xs cursor-pointer"
                  >
                    <CalendarPlus size={13} />
                    Atribuir Data Futura
                  </button>

                  {selectedSoldierNames.length > 0 && (
                    <button
                      onClick={() => setActiveTab('organizador')}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-950 text-white rounded-lg text-xs font-semibold hover:bg-emerald-900 transition-all shadow-xs cursor-pointer"
                    >
                      <ListOrdered size={13} />
                      Ver Fila ({selectedSoldierNames.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Table Column Headers */}
              <div className="flex items-center justify-between px-4 mb-1 text-[11px] font-bold text-ink/50 uppercase tracking-wider">
                <span>Militar & Extras</span>
                <span className="hidden md:block">Histórico de Escalas</span>
                <span>Tempo Decorrido</span>
              </div>

              {/* Soldier List Items */}
              <AnimatePresence mode="popLayout">
                {(activeTab === 'ranking'
                  ? rankingData
                  : [...filteredData].sort((a, b) => a.name.localeCompare(b.name))
                ).map((soldier, idx) => {
                  const isSelected = selectedSoldierNames.some(
                    (p) => cleanName(p) === cleanName(soldier.name)
                  );
                  const hasFuture = soldier.futureExtras && soldier.futureExtras.length > 0;
                  return (
                    <motion.div
                      layout
                      key={soldier.name}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: Math.min(idx * 0.01, 0.2) }}
                      onClick={() => toggleSelectSoldier(soldier.name)}
                      className={cn(
                        'p-4 rounded-xl flex items-center justify-between transition-all cursor-pointer shadow-xs border',
                        isSelected
                          ? 'border-amber-400 bg-amber-50/70 hover:bg-amber-100'
                          : 'bg-white border-line/60 hover:border-emerald-950 hover:bg-emerald-50/20 group'
                      )}
                    >
                      <div className="flex items-center gap-3 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleSelectSoldier(soldier.name);
                          }}
                          className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500/20 border-line cursor-pointer"
                        />
                        <div
                          className={cn(
                            'w-9 h-9 rounded-full flex items-center justify-center font-mono text-xs font-bold transition-colors shrink-0',
                            isSelected
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-800 group-hover:bg-emerald-950 group-hover:text-white'
                          )}
                        >
                          {idx + 1}
                        </div>
                        <div className="max-w-[200px] md:max-w-none">
                          <h3 className="font-bold tracking-tight text-xs sm:text-sm truncate md:whitespace-normal">
                            {soldier.name}
                          </h3>

                          {hasFuture ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300">
                                <CalendarPlus size={11} className="text-amber-700" />
                                Extra Futuro: {soldier.futureExtras![0].original}
                                {soldier.futureExtras!.length > 1 &&
                                  ` (+${soldier.futureExtras!.length - 1})`}
                              </span>
                            </div>
                          ) : (
                            <div className="flex md:hidden text-[10px] opacity-60 font-mono mt-0.5">
                              {getTimeAgo(soldier.lastService)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* History tags */}
                      <div className="hidden md:flex flex-1 items-center gap-2 overflow-hidden px-4">
                        {soldier.history.length > 0 ? (
                          <>
                            {soldier.history.slice(-4).map((h, i) => (
                              <span
                                key={i}
                                className={cn(
                                  'px-2 py-0.5 rounded text-[10px] font-mono',
                                  h.isFuture
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300 font-bold'
                                    : 'bg-slate-100 text-slate-700'
                                )}
                              >
                                {h.original}
                              </span>
                            ))}
                            {soldier.history.length > 4 && (
                              <span className="text-[10px] opacity-40">
                                +{soldier.history.length - 4}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] opacity-30 italic">
                            Sem registros anteriores
                          </span>
                        )}
                      </div>

                      {/* Time Ago & Last Service */}
                      <div className="flex flex-col items-end min-w-[140px]">
                        <div
                          className={cn(
                            'flex items-center gap-1.5 font-mono text-xs font-bold',
                            isSelected ? 'text-amber-800' : ''
                          )}
                        >
                          <Clock
                            size={12}
                            className={!soldier.lastService ? 'text-blue-500' : 'text-amber-500'}
                          />
                          {getTimeAgo(soldier.lastService)}
                        </div>
                        <div className="text-[10px] opacity-40 mt-0.5 uppercase font-mono">
                          Última: {formatDate(soldier.lastService)}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {filteredData.length === 0 && !isAnalyzingPdf && (
                <div className="flex flex-col items-center justify-center p-16 text-ink/40 italic bg-white rounded-2xl border border-line">
                  <AlertCircle size={40} className="mb-3 opacity-30" />
                  <p className="text-xs">Nenhum militar encontrado com os filtros aplicados.</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Bottom Action Bar */}
      <AnimatePresence>
        {selectedSoldierNames.length > 0 && activeTab !== 'organizador' && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-emerald-950 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-800/60 max-w-[94vw]"
          >
            <div className="flex items-center gap-2 pr-2 border-r border-white/20">
              <span className="w-6 h-6 rounded-full bg-amber-500 text-white font-bold text-xs flex items-center justify-center">
                {selectedSoldierNames.length}
              </span>
              <span className="text-xs font-medium hidden sm:inline">
                militar(es) selecionado(s)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsAssignModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                <CalendarPlus size={14} />
                <span>Atribuir Extra ({selectedSoldierNames.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('organizador')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                <ListOrdered size={14} />
                <span className="hidden sm:inline">Ver Fila</span>
              </button>

              <button
                onClick={copySelectedListToClipboard}
                title="Copiar lista para WhatsApp"
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium transition-all cursor-pointer"
              >
                <Copy size={14} />
              </button>

              <button
                onClick={() => setSelectedSoldierNames([])}
                title="Limpar seleção"
                className="p-1.5 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-all cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Copy Notification Toast */}
      <AnimatePresence>
        {copiedNotification && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 right-6 z-50 bg-emerald-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 border border-emerald-700 text-xs font-semibold"
          >
            <Check size={16} className="text-emerald-300" />
            <span>Lista formatada copiada com sucesso para o WhatsApp!</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Notification Toast */}
      <AnimatePresence>
        {toastNotification && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={cn(
              'fixed top-6 right-6 z-50 px-4 py-3 rounded-xl shadow-xl flex items-start gap-2.5 text-xs font-medium max-w-md border',
              toastNotification.type === 'success' && 'bg-emerald-900 text-white border-emerald-700',
              toastNotification.type === 'warning' && 'bg-amber-900 text-white border-amber-700',
              toastNotification.type === 'error' && 'bg-red-900 text-white border-red-700'
            )}
          >
            {toastNotification.type === 'success' ? (
              <Check size={16} className="text-emerald-300 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={16} className="text-amber-300 shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <p className="font-bold">
                {toastNotification.type === 'success'
                  ? 'Sucesso!'
                  : toastNotification.type === 'warning'
                  ? 'Aviso'
                  : 'Erro'}
              </p>
              <p className="mt-0.5 opacity-90">{toastNotification.message}</p>
            </div>
            <button
              onClick={() => setToastNotification(null)}
              className="text-white/60 hover:text-white p-0.5 cursor-pointer"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Atribuir Extra Futuro Modal */}
      <AtribuirExtraFuturoModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        targetSoldiers={getTargetSoldiersForAssignment()}
        onConfirm={handleAssignFutureExtra}
        isSubmitting={isSubmittingExtra}
        filterDescription={
          selectedSoldierNames.length > 0
            ? `${selectedSoldierNames.length} militar(es) selecionado(s)`
            : activeTab === 'pdf'
            ? `${getAvailableSoldiers().length} aptos no dia ${targetDate}`
            : `${filteredData.length} militar(es) no filtro atual`
        }
      />
    </div>
  );
};
