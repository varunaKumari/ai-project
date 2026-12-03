export function Card({ children, className = '' }) {
  return (
    <div className={`bg-white border border-slate-200 rounded-lg ${className}`}>
      {children}
    </div>
  )
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 max-w-full">{action}</div>}
    </div>
  )
}

export function CardBody({ children, className = '' }) {
  return <div className={`p-5 ${className}`}>{children}</div>
}

export function StatTile({ label, value, meta, icon: Icon, loading = false }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {Icon && <Icon size={16} className="text-slate-400 shrink-0" aria-hidden="true" />}
      </div>
      {loading ? (
        <div className="h-7 w-16 bg-slate-100 rounded mt-2 animate-pulse" />
      ) : (
        <p className="text-2xl font-semibold text-slate-900 tracking-tight mt-1.5 tabular-nums">
          {value}
        </p>
      )}
      {meta && <p className="text-xs text-slate-500 mt-1 truncate">{meta}</p>}
    </div>
  )
}
