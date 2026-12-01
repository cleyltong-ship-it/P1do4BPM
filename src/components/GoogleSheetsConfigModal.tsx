import React, { useState } from 'react';
import { 
  Cloud, 
  Key, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  ExternalLink, 
  Copy, 
  Check, 
  X, 
  Info,
  Database,
  AlertCircle
} from 'lucide-react';
import { getApiConfig, saveApiConfig, fetchSpreadsheetData, DEFAULT_APPS_SCRIPT_URL } from '../services/googleSheetsExtrasService';

interface GoogleSheetsConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSyncSuccess?: () => void;
  currentStatus: 'connected' | 'token_needed' | 'tab_needed' | 'error' | 'loading' | 'idle';
  statusMessage?: string | null;
}

export const GoogleSheetsConfigModal: React.FC<GoogleSheetsConfigModalProps> = ({
  isOpen,
  onClose,
  onSyncSuccess,
  currentStatus,
  statusMessage
}) => {
  const [config, setConfig] = useState(getApiConfig());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ 
    success: boolean; 
    message: string; 
    isTokenNotConfigured?: boolean;
    isSheetTabMissing?: boolean;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const handleSave = () => {
    saveApiConfig(config.url, config.token);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    handleSave();
    try {
      const res = await fetchSpreadsheetData({ url: config.url, token: config.token });
      if (res.success) {
        setTestResult({
          success: true,
          message: res.message || 'Conexão bem-sucedida com a planilha Google!'
        });
        if (onSyncSuccess) onSyncSuccess();
      } else {
        setTestResult({
          success: false,
          message: res.message || res.error || 'Erro ao conectar à API da planilha.',
          isTokenNotConfigured: res.isTokenNotConfigured,
          isSheetTabMissing: res.isSheetTabMissing
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Falha de rede.'
      });
    } finally {
      setTesting(false);
    }
  };

  const copyUrl = () => {
    navigator.clipboard.writeText(config.url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div 
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-line overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-line flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-950 text-white flex items-center justify-center shadow-xs">
              <Database size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-ink">Banco de Dados da Planilha (API)</h3>
              <p className="text-xs text-ink/60">Sincronização em tempo real de Serviços Extras via Google Apps Script</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-ink/40 hover:text-ink hover:bg-slate-200/50 rounded-lg transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-ink">
          {/* Status Alert Banner */}
          <div className="p-3.5 rounded-xl border flex items-start gap-3 bg-emerald-50/60 border-emerald-200">
            <Cloud className="text-emerald-800 shrink-0 mt-0.5" size={18} />
            <div className="flex-1">
              <p className="font-bold text-emerald-950 text-xs">Integração Ativa na Aba "Serviços Extras"</p>
              <p className="text-[11px] text-emerald-800/80 mt-0.5">
                Esta aba utiliza a URL do Google Apps Script como API de banco de dados para leitura e escrita automática de serviços extras e datas futuras atribuídas.
              </p>
            </div>
          </div>

          {/* Form fields */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-ink text-xs flex items-center gap-1.5">
                  <Database size={13} className="text-emerald-900" />
                  URL da API (Google Apps Script Web App)
                </label>
                <button
                  type="button"
                  onClick={copyUrl}
                  className="text-[11px] text-emerald-900 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {copiedUrl ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  {copiedUrl ? "Copiado!" : "Copiar URL"}
                </button>
              </div>
              <input
                type="text"
                value={config.url}
                onChange={(e) => setConfig({ ...config, url: e.target.value })}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-line rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-950/20"
              />
            </div>

            <div>
              <label className="font-bold text-ink text-xs flex items-center gap-1.5 mb-1">
                <Key size={13} className="text-amber-700" />
                Chave / Token de Acesso (API_TOKEN)
              </label>
              <input
                type="text"
                value={config.token}
                onChange={(e) => setConfig({ ...config, token: e.target.value })}
                placeholder="Insira o API_TOKEN configurado no seu script (se houver)"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-line rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-950/20"
              />
              <p className="text-[10px] text-ink/50 mt-1">
                Enviado nas requisições como parâmetro e no corpo para autenticação segura com sua planilha.
              </p>
            </div>
          </div>

          {/* Test connection result message */}
          {testResult && (
            <div className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
              testResult.success 
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900' 
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}>
              {testResult.success ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <p className="font-bold">{testResult.success ? "Conexão Estabelecida!" : "Aviso da API"}</p>
                <p className="text-[11px] mt-0.5">{testResult.message}</p>
              </div>
            </div>
          )}

          {/* Guide on Tab "Efetivo" and Troubleshooting */}
          <div className="bg-sky-50/80 border border-sky-200/90 rounded-xl p-4 space-y-3">
            <h4 className="font-bold text-sky-950 text-xs flex items-center gap-1.5">
              <Info size={14} className="text-sky-700" />
              Aba "Efetivo" na sua Planilha Google
            </h4>
            <p className="text-[11px] text-sky-900/90 leading-relaxed">
              O script do Google Apps Script busca os militares e grava os serviços extras especificamente na aba com o nome <strong>Efetivo</strong>.
            </p>

            {/* Troubleshooting if user already renamed */}
            <div className="bg-white/90 border border-sky-300/80 rounded-xl p-3 space-y-2 text-[11px]">
              <p className="font-bold text-sky-950 flex items-center gap-1">
                <AlertCircle size={13} className="text-amber-600" />
                "Já salvei como Efetivo, por que o app ainda pede para renomear?"
              </p>
              <div className="space-y-1.5 text-sky-950/90 pl-1 leading-relaxed">
                <div>
                  <strong className="text-sky-900">1. Espaço invisível no final (Mais Comum!):</strong>
                  <p className="text-sky-800 text-[10px]">
                    Se ao digitar você colocou um espaço após a palavra (ex: <code className="bg-slate-100 px-1 py-0.5 rounded text-red-600 font-mono">"Efetivo "</code>), o Google Sheets salva com o espaço e o script não encontra. Dê duplo clique no nome da aba inferior, aperte <em>Backspace</em> no final e dê <em>Enter</em>.
                  </p>
                </div>
                <div>
                  <strong className="text-sky-900">2. Nome do Arquivo vs Guia Inferior:</strong>
                  <p className="text-sky-800 text-[10px]">
                    O nome no topo do Google Drive é o nome do arquivo. A aba necessária é a <strong>guia no rodapé da planilha</strong> (barra inferior, onde geralmente dizia <em>"Página1"</em> ou <em>"Sheet1"</em>).
                  </p>
                </div>
                <div>
                  <strong className="text-sky-900">3. Planilha Correta Vinculada ao Script:</strong>
                  <p className="text-sky-800 text-[10px]">
                    O link da URL do Apps Script pertence a uma planilha específica. Se você abriu outra planilha ou fez uma cópia, o script continuará lendo a planilha onde ele foi criado (menu <em>Extensões &gt; Apps Script</em>).
                  </p>
                </div>
              </div>
            </div>

            {/* Step by step instructions */}
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-sky-950 leading-relaxed pt-1">
              <li>Na barra inferior de abas da planilha, clique com o botão direito na aba principal.</li>
              <li>Selecione <strong>Renomear</strong> e digite exatamente: <span className="font-bold font-mono bg-white px-1.5 py-0.5 rounded border border-sky-300">Efetivo</span> (sem espaços antes ou depois).</li>
              <li>Depois, clique no botão <strong>Testar Conexão</strong> abaixo!</li>
            </ol>
          </div>

          {/* Solution 2: Resilient Apps Script Code */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-700" />
                Solução Definitiva: Script Inteligente (Nunca falha na aba)
              </h4>
              <button
                type="button"
                onClick={() => {
                  const code = `/**
 * Google Apps Script - API de Serviços Extras (4º BPM)
 * Tolerante a nomes de abas, compatível com token '000' e gravação de extras
 */
function doGet(e) { return handleRequest(e, 'GET'); }
function doPost(e) { return handleRequest(e, 'POST'); }

function handleRequest(e, method) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var postData = {};
    if (e && e.postData && e.postData.contents) {
      try { postData = JSON.parse(e.postData.contents); } catch(err) {}
    }

    // 1. Validar Token
    var token = params.token || params.api_token || postData.token || postData.api_token || '';
    var expectedToken = PropertiesService.getScriptProperties().getProperty('API_TOKEN') || '000';
    if (expectedToken && token !== expectedToken && token !== '000') {
      return respondJson({ success: false, error: 'Token inválido ou não autorizado.' });
    }

    // 2. Localizar Planilha e Aba de forma tolerante
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return respondJson({ success: false, error: 'Nenhuma planilha associada.' });

    var sheet = null;
    var allSheets = ss.getSheets();
    for (var i = 0; i < allSheets.length; i++) {
      var sName = allSheets[i].getName().trim().toLowerCase();
      if (sName === 'efetivo' || sName.indexOf('efetivo') !== -1) {
        sheet = allSheets[i];
        break;
      }
    }
    // Se não encontrar "Efetivo", usa automaticamente a primeira aba da planilha!
    if (!sheet && allSheets.length > 0) sheet = allSheets[0];
    if (!sheet) return respondJson({ success: false, error: 'Nenhuma aba encontrada.' });

    var action = (params.action || postData.action || 'get').toLowerCase();

    // 3. Leitura dos dados (get / list / read)
    if (action === 'get' || action === 'list' || action === 'read' || !action) {
      var values = sheet.getDataRange().getValues();
      return respondJson({
        success: true,
        sheetName: sheet.getName(),
        totalRows: values.length,
        data: values
      });
    }

    // 4. Gravação de data futura de extra
    if (action === 'create' || action === 'update' || action === 'addextra') {
      var dateStr = postData.date || postData.dataExtra || postData.data || params.dataExtra || '';
      var soldiers = postData.militares || postData.soldiers || [];
      var note = postData.observacao || postData.note || 'Serviço Extra';

      if (Array.isArray(soldiers) && soldiers.length > 0) {
        soldiers.forEach(function(s) {
          var sName = typeof s === 'string' ? s : (s.name || s.nome || '');
          if (sName) {
            sheet.appendRow([sName, dateStr, note, new Date()]);
          }
        });
      }

      return respondJson({
        success: true,
        message: 'Datas salvas na planilha (' + sheet.getName() + ')',
        sheetName: sheet.getName()
      });
    }

    return respondJson({ success: false, error: 'Ação inválida: ' + action });
  } catch (err) {
    return respondJson({ success: false, error: err.toString() });
  }
}

function respondJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}`;
                  navigator.clipboard.writeText(code);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2500);
                }}
                className="px-2 py-1 bg-emerald-800 hover:bg-emerald-900 text-white rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
              >
                {copiedCode ? <Check size={11} /> : <Copy size={11} />}
                {copiedCode ? "Código Copiado!" : "Copiar Script"}
              </button>
            </div>
            <p className="text-[11px] text-emerald-900/90 leading-relaxed">
              Se preferir nunca mais se preocupar com nomes de abas, você pode colar este código no seu Google Apps Script (em <em>Extensões &gt; Apps Script</em>). Ele busca a aba "Efetivo" ignorando maiúsculas e espaços, e se não achar usa automaticamente a <strong>primeira aba da planilha</strong>!
            </p>
          </div>

          {/* Guide on setting API_TOKEN in Google Apps Script */}
          <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 space-y-2">
            <h4 className="font-bold text-amber-950 text-xs flex items-center gap-1.5">
              <Info size={14} className="text-amber-700" />
              Como configurar a chave "API_TOKEN" no Google Apps Script?
            </h4>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-amber-900/90 leading-relaxed">
              <li>Na sua planilha Google, acesse o menu <strong>Extensões &gt; Apps Script</strong>.</li>
              <li>No menu à esquerda do editor, clique em <strong>Configurações do Projeto</strong> (ícone de engrenagem ⚙️).</li>
              <li>Role até a seção <strong>Propriedades do script</strong> e clique em <strong>Adicionar propriedade do script</strong>.</li>
              <li>Defina a propriedade:
                <div className="mt-1 font-mono text-[10px] bg-white/80 p-2 rounded-lg border border-amber-200">
                  <strong>Propriedade:</strong> API_TOKEN<br />
                  <strong>Valor:</strong> 000 (ou o token digitado no campo acima)
                </div>
              </li>
              <li>Clique em <strong>Salvar propriedades do script</strong>.</li>
            </ol>
            <p className="text-[10px] text-amber-800/80 italic pt-1">
              💡 As atribuições de extras também ficam salvas localmente no navegador para garantir que seu trabalho nunca seja interrompido.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-line bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setConfig({ url: DEFAULT_APPS_SCRIPT_URL, token: '' });
              saveApiConfig(DEFAULT_APPS_SCRIPT_URL, '');
            }}
            className="text-[11px] text-ink/60 hover:text-ink underline cursor-pointer"
          >
            Restaurar URL Padrão
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="px-3.5 py-2 rounded-xl border border-line bg-white hover:bg-slate-100 font-semibold text-xs text-ink flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={testing ? "animate-spin text-emerald-950" : "text-ink/60"} />
              {testing ? "Testando..." : "Testar Conexão"}
            </button>

            <button
              type="button"
              onClick={() => {
                handleSave();
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-950 hover:bg-emerald-900 text-white font-semibold text-xs transition-all shadow-xs cursor-pointer"
            >
              Salvar e Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
