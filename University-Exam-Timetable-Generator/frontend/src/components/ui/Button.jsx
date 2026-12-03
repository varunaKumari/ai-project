import { Loader2 } from 'lucide-react'

const VARIANTS = {
  primary:   'bg-blue-950 text-white hover:bg-blue-900 border border-blue-950',
  secondary: 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-300',
  subtle:    'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-transparent',
  danger:    'bg-red-700 text-white hover:bg-red-800 border border-red-700',
  ghost:     'bg-transparent text-slate-600 hover:bg-slate-100 border border-transparent',
}

const SIZES = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  lg: 'h-10 px-4 text-sm gap-2',
}

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${VARIANTS[variant] ?? VARIANTS.primary} ${SIZES[size] ?? SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 size={14} className="animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  )
}
