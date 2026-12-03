import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { getTimetableConflicts, getTimetableStatistics } from '../api/client'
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
import { UNIVERSITY_INFO, formatDateDDMMYYYY } from '../utils/formatters'

const SEVERITY_TONE = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'info',
}

export default function ConflictDetectionPage() {
  const [audit, setAudit] = useState(null)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const loadAudit = useCallback(async () => {
    setRefreshing(true)
    setErrorMsg('')
    try {
      const [conflictRes, statsRes] = await Promise.all([
        getTimetableConflicts(),
        getTimetableStatistics(),
      ])
      setAudit(conflictRes?.data ?? conflictRes)
      setStats(statsRes?.data ?? statsRes)
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail || err.message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadAudit()
  }, [loadAudit])

  const softAdvisories = useMemo(() => {
    const metrics = stats?.metrics
    if (!metrics) return []
    const items = []
    const longGaps = metrics.long_gap_students_count ?? 0
    if (longGaps > 0) {
      items.push({
        id: 'long-gaps',
        tone: 'warning',
        title: `${longGaps} student${longGaps === 1 ? '' : 's'} experience extended exam gaps`,
        detail: `Maximum gap between examinations is ${metrics.max_student_gap_hours ?? 0} hours (average ${metrics.avg_student_gap_hours ?? 0} hours).`,
      })
    }
    const utilPct = metrics.classroom_utilization_pct ?? 100
    if ((metrics.unused_classroom_capacity ?? 0) > 0 && utilPct < 60) {
      items.push({
        id: 'room-waste',
        tone: 'info',
        title: `Classroom utilization is ${utilPct.toFixed(1)}%`,
        detail: `${metrics.unused_classroom_capacity} seats remain unused across scheduled sessions. Assigning smaller rooms may improve efficiency.`,
      })
    }
    const maxDaily = Math.max(0, ...(metrics.exams_per_day ?? []).map((d) => d.count ?? 0))
    if (maxDaily >= 4) {
      items.push({
        id: 'daily-peak',
        tone: 'info',
        title: `Peak day schedules ${maxDaily} examinations`,
        detail: 'Running the soft-constraint optimizer can help balance load across available exam dates.',
      })
    }
    return items
  }, [stats])

  if (loading) return <PageSkeleton />

  const examsChecked = audit?.exams_checked ?? 0
  const totalConflicts = audit?.total_conflicts ?? 0
  const isHardValid = examsChecked > 0 && totalConflicts === 0 && audit?.is_valid !== false
  const conflicts = audit?.conflicts ?? []
  const metrics = stats?.metrics

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Conflict Detection</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live hard-constraint audit and soft-constraint advisories for {UNIVERSITY_INFO.shortName} (
            {UNIVERSITY_INFO.sessionLabel}).
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadAudit} loading={refreshing}>
          <RefreshCw size={14} aria-hidden="true" /> Re-run Audit
        </Button>
      </div>

      {errorMsg && (
        <Alert tone="error" title="Could not run conflict audit" onDismiss={() => setErrorMsg('')}>
          {errorMsg}
        </Alert>
      )}

      {examsChecked === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No scheduled examinations to audit"
          description="Generate a timetable first to inspect student clashes, room double-bookings, capacity violations, and scheduling gaps."
          action={
            <Link to="/generate">
              <Button>Generate Timetable</Button>
            </Link>
          }
        />
      ) : (
        <>
          {isHardValid ? (
            <Alert tone="success" title="Zero Hard-Constraint Violations">
              All {examsChecked} scheduled examinations satisfy student clash avoidance, room exclusivity,
              classroom capacity, duration, and date-window constraints.
            </Alert>
          ) : (
            <Alert tone="error" title={`${totalConflicts} Hard-Constraint Conflict${totalConflicts === 1 ? '' : 's'} Detected`}>
              This timetable violates one or more mandatory rules ({audit?.critical ?? 0} critical,{' '}
              {audit?.high ?? 0} high). Re-run the CSP solver or adjust Exam Configuration before publishing.
            </Alert>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Total Hard Conflicts"
              value={totalConflicts}
              meta={isHardValid ? 'Schedule valid' : 'Action required'}
              icon={isHardValid ? CheckCircle2 : AlertCircle}
            />
            <StatTile
              label="Critical / High"
              value={`${audit?.critical ?? 0} / ${audit?.high ?? 0}`}
              meta="Student & room overlaps"
              icon={ShieldAlert}
            />
            <StatTile
              label="Exams Audited"
              value={examsChecked}
              meta={UNIVERSITY_INFO.sessionLabel}
            />
            <StatTile
              label="Soft Penalty Score"
              value={metrics?.penalty_score != null ? Number(metrics.penalty_score).toFixed(1) : '—'}
              meta={metrics?.quality ? `Quality: ${metrics.quality}` : 'Optimization metric'}
              icon={Sparkles}
            />
          </div>

          <Card>
            <CardHeader
              title="Hard Constraint Verification Results"
              description="Checked against student enrollments, classroom capacity & availability, and time-interval overlaps."
              action={
                <Badge tone={isHardValid ? 'success' : 'error'}>
                  {isHardValid ? 'All Hard Rules Passed' : `${totalConflicts} Violations`}
                </Badge>
              }
            />
            <CardBody>
              {conflicts.length === 0 ? (
                <div className="py-6 text-center space-y-1.5">
                  <CheckCircle2 size={24} className="text-emerald-700 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-900">
                    No student overlaps, room clashes, or capacity overflows found
                  </p>
                  <p className="text-xs text-slate-500">
                    Every assigned room capacity meets or exceeds enrolled student count and respects IST
                    session windows.
                  </p>
                </div>
              ) : (
                <TableContainer className="border border-slate-200 rounded-lg">
                  <thead>
                    <tr>
                      <Th>Severity</Th>
                      <Th>Conflict Type</Th>
                      <Th>Affected Examinations</Th>
                      <Th>Explanation</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {conflicts.map((c, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/60 align-top">
                        <Td>
                          <Badge tone={SEVERITY_TONE[(c.severity || 'high').toLowerCase()] ?? 'error'}>
                            {c.severity || 'High'}
                          </Badge>
                        </Td>
                        <Td className="font-medium text-slate-900 whitespace-nowrap">{c.type}</Td>
                        <Td className="text-xs text-slate-700 space-y-1">
                          {c.examA && (
                            <p>
                              <strong className="text-slate-900">{c.examA.subject_code}</strong> on{' '}
                              {formatDateDDMMYYYY(c.examA.exam_date)} ({c.examA.start_time}–{c.examA.end_time}{' '}
                              IST, Room {c.examA.room_number})
                            </p>
                          )}
                          {c.examB && (
                            <p>
                              <strong className="text-slate-900">{c.examB.subject_code}</strong> on{' '}
                              {formatDateDDMMYYYY(c.examB.exam_date)} ({c.examB.start_time}–{c.examB.end_time}{' '}
                              IST, Room {c.examB.room_number})
                            </p>
                          )}
                        </Td>
                        <Td className="text-xs text-slate-600 max-w-md">
                          <p className="font-medium text-slate-800">{c.detail}</p>
                          {c.explanation && <p className="mt-0.5 text-slate-500">{c.explanation}</p>}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableContainer>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Soft Constraint Advisories (Quality Indicators)"
              description="These do not invalidate the timetable but can be improved via hill-climbing optimization."
              action={
                <Link to="/analytics">
                  <Button variant="secondary" size="sm">
                    <Sparkles size={14} aria-hidden="true" /> Open Analytics &amp; Optimizer
                  </Button>
                </Link>
              }
            />
            <CardBody className="space-y-3">
              {softAdvisories.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No major soft-constraint advisories detected. Exam spacing and room sizes are well
                  balanced.
                </p>
              ) : (
                softAdvisories.map((adv) => (
                  <Alert key={adv.id} tone={adv.tone} title={adv.title}>
                    {adv.detail}
                  </Alert>
                ))
              )}

              {(metrics?.long_gap_students ?? []).length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                    <AlertTriangle size={13} className="text-amber-700" aria-hidden="true" />
                    Students with Longest Examination Gaps
                  </p>
                  <TableContainer className="border border-slate-200 rounded-lg">
                    <thead>
                      <tr>
                        <Th>Student</Th>
                        <Th>Roll No</Th>
                        <Th>Exams</Th>
                        <Th>Max Gap (Hours)</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.long_gap_students.slice(0, 8).map((st, i) => (
                        <tr key={st.student_id ?? i}>
                          <Td className="font-medium text-slate-900">{st.name}</Td>
                          <Td className="font-mono text-xs">{st.roll_number}</Td>
                          <Td className="tabular-nums">{st.exam_count}</Td>
                          <Td className="tabular-nums font-medium">{st.max_gap_hours}h</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableContainer>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}
