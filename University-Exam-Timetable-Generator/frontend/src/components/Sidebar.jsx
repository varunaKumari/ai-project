import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, Users, BookOpen, Building2,
  Settings2, PlayCircle, CalendarDays, ShieldAlert,
  Cpu, BarChart3, Settings, GraduationCap,
  PanelLeftClose, PanelLeftOpen, X,
} from 'lucide-react'
import { UNIVERSITY_INFO } from '../utils/formatters'

const navGroups = [
  {
    group: 'Overview',
    items: [
      { label: 'Dashboard', path: '/', icon: LayoutDashboard },
    ],
  },
  {
    group: 'Academic Data',
    items: [
      { label: 'Students',   path: '/students',   icon: Users },
      { label: 'Subjects',   path: '/subjects',   icon: BookOpen },
      { label: 'Classrooms', path: '/classrooms', icon: Building2 },
    ],
  },
  {
    group: 'Scheduling',
    items: [
      { label: 'Exam Configuration', path: '/exam-config', icon: Settings2 },
      { label: 'Generate Timetable', path: '/generate',    icon: PlayCircle },
      { label: 'View Timetable',     path: '/timetable',   icon: CalendarDays },
      { label: 'Conflict Detection', path: '/conflicts',   icon: ShieldAlert },
    ],
  },
  {
    group: 'AI & Insights',
    items: [
      { label: 'Algorithm Visualization', path: '/ai-visualization', icon: Cpu },
      { label: 'Analytics',               path: '/analytics',        icon: BarChart3 },
    ],
  },
  {
    group: 'System',
    items: [
      { label: 'Settings', path: '/settings', icon: Settings },
    ],
  },
]

export default function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  useEffect(() => {
    if (!mobileOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen, setMobileOpen])

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/35 z-30 md:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary sidebar navigation"
        className={`fixed top-0 left-0 h-screen bg-white border-r border-slate-200 flex flex-col z-40 transition-all duration-200 print:hidden ${
          collapsed ? 'md:w-16' : 'md:w-64'
        } w-64 ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="px-3.5 py-3 border-b border-slate-200 flex items-start justify-between gap-2 shrink-0 min-h-14">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-blue-950 text-white flex items-center justify-center shrink-0 mt-0.5">
              <GraduationCap size={17} aria-hidden="true" />
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 leading-snug">
                  {UNIVERSITY_INFO.name}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  Exam Timetable Generator
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close navigation menu"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav aria-label="Main menu" className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {navGroups.map(({ group, items }) => (
            <div key={group} className="space-y-0.5">
              {(!collapsed || mobileOpen) && (
                <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group}
                </p>
              )}
              {items.map(({ label, path, icon: Icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === '/'}
                  title={collapsed && !mobileOpen ? label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-950 font-semibold'
                        : 'text-slate-600 font-medium hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        size={16}
                        className={`shrink-0 ${isActive ? 'text-blue-950' : 'text-slate-400'}`}
                        aria-hidden="true"
                      />
                      {(!collapsed || mobileOpen) && <span className="truncate">{label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* Desktop Collapse Toggle */}
        <div className="hidden md:block p-2.5 border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-full h-9 flex items-center justify-center gap-2 px-2.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose size={16} aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  )
}
