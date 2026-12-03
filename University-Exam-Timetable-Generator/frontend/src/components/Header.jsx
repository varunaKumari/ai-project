import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, ChevronRight, Menu } from 'lucide-react'
import { getTimetableConflicts } from '../api/client'
import { formatTimeIST, UNIVERSITY_INFO } from '../utils/formatters'

export default function Header({ pageTitle, groupTitle, onOpenMobile }) {
  const navigate = useNavigate()
  const [istTime, setIstTime] = useState(() => formatTimeIST(new Date()))
  const [conflictCount, setConflictCount] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setIstTime(formatTimeIST(new Date())), 30000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    let active = true
    getTimetableConflicts()
      .then(({ data }) => {
        if (active) setConflictCount(data?.total_conflicts ?? 0)
      })
      .catch(() => {})
    return () => { active = false }
  }, [pageTitle])

  return (
    <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-4 md:px-6 gap-4 sticky top-0 z-30 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
          aria-label="Open navigation menu"
        >
          <Menu size={18} aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1 text-xs text-slate-500">
            <Link to="/" className="hover:text-slate-800">{UNIVERSITY_INFO.shortName}</Link>
            {groupTitle && (
              <>
                <ChevronRight size={12} aria-hidden="true" />
                <span>{groupTitle}</span>
              </>
            )}
            <ChevronRight size={12} aria-hidden="true" />
            <span className="text-slate-700 font-medium">{pageTitle}</span>
          </nav>
          <h1 className="text-base font-semibold text-slate-900 leading-tight truncate sm:hidden">
            {pageTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
          Session {UNIVERSITY_INFO.session}
        </span>

        <span
          className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200"
          title={UNIVERSITY_INFO.timezoneLabel}
        >
          {istTime} IST
        </span>

        <button
          type="button"
          onClick={() => navigate('/conflicts')}
          aria-label={
            conflictCount > 0
              ? `Notifications: ${conflictCount} scheduling conflicts detected`
              : 'Notifications: View conflict detection'
          }
          className="relative p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
        >
          <Bell size={17} aria-hidden="true" />
          {conflictCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-red-700 text-white text-[10px] font-semibold flex items-center justify-center">
              {conflictCount}
            </span>
          )}
        </button>
      </div>
    </header>
  )
}
