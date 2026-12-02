import React from 'react';
import { Award, Layers } from 'lucide-react';
import { EfetivoMilitar } from '../types';

interface GestaoClassificacoesProps {
  efetivo: EfetivoMilitar[];
}

export const GestaoClassificacoes: React.FC<GestaoClassificacoesProps> = ({ efetivo }) => {
  return (
    <div className="space-y-6">
      {/* Cabeçalho do Módulo */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2447] text-white flex items-center justify-center shrink-0">
            <Award size={19} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Classificações</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Painel dedicado à organização e classificação do efetivo do 4º BPM ({efetivo.length}{' '}
              {efetivo.length === 1 ? 'militar cadastrado' : 'militares cadastrados'}).
            </p>
          </div>
        </div>
      </div>

      {/* Área inicial aguardando definição dos critérios */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-10 sm:p-14 text-center">
        <div className="max-w-md mx-auto space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-[#0F2447] flex items-center justify-center mx-auto">
            <Layers size={22} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Módulo de Classificações pronto para configuração
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            Esta aba está criada e conectada ao efetivo da unidade. Assim que os critérios e regras
            forem informados, os quadros e filtros de classificação serão montados aqui.
          </p>
        </div>
      </div>
    </div>
  );
};
