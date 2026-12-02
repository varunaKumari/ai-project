import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import { UNIVERSITY_INFO } from '../utils/formatters'

const pageTitles = {
  '/':                 'Dashboard',
  '/students':         'Students',
  '/subjects':         'Subjects',
  '/classrooms':       'Classrooms',
  '/exam-config':      'Exam Configuration',
  '/generate':         'Generate Timetable',
  '/timetable':        'View Timetable',
  '/conflicts':        'Conflict Detection',
  '/ai-visualization': 'AI Algorithm Visualization',
  '/analytics':        'Analytics',
  '/settings':         'Settings',
}

export default function Layout() {
  const [collapsed,  setCollapsed]  = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const title = pageTitles[pathname] ?? UNIVERSITY_INFO.projectName

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      {/* Main area – pushed right by sidebar width on desktop */}
      <div className={`print-container flex flex-col flex-1 min-w-0 transition-all duration-300 ${collapsed ? 'md:ml-16' : 'md:ml-64'}`}>
        <Header pageTitle={title} onOpenMobile={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 md:p-6 overflow-auto">
          <Outlet />
        </main>
        <footer className="text-center text-xs text-slate-400 py-3 px-4 border-t border-slate-200 print:hidden">
          © {UNIVERSITY_INFO.session} {UNIVERSITY_INFO.name} ({UNIVERSITY_INFO.shortName}) — {UNIVERSITY_INFO.projectName} · Region: {UNIVERSITY_INFO.region} · {UNIVERSITY_INFO.timezoneLabel}
        </footer>
      </div>
    </div>
  )
}
