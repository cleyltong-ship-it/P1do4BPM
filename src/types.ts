export type PostoGraduacao = 
  | 'Cel'
  | 'Ten-Cel'
  | 'Maj'
  | 'Cap'
  | '1º Ten'
  | '2º Ten'
  | 'Subten'
  | '1º Sgt'
  | '2º Sgt'
  | '3º Sgt'
  | 'Cb'
  | 'Sd';

export type SituacaoPadrao = 
  | 'À Disposição'
  | 'LTS'
  | 'Férias'
  | 'Decisão Judicial'
  | 'Pronto'
  | 'De Serviço'
  | 'Folga'
  | 'Dispensa Recompensa'
  | 'Curso / Missão';

export type SituacaoOperacional = string;

export type EscalaTipo = 'SOLO' | 'FT' | '24H' | 'ADMIN' | 'EXPEDIENTE';

export type QuadroOficial = 'QOEM' | 'QOE';

export type ClassificacaoKey =
  | 'Cel QOEM'
  | 'Cel QOE'
  | 'Ten-Cel QOEM'
  | 'Ten-Cel QOE'
  | 'Maj QOEM'
  | 'Maj QOE'
  | 'Cap QOEM'
  | 'Cap QOE'
  | '1º Ten QOEM'
  | '1º Ten QOE'
  | '2º Ten QOEM'
  | '2º Ten QOE'
  | 'Subten'
  | '1º Sgt'
  | '2º Sgt'
  | '3º Sgt'
  | 'Cb'
  | 'Sd';

export type QuadroVagasClassificacao = Record<ClassificacaoKey, number>;

export interface EfetivoMilitar {
  id: string;
  matricula: string;
  postoGraduacao: PostoGraduacao;
  quadroOficial?: QuadroOficial; // QOEM ou QOE para oficiais
  classificacaoPosto?: ClassificacaoKey | PostoGraduacao; // Reclassificação manual para outra vaga/classificação
  classificacaoFuncao?: string; // Função específica ocupada no quadro (ex: Coordenador da P1)
  semClassificacaoVaga?: boolean; // Situação excepcional (LTS, decisão judicial, recém movimentado) sem ocupar vaga
  semClassificacaoMotivo?: string; // Motivo informado ao lado na aba Classificações
  nomeGuerra: string;
  nomeCompleto: string;
  situacao: string; // Local na escala (ex: 'RP 01', 'Guarda do Quartel') ou ('À Disposição', 'LTS', 'Férias')
  localEscala?: string;
  funcao: string;
  contato: string;
  dataAdmissao: string;
  escalaTipo: EscalaTipo;
  grupoEscala?: string;
  observacao?: string;
  dataRetorno?: string; // Para Férias, LTS ou Dispensa
}

export interface EscalaItemParsed {
  localEscala: string;
  postoGraduacao?: string;
  nomeGuerra?: string;
  matricula?: string;
  rawText?: string;
  matchedMilitarId?: string;
}

export interface EscalaPdfResult {
  titulo: string;
  dataEscala?: string;
  itensEscalados: EscalaItemParsed[];
  itensAfastados: { militarId?: string; nome: string; status: 'LTS' | 'Férias'; posto?: string; matricula?: string }[];
  totalEscalados: number;
  militaresEncontrados?: EfetivoMilitar[];
}

export interface SoldierService {
  name: string;
  lastService: Date | null;
  history: { day: number; month: number; original: string; year?: number; isFuture?: boolean }[];
  allServices: Date[];
  futureExtras?: { date: Date; original: string; note?: string }[];
}

export interface MilitaryPerson {
  rank: string;
  id: string;
  name: string;
  group: string;
  type: 'SOLO' | 'FT' | '24H' | 'ADMIN';
}

export interface DayAssignment {
  day: number;
  dayShift: string;
  nightShift?: string;
  type: 'SOLO' | 'FT' | '24H' | 'ADMIN';
}

export interface ScaleData {
  monthYear: string;
  assignments: DayAssignment[];
  soldiers: MilitaryPerson[];
}

export interface DashboardMetrics {
  // Métricas Principais Operacionais Solicitadas:
  efetivoTotalPrevisto: number; // Soma do quadro de vagas (400 padrão)
  efetivoExistente: number; // Total no efetivo cadastrado
  efetivoDisponivel: number; // Existente subtraído LTS, à disposição, férias e demais afastamentos
  atividadeFimGeral: number; // Militares em escala operacional
  atividadeMeio: number; // Militares no Administrativo

