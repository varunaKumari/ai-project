import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Bell, ChevronDown, User, Menu, Clock } from 'lucide-react'
import { formatTimeIST, UNIVERSITY_INFO } from '../utils/formatters'

export default function Header({ pageTitle, onOpenMobile }) {
  const navigate = useNavigate()
  const [showProfile, setShowProfile] = useState(false)
  const [query,       setQuery]       = useState('')
  const [istTime,     setIstTime]     = useState(() => formatTimeIST(new Date()))

  useEffect(() => {
    const id = setInterval(() => setIstTime(formatTimeIST(new Date())), 30000)
    return () => clearInterval(id)
  }, [])

  const handleQuickSearch = (e) => {
    e.preventDefault()
    if (!query.trim()) return
    navigate(`/timetable?q=${encodeURIComponent(query.trim())}`)
  }

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center px-4 md:px-6 gap-3 sticky top-0 z-30 print:hidden">
      {/* Mobile menu toggle */}
      <button
        onClick={onOpenMobile}
        className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
        aria-label="Open navigation menu"
      >
        <Menu size={20} />
      </button>

      {/* Page title + IIIT Raichur context */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-base md:text-lg font-semibold text-slate-800 truncate">{pageTitle}</h1>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
            {UNIVERSITY_INFO.shortName} · {UNIVERSITY_INFO.session}
          </span>
        </div>
        <p className="hidden lg:block text-[11px] text-slate-400 truncate">
          {UNIVERSITY_INFO.name} · {UNIVERSITY_INFO.sessionLabel}
        </p>
      </div>

      {/* IST Clock pill */}
      <div className="hidden xl:flex items-center gap-1.5 text-xs font-mono text-slate-600 bg-slate-100 px-2.5 py-1.5 rounded-lg">
        <Clock size={13} className="text-indigo-600" />
        <span>{istTime} IST</span>
      </div>

      {/* Quick search to timetable */}
      <form onSubmit={handleQuickSearch} className="relative hidden md:block">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search timetable, code, room…"
          className="pl-9 pr-4 py-2 text-sm bg-slate-100 border border-transparent rounded-lg w-56 lg:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
        />
      </form>

      {/* Notification bell */}
      <button
        onClick={() => navigate('/conflicts')}
        title="Check conflict alerts"
        className="relative p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
      >
        <Bell size={18} />
        <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-indigo-500 rounded-full" />
      </button>

      {/* Profile */}
      <div className="relative">
        <button
          onClick={() => setShowProfile(!showProfile)}
          className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg hover:bg-slate-100 transition-all"
        >
          <div className="w-8 h-8 bg-indigo-600 rounded-full flex items-center justify-center">
            <User size={15} className="text-white" />
          </div>
          <div className="hidden md:block text-left">
            <p className="text-sm font-medium text-slate-700 leading-tight">Exam Office</p>
            <p className="text-xs text-slate-500">{UNIVERSITY_INFO.shortName}</p>
          </div>
          <ChevronDown size={14} className="text-slate-400" />
        </button>

        {showProfile && (
          <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-100 py-1 z-50">
            <div className="px-4 py-2 border-b border-slate-100">
              <p className="text-xs font-bold text-slate-800">{UNIVERSITY_INFO.shortName}</p>
              <p className="text-[11px] text-slate-500">{UNIVERSITY_INFO.sessionLabel}</p>
            </div>
            {[
              ['Dashboard', '/'],
              ['Exam Configuration', '/exam-config'],
              ['View Timetable', '/timetable'],
              ['Settings', '/settings'],
            ].map(([label, path]) => (
              <button
                key={label}
                onClick={() => { setShowProfile(false); navigate(path) }}
                className="w-full text-left px-4 py-2 text-sm text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  )
}
