import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  Clock,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import {
  getSubjects,
  getTimetableStatistics,
  optimizeTimetable,
} from '../api/client'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageSkeleton,
  StatTile,
  TableContainer,
  Td,
  Th,
} from '../components/ui'
import { UNIVERSITY_INFO, formatDateShortDDMM } from '../utils/formatters'

export default function AnalyticsPage() {
  const [stats, setStats] = useState(null)
  const [subjects, setSubjects] = useState([])
  const [optResult, setOptResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [optimizing, setOptimizing] = useState(false)
  const [notice, setNotice] = useState(null)

  const loadAnalytics = useCallback(async () => {
    try {
      const [statsRaw, subjRaw] = await Promise.all([
        getTimetableStatistics(),
        getSubjects(),
      ])
      const statsRes = statsRaw?.data ?? statsRaw
      const subjRes = subjRaw?.data ?? subjRaw ?? []
      setStats(statsRes)
      setSubjects(subjRes)
      if (statsRes?.last_optimization) {
        setOptResult((prev) => prev || { optimization: statsRes.last_optimization })
      }
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to load analytics',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  const handleOptimize = async () => {
    setOptimizing(true)
    setNotice(null)
    try {
      const raw = await optimizeTimetable({ max_passes: 10 })
      const res = raw?.data ?? raw
      setOptResult(res)
      await loadAnalytics()
      const opt = res.optimization ?? {}
      setNotice({
        tone: 'success',
        title: 'Optimization completed',
        message: `Penalty reduced from ${opt.penalty_before ?? 0} to ${opt.penalty_after ?? 0} (${opt.improvement_pct ?? 0}% improvement, zero hard violations).`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Optimization failed',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setOptimizing(false)
    }
  }

  const metrics = stats?.metrics ?? null
  const totals = stats?.totals ?? {}
  const activeOpt = optResult?.optimization ?? stats?.last_optimization ?? null

  const dailyChartData = useMemo(
    () =>
      (metrics?.exams_per_day ?? stats?.exams_per_day ?? []).map((d) => ({
        date: formatDateShortDDMM(d.date ?? d.exam_date),
        exams: d.count ?? 0,
      })),
    [metrics, stats],
  )

  const roomChartData = useMemo(
    () =>
      (metrics?.room_utilization ?? stats?.room_utilization ?? []).map((r) => ({
        room: r.room_number ?? r.room,
        utilizationPct: Number((r.utilization_pct ?? 0).toFixed(1)),
        unusedSeats: r.unused_capacity ?? Math.max(0, (r.capacity ?? 0) - (r.enrolled ?? 0)),
      })),
    [metrics, stats],
  )

  const comparisonData = useMemo(() => {
    if (!activeOpt?.before || !activeOpt?.after) return []
    return [
      {
        metric: 'Total Penalty',
        Before: Number((activeOpt.penalty_before ?? 0).toFixed(1)),
        After: Number((activeOpt.penalty_after ?? 0).toFixed(1)),
      },
      {
        metric: 'Avg Gap (h)',
        Before: Number((activeOpt.before.avg_student_gap_hours ?? 0).toFixed(1)),
        After: Number((activeOpt.after.avg_student_gap_hours ?? 0).toFixed(1)),
      },
      {
        metric: 'Max Gap (h)',
        Before: Number((activeOpt.before.max_student_gap_hours ?? 0).toFixed(1)),
        After: Number((activeOpt.after.max_student_gap_hours ?? 0).toFixed(1)),
      },
      {
        metric: 'Room Util (%)',
        Before: Number((activeOpt.before.classroom_utilization_pct ?? 0).toFixed(1)),
        After: Number((activeOpt.after.classroom_utilization_pct ?? 0).toFixed(1)),
      },
    ]
  }, [activeOpt])

  if (loading) return <PageSkeleton />

  const hasSchedule = (totals.scheduled_exams ?? 0) > 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Analytics &amp; Optimization
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Soft-constraint metrics, classroom efficiency, student gap analysis, and hill-climbing
            optimization for {UNIVERSITY_INFO.shortName}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={loadAnalytics}>
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </Button>
          <Button size="sm" onClick={handleOptimize} loading={optimizing} disabled={!hasSchedule}>
            <Sparkles size={14} aria-hidden="true" /> Optimize Timetable
          </Button>
        </div>
      </div>

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}

      {!hasSchedule ? (
        <EmptyState
          icon={BarChart3}
          title="No schedule analytics available yet"
          description="Generate a valid examination timetable first to measure penalty scores, classroom utilization, and student exam gaps."
          action={
            <Link to="/generate">
              <Button>Go to Generate Timetable</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Penalty Score"
              value={metrics?.penalty_score != null ? Number(metrics.penalty_score).toFixed(1) : '—'}
              meta={`Quality: ${metrics?.quality || 'Evaluated'}`}
              icon={Activity}
            />
            <StatTile
              label="Avg Student Exam Gap"
              value={`${Number(metrics?.avg_student_gap_hours ?? 0).toFixed(1)} h`}
              meta={`Max gap: ${Number(metrics?.max_student_gap_hours ?? 0).toFixed(1)} h`}
              icon={Clock}
            />
            <StatTile
              label="Classroom Utilization"
              value={`${Number(metrics?.classroom_utilization_pct ?? 0).toFixed(1)}%`}
              meta={`${metrics?.unused_classroom_capacity ?? 0} unused seats`}
              icon={Building2}
            />
            <StatTile
              label="Active Exam Days"
              value={metrics?.active_exam_days ?? totals.exam_days ?? 0}
              meta={`${totals.scheduled_exams ?? 0} scheduled exams`}
              icon={CalendarDays}
            />
          </div>

          {activeOpt && (
            <Card>
              <CardHeader
                title="Before-vs-After Optimization Comparison"
                description={`Completed ${activeOpt.passes_completed ?? 0} hill-climbing passes (${activeOpt.moves_accepted ?? 0} moves accepted, ${(activeOpt.time_elapsed_ms ?? 0).toFixed(1)} ms).`}
                action={
                  <Badge tone={(activeOpt.improvement ?? 0) > 0 ? 'success' : 'info'}>
                    {Number(activeOpt.improvement_pct ?? 0).toFixed(1)}% Improvement
                  </Badge>
                }
              />
              <CardBody className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
                    <p className="text-slate-500">Initial Penalty</p>
                    <p className="text-lg font-semibold text-slate-900 tabular-nums mt-1">
                      {Number(activeOpt.penalty_before ?? 0).toFixed(1)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md border border-emerald-200 bg-emerald-50/70">
                    <p className="text-emerald-800">Optimized Penalty</p>
                    <p className="text-lg font-semibold text-emerald-900 tabular-nums mt-1">
                      {Number(activeOpt.penalty_after ?? 0).toFixed(1)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md border border-slate-200 bg-white">
                    <p className="text-slate-500">Avg Gap (Before &rarr; After)</p>
                    <p className="text-sm font-semibold text-slate-900 tabular-nums mt-1">
                      {Number(activeOpt.before?.avg_student_gap_hours ?? 0).toFixed(1)}h &rarr;{' '}
                      {Number(activeOpt.after?.avg_student_gap_hours ?? 0).toFixed(1)}h
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md border border-slate-200 bg-white">
                    <p className="text-slate-500">Room Utilization (Before &rarr; After)</p>
                    <p className="text-sm font-semibold text-slate-900 tabular-nums mt-1">
                      {Number(activeOpt.before?.classroom_utilization_pct ?? 0).toFixed(1)}% &rarr;{' '}
                      {Number(activeOpt.after?.classroom_utilization_pct ?? 0).toFixed(1)}%
                    </p>
                  </div>
                </div>

                {comparisonData.length > 0 && (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                        <RechartsTooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="Before" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="After" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader
                title="Examinations per Day"
                description="Distribution of scheduled examinations across session dates (DD-MM)."
              />
              <CardBody className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <RechartsTooltip />
                    <Bar dataKey="exams" name="Exams" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Classroom Utilization (%)"
                description="Seat occupancy percentage across utilized rooms."
              />
              <CardBody className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={roomChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="room" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                    <RechartsTooltip />
                    <Bar
                      dataKey="utilizationPct"
                      name="Utilization %"
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader
                title="Students with Long Examination Gaps"
                description={`${metrics?.long_gap_students_count ?? 0} students exceed comfortable inter-exam gap thresholds.`}
              />
              {(metrics?.long_gap_students ?? []).length === 0 ? (
                <CardBody>
                  <p className="text-sm text-slate-600">
                    All enrolled students have compact exam spacing across the session.
                  </p>
                </CardBody>
              ) : (
                <TableContainer>
                  <thead>
                    <tr>
                      <Th>Student</Th>
                      <Th>Roll No</Th>
                      <Th>Exams</Th>
                      <Th>Max Gap</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.long_gap_students.slice(0, 10).map((st, idx) => (
                      <tr key={st.student_id ?? idx}>
                        <Td className="font-medium text-slate-900">{st.name}</Td>
                        <Td className="font-mono text-xs">{st.roll_number}</Td>
                        <Td className="tabular-nums">{st.exam_count}</Td>
                        <Td className="tabular-nums font-medium">{st.max_gap_hours}h</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableContainer>
              )}
            </Card>

            <Card>
              <CardHeader
                title="Registered Subjects Inventory"
                description={`${subjects.length} subjects included in ${UNIVERSITY_INFO.sessionLabel} scheduling.`}
              />
              <TableContainer>
                <thead>
                  <tr>
                    <Th>Code</Th>
                    <Th>Subject</Th>
                    <Th>Dept / Sem</Th>
                    <Th>Enrolled</Th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.slice(0, 10).map((s) => (
                    <tr key={s.id}>
                      <Td className="font-mono text-xs font-medium text-slate-900">{s.subject_code}</Td>
                      <Td>{s.subject_name}</Td>
                      <Td className="text-slate-500">
                        {s.department} • Sem {s.semester}
                      </Td>
                      <Td className="tabular-nums">{s.enrolled_students}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableContainer>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
