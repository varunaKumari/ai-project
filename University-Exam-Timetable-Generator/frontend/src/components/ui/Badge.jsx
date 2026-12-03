import { CheckCircle2, AlertTriangle, AlertCircle, Info, MinusCircle } from 'lucide-react'

const STYLES = {
  success: { cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', icon: CheckCircle2 },
  warning: { cls: 'bg-amber-50 text-amber-800 border-amber-200',       icon: AlertTriangle },
  error:   { cls: 'bg-red-50 text-red-800 border-red-200',             icon: AlertCircle },
  info:    { cls: 'bg-blue-50 text-blue-900 border-blue-200',          icon: Info },
  neutral: { cls: 'bg-slate-100 text-slate-700 border-slate-200',      icon: MinusCircle },
}

export default function Badge({ tone = 'neutral', showIcon = true, children, className = '' }) {
  const s = STYLES[tone] ?? STYLES.neutral
  const Icon = s.icon
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap ${s.cls} ${className}`}
    >
      {showIcon && <Icon size={12} className="shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </span>
  )
}