  // Detalhamento de Afastados / Indisponíveis:
  ltsCount: number;
  feriasCount: number;
  aDisposicaoCount: number;
  dispensasVigentesCount: number;
  licencasEspeciaisCount: number;
  decisaoJudicialCount: number;
  ltsDispensasCount: number;

  // Métricas de apoio / compatibilidade:
  totalEfetivo: number;
  prontos: number;
  deServicoHoje: number;
  emFolga: number;
  afastados: number; // Total indisponível (À Disposição + Férias + LTS + Dispensa + Judicial + Licenças)
  aptosExtra: number;
  taxaProntidao: number; // porcentagem
  distribuicaoPostos: { posto: string; quantidade: number; percentual: number }[];
  ultimosAvisos: { id: string; tipo: 'info' | 'alerta' | 'urgente'; titulo: string; data: string; descricao: string }[];
}

export type MesAno = 
  | 'Janeiro'
  | 'Fevereiro'
  | 'Março'
  | 'Abril'
  | 'Maio'
  | 'Junho'
  | 'Julho'
  | 'Agosto'
  | 'Setembro'
  | 'Outubro'
  | 'Novembro'
  | 'Dezembro';

export type CategoriaEscalaFerias = 
  | 'Operacional'
  | 'Administrativo'
  | 'P2'
  | 'Oficiais'
  | 'À Disposição';

export interface PrevisaoFerias {
  id: string;
  matricula: string;
  nome: string;
  nomeGuerra?: string;
  posto: PostoGraduacao;
  ano: number;
  anoReferencia?: number; // Ano a que a férias se refere (Coluna L)
  mesPrevisto: MesAno | string;
  periodoDias?: number; // 30, 15, etc. (Coluna M)
  dataInicio?: string;
  dataFim?: string;
  situacao: 'Prevista' | 'Em Gozo' | 'Concluída' | 'Interrompida';
  observacao?: string;
  categoria?: CategoriaEscalaFerias; // Classificação manual: Operacional, Administrativo, P2, Oficiais, À Disposição
}

export type TipoAfastamentoSaude = 'LTS' | 'Dispensa Médica' | 'Licença Médica' | 'Outro';

export interface DispensaMedicaLTS {
  id: string;
  matricula: string;
  nome: string;
  nomeGuerra?: string;
  postoGraduacao: PostoGraduacao;
  tipo: TipoAfastamentoSaude;
  diasAfastamento: number;
  dataInicio: string; // YYYY-MM-DD
  dataFimPrevista: string; // YYYY-MM-DD
  cid?: string; // Código CID (ex: M54.5, J06, etc.)
  descricaoCid?: string;
  medicoOuJunta?: string; // Nome do médico ou CRM ou JMS
  situacao: 'Em Andamento' | 'Concluída' | 'Prevista';
  observacoes?: string;
  homologada?: boolean;
  documentoOrigem?: string; // Nome do arquivo PDF ou JPG anexado
  documentoUrl?: string; // URL de download no Firebase Storage
  storagePath?: string; // Caminho no bucket do Firebase Storage
  criadoEm: string;
}

export interface OperacaoSupervisor {
  id: string;
  nomeOperacao: string;
  data: string; // YYYY-MM-DD
  observacao?: string;
  criadoEm: string;
}

export interface SupervisorOficial {
  id: string;
  matricula: string;
  postoGraduacao: PostoGraduacao;
  nomeGuerra: string;
  nomeCompleto: string;
  funcao: string;
  contato: string;
  ativoNaEscala: boolean;
  ultimaOperacaoNome?: string;
  ultimaOperacaoData?: string; // YYYY-MM-DD
  historicoOperacoes: OperacaoSupervisor[];
  criadoEm: string;
}

export type TabUpdateKey =
  | 'efetivo'
  | 'ferias'
  | 'dispensas'
  | 'extras'
  | 'supervisores'
  | 'classificacoes';

export interface TabLastUpdates {
  efetivo: Date | null;
  ferias: Date | null;
  dispensas: Date | null;
  extras: Date | null;
  supervisores: Date | null;
  classificacoes: Date | null;
}


