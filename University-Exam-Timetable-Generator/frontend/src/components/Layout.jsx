import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import { UNIVERSITY_INFO } from '../utils/formatters'

const routeMeta = {
  '/':                 { title: 'Dashboard',               group: 'Overview' },
  '/students':         { title: 'Students',                group: 'Academic Data' },
  '/subjects':         { title: 'Subjects',                group: 'Academic Data' },
  '/classrooms':       { title: 'Classrooms',              group: 'Academic Data' },
  '/exam-config':      { title: 'Exam Configuration',      group: 'Scheduling' },
  '/generate':         { title: 'Generate Timetable',      group: 'Scheduling' },
  '/timetable':        { title: 'View Timetable',          group: 'Scheduling' },
  '/conflicts':        { title: 'Conflict Detection',      group: 'Scheduling' },
  '/ai-visualization': { title: 'Algorithm Visualization', group: 'AI & Insights' },
  '/analytics':        { title: 'Analytics',               group: 'AI & Insights' },
  '/settings':         { title: 'Settings',                group: 'System' },
}

export default function Layout() {
  const [collapsed,  setCollapsed]  = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const meta = routeMeta[pathname] ?? { title: 'Exam Timetable Generator', group: '' }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      <div
        className={`print-container flex flex-col flex-1 min-w-0 transition-all duration-200 ${
          collapsed ? 'md:ml-16' : 'md:ml-64'
        }`}
      >
        <Header
          pageTitle={meta.title}
          groupTitle={meta.group}
          onOpenMobile={() => setMobileOpen(true)}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-6 md:px-8 max-w-7xl w-full mx-auto focus:outline-none">
          <Outlet />
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 md:px-8 py-3 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span>
            {UNIVERSITY_INFO.name} · Academic Session {UNIVERSITY_INFO.session}
          </span>
          <span>
            Region: {UNIVERSITY_INFO.region} · {UNIVERSITY_INFO.timezoneLabel}
          </span>
        </footer>
      </div>
    </div>
  )
}
