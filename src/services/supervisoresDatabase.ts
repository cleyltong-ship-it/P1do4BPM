import { EfetivoMilitar, OperacaoSupervisor, PostoGraduacao, SupervisorOficial } from '../types';

const SUPERVISORES_STORAGE_KEY = 'supervisores_operacoes_4bpm_v1';

export const POSTOS_OFICIAIS: PostoGraduacao[] = [
  'Cel',
  'Ten-Cel',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
];

export const POSTOS_SUPERVISORES: PostoGraduacao[] = [
  ...POSTOS_OFICIAIS,
  'Subten',
];

export function isOficialPosto(posto: string): boolean {
  const norm = (posto || '').trim().toLowerCase();
  return [
    'cel',
    'ten-cel',
    'ten cel',
    'tc',
    'maj',
    'major',
    'cap',
    'capitão',
    'capitao',
    '1º ten',
    '1o ten',
    '2º ten',
    '2o ten',
    'tenente',
  ].some((k) => norm === k || norm.includes(k));
}

/**
 * Exclui estritamente o Comandante e o Subcomandante da Unidade (4º BPM),
 * mantendo todos os demais oficiais (inclusive comandantes de Cia, FT, Pelotão, CPU, Supervisores).
 */
export function isComandanteOuSubcomandante(militar: {
  situacao?: string;
  funcao?: string;
  nomeGuerra?: string;
}): boolean {
  const sit = (militar.situacao || '').trim().toLowerCase();
  const func = (militar.funcao || '').trim().toLowerCase();

  // Verifica situação exata de Comando / Subcomando do Batalhão
  if (
    sit === 'comandante' ||
    sit === 'subcomandante' ||
    sit === 'cmt' ||
    sit === 'subcmt' ||
    sit === 'comandante do batalhão' ||
    sit === 'comandante do batalhao' ||
    sit === 'subcomandante do batalhão' ||
    sit === 'subcomandante do batalhao'
  ) {
    return true;
  }

  // Verifica função explícita de Comandante/Subcomandante da Unidade
  if (
    func.includes('comandante de batalhão') ||
    func.includes('comandante de batalhao') ||
    func.includes('comandante do batalhão') ||
    func.includes('comandante do batalhao') ||
    func.includes('comandante da unidade') ||
    func.includes('subcomandante')
  ) {
    return true;
  }

  return false;
}

export function isElegivelSupervisor(militar: EfetivoMilitar): boolean {
  return isOficialPosto(militar.postoGraduacao) && !isComandanteOuSubcomandante(militar);
}

/**
 * Calcula quantos dias o oficial está sem ser escalado em uma operação.
 * Retorna null se nunca houve operação registrada.
 */
export function calcularDiasSemOperacao(ultimaData?: string): number | null {
  if (!ultimaData) return null;
  const parts = ultimaData.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;

  const lastDate = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();
  const todayClean = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const diffMs = todayClean.getTime() - lastDate.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function deriveUltimaOperacao(historico: OperacaoSupervisor[]): {
  ultimaOperacaoData?: string;
  ultimaOperacaoNome?: string;
} {
  if (!historico || historico.length === 0) {
    return { ultimaOperacaoData: undefined, ultimaOperacaoNome: undefined };
  }
  const sorted = [...historico].sort((a, b) => b.data.localeCompare(a.data));
  return {
    ultimaOperacaoData: sorted[0].data,
    ultimaOperacaoNome: sorted[0].nomeOperacao,
  };
}

export function buildSupervisoresFromEfetivo(efetivo: EfetivoMilitar[]): SupervisorOficial[] {
  const elegiveis = efetivo.filter(isElegivelSupervisor);
  return elegiveis.map((m) => ({
    id: `SUP-${m.id}`,
    matricula: m.matricula,
    postoGraduacao: m.postoGraduacao,
    nomeGuerra: m.nomeGuerra,
    nomeCompleto: m.nomeCompleto,
    funcao: m.funcao,
    contato: m.contato,
    ativoNaEscala: !['lts', 'férias', 'ferias', 'à disposição', 'a disposicao'].some((s) =>
      (m.situacao || '').toLowerCase().includes(s)
    ),
    historicoOperacoes: [],
    criadoEm: new Date().toISOString(),
  }));
}

export function getSupervisores(efetivoRef: EfetivoMilitar[] = []): SupervisorOficial[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SUPERVISORES_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((s: SupervisorOficial) => {
          const historico = Array.isArray(s.historicoOperacoes) ? s.historicoOperacoes : [];
          const derived = deriveUltimaOperacao(historico);
          return {
            ...s,
            historicoOperacoes: historico,
            ultimaOperacaoData: derived.ultimaOperacaoData ?? s.ultimaOperacaoData,
            ultimaOperacaoNome: derived.ultimaOperacaoNome ?? s.ultimaOperacaoNome,
          };
        });
      }
    }
  } catch (e) {
    console.error('Erro ao ler supervisores do localStorage:', e);
  }

  // Sem dados salvos ainda: inicializa com os oficiais do efetivo (exceto Comandante e Subcomandante)
  const seeded = buildSupervisoresFromEfetivo(efetivoRef);
  saveSupervisores(seeded);
  return seeded;
}

export function saveSupervisores(list: SupervisorOficial[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SUPERVISORES_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Erro ao salvar supervisores no localStorage:', e);
  }
}

