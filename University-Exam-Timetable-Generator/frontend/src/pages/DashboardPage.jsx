import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Users, BookOpen, Building2, CalendarDays,
  ArrowRight, PlayCircle, AlertTriangle, CheckCircle2, Clock,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
} from 'recharts'
import {
  getStudents, getSubjects, getClassrooms, getTimetable,
  getConfiguration, getTimetableConflicts, getAlgorithmLogs,
} from '../api/client'
import {
  UNIVERSITY_INFO, formatDateDDMMYYYY, formatDateShortDDMM, formatDateTimeIST,
} from '../utils/formatters'
import {
  Button, Card, CardHeader, CardBody, StatTile, Badge, PageSkeleton, EmptyState,
} from '../components/ui'

export default function DashboardPage() {
  const navigate = useNavigate()
  const [state, setState] = useState({
    loading: true,
    error: null,
    students: [],
    subjects: [],
    classrooms: [],
    timetable: [],
    config: null,
    conflicts: null,
    algoLogs: null,
  })

  useEffect(() => {
    let active = true
    Promise.allSettled([
      getStudents(),
      getSubjects(),
      getClassrooms(),
      getTimetable(),
      getConfiguration(),
      getTimetableConflicts(),
      getAlgorithmLogs(),
    ]).then(([st, su, cl, tt, cfg, conf, logs]) => {
      if (!active) return
      setState({
        loading:    false,
        error:      null,
        students:   st.status   === 'fulfilled' ? st.value.data : [],
        subjects:   su.status   === 'fulfilled' ? su.value.data : [],
        classrooms: cl.status   === 'fulfilled' ? cl.value.data : [],
        timetable:  tt.status   === 'fulfilled' ? tt.value.data : [],
        config:     cfg.status  === 'fulfilled' && cfg.value.data?.length > 0 ? cfg.value.data[0] : null,
        conflicts:  conf.status === 'fulfilled' ? conf.value.data : null,
        algoLogs:   logs.status === 'fulfilled' ? logs.value.data : null,
      })
    })
    return () => { active = false }
  }, [])

  if (state.loading) return <PageSkeleton />

  const { students, subjects, classrooms, timetable, config, conflicts, algoLogs } = state
  const availableRooms = classrooms.filter(c => c.availability)
  const unavailableRooms = classrooms.filter(c => !c.availability)
  const maxRoomCap = availableRooms.length ? Math.max(...availableRooms.map(r => r.capacity)) : 0
  const oversizedSubjects = subjects.filter(s => s.enrolled_students > maxRoomCap)

  // Warnings computed strictly from actual DB state
  const warnings = []
  if (!config) {
    warnings.push({
      title: 'Examination configuration missing',
      detail: 'Define an exam date window and time slots before running the scheduler.',
      path: '/exam-config',
      actionLabel: 'Configure session',
    })
  }
  if (subjects.length === 0) {
    warnings.push({
      title: 'No subjects configured',
      detail: 'Add subjects or load the sample academic dataset from Settings.',
      path: '/subjects',
      actionLabel: 'Manage subjects',
    })
  }
  if (availableRooms.length === 0) {
    warnings.push({
      title: 'No available classrooms',
      detail: 'All classrooms are marked unavailable or none have been added.',
      path: '/classrooms',
      actionLabel: 'Review rooms',
    })
  }
  if (oversizedSubjects.length > 0 && availableRooms.length > 0) {
    warnings.push({
      title: `${oversizedSubjects.length} subject(s) exceed maximum room capacity (${maxRoomCap})`,
      detail: oversizedSubjects.map(s => `${s.subject_code} (${s.enrolled_students})`).join(', '),
      path: '/classrooms',
      actionLabel: 'Check capacity',
    })
  }
  if ((conflicts?.total_conflicts ?? 0) > 0) {
    warnings.push({
      title: `${conflicts.total_conflicts} hard-constraint conflict(s) detected`,
      detail: 'Inspect conflict details and regenerate a conflict-free timetable.',
      path: '/conflicts',
      actionLabel: 'Inspect conflicts',
    })
  }
  if (unavailableRooms.length > 0) {
    warnings.push({
      title: `${unavailableRooms.length} classroom marked unavailable`,
      detail: unavailableRooms.map(r => r.room_number).join(', ') + ' will be excluded during scheduling.',
      path: '/classrooms',
      actionLabel: 'Manage rooms',
    })
  }

  // Daily exam distribution (DD-MM)
  const examByDate = (() => {
    const map = {}
    for (const e of timetable) {
      map[e.exam_date] = (map[e.exam_date] ?? 0) + 1
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, count]) => ({ date: formatDateShortDDMM(iso), exams: count }))
  })()

  // Classroom seat & booking summary
  const roomSummary = availableRooms.map(r => {
    const hosted = timetable.filter(t => t.classroom_id === r.id)
    const peakStudents = hosted.length ? Math.max(...hosted.map(h => h.subject?.enrolled_students ?? 0)) : 0
    const peakPct = r.capacity > 0 ? Math.round((peakStudents / r.capacity) * 100) : 0
    return {
      room: r.room_number,
      building: r.building,
      capacity: r.capacity,
      exams: hosted.length,
      peakPct,
    }
  })

  // Recent real system events
  const activities = []
  if (algoLogs?.timestamp) {
    activities.push({
      label: algoLogs.status === 'success' ? 'Timetable solver completed' : `Solver status: ${algoLogs.status}`,
      detail: algoLogs.message,
      time: formatDateTimeIST(algoLogs.timestamp),
    })
  }
  if (config) {
    activities.push({
      label: `Active session: ${config.session_name}`,
      detail: `${formatDateDDMMYYYY(config.start_date)} to ${formatDateDDMMYYYY(config.end_date)} · ${config.start_time}–${config.end_time} IST`,
      time: formatDateTimeIST(config.updated_at || config.created_at),
    })
  }
  if (timetable.length > 0) {
    activities.push({
      label: `${timetable.length} examinations scheduled`,
      detail: `Across ${new Set(timetable.map(t => t.exam_date)).size} exam dates and ${new Set(timetable.map(t => t.classroom_id)).size} classrooms`,
      time: formatDateTimeIST(timetable[0].updated_at || timetable[0].created_at),
    })
  }

  const isScheduleValid = timetable.length > 0 && (conflicts?.total_conflicts ?? 0) === 0

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Examination Scheduling Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {UNIVERSITY_INFO.name} · {UNIVERSITY_INFO.sessionLabel}
            {config ? ` · Window ${formatDateDDMMYYYY(config.start_date)} to ${formatDateDDMMYYYY(config.end_date)}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => navigate('/timetable')}>
            View Timetable
          </Button>
          <Button onClick={() => navigate('/generate')}>
            <PlayCircle size={15} aria-hidden="true" />
            Generate Timetable
          </Button>
        </div>
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Total Students"
          value={students.length}
          meta={`${new Set(students.map(s => s.department)).size} academic departments`}
          icon={Users}
        />
        <StatTile
          label="Total Subjects"
          value={subjects.length}
          meta={`${subjects.reduce((a, s) => a + s.enrolled_students, 0)} total seat enrollments`}
          icon={BookOpen}
        />
        <StatTile
          label="Classrooms"
          value={`${availableRooms.length} / ${classrooms.length}`}
          meta={`${availableRooms.reduce((a, c) => a + c.capacity, 0)} available seats`}
          icon={Building2}
        />
        <StatTile
          label="Scheduled Exams"
          value={timetable.length}
          meta={
            timetable.length === 0
              ? 'No schedule generated yet'
              : `${new Set(timetable.map(t => t.exam_date)).size} exam dates assigned`
          }
          icon={CalendarDays}
        />
      </div>

      {/* Generation Status + Warnings */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Latest Timetable Status"
            description="Verification against all hard constraints and optimization metrics"
            action={
              timetable.length === 0 ? (
                <Badge tone="neutral">Not Generated</Badge>
              ) : isScheduleValid ? (
                <Badge tone="success">Conflict-Free</Badge>
              ) : (
                <Badge tone="error">Conflicts Detected</Badge>
              )
            }
          />
          <CardBody className="space-y-4">
            {timetable.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No timetable generated for Academic Session 2026"
                description="Review your exam configuration and run the CSP backtracking solver to produce a verified schedule."
                action={
                  <Button onClick={() => navigate('/generate')}>
                    Go to Generate Timetable
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-1">
                  <div>
                    <p className="text-xs text-slate-500">Scheduled Exams</p>
                    <p className="text-lg font-semibold text-slate-900 mt-0.5">{timetable.length} / {subjects.length}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Hard Conflicts</p>
                    <p className="text-lg font-semibold text-slate-900 mt-0.5">{conflicts?.total_conflicts ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Soft Penalty</p>
                    <p className="text-lg font-semibold text-slate-900 mt-0.5">
                      {algoLogs?.penalties?.total_penalty !== undefined
                        ? `${algoLogs.penalties.total_penalty} (${algoLogs.penalties.quality})`
                        : 'See Analytics'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Solver Backtracks</p>
                    <p className="text-lg font-semibold text-slate-900 mt-0.5">
                      {algoLogs?.stats?.backtracks ?? '—'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                  <Button variant="secondary" size="sm" onClick={() => navigate('/timetable')}>
                    Inspect Timetable <ArrowRight size={13} aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/analytics')}>
                    Optimization &amp; Analytics
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/ai-visualization')}>
                    Algorithm Trace
                  </Button>
                </div>
              </>
            )}
          </CardBody>
        </Card>

        {/* Scheduling Warnings */}
        <Card>
          <CardHeader
            title="Scheduling Advisories"
            description="Pre-checks and capacity notices"
          />
          <CardBody className="space-y-3">
            {warnings.length === 0 ? (
              <div className="flex items-start gap-2.5 text-sm text-slate-600">
                <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-slate-900">All readiness checks passed</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configuration, classrooms, and subjects are ready for scheduling.
                  </p>
                </div>
              </div>
            ) : (
              warnings.map((w, idx) => (
                <div key={idx} className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-xs font-semibold text-slate-900">{w.title}</p>
                  </div>
                  <p className="text-xs text-slate-600 pl-5">{w.detail}</p>
                  <div className="pl-5">
                    <button
                      type="button"
                      onClick={() => navigate(w.path)}
                      className="text-xs font-medium text-blue-950 hover:underline"
                    >
                      {w.actionLabel} →
                    </button>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      {/* Charts & Classroom Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Exams Scheduled by Date"
            description="Daily exam count across the active schedule (DD-MM)"
          />
          <CardBody>
            {examByDate.length === 0 ? (
              <p className="text-sm text-slate-500 py-10 text-center">
                No daily distribution to chart until a timetable is generated.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={examByDate}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <RechartsTooltip
                    contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', boxShadow: 'none', fontSize: 12 }}
                  />
                  <Bar dataKey="exams" name="Scheduled Exams" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent Activity"
            description="Database & solver timestamps (IST)"
          />
          <CardBody className="space-y-4">
            {activities.length === 0 ? (
              <p className="text-xs text-slate-500">No recent scheduling activity recorded.</p>
            ) : (
              activities.map((a, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <Clock size={14} className="text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">{a.label}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{a.detail}</p>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5">{a.time}</p>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      {/* Classroom Usage Summary */}
      {roomSummary.length > 0 && (
        <Card>
          <CardHeader
            title="Classroom Allocation Summary"
            description="Available examination halls and peak seat utilization"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/classrooms')}>
                Manage classrooms
              </Button>
            }
          />
          <CardBody>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {roomSummary.map((r) => (
                <div key={r.room} className="border border-slate-200 rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{r.room}</span>
                    <span className="text-xs text-slate-500">{r.capacity} seats</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-950 rounded-full"
                      style={{ width: `${Math.min(100, r.peakPct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{r.exams} exam{r.exams !== 1 ? 's' : ''} hosted</span>
                    <span className="font-medium text-slate-700">{r.peakPct}% peak</span>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
