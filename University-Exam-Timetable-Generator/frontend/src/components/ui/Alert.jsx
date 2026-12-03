import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react'

const TONES = {
  success: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-900', iconCls: 'text-emerald-700', icon: CheckCircle2, role: 'status' },
  warning: { cls: 'bg-amber-50 border-amber-200 text-amber-900',       iconCls: 'text-amber-700',   icon: AlertTriangle, role: 'status' },
  error:   { cls: 'bg-red-50 border-red-200 text-red-900',             iconCls: 'text-red-700',     icon: AlertCircle,   role: 'alert' },
  info:    { cls: 'bg-blue-50 border-blue-200 text-slate-900',         iconCls: 'text-blue-900',    icon: Info,          role: 'status' },
}

export default function Alert({ tone = 'info', title, children, onDismiss, action, className = '' }) {
  const t = TONES[tone] ?? TONES.info
  const Icon = t.icon

  return (
    <div
      role={t.role}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={`border rounded-lg px-4 py-3 flex items-start gap-3 text-sm ${t.cls} ${className}`}
    >
      <Icon size={17} className={`${t.iconCls} shrink-0 mt-0.5`} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold text-sm">{title}</p>}
        {children && <div className={title ? 'text-xs mt-0.5 opacity-90' : 'text-sm'}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 rounded hover:bg-black/5 shrink-0"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