export function addSupervisorOficial(
  oficial: Omit<SupervisorOficial, 'id' | 'historicoOperacoes' | 'criadoEm'>
): SupervisorOficial {
  const current = getSupervisores();
  const created: SupervisorOficial = {
    ...oficial,
    id: `SUP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nomeGuerra: oficial.nomeGuerra.toUpperCase().trim(),
    nomeCompleto: oficial.nomeCompleto.toUpperCase().trim(),
    historicoOperacoes:
      oficial.ultimaOperacaoData && oficial.ultimaOperacaoNome
        ? [
            {
              id: `OP-${Date.now()}`,
              nomeOperacao: oficial.ultimaOperacaoNome.trim(),
              data: oficial.ultimaOperacaoData,
              criadoEm: new Date().toISOString(),
            },
          ]
        : [],
    criadoEm: new Date().toISOString(),
  };

  const updated = [created, ...current];
  saveSupervisores(updated);
  return created;
}

export function updateSupervisorOficial(
  id: string,
  updates: Partial<SupervisorOficial>
): SupervisorOficial[] {
  const current = getSupervisores();
  const updated = current.map((s) => {
    if (s.id !== id) return s;
    return {
      ...s,
      ...updates,
      nomeGuerra: updates.nomeGuerra ? updates.nomeGuerra.toUpperCase().trim() : s.nomeGuerra,
      nomeCompleto: updates.nomeCompleto
        ? updates.nomeCompleto.toUpperCase().trim()
        : s.nomeCompleto,
    };
  });
  saveSupervisores(updated);
  return updated;
}

export function deleteSupervisorOficial(id: string): SupervisorOficial[] {
  const current = getSupervisores();
  const updated = current.filter((s) => s.id !== id);
  saveSupervisores(updated);
  return updated;
}

export function registrarOperacaoParaSupervisores(
  supervisorIds: string[],
  nomeOperacao: string,
  data: string,
  observacao?: string
): SupervisorOficial[] {
  const current = getSupervisores();
  const idsSet = new Set(supervisorIds);

  const updated = current.map((s) => {
    if (!idsSet.has(s.id)) return s;
    const novaOp: OperacaoSupervisor = {
      id: `OP-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      nomeOperacao: nomeOperacao.trim(),
      data,
      observacao: observacao?.trim() || undefined,
      criadoEm: new Date().toISOString(),
    };
    const novoHistorico = [novaOp, ...(s.historicoOperacoes || [])].sort((a, b) =>
      b.data.localeCompare(a.data)
    );
    const derived = deriveUltimaOperacao(novoHistorico);
    return {
      ...s,
      historicoOperacoes: novoHistorico,
      ultimaOperacaoData: derived.ultimaOperacaoData,
      ultimaOperacaoNome: derived.ultimaOperacaoNome,
    };
  });

  saveSupervisores(updated);
  return updated;
}

export function removerOperacaoDoSupervisor(
  supervisorId: string,
  operacaoId: string
): SupervisorOficial[] {
  const current = getSupervisores();
  const updated = current.map((s) => {
    if (s.id !== supervisorId) return s;
    const novoHistorico = (s.historicoOperacoes || []).filter((op) => op.id !== operacaoId);
    const derived = deriveUltimaOperacao(novoHistorico);
    return {
      ...s,
      historicoOperacoes: novoHistorico,
      ultimaOperacaoData: derived.ultimaOperacaoData,
      ultimaOperacaoNome: derived.ultimaOperacaoNome,
    };
  });

  saveSupervisores(updated);
  return updated;
}

export function syncSupervisoresComEfetivo(efetivo: EfetivoMilitar[]): {
  lista: SupervisorOficial[];
  adicionados: number;
  removidosComando: number;
} {
  const current = getSupervisores();
  const elegiveis = efetivo.filter(isElegivelSupervisor);

  const byMatricula = new Map<string, SupervisorOficial>();
  const byName = new Map<string, SupervisorOficial>();

  current.forEach((s) => {
    if (s.matricula) byMatricula.set(s.matricula.trim(), s);
    if (s.nomeGuerra) byName.set(s.nomeGuerra.toUpperCase().trim(), s);
  });

  // Remove any previously added officer if they became Comandante / Subcomandante in Efetivo
  const comandoMatriculas = new Set(
    efetivo
      .filter((m) => isOficialPosto(m.postoGraduacao) && isComandanteOuSubcomandante(m))
      .map((m) => m.matricula.trim())
  );

  let removidosComando = 0;
  const filteredCurrent = current.filter((s) => {
    if (s.matricula && comandoMatriculas.has(s.matricula.trim())) {
      removidosComando++;
      return false;
    }
    return true;
  });

  let adicionados = 0;
  const merged = [...filteredCurrent];

  elegiveis.forEach((m) => {
    const matKey = m.matricula.trim();
    const nameKey = m.nomeGuerra.toUpperCase().trim();
    const exists =
      (matKey && byMatricula.has(matKey)) || (nameKey && byName.has(nameKey));

    if (!exists) {
      adicionados++;
      merged.push({
        id: `SUP-${m.id}`,
        matricula: m.matricula,
        postoGraduacao: m.postoGraduacao,
        nomeGuerra: m.nomeGuerra,
        nomeCompleto: m.nomeCompleto,
        funcao: m.funcao,
        contato: m.contato,
        ativoNaEscala: !['lts', 'férias', 'ferias', 'à disposição', 'a disposicao'].some((st) =>
          (m.situacao || '').toLowerCase().includes(st)
        ),
        historicoOperacoes: [],
        criadoEm: new Date().toISOString(),
      });
    }
  });

  saveSupervisores(merged);
  return { lista: merged, adicionados, removidosComando };
}
