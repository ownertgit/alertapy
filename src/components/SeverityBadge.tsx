import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  SEVERITY_COLORS,
  SEVERITY_TEXT,
  SEVERITY_TEXT_COLOR,
  type HazardSeverity,
} from '../lib/severity';

export const SeverityIcon: React.FC<{
  severity: HazardSeverity;
  className?: string;
}> = ({ severity, className = 'h-3.5 w-3.5 shrink-0' }) => {
  switch (severity) {
    case 'extremo':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'peligro':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'precaucion':
      return <AlertCircle className={className} aria-hidden="true" />;
    case 'normal':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'sin_datos':
    default:
      return <HelpCircle className={className} aria-hidden="true" />;
  }
};

interface SeverityBadgeProps {
  severity: HazardSeverity;
  variant?: 'pill' | 'inline';
  labelOverride?: string;
}

export const SeverityBadge: React.FC<SeverityBadgeProps> = ({
  severity,
  variant = 'inline',
  labelOverride,
}) => {
  const label = labelOverride ?? SEVERITY_TEXT[severity];
  if (variant === 'pill') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${SEVERITY_COLORS[severity]}`}
      >
        <SeverityIcon severity={severity} className="h-3 w-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${SEVERITY_TEXT_COLOR[severity]}`}
    >
      <SeverityIcon severity={severity} className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};
