import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  declare props: ErrorBoundaryProps;
  state: ErrorBoundaryState;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Erro inesperado na aplicação.';
    let readable = raw;
    let isQuotaError = raw.toLowerCase().includes('quota exceeded');
    let isPermissionError = raw.toLowerCase().includes('permission') || raw.toLowerCase().includes('insufficient');

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error;
        isQuotaError = readable.toLowerCase().includes('quota exceeded');
        isPermissionError =
          readable.toLowerCase().includes('permission') ||
          readable.toLowerCase().includes('insufficient');
      }
    } catch {
      // Not JSON formatted
    }

    return {
      hasError: true,
      errorMessage: readable,
      isQuotaError,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary capturou erro:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F3F5F9] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {this.state.isQuotaError
                  ? 'Limite diário do Firestore atingido'
                  : this.state.isPermissionError
                  ? 'Permissão negada no banco de dados'
                  : 'Ocorreu uma falha no sistema'}
              </h2>
              <p className="text-xs text-slate-500">4º BPM - Gestão de Efetivo</p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3 break-words">
            {this.state.isQuotaError
              ? 'A cota gratuita diária do Firestore foi atingida e será redefinida automaticamente amanhã.'
              : this.state.errorMessage}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F2447] hover:bg-[#173363] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>Recarregar Sistema</span>
          </button>
        </div>
      </div>
    );
  }
}
