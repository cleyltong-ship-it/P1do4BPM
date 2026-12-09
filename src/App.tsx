import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2,
  Calendar,
  Stethoscope,
  LogIn,
  LogOut,
  User as UserIcon,
  Cloud,
  AlertCircle,
  Mail,
  Lock,
  Eye,
  EyeOff,
  UserPlus,
  RefreshCw,
  KeyRound,
  ArrowLeft,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';
import {
  ClassificacaoKey,
  EfetivoMilitar,
  DashboardMetrics,
  DispensaMedicaLTS,
  PostoGraduacao,
  PrevisaoFerias,
  QuadroOficial,
  QuadroVagasClassificacao,
  SupervisorOficial,
  TabLastUpdates,
  TabUpdateKey,
} from './types';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onAuthStateChanged,
  User,
} from './firebase';
import {
  ensureUserProfile,
  seedCloudFromLocalIfEmpty,
  subscribeEfetivo,
  subscribeFerias,
  subscribeDispensas,
  subscribeSupervisoresEOperacoes,
  mergeSupervisoresAndOperacoes,
  fsAddMilitar,
  fsUpdateMilitar,
  fsDeleteMilitar,
  fsReplaceEfetivo,
  fsUpsertEfetivoBatch,
  fsAddFerias,
  fsUpdateFerias,
  fsDeleteFerias,
  fsReplaceFerias,
  fsAddDispensa,
  fsUpdateDispensa,
  fsDeleteDispensa,
  fsAddSupervisor,
  fsUpdateSupervisor,
  fsDeleteSupervisor,
  fsRegistrarOperacao,
  fsRemoverOperacao,
  fsSyncSupervisores,
  DEFAULT_QUADRO_VAGAS,
  subscribeQuadroVagas,
  fsSaveQuadroVagas,
  getClassificacaoAutomatica,
  migrateFeriasTo2027IfNeeded,
  cleanupDemoSeedDuplicatesIfNeeded,
  subscribeTabLastUpdates,
  touchTabLastUpdated,
} from './services/firestoreSyncService';
import {
  INITIAL_EFETIVO,
  getEfetivo,
  saveEfetivo,
  calculateDashboardMetrics,
} from './services/efetivoDatabase';
import { Dashboard } from './components/Dashboard';
import { GestaoEfetivo } from './components/GestaoEfetivo';
import { GestaoServicosExtras } from './components/GestaoServicosExtras';
import { GestaoFerias } from './components/GestaoFerias';
import { GestaoDispensas } from './components/GestaoDispensas';
import { GestaoSupervisores } from './components/GestaoSupervisores';
import { GestaoClassificacoes } from './components/GestaoClassificacoes';
import { ImportEfetivoModal } from './components/ImportEfetivoModal';
import { ImportEscalaPdfModal } from './components/ImportEscalaPdfModal';
import {
  getPrevisaoFerias,
  savePrevisaoFerias,
} from './services/feriasDatabase';
import {
  getDispensas,
  saveDispensas,
} from './services/dispensasDatabase';
import {
  getSupervisores,
  saveSupervisores,
  isElegivelSupervisor,
  isOficialPosto,
  isComandanteOuSubcomandante,
} from './services/supervisoresDatabase';
import { MESES_DO_ANO } from './services/feriasFileParser';

type MainTab =
  | 'visao_geral'
  | 'efetivo'
  | 'ferias_lts'
  | 'extras'
  | 'supervisores'
  | 'classificacoes';
type FeriasLtsSubTab = 'ferias' | 'dispensas';

type AuthMode = 'login' | 'register' | 'reset';

