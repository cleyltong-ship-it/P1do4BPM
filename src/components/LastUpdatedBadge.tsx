import React from 'react';
import { Clock } from 'lucide-react';

interface LastUpdatedBadgeProps {
  timestamp?: Date | null;
  label?: string;
  className?: string;
}

export function formatLastUpdatedPtBr(timestamp?: Date | null): string {
  if (!timestamp || Number.isNaN(timestamp.getTime())) {
    return 'Sem atualizações registradas';
  }
  const datePart = timestamp.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = timestamp.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} às ${timePart}`;
}

export const LastUpdatedBadge: React.FC<LastUpdatedBadgeProps> = ({
  timestamp,
  label = 'Última atualização',
  className = '',
}) => {
  const formatted = formatLastUpdatedPtBr(timestamp);
  const hasDate = Boolean(timestamp && !Number.isNaN(timestamp.getTime()));

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200/90 text-[11px] text-slate-600 w-fit ${className}`}
      title={hasDate ? `${label}: ${formatted}` : 'Nenhuma atualização registrada até o momento'}
    >
      <Clock size={12} className="text-[#0F2447] shrink-0" />
      <span>
        {label}:{' '}
        <strong className="font-semibold text-slate-800 tabular-nums">
          {formatted}
        </strong>
      </span>
    </div>
  );
};
