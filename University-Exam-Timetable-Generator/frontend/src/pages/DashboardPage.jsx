import { useEffect, useState } from 'react'
import {
  Users, BookOpen, Building2, CalendarDays,
  AlertTriangle, Zap, CheckCircle, XCircle, Activity, TrendingUp, GraduationCap,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts'
import { useNavigate } from 'react-router-dom'
import { getStudents, getSubjects, getClassrooms, getTimetable, getConfiguration } from '../api/client'
import { UNIVERSITY_INFO, formatDateDDMMYYYY, formatDateShortDDMM } from '../utils/formatters'

const DEPT_COLORS_PIE = ['#4f46e5', '#0891b2', '#d97706', '#059669', '#7c3aed', '#db2777']

const StatCard = ({ title, value, icon: Icon, color, sub, loading }) => {
  const styles = {
    indigo:  { icon: 'bg-indigo-600',  text: 'text-indigo-600',  border: 'border-indigo-100'  },
    cyan:    { icon: 'bg-cyan-600',    text: 'text-cyan-600',    border: 'border-cyan-100'    },
    emerald: { icon: 'bg-emerald-600', text: 'text-emerald-600', border: 'border-emerald-100' },
    amber:   { icon: 'bg-amber-600',   text: 'text-amber-600',   border: 'border-amber-100'   },
    violet:  { icon: 'bg-violet-600',  text: 'text-violet-600',  border: 'border-violet-100'  },
    rose:    { icon: 'bg-rose-600',    text: 'text-rose-600',    border: 'border-rose-100'    },
  }
  const s = styles[color] ?? styles.indigo
  return (
    <div className={`bg-white rounded-xl border ${s.border} p-5 shadow-sm hover:shadow-md transition-shadow`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">{title}</p>
          {loading
            ? <div className="h-9 w-16 bg-slate-100 animate-pulse rounded mt-1"/>
            : <p className="text-3xl font-bold text-slate-800 mt-1">{value}</p>
          }
          {sub && <p className={`text-xs mt-1 ${s.text} font-medium`}>{sub}</p>}
        </div>
        <div className={`${s.icon} p-2.5 rounded-lg`}>
          <Icon size={20} className="text-white"/>
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const [students,   setStudents]   = useState([])
  const [subjects,   setSubjects]   = useState([])
  const [classrooms, setClassrooms] = useState([])
  const [timetable,  setTimetable]  = useState([])
  const [activeCfg,  setActiveCfg]  = useState(null)
  const [loading,    setLoading]    = useState(true)

  useEffect(() => {
    setLoading(true)
    Promise.allSettled([
      getStudents(),
      getSubjects(),
      getClassrooms(),
      getTimetable(),
      getConfiguration(),
    ]).then(([s, sub, cls, tt, cfg]) => {
      if (s.status   === 'fulfilled') setStudents(s.value.data)
      if (sub.status === 'fulfilled') setSubjects(sub.value.data)
      if (cls.status === 'fulfilled') setClassrooms(cls.value.data)
      if (tt.status  === 'fulfilled') setTimetable(tt.value.data)
      if (cfg.status === 'fulfilled' && cfg.value.data?.length > 0) setActiveCfg(cfg.value.data[0])
    }).finally(() => setLoading(false))
  }, [])

  // Exams per date (formatted DD-MM)
  const examByDate = (() => {
    const map = {}
    for (const e of timetable) {
      map[e.exam_date] = (map[e.exam_date] ?? 0) + 1
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, exams]) => ({ name: formatDateShortDDMM(iso), exams }))
      .slice(0, 15)
  })()

  // Department distribution
  const deptDist = (() => {
    const map = {}
    for (const e of timetable) {
      const d = e.subject?.department ?? 'Other'
      map[d] = (map[d] ?? 0) + 1
    }
    return Object.entries(map).map(([name, value], i) => ({
      name, value, color: DEPT_COLORS_PIE[i % DEPT_COLORS_PIE.length],
    }))
  })()

  // Classroom utilisation
  const roomUtil = (() => {
    const counts = {}
    for (const e of timetable) {
      const r = e.classroom?.room_number ?? 'Unknown'
      counts[r] = (counts[r] ?? 0) + 1
    }
    const max = Math.max(...Object.values(counts), 1)
    return Object.entries(counts).map(([name, count]) => ({
      name,
      utilization: Math.round((count / max) * 100),
    }))
  })()

  const scheduledExams = timetable.length
  const availableRooms = classrooms.filter(c => c.availability).length

  return (
    <div className="space-y-6">
      {/* University Identity Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-900 to-indigo-700 rounded-xl p-5 text-white shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 bg-white/10 rounded-xl flex items-center justify-center shrink-0">
            <GraduationCap size={26} className="text-indigo-200"/>
          </div>
          <div>
            <h2 className="font-bold text-lg leading-tight">{UNIVERSITY_INFO.name}</h2>
            <p className="text-indigo-200 text-xs md:text-sm mt-0.5">
              {UNIVERSITY_INFO.projectName} · {UNIVERSITY_INFO.sessionLabel}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right text-xs text-indigo-100 space-y-0.5">
          <p className="font-semibold">
            {activeCfg
              ? `${activeCfg.session_name}: ${formatDateDDMMYYYY(activeCfg.start_date)} to ${formatDateDDMMYYYY(activeCfg.end_date)}`
              : UNIVERSITY_INFO.sessionLabel}
          </p>
          <p className="text-indigo-200">
            Region: {UNIVERSITY_INFO.region} · Timezone: {UNIVERSITY_INFO.timezoneLabel}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard loading={loading} title="Total Students"  value={students.length}   icon={Users}         color="indigo"  sub={`${new Set(students.map(s=>s.department)).size} departments`}/>
        <StatCard loading={loading} title="Total Subjects"  value={subjects.length}   icon={BookOpen}      color="cyan"    sub={`${new Set(subjects.map(s=>s.department)).size} departments`}/>
        <StatCard loading={loading} title="Classrooms"      value={classrooms.length} icon={Building2}     color="emerald" sub={`${availableRooms} available`}/>
        <StatCard loading={loading} title="Scheduled Exams" value={scheduledExams}    icon={CalendarDays}  color="violet"  sub={scheduledExams ? `Session ${UNIVERSITY_INFO.session}` : 'Not yet'}/>
        <StatCard loading={loading} title="Rooms Available" value={availableRooms}    icon={Activity}      color="amber"   sub={`of ${classrooms.length} total`}/>
        <StatCard loading={loading} title="Exam Days"       value={new Set(timetable.map(e=>e.exam_date)).size} icon={AlertTriangle} color="rose" sub={scheduledExams ? 'IST Schedule' : '—'}/>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-slate-800">Exam Distribution</h3>
              <p className="text-xs text-slate-500">Exams scheduled per date (DD-MM)</p>
            </div>
            <span className="text-xs bg-indigo-50 text-indigo-600 font-medium px-2.5 py-1 rounded-full">
              {examByDate.length} days
            </span>
          </div>
          {loading ? (
            <div className="h-48 bg-slate-50 animate-pulse rounded-xl"/>
          ) : examByDate.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400">
              No timetable generated yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={examByDate}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Bar dataKey="exams" name="Exams" fill="#4f46e5" radius={[6, 6, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="font-semibold text-slate-800">By Department</h3>
            <p className="text-xs text-slate-500">Exam count per department</p>
          </div>
          {loading ? (
            <div className="h-48 bg-slate-50 animate-pulse rounded-xl"/>
          ) : deptDist.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={deptDist} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={3} dataKey="value">
                  {deptDist.map((entry, i) => <Cell key={i} fill={entry.color}/>)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }}/>
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Classroom utilisation + System status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm lg:col-span-2">
          <h3 className="font-semibold text-slate-800 mb-4">Classroom Utilization</h3>
          {loading ? (
            <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-6 bg-slate-50 animate-pulse rounded"/>)}</div>
          ) : roomUtil.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No timetable data yet.</p>
          ) : (
            <div className="space-y-3">
              {roomUtil.map(room => (
                <div key={room.name}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">{room.name}</span>
                    <span className={`font-semibold ${room.utilization >= 90 ? 'text-rose-500' : 'text-indigo-600'}`}>
                      {room.utilization}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${room.utilization >= 90 ? 'bg-rose-500' : 'bg-indigo-500'}`}
                      style={{ width: `${room.utilization}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-800 mb-4">System Status ({UNIVERSITY_INFO.shortName})</h3>
          <div className="space-y-3">
            {[
              { label: 'Students loaded',     done: students.length > 0 },
              { label: 'Subjects configured', done: subjects.length > 0 },
              { label: 'Rooms available',     done: availableRooms > 0 },
              { label: 'Timetable generated', done: timetable.length > 0 },
            ].map(({ label, done }) => (
              <div key={label} className="flex items-center gap-3">
                {done
                  ? <CheckCircle size={16} className="text-emerald-500 shrink-0"/>
                  : <XCircle    size={16} className="text-slate-300 shrink-0"/>}
                <span className={`text-sm ${done ? 'text-slate-700' : 'text-slate-400'}`}>{label}</span>
              </div>
            ))}
          </div>
          <button onClick={() => navigate('/generate')}
            className="mt-5 w-full flex items-center justify-center gap-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors">
            <Zap size={15}/> Generate Timetable
          </button>
        </div>
      </div>

      {/* Quick actions */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <h3 className="font-semibold text-slate-800 mb-4">Quick Actions</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Generate Timetable', path: '/generate',         color: 'bg-indigo-600 hover:bg-indigo-700 text-white',   icon: Zap },
            { label: 'View Timetable',     path: '/timetable',        color: 'bg-cyan-600 hover:bg-cyan-700 text-white',       icon: CalendarDays },
            { label: 'Detect Conflicts',   path: '/conflicts',        color: 'bg-rose-600 hover:bg-rose-700 text-white',       icon: AlertTriangle },
            { label: 'AI Visualization',   path: '/ai-visualization', color: 'bg-emerald-600 hover:bg-emerald-700 text-white', icon: TrendingUp },
          ].map(({ label, path, color, icon: Icon }) => (
            <button key={label} onClick={() => navigate(path)}
              className={`flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition-all ${color} shadow-sm`}>
              <Icon size={16}/> {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