function mapFirebaseAuthError(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui cadastro. Acesse pela aba "Entrar" ou recupere sua senha.';
    case 'auth/invalid-email':
      return 'O endereço de e-mail informado não é válido.';
    case 'auth/weak-password':
      return 'A senha deve conter no mínimo 6 caracteres.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'E-mail ou senha incorretos. Confira seus dados e tente novamente.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada no Firebase.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar novamente.';
    case 'auth/operation-not-allowed':
      return 'O provedor de login selecionado não está habilitado no Firebase Console.';
    case 'auth/network-request-failed':
      return 'Falha de rede. Verifique sua conexão com a internet.';
    case 'auth/popup-closed-by-user':
      return 'Login com Google cancelado. Clique novamente se desejar continuar.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.';
    default:
      return err?.message || 'Não foi possível concluir a autenticação.';
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccessMessage, setAuthSuccessMessage] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailVerifiedTick, setEmailVerifiedTick] = useState(0);
  const [cloudReady, setCloudReady] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  const [mainTab, setMainTab] = useState<MainTab>('visao_geral');
  const [feriasLtsSubTab, setFeriasLtsSubTab] = useState<FeriasLtsSubTab>('ferias');
  const [efetivo, setEfetivo] = useState<EfetivoMilitar[]>([]);
  const [ferias, setFerias] = useState<PrevisaoFerias[]>([]);
  const [dispensas, setDispensas] = useState<DispensaMedicaLTS[]>([]);
  const [supervisores, setSupervisores] = useState<SupervisorOficial[]>([]);
  const [quadroVagas, setQuadroVagas] = useState<QuadroVagasClassificacao>(() => ({
    ...DEFAULT_QUADRO_VAGAS,
  }));
  const [tabLastUpdates, setTabLastUpdates] = useState<TabLastUpdates>({});
  const [collectionMetaDates, setCollectionMetaDates] = useState<TabLastUpdates>({});
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(() =>
    calculateDashboardMetrics([])
  );
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImportPdfModalOpen, setIsImportPdfModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  const pickLatestDate = (a?: Date | null, b?: Date | null): Date | null => {
    if (a && b) return a.getTime() >= b.getTime() ? a : b;
    return a || b || null;
  };

  const resolveTabDate = (key: TabUpdateKey): Date | null =>
    pickLatestDate(tabLastUpdates[key], collectionMetaDates[key]);

  const visaoGeralUpdatedAt = useMemo(() => {
    const candidates = [
      pickLatestDate(tabLastUpdates.efetivo, collectionMetaDates.efetivo),
      pickLatestDate(tabLastUpdates.ferias, collectionMetaDates.ferias),
      pickLatestDate(tabLastUpdates.dispensas, collectionMetaDates.dispensas),
      pickLatestDate(tabLastUpdates.supervisores, collectionMetaDates.supervisores),
      pickLatestDate(tabLastUpdates.classificacoes, collectionMetaDates.classificacoes),
    ].filter((d): d is Date => Boolean(d));
    if (candidates.length === 0) return null;
    return candidates.reduce((max, cur) => (cur.getTime() > max.getTime() ? cur : max));
  }, [tabLastUpdates, collectionMetaDates]);

  const currentMonthIndex = new Date().getMonth();
  const currentMonthName = MESES_DO_ANO[currentMonthIndex];
  const currentYear = new Date().getFullYear();

  const dispensasAtivasCount = useMemo(() => {
    return dispensas.filter((d) => d.situacao === 'Em Andamento').length;
  }, [dispensas]);

  const feriasMesVigenteCount = useMemo(() => {
    const listCount = ferias.filter((f) => {
      if (f.ano !== currentYear) return false;
      const normMes = (f.mesPrevisto || '').toString().trim().toLowerCase();
      const isCurrentMonth =
        normMes === currentMonthName.toLowerCase() ||
        normMes.startsWith(currentMonthName.slice(0, 3).toLowerCase()) ||
        normMes === String(currentMonthIndex + 1) ||
        normMes === String(currentMonthIndex + 1).padStart(2, '0');
      return isCurrentMonth || f.situacao === 'Em Gozo';
    }).length;

    if (listCount > 0) return listCount;

    return efetivo.filter((m) => {
      const s = (m.situacao || '').toLowerCase();
      return s.includes('férias') || s.includes('ferias');
    }).length;
  }, [ferias, efetivo, currentMonthName, currentMonthIndex, currentYear]);

  // Monitor Firebase Auth state
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setCloudReady(false);
        setEfetivo([]);
        setFerias([]);
        setDispensas([]);
        setSupervisores([]);
        setQuadroVagas({ ...DEFAULT_QUADRO_VAGAS });
        setTabLastUpdates({});
        setCollectionMetaDates({});
        setMetrics(calculateDashboardMetrics([]));
      }
    });
    return () => unsubAuth();
  }, []);

  // Attach Firestore real-time listeners only when auth is ready & user email is verified
  const isEmailVerified = Boolean(user?.emailVerified);
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) return;

    let cancelled = false;
    let unsubEfetivo: (() => void) | undefined;
    let unsubFerias: (() => void) | undefined;
    let unsubDispensas: (() => void) | undefined;
    let unsubSups: (() => void) | undefined;
    let unsubQuadroVagas: (() => void) | undefined;
    let unsubTabMeta: (() => void) | undefined;

    const initCloud = async () => {
      try {
        const tokenRes = await user.getIdTokenResult();
        if (!tokenRes.claims.email_verified) {
          await user.getIdToken(true);
        }

        const { isNewUser } = await ensureUserProfile(user);

        if (isNewUser && localStorage.getItem('efetivo_militar_db_v1') !== null) {
          const localEf = getEfetivo();
          const localFer = getPrevisaoFerias(localEf);
          const localDisp = getDispensas(localEf);
          const localSup = getSupervisores(localEf);
          await seedCloudFromLocalIfEmpty(
            user.uid,
            localEf,
            localFer,
            localDisp,
            localSup
          );
        }

        await cleanupDemoSeedDuplicatesIfNeeded();
        await migrateFeriasTo2027IfNeeded(user.uid);

        if (cancelled) return;

        unsubEfetivo = subscribeEfetivo(
          (items) => {
            setEfetivo(items);
            setMetrics(calculateDashboardMetrics(items));
            saveEfetivo(items);
            setCloudReady(true);
          },
          (latestDt) => setCollectionMetaDates((prev) => ({ ...prev, efetivo: latestDt }))
        );

        unsubFerias = subscribeFerias(
          (items) => {
            setFerias(items);
            savePrevisaoFerias(items);
          },
          (latestDt) => setCollectionMetaDates((prev) => ({ ...prev, ferias: latestDt }))
        );

        unsubDispensas = subscribeDispensas(
          (items) => {
            setDispensas(items);
            saveDispensas(items);
          },
          (latestDt) => setCollectionMetaDates((prev) => ({ ...prev, dispensas: latestDt }))
        );

        unsubSups = subscribeSupervisoresEOperacoes(
          (supsRaw, opsRaw) => {
            const merged = mergeSupervisoresAndOperacoes(supsRaw, opsRaw);
            setSupervisores(merged);
            saveSupervisores(merged);
          },
          (latestDt) => setCollectionMetaDates((prev) => ({ ...prev, supervisores: latestDt }))
        );

        unsubQuadroVagas = subscribeQuadroVagas(
          (vagas) => {
            setQuadroVagas(vagas);
          },
          (latestDt) => setCollectionMetaDates((prev) => ({ ...prev, classificacoes: latestDt }))
        );

        unsubTabMeta = subscribeTabLastUpdates((updates) => {
          setTabLastUpdates(updates);
        });
      } catch (err: any) {
        console.error('Erro ao conectar Firestore:', err);
        const msg = String(err?.message || '');
        if (msg.toLowerCase().includes('quota exceeded')) {
          setAuthError('Cota diária gratuita do Firestore excedida. Tente novamente amanhã.');
        } else {
          setAuthError('Não foi possível sincronizar os dados com o Firebase.');
        }
        setCloudReady(true);
      }
    };

    initCloud();

    return () => {
      cancelled = true;
      unsubEfetivo?.();
      unsubFerias?.();
      unsubDispensas?.();
      unsubSups?.();
      unsubQuadroVagas?.();
      unsubTabMeta?.();
    };
  }, [authReady, user, isEmailVerified, emailVerifiedTick]);

  const showToast = (msg: string, duration = 4000, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), duration);
  };

  const switchAuthMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setAuthError(null);
    setAuthSuccessMessage(null);
    setPasswordInput('');
    setConfirmPasswordInput('');
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput) {
      setAuthError('Preencha e-mail e senha para entrar.');
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
      if (!cred.user.emailVerified) {
        setAuthSuccessMessage(
          `Seu acesso ainda aguarda confirmação do e-mail (${cred.user.email}).`
        );
      }
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayNameInput.trim();
    const cleanEmail = emailInput.trim();

    if (cleanName.length < 2) {
      setAuthError('Informe seu nome ou posto/nome de guerra (mínimo 2 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError('Informe um endereço de e-mail válido.');
      return;
    }
    if (passwordInput.length < 6) {
      setAuthError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('As senhas digitadas não conferem.');
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, passwordInput);
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user);
      setEmailVerifiedTick((t) => t + 1);
      setAuthSuccessMessage(
        `Conta criada com sucesso! Enviamos um link de verificação para ${cleanEmail}.`
      );
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError('Informe um endereço de e-mail válido para recuperação.');
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthSuccessMessage(
        `Enviamos as instruções para redefinir sua senha para ${cleanEmail}.`
      );
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCheckEmailVerification = async () => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      setEmailVerifiedTick((t) => t + 1);
      if (!auth.currentUser.emailVerified) {
        setAuthError(
          'Ainda não detectamos a confirmação. Abra o link enviado para o seu e-mail (confira também a pasta Spam) e clique novamente.'
        );
      }
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthSuccessMessage(
        `Novo e-mail de verificação enviado para ${auth.currentUser.email}.`
      );
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setIsAccountMenuOpen(false);
    setAuthError(null);
    setAuthSuccessMessage(null);
    await signOut(auth);
  };

  const reportMutationError = (err: unknown, fallback: string) => {
    const raw = err instanceof Error ? err.message : String(err);
    const lower = raw.toLowerCase();
    if (lower.includes('quota exceeded')) {
      showToast('Limite diário do Firestore atingido. A cota será redefinida amanhã.', 6000, 'error');
      return;
    }
    if (lower.includes('permission') || lower.includes('insufficient permissions')) {
      showToast('Permissão negada no Firebase. Saia e entre novamente para atualizar sua sessão.', 6000, 'error');
      return;
    }
    showToast(fallback, 5000, 'error');
  };

  // Helper to sync eligible officers to Firestore supervisores collection
  const syncEligibleSupervisorsInCloud = async (
    uid: string,
    latestEfetivo: EfetivoMilitar[]
  ) => {
    const elegiveis = latestEfetivo.filter(isElegivelSupervisor);
    const byMat = new Map<string, SupervisorOficial>();
    const byName = new Map<string, SupervisorOficial>();
    supervisores.forEach((s) => {
      if (s.matricula) byMat.set(s.matricula.trim(), s);
      if (s.nomeGuerra) byName.set(s.nomeGuerra.toUpperCase().trim(), s);
    });

    const comandoMats = new Set(
      latestEfetivo
        .filter((m) => isOficialPosto(m.postoGraduacao) && isComandanteOuSubcomandante(m))
        .map((m) => m.matricula.trim())
        .filter(Boolean)
    );

    const toRemoveIds = supervisores
      .filter((s) => s.matricula && comandoMats.has(s.matricula.trim()))
      .map((s) => s.id);

    const toAdd: SupervisorOficial[] = [];
    elegiveis.forEach((m) => {
      const matKey = m.matricula.trim();
      const nameKey = m.nomeGuerra.toUpperCase().trim();
      const exists = (matKey && byMat.has(matKey)) || (nameKey && byName.has(nameKey));
      if (!exists) {
        toAdd.push({
          id: `SUP-${m.id}`,
          matricula: m.matricula,
          postoGraduacao: m.postoGraduacao,
          nomeGuerra: m.nomeGuerra,
          nomeCompleto: m.nomeCompleto,
          funcao: m.funcao,
          contato: m.contato,
          ativoNaEscala: !['lts', 'férias', 'ferias', 'à disposição', 'a disposicao', 'decisão judicial', 'decisao judicial'].some(
            (st) => (m.situacao || '').toLowerCase().includes(st)
          ),
          historicoOperacoes: [],
          criadoEm: new Date().toISOString(),
        });
      }
    });

    if (toAdd.length > 0 || toRemoveIds.length > 0) {
      await fsSyncSupervisores(uid, toAdd, toRemoveIds, supervisores);
    }
    return { adicionados: toAdd.length, removidosComando: toRemoveIds.length };
  };

  // Handlers for Efetivo (Firestore)
  const handleAddMilitar = async (m: Omit<EfetivoMilitar, 'id'>) => {
    if (!user) return;
    const matDigits = m.matricula ? m.matricula.replace(/\D/g, '') : '';
    const candidateId = matDigits
      ? `PM-${matDigits}-${Date.now() % 1000}`
      : `PM-${Date.now()}`;

    let createdId: string;
    try {
      createdId = await fsAddMilitar(user.uid, m, candidateId);
    } catch (firstErr) {
      const raw = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (raw.toLowerCase().includes('permission')) {
        try {
          await user.getIdToken(true);
          await ensureUserProfile(user);
          createdId = await fsAddMilitar(user.uid, m, candidateId);
        } catch (retryErr) {
          reportMutationError(retryErr, 'Erro ao salvar militar no Firebase.');
          return;
        }
      } else {
        reportMutationError(firstErr, 'Erro ao salvar militar no Firebase.');
        return;
      }
    }

    const created: EfetivoMilitar = { ...m, id: createdId };
    if (isElegivelSupervisor(created)) {
      try {
        await syncEligibleSupervisorsInCloud(user.uid, [created, ...efetivo]);
      } catch (supErr) {
        console.warn('Aviso ao sincronizar supervisor:', supErr);
      }
    }
    showToast(`${created.postoGraduacao} ${created.nomeGuerra} salvo no Firebase!`);
  };

  const handleUpdateMilitar = async (id: string, updates: Partial<EfetivoMilitar>) => {
    if (!user) return;
    try {
      await fsUpdateMilitar(id, updates);
      void touchTabLastUpdated('efetivo');
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar militar no Firebase.');
    }
  };

  const handleSaveQuadroVagas = async (vagas: QuadroVagasClassificacao) => {
    if (!user) return;
    try {
      await fsSaveQuadroVagas(user.uid, vagas);
      showToast('Vagas previstas do quadro salvas no Firebase.');
    } catch (err) {
      reportMutationError(err, 'Erro ao salvar vagas previstas no Firebase.');
    }
  };

  const handleReclassificarMilitar = async (
    militarId: string,
    targetKey: ClassificacaoKey | null,
    targetFuncao?: string | null
  ) => {
    if (!user) return;
    const militar = efetivo.find((m) => m.id === militarId);
    if (!militar) return;
    const autoKey = getClassificacaoAutomatica(militar.postoGraduacao, militar.quadroOficial);
    const nextClassif = targetKey && targetKey !== autoKey ? targetKey : undefined;
    const nextFuncao =
      targetKey === null
        ? undefined
        : targetFuncao && targetFuncao.trim()
        ? targetFuncao.trim()
        : undefined;

    try {
      const updates: Partial<EfetivoMilitar> = {
        classificacaoPosto: nextClassif,
        classificacaoFuncao: nextFuncao,
        ...(militar.semClassificacaoVaga
          ? { semClassificacaoVaga: false, semClassificacaoMotivo: undefined }
          : {}),
      };
      await fsUpdateMilitar(militarId, updates);

      // Se a função específica já estava atribuída manualmente a outro militar, libera a atribuição anterior dele
      if (nextFuncao) {
        const previousHolder = efetivo.find(
          (other) => other.id !== militarId && other.classificacaoFuncao === nextFuncao
        );
        if (previousHolder) {
          await fsUpdateMilitar(previousHolder.id, { classificacaoFuncao: undefined });
        }
      }

      void touchTabLastUpdated('classificacoes');

      if (nextClassif && nextFuncao) {
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} classificado em ${nextClassif} (${nextFuncao}).`
        );
      } else if (nextClassif) {
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} classificado manualmente em vaga de ${nextClassif}.`
        );
      } else if (nextFuncao) {
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} alocado na função "${nextFuncao}".`
        );
      } else {
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} restaurado para sua classificação automática (${autoKey}).`
        );
      }
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar classificação no Firebase.');
    }
  };

  const handleUpdateQuadroOficial = async (militarId: string, quadro: QuadroOficial) => {
    if (!user) return;
    const militar = efetivo.find((m) => m.id === militarId);
    if (!militar) return;
    const newAutoKey = getClassificacaoAutomatica(militar.postoGraduacao, quadro);
    const updates: Partial<EfetivoMilitar> = { quadroOficial: quadro };
    if (militar.classificacaoPosto && militar.classificacaoPosto === newAutoKey) {
      updates.classificacaoPosto = undefined;
    }
    if (militar.classificacaoFuncao) {
      updates.classificacaoFuncao = undefined;
    }
    try {
      await fsUpdateMilitar(militarId, updates);
      void touchTabLastUpdated('classificacoes');
      showToast(`${militar.postoGraduacao} ${militar.nomeGuerra} definido como ${quadro}.`, 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar quadro do oficial no Firebase.');
    }
  };

  const handleSetSemClassificacaoVaga = async (
    militarId: string,
    semVaga: boolean,
    motivo?: string
  ) => {
    if (!user) return;
    const militar = efetivo.find((m) => m.id === militarId);
    if (!militar) return;
    try {
      if (semVaga) {
        await fsUpdateMilitar(militarId, {
          semClassificacaoVaga: true,
          semClassificacaoMotivo: motivo?.trim() || 'Situação excepcional',
          classificacaoFuncao: undefined,
          classificacaoPosto: undefined,
        });
        void touchTabLastUpdated('classificacoes');
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} movido para Situações Excepcionais (sem ocupar vaga).`
        );
      } else {
        await fsUpdateMilitar(militarId, {
          semClassificacaoVaga: false,
          semClassificacaoMotivo: undefined,
        });
        void touchTabLastUpdated('classificacoes');
        const autoKey = getClassificacaoAutomatica(militar.postoGraduacao, militar.quadroOficial);
        showToast(
          `${militar.postoGraduacao} ${militar.nomeGuerra} restaurado para o quadro de vagas (${autoKey}).`
        );
      }
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar situação excepcional no Firebase.');
    }
  };

  const handleUpdateSemClassificacaoMotivo = async (
    militarId: string,
    motivo: string
  ) => {
    if (!user) return;
    try {
      await fsUpdateMilitar(militarId, {
        semClassificacaoMotivo: motivo.trim(),
      });
      void touchTabLastUpdated('classificacoes');
      showToast('Motivo da situação excepcional salvo.', 2500);
    } catch (err) {
      reportMutationError(err, 'Erro ao salvar motivo no Firebase.');
    }
  };

  const handleDeleteMilitar = async (id: string) => {
    if (!user) return;
    try {
      await fsDeleteMilitar(id);
    } catch (err) {
      reportMutationError(err, 'Erro ao remover militar no Firebase.');
    }
  };

  const handleResetDefault = async () => {
    if (!user) return;
    try {
      await fsReplaceEfetivo(
        user.uid,
        efetivo.map((e) => e.id),
        INITIAL_EFETIVO
      );
      await syncEligibleSupervisorsInCloud(user.uid, INITIAL_EFETIVO);
      showToast('Efetivo padrão restaurado no Firebase.');
    } catch (err) {
      reportMutationError(err, 'Erro ao restaurar efetivo padrão.');
    }
  };

  const handleClearAllEfetivo = async (clearFeriasAlso: boolean = true) => {
    if (!user) return;
    try {
      await fsReplaceEfetivo(
        user.uid,
        efetivo.map((e) => e.id),
        []
      );
      if (clearFeriasAlso) {
        await fsReplaceFerias(
          user.uid,
          ferias.map((f) => f.id),
          []
        );
      }
      showToast('Todo o banco de dados foi limpo com sucesso! (0 militares cadastrados)', 5000);
    } catch (err) {
      reportMutationError(err, 'Erro ao limpar banco de dados no Firebase.');
    }
  };

  const handleImportEfetivo = async (
    importedList: EfetivoMilitar[],
    mode: 'replace' | 'merge'
  ) => {
    if (!user) return;
    try {
      let nextList: EfetivoMilitar[] = importedList;
      if (mode === 'replace') {
        await fsReplaceEfetivo(
          user.uid,
          efetivo.map((e) => e.id),
          importedList
        );
      } else {
        const currentMap = new Map<string, EfetivoMilitar>();
        efetivo.forEach((m) => {
          if (m.matricula) currentMap.set(m.matricula.trim(), m);
        });
        const merged = [...efetivo];
        importedList.forEach((item) => {
          const key = item.matricula ? item.matricula.trim() : null;
          if (key && currentMap.has(key)) {
            const existing = currentMap.get(key)!;
            const idx = merged.findIndex((m) => m.id === existing.id);
            if (idx !== -1) {
              merged[idx] = { ...existing, ...item, id: existing.id };
            }
          } else {
            merged.push(item);
          }
        });
        nextList = merged;
        await fsUpsertEfetivoBatch(user.uid, merged);
      }

      await syncEligibleSupervisorsInCloud(user.uid, nextList);
      showToast(
        `Planilha importada com sucesso! ${importedList.length} militares salvos no Firebase.`,
        5000
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao importar planilha para o Firebase.');
    }
  };

  const handleApplyEscalaPdf = async (
    updatedEfetivo: EfetivoMilitar[],
    stats: { matched: number; notMatched: number; notInScale: number }
  ) => {
    if (!user) return;
    try {
      await fsUpsertEfetivoBatch(user.uid, updatedEfetivo);
      showToast(
        `Escala em PDF aplicada e salva no Firebase! ${stats.matched} militares alocados nos postos da escala.`,
        5000
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao salvar escala PDF no Firebase.');
    }
  };

  // Handlers for Férias (Firestore)
  const handleAddFerias = async (record: Omit<PrevisaoFerias, 'id'>) => {
    if (!user) return;
    try {
      await fsAddFerias(user.uid, record);
      if (record.situacao === 'Em Gozo' && record.ano === currentYear) {
        const match = efetivo.find((m) => m.matricula === record.matricula);
        if (match && match.situacao !== 'Férias') {
          await fsUpdateMilitar(match.id, { situacao: 'Férias' });
        }
      }
      showToast(`Férias de ${record.nome} agendadas para ${record.mesPrevisto}/${record.ano} no Firebase.`);
    } catch (err) {
      reportMutationError(err, 'Erro ao salvar férias no Firebase.');
    }
  };

  const handleUpdateFerias = async (id: string, updates: Partial<PrevisaoFerias>) => {
    if (!user) return;
    try {
      await fsUpdateFerias(id, updates);
      const item = ferias.find((f) => f.id === id);
      if (item) {
        const effectiveAno = updates.ano ?? item.ano;
        const match = efetivo.find((m) => m.matricula === item.matricula);
        if (match) {
          if (updates.situacao === 'Em Gozo' && effectiveAno === currentYear && match.situacao !== 'Férias') {
            await fsUpdateMilitar(match.id, { situacao: 'Férias' });
          } else if (updates.situacao === 'Concluída' && match.situacao === 'Férias') {
            await fsUpdateMilitar(match.id, { situacao: 'À Disposição' });
          }
        }
      }
      showToast('Registro de férias atualizado no Firebase.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar férias no Firebase.');
    }
  };

  const handleDeleteFerias = async (id: string) => {
    if (!user) return;
    try {
      await fsDeleteFerias(id);
      showToast('Registro de férias removido do Firebase.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao excluir férias no Firebase.');
    }
  };

  const handleImportFerias = async (
    records: PrevisaoFerias[],
    mode: 'replace' | 'merge'
  ) => {
    if (!user) return;
    try {
      let nextList = records;
      if (mode === 'merge') {
        const map = new Map<string, PrevisaoFerias>();
        ferias.forEach((item) => map.set(`${item.matricula}-${item.ano}-${item.mesPrevisto}`, item));
        records.forEach((item) => map.set(`${item.matricula}-${item.ano}-${item.mesPrevisto}`, item));
        nextList = Array.from(map.values());
      }
      await fsReplaceFerias(
        user.uid,
        ferias.map((f) => f.id),
        nextList
      );

      const inGozoMats = new Set(
        nextList
          .filter((f) => f.situacao === 'Em Gozo' && f.ano === currentYear)
          .map((f) => f.matricula)
      );
      const changedEfetivo = efetivo
        .filter((m) => inGozoMats.has(m.matricula) && m.situacao !== 'Férias')
        .map((m) => ({ ...m, situacao: 'Férias' as const }));

      if (changedEfetivo.length > 0) {
        await fsUpsertEfetivoBatch(user.uid, changedEfetivo);
      }

      showToast(
        `Relação de férias importada no Firebase! ${records.length} militares processados.`,
        5000
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao importar férias para o Firebase.');
    }
  };

  // Handlers for Dispensas Médicas & LTS (Firestore)
  const handleAddDispensa = async (record: Omit<DispensaMedicaLTS, 'id' | 'criadoEm'>) => {
    if (!user) return;
    try {
      await fsAddDispensa(user.uid, record);
      const match = efetivo.find((m) => m.matricula === record.matricula);
      if (match) {
        const situacaoSaude = record.tipo === 'LTS' ? 'LTS' : 'Dispensa Recompensa';
        await fsUpdateMilitar(match.id, {
          situacao: situacaoSaude,
          dataRetorno: record.dataFimPrevista,
          observacao: `${record.tipo}${record.cid ? ` (CID: ${record.cid})` : ''} - Retorno previsto: ${record.dataFimPrevista}`,
        });
      }
      showToast(`Dispensa/LTS cadastrada no Firebase para ${record.nome} (${record.diasAfastamento} dias).`);
    } catch (err) {
      reportMutationError(err, 'Erro ao salvar dispensa/LTS no Firebase.');
    }
  };

  const handleUpdateDispensa = async (id: string, updates: Partial<DispensaMedicaLTS>) => {
    if (!user) return;
    try {
      await fsUpdateDispensa(id, updates);
      const item = dispensas.find((d) => d.id === id);
      if (item && updates.situacao === 'Concluída') {
        const match = efetivo.find((m) => m.matricula === item.matricula);
        if (
          match &&
          (match.situacao === 'LTS' || match.situacao === 'Dispensa Recompensa')
        ) {
          await fsUpdateMilitar(match.id, { situacao: 'À Disposição' });
        }
      }
      showToast('Registro de dispensa médica/LTS atualizado no Firebase.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar dispensa/LTS no Firebase.');
    }
  };

  const handleDeleteDispensa = async (id: string) => {
    if (!user) return;
    try {
      await fsDeleteDispensa(id);
      showToast('Registro de dispensa/LTS excluído do Firebase.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao excluir dispensa/LTS no Firebase.');
    }
  };

  // Handlers for Supervisores (Firestore)
  const handleAddSupervisor = async (
    oficial: Omit<SupervisorOficial, 'id' | 'historicoOperacoes' | 'criadoEm'>
  ) => {
    if (!user) return;
    try {
      await fsAddSupervisor(user.uid, oficial);
      showToast(
        `${oficial.postoGraduacao} ${oficial.nomeGuerra.toUpperCase()} adicionado à escala de Supervisores.`
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao cadastrar oficial supervisor no Firebase.');
    }
  };

  const handleUpdateSupervisor = async (id: string, updates: Partial<SupervisorOficial>) => {
    if (!user) return;
    try {
      await fsUpdateSupervisor(id, updates);
      showToast('Dados do oficial supervisor atualizados no Firebase.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao atualizar supervisor no Firebase.');
    }
  };

  const handleDeleteSupervisor = async (id: string) => {
    if (!user) return;
    try {
      const target = supervisores.find((s) => s.id === id);
      const relatedOps = (target?.historicoOperacoes || []).map((o) => o.id);
      await fsDeleteSupervisor(id, relatedOps);
      showToast('Oficial removido da escala de Supervisores.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao remover supervisor no Firebase.');
    }
  };

  const handleRegistrarOperacao = async (
    supervisorIds: string[],
    nomeOperacao: string,
    data: string,
    observacao?: string
  ) => {
    if (!user) return;
    try {
      await fsRegistrarOperacao(
        user.uid,
        supervisores,
        supervisorIds,
        nomeOperacao,
        data,
        observacao
      );
      showToast(
        `Operação "${nomeOperacao}" registrada para ${supervisorIds.length} oficial(is).`
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao registrar operação no Firebase.');
    }
  };

  const handleRemoverOperacao = async (supervisorId: string, operacaoId: string) => {
    if (!user) return;
    try {
      const sup = supervisores.find((s) => s.id === supervisorId);
      if (!sup) return;
      await fsRemoverOperacao(sup, operacaoId);
      showToast('Registro de operação removido.', 3000);
    } catch (err) {
      reportMutationError(err, 'Erro ao remover operação no Firebase.');
    }
  };

  const handleSyncSupervisores = async () => {
    if (!user) return;
    try {
      const res = await syncEligibleSupervisorsInCloud(user.uid, efetivo);
      showToast(
        `Sincronização concluída: ${res.adicionados} oficial(is) adicionado(s), Comandante e Subcomandante excluídos.`
      );
    } catch (err) {
      reportMutationError(err, 'Erro ao sincronizar supervisores no Firebase.');
    }
  };

  const NAV_TABS: { id: MainTab; label: string }[] = [
    { id: 'visao_geral', label: 'Visão Geral' },
    { id: 'efetivo', label: 'Efetivo' },
    { id: 'ferias_lts', label: 'Férias & LTS' },
    { id: 'extras', label: 'Serviços Extras' },
    { id: 'supervisores', label: 'Supervisores' },
    { id: 'classificacoes', label: 'Classificações' },
  ];

  // Loading state before Firebase Auth resolves
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F5F9] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex items-center gap-3 text-xs font-semibold text-[#0F2447]">
          <div className="w-5 h-5 border-2 border-[#0F2447] border-t-transparent rounded-full animate-spin" />
          <span>Conectando ao sistema do 4º BPM...</span>
        </div>
      </div>
    );
  }

  // Authentication & Email Verification Gate
  if (!user || !isEmailVerified) {
    const isPendingVerification = Boolean(user && !isEmailVerified);

    return (
      <div className="min-h-screen bg-[#F3F5F9] flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-8 space-y-5">
          {/* Cabeçalho com Brasão */}
          <div className="flex flex-col items-center gap-2.5 text-center">
            <img
              src="/brasao_4bpm.png"
              alt="Brasão do 4º BPM"
              className="w-16 h-20 object-contain"
            />
            <div>
              <h1 className="text-xl font-extrabold text-[#0F2447] tracking-tight">
                4º BPM - Gestão de Efetivo
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {isPendingVerification
                  ? 'Confirme seu endereço de e-mail para liberar o acesso ao banco de dados.'
                  : authMode === 'register'
                  ? 'Crie sua conta com e-mail e senha para salvar dados e anexos na nuvem.'
                  : authMode === 'reset'
                  ? 'Informe seu e-mail cadastrado para receber o link de redefinição de senha.'
                  : 'Entre com seu e-mail e senha ou conta Google para acessar o sistema.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2 text-left">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {authSuccessMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2 text-left">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              <span>{authSuccessMessage}</span>
            </div>
          )}

          {isPendingVerification ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                <div className="font-bold flex items-center gap-1.5">
                  <Mail size={15} className="text-amber-700 shrink-0" />
                  <span>Verificação de E-mail Pendente</span>
                </div>
                <p className="leading-relaxed">
                  Para proteger os dados do batalhão, o acesso exige e-mail verificado. Verifique a caixa de entrada (ou spam) de{' '}
                  <strong className="font-mono break-all">{user?.email}</strong> e clique no link de confirmação.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleCheckEmailVerification}
                  className="w-full h-11 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw size={15} className={authLoading ? 'animate-spin' : ''} />
                  <span>{authLoading ? 'Verificando...' : 'Já confirmei meu e-mail — Entrar'}</span>
                </button>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleResendVerification}
                  className="w-full h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-[#0F2447] font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Mail size={14} />
                  <span>Reenviar e-mail de verificação</span>
                </button>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleSignOut}
                  className="w-full h-10 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>Sair e usar outra conta</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Seletor Entrar / Criar Conta */}
              {authMode !== 'reset' && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70 text-xs">
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className={cn(
                      'py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5',
                      authMode === 'login'
                        ? 'bg-white text-[#0F2447] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    <LogIn size={14} />
                    <span>Entrar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchAuthMode('register')}
                    className={cn(
                      'py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5',
                      authMode === 'register'
                        ? 'bg-white text-[#0F2447] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    <UserPlus size={14} />
                    <span>Criar Conta</span>
                  </button>
                </div>
              )}

              {/* Formulário de Login */}
              {authMode === 'login' && (
                <form onSubmit={handleEmailLogin} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      E-mail
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="seu.email@pm.al.gov.br"
                        className="w-full h-11 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Senha
                      </label>
                      <button
                        type="button"
                        onClick={() => switchAuthMode('reset')}
                        className="text-[11px] font-semibold text-[#0F2447] hover:underline cursor-pointer"
                      >
                        Esqueci minha senha
                      </button>
                    </div>
                    <div className="relative">
                      <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Digite sua senha"
                        className="w-full h-11 pl-9 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Mostrar ou ocultar senha"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full h-11 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <LogIn size={15} />
                    <span>{authLoading ? 'Entrando...' : 'Entrar com E-mail e Senha'}</span>
                  </button>
                </form>
              )}

              {/* Formulário de Cadastro */}
              {authMode === 'register' && (
                <form onSubmit={handleEmailRegister} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome / Posto e Nome de Guerra
                    </label>
                    <div className="relative">
                      <UserIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={displayNameInput}
                        onChange={(e) => setDisplayNameInput(e.target.value)}
                        placeholder="Ex: Cap Silva (4º BPM)"
                        className="w-full h-11 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      E-mail
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="seu.email@pm.al.gov.br"
                        className="w-full h-11 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Senha (mín. 6)
                      </label>
                      <div className="relative">
                        <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="••••••"
                          className="w-full h-10 pl-8 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          aria-label="Mostrar ou ocultar senha"
                        >
                          {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirmar Senha
                      </label>
                      <div className="relative">
                        <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPasswordInput}
                          onChange={(e) => setConfirmPasswordInput(e.target.value)}
                          placeholder="••••••"
                          className="w-full h-10 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full h-11 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <UserPlus size={15} />
                    <span>{authLoading ? 'Cadastrando...' : 'Criar Conta e Enviar Confirmação'}</span>
                  </button>
                </form>
              )}

              {/* Formulário de Recuperação de Senha */}
              {authMode === 'reset' && (
                <form onSubmit={handlePasswordReset} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      E-mail cadastrado
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="seu.email@pm.al.gov.br"
                        className="w-full h-11 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[#0F2447]/20"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full h-11 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] disabled:opacity-60 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <KeyRound size={15} />
                    <span>{authLoading ? 'Enviando...' : 'Enviar E-mail de Recuperação'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="w-full h-10 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ArrowLeft size={14} />
                    <span>Voltar para Login</span>
                  </button>
                </form>
              )}

              {/* Divisor + Botão Google */}
              {authMode !== 'reset' && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="shrink-0 mx-3 text-[11px] text-slate-400 uppercase font-semibold">
                      ou
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleGoogleSignIn}
                    className="w-full h-11 px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 text-[#0F2447] font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer"
                  >
                    <LogIn size={15} />
                    <span>{authLoading ? 'Autenticando...' : 'Entrar com Google'}</span>
                  </button>
                </>
              )}
            </>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <Cloud size={13} />
            <span>Firestore e Firebase Storage protegidos por autenticação</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F5F9] text-slate-900 flex flex-col font-sans selection:bg-[#0F2447] selection:text-white">
      {/* Cabeçalho Claro e Navegação Horizontal em Linha Única */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200/80 shadow-2xs">
        <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 pb-2.5 flex flex-col gap-2.5">
          {/* Linha do Brasão + Título + Perfil Google */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setMainTab('visao_geral')}
              className="flex items-center gap-3 cursor-pointer text-left"
            >
              <img
                src="/brasao_4bpm.png"
                alt="Brasão do 4º BPM"
                className="w-9 h-10 sm:w-10 sm:h-11 object-contain shrink-0"
              />
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F2447] whitespace-nowrap">
                4º BPM - Gestão de Efetivo
              </span>
            </button>

            {/* Botão de Conta no canto superior direito */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-[#0F2447] transition-colors cursor-pointer overflow-hidden"
                title={user.displayName || user.email || 'Conta Conectada'}
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Usuário'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <UserIcon size={17} />
                )}
              </button>

              {isAccountMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-slate-200 shadow-xl p-3 space-y-2.5 z-50 text-xs">
                  <div className="pb-2 border-b border-slate-100">
                    <div className="font-bold text-slate-900 truncate">
                      {user.displayName || 'Usuário 4º BPM'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                    <div className="mt-1.5 inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                      <Cloud size={11} />
                      <span>{cloudReady ? 'Firebase sincronizado' : 'Sincronizando...'}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full px-3 py-2 rounded-xl text-left text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogOut size={14} />
                    <span>Sair da conta</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Barra de Abas em Única Linha Horizontal sem quebra */}
          <nav
            aria-label="Navegação principal"
            className="flex items-center flex-nowrap gap-1 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5"
          >
            {NAV_TABS.map((tab) => {
              const isActive = mainTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMainTab(tab.id)}
                  className={cn(
                    'px-2.5 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0',
                    isActive
                      ? 'bg-[#0F2447] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-24 right-4 sm:right-6 z-50 bg-[#0F2447] text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-3 text-xs font-medium max-w-sm"
          >
            <div
              className={cn(
                'w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0',
                toastType === 'error' ? 'bg-red-500' : 'bg-emerald-500'
              )}
            >
              {toastType === 'error' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            </div>
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-6xl mx-auto p-3.5 sm:p-5 lg:p-6">
        <AnimatePresence mode="wait">
          {mainTab === 'visao_geral' && metrics && (
            <motion.div
              key="tab-visao-geral"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <Dashboard
                metrics={metrics}
                efetivo={efetivo}
                ferias={ferias}
                dispensas={dispensas}
                supervisores={supervisores}
                quadroVagas={quadroVagas}
                lastUpdatedAt={visaoGeralUpdatedAt}
                onNavigateToExtras={() => setMainTab('extras')}
                onNavigateToEfetivo={() => setMainTab('efetivo')}
                onNavigateToFerias={() => {
                  setFeriasLtsSubTab('ferias');
                  setMainTab('ferias_lts');
                }}
                onNavigateToDispensas={() => {
                  setFeriasLtsSubTab('dispensas');
                  setMainTab('ferias_lts');
                }}
                onOpenAddModal={() => {
                  setMainTab('efetivo');
                  setIsAddModalOpen(true);
                }}
                onOpenImportModal={() => setIsImportModalOpen(true)}
                onOpenImportPdfModal={() => setIsImportPdfModalOpen(true)}
              />
            </motion.div>
          )}

          {mainTab === 'efetivo' && (
            <motion.div
              key="tab-efetivo"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <GestaoEfetivo
                efetivo={efetivo}
                lastUpdatedAt={resolveTabDate('efetivo')}
                onAddMilitar={handleAddMilitar}
                onUpdateMilitar={handleUpdateMilitar}
                onDeleteMilitar={handleDeleteMilitar}
                onResetDefault={handleResetDefault}
                onClearAllEfetivo={handleClearAllEfetivo}
                isAddModalOpen={isAddModalOpen}
                setIsAddModalOpen={setIsAddModalOpen}
                onOpenImportModal={() => setIsImportModalOpen(true)}
                onOpenImportPdfModal={() => setIsImportPdfModalOpen(true)}
              />
            </motion.div>
          )}

          {mainTab === 'ferias_lts' && (
            <motion.div
              key="tab-ferias-lts"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="space-y-4"
            >
              {/* Seletor integrado entre Férias e Dispensas Médicas & LTS */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-2 flex items-center gap-1.5 w-fit">
                <button
                  type="button"
                  onClick={() => setFeriasLtsSubTab('ferias')}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    feriasLtsSubTab === 'ferias'
                      ? 'bg-[#0F2447] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  )}
                >
                  <Calendar size={14} />
                  <span>Previsão de Férias</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono px-1.5 py-0.5 rounded-md tabular-nums',
                      feriasLtsSubTab === 'ferias'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-700'
                    )}
                  >
                    {feriasMesVigenteCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setFeriasLtsSubTab('dispensas')}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                    feriasLtsSubTab === 'dispensas'
                      ? 'bg-[#0F2447] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  )}
                >
                  <Stethoscope size={14} />
                  <span>Dispensas Médicas &amp; LTS</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono px-1.5 py-0.5 rounded-md tabular-nums',
                      feriasLtsSubTab === 'dispensas'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-700'
                    )}
                  >
                    {dispensasAtivasCount}
                  </span>
                </button>
              </div>

              {feriasLtsSubTab === 'ferias' ? (
                <GestaoFerias
                  ferias={ferias}
                  efetivo={efetivo}
                  lastUpdatedAt={resolveTabDate('ferias')}
                  onAddFerias={handleAddFerias}
                  onUpdateFerias={handleUpdateFerias}
                  onDeleteFerias={handleDeleteFerias}
                  onImportFerias={handleImportFerias}
                />
              ) : (
                <GestaoDispensas
                  dispensas={dispensas}
                  efetivo={efetivo}
                  lastUpdatedAt={resolveTabDate('dispensas')}
                  onAddDispensa={handleAddDispensa}
                  onUpdateDispensa={handleUpdateDispensa}
                  onDeleteDispensa={handleDeleteDispensa}
                />
              )}
            </motion.div>
          )}

          {mainTab === 'extras' && (
            <motion.div
              key="tab-extras"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <GestaoServicosExtras
                firebaseUserId={cloudReady ? user.uid : undefined}
                lastUpdatedAt={resolveTabDate('extras')}
              />
            </motion.div>
          )}

          {mainTab === 'supervisores' && (
            <motion.div
              key="tab-supervisores"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <GestaoSupervisores
                supervisores={supervisores}
                efetivo={efetivo}
                lastUpdatedAt={resolveTabDate('supervisores')}
                onAddOficial={handleAddSupervisor}
                onUpdateOficial={handleUpdateSupervisor}
                onDeleteOficial={handleDeleteSupervisor}
                onRegistrarOperacao={handleRegistrarOperacao}
                onRemoverOperacao={handleRemoverOperacao}
                onSyncFromEfetivo={handleSyncSupervisores}
              />
            </motion.div>
          )}

          {mainTab === 'classificacoes' && (
            <motion.div
              key="tab-classificacoes"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <GestaoClassificacoes
                efetivo={efetivo}
                quadroVagas={quadroVagas}
                lastUpdatedAt={resolveTabDate('classificacoes')}
                onSaveQuadroVagas={handleSaveQuadroVagas}
                onReclassificarMilitar={handleReclassificarMilitar}
                onUpdateQuadroOficial={handleUpdateQuadroOficial}
                onSetSemClassificacaoVaga={handleSetSemClassificacaoVaga}
                onUpdateSemClassificacaoMotivo={handleUpdateSemClassificacaoMotivo}
                onOpenAddMilitar={() => {
                  setMainTab('efetivo');
                  setIsAddModalOpen(true);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Import Excel Modal */}
      <ImportEfetivoModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleImportEfetivo}
        currentEfetivoCount={efetivo.length}
        onClearAll={handleClearAllEfetivo}
      />

      {/* Import Escala PDF Modal */}
      <ImportEscalaPdfModal
        isOpen={isImportPdfModalOpen}
        onClose={() => setIsImportPdfModalOpen(false)}
        efetivo={efetivo}
        onApplyEscala={handleApplyEscalaPdf}
      />

      {/* Footer */}
      <footer className="mt-auto py-4 border-t border-slate-200/80 bg-white text-center text-[11px] text-slate-400">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>4º Batalhão de Polícia Militar — Polícia Militar de Alagoas</span>
          <span>Sistema Integrado de Gestão de Efetivo</span>
        </div>
      </footer>
    </div>
  );
}
