import { useId } from 'react'

export function Input({
  label,
  hint,
  error,
  id,
  className = '',
  ...props
}) {
  const autoId = useId()
  const inputId = id ?? autoId
  const descId = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined

  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
          {label}
          {props.required && <span className="text-red-700 ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={descId}
        className={`w-full h-9 px-3 text-sm bg-white border rounded-md text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 ${
          error ? 'border-red-600' : 'border-slate-300'
        } ${className}`}
        {...props}
      />
      {error && (
        <p id={`${inputId}-err`} className="text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${inputId}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Select({
  label,
  hint,
  error,
  id,
  children,
  className = '',
  ...props
}) {
  const autoId = useId()
  const selectId = id ?? autoId
  const descId = error ? `${selectId}-err` : hint ? `${selectId}-hint` : undefined

  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-slate-700">
          {label}
          {props.required && <span className="text-red-700 ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={descId}
        className={`w-full h-9 px-3 text-sm bg-white border rounded-md text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900 ${
          error ? 'border-red-600' : 'border-slate-300'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && (
        <p id={`${selectId}-err`} className="text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${selectId}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
    </div>
  )
}
