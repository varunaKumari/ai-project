import { ChevronLeft, ChevronRight } from 'lucide-react'

export function TableContainer({ children, className = '' }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-sm text-left border-collapse">{children}</table>
    </div>
  )
}

export function Th({ children, className = '', scope = 'col', ...props }) {
  return (
    <th
      scope={scope}
      className={`px-4 py-2.5 text-xs font-medium text-slate-500 uppercase tracking-wider bg-slate-50 border-b border-slate-200 whitespace-nowrap ${className}`}
      {...props}
    >
      {children}
    </th>
  )
}

export function Td({ children, className = '' }) {
  return (
    <td className={`px-4 py-3 text-sm text-slate-700 border-b border-slate-100 ${className}`}>
      {children}
    </td>
  )
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}) {
  if (totalItems === 0) return null
  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, totalItems)

  return (
    <nav
      aria-label="Table pagination"
      className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600"
    >
      <span>
        Showing <strong className="font-medium text-slate-900">{start}–{end}</strong> of{' '}
        <strong className="font-medium text-slate-900">{totalItems}</strong> records
      </span>
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
            className="h-8 px-2.5 inline-flex items-center gap-1 border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={14} aria-hidden="true" /> Prev
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              aria-current={p === page ? 'page' : undefined}
              className={`h-8 min-w-8 px-2 rounded-md text-xs font-medium border transition-colors ${
                p === page
                  ? 'bg-blue-950 text-white border-blue-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            aria-label="Next page"
            className="h-8 px-2.5 inline-flex items-center gap-1 border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </nav>
  )
}
