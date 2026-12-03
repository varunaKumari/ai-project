import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Cpu,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  clearTimetable,
  generateTimetable,
  getClassrooms,
  getConfiguration,
  getConstraints,
  getSubjects,
  getTimetable,
  optimizeTimetable,
} from '../api/client'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Input,
  PageSkeleton,
  StatTile,
  Tooltip,
} from '../components/ui'
import { UNIVERSITY_INFO, formatDateDDMMYYYY } from '../utils/formatters'

function nowISTTimeString() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())
}

const PROGRESS_STAGES = [
  'Fetching subjects, enrollments, classrooms & constraints from SQLite',
  'Constructing CSP variables and filtering initial domains',
  'Running recursive Backtracking Search with MRV, Degree, LCV & Forward Checking',
  'Validating zero hard-constraint violations & computing soft penalties',
  'Persisting valid examination schedule to database',
]

export default function GenerateTimetablePage() {
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState(null)
  const [subjects, setSubjects] = useState([])
  const [classrooms, setClassrooms] = useState([])
  const [constraints, setConstraints] = useState([])
  const [existingCount, setExistingCount] = useState(0)

  const [options, setOptions] = useState({
    use_mrv: true,
    use_degree: true,
    use_lcv: true,
    use_forward_checking: true,
    max_backtracks: 10000,
    timeout_seconds: 60,
  })
  const [optionErrors, setOptionErrors] = useState({})

  const [running, setRunning] = useState(false)
  const [optimizing, setOptimizing] = useState(false)
  const [stageIndex, setStageIndex] = useState(-1)
  const [logs, setLogs] = useState([])
  const [result, setResult] = useState(null)
  const [notice, setNotice] = useState(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)

  const appendLog = useCallback((message) => {
    setLogs((prev) => [...prev, `[${nowISTTimeString()} IST] ${message}`])
  }, [])

  const loadReadiness = useCallback(async () => {
    try {
      const [cfgsRes, subjsRes, roomsRes, cstsRes, entriesRes] = await Promise.all([
        getConfiguration(),
        getSubjects(),
        getClassrooms(),
        getConstraints(),
        getTimetable(),
      ])
      const cfgs = cfgsRes?.data ?? cfgsRes ?? []
      const subjs = subjsRes?.data ?? subjsRes ?? []
      const rooms = roomsRes?.data ?? roomsRes ?? []
      const csts = cstsRes?.data ?? cstsRes ?? []
      const entries = entriesRes?.data ?? entriesRes ?? []
      const sortedCfgs = [...cfgs].sort((a, b) => b.id - a.id)
      setConfig(sortedCfgs[0] ?? null)
      setSubjects(subjs)
      setClassrooms(rooms)
      setConstraints(csts)
      setExistingCount(entries.length)
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to load scheduling prerequisites',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadReadiness()
  }, [loadReadiness])

  const readiness = useMemo(() => {
    const availableRooms = classrooms.filter((r) => r.availability)
    const maxRoomCap = availableRooms.reduce((m, r) => Math.max(m, r.capacity || 0), 0)
    const maxEnrollment = subjects.reduce((m, s) => Math.max(m, s.enrolled_students || 0), 0)
    const oversizedSubjects = subjects.filter((s) => (s.enrolled_students || 0) > maxRoomCap)

    const items = [
      {
        label: 'Active Exam Session Window',
        ok: Boolean(config),
        detail: config
          ? `${formatDateDDMMYYYY(config.start_date)} – ${formatDateDDMMYYYY(config.end_date)} (${config.start_time}–${config.end_time} IST)`
          : 'No active configuration saved in Exam Config.',
      },
      {
        label: 'Registered Subjects',
        ok: subjects.length > 0,
        detail:
          subjects.length > 0
            ? `${subjects.length} subjects ready to schedule`
            : 'Add at least one subject before running the solver.',
      },
      {
        label: 'Available Classrooms & Capacity Fit',
        ok: availableRooms.length > 0 && oversizedSubjects.length === 0,
        detail:
          availableRooms.length === 0
            ? 'No classrooms are marked available.'
            : oversizedSubjects.length > 0
              ? `Largest available room holds ${maxRoomCap}, but ${oversizedSubjects.map((s) => s.subject_code).join(', ')} require up to ${maxEnrollment} seats.`
              : `${availableRooms.length} rooms available (max capacity ${maxRoomCap} seats).`,
      },
      {
        label: 'Hard Subject Constraints',
        ok: true,
        detail: `${constraints.length} custom date/time rules configured.`,
      },
    ]

    const blockingIssues = items.slice(0, 3).filter((item) => !item.ok)
    return { items, canGenerate: blockingIssues.length === 0 }
  }, [config, subjects, classrooms, constraints])

  const validateOptions = () => {
    const errors = {}
    const bt = Number(options.max_backtracks)
    const to = Number(options.timeout_seconds)
    if (!Number.isFinite(bt) || bt < 1 || bt > 1000000) {
      errors.max_backtracks = 'Must be between 1 and 1,000,000.'
    }
    if (!Number.isFinite(to) || to < 5 || to > 300) {
      errors.timeout_seconds = 'Timeout must be between 5 and 300 seconds.'
    }
    setOptionErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleGenerate = async () => {
    if (!validateOptions()) return
    setRunning(true)
    setNotice(null)
    setResult(null)
    setLogs([])
    setStageIndex(0)

    appendLog(
      `Starting CSP Backtracking Search (${UNIVERSITY_INFO.shortName} • ${UNIVERSITY_INFO.sessionLabel})`,
    )
    appendLog(
      `Heuristics: MRV=${options.use_mrv ? 'ON' : 'OFF'}, Degree=${options.use_degree ? 'ON' : 'OFF'}, LCV=${options.use_lcv ? 'ON' : 'OFF'}, Forward Checking=${options.use_forward_checking ? 'ON' : 'OFF'}`,
    )

    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev < PROGRESS_STAGES.length - 2 ? prev + 1 : prev))
    }, 350)

    try {
      const rawRes = await generateTimetable({
        use_mrv: options.use_mrv,
        use_degree: options.use_degree,
        use_lcv: options.use_lcv,
        use_forward_checking: options.use_forward_checking,
        max_backtracks: Number(options.max_backtracks),
        timeout_seconds: Number(options.timeout_seconds),
      })
      const res = rawRes?.data ?? rawRes
      window.clearInterval(timer)
      setStageIndex(PROGRESS_STAGES.length - 1)
      setResult(res)
      await loadReadiness()

      const stats = res.stats || {}
      appendLog(
        `Solver completed with status="${res.status}" in ${(stats.time_elapsed_ms ?? 0).toFixed(1)} ms`,
      )
      appendLog(
        `Nodes expanded: ${stats.nodes_expanded ?? 0}, Backtracks: ${stats.backtracks ?? 0}, Constraint checks: ${stats.constraint_checks ?? 0}, Domains pruned: ${stats.domains_pruned ?? 0}`,
      )

      if (res.status === 'success') {
        appendLog(
          `Saved ${(res.entries ?? []).length} clash-free exam assignments (soft penalty: ${res.penalties?.total_penalty ?? 'N/A'}).`,
        )
        setNotice({
          tone: 'success',
          title: 'Timetable generated successfully',
          message: `Scheduled ${(res.entries ?? []).length} examinations with zero hard-constraint conflicts.`,
        })
      } else {
        appendLog(`Infeasible / error: ${res.message || (res.errors ?? []).join('; ')}`)
        setNotice({
          tone: 'error',
          title: 'Could not find a conflict-free timetable',
          message: res.message || (res.errors ?? []).join('; ') || 'Check classroom capacities and exam window size.',
        })
      }
    } catch (err) {
      window.clearInterval(timer)
      setStageIndex(-1)
      const msg = err?.response?.data?.detail || err.message
      appendLog(`Error: ${msg}`)
      setNotice({
        tone: 'error',
        title: 'Timetable generation failed',
        message: msg,
      })
    } finally {
      setRunning(false)
    }
  }

  const handleOptimize = async () => {
    setOptimizing(true)
    setNotice(null)
    appendLog('Running hill-climbing soft-constraint optimization (hard constraints preserved)...')
    try {
      const rawRes = await optimizeTimetable({ max_passes: 10 })
      const res = rawRes?.data ?? rawRes
      setResult((prev) => ({ ...(prev || {}), ...res }))
      await loadReadiness()
      const opt = res.optimization || {}
      appendLog(
        `Optimization finished: penalty ${opt.penalty_before ?? '?'} -> ${opt.penalty_after ?? '?'} (${opt.improvement_pct ?? 0}% improvement, ${opt.moves_accepted ?? 0} moves accepted).`,
      )
      setNotice({
        tone: 'success',
        title: 'Timetable optimized',
        message: `Soft-constraint penalty improved from ${opt.penalty_before ?? 0} to ${opt.penalty_after ?? 0} (${opt.improvement_pct ?? 0}% reduction).`,
      })
    } catch (err) {
      const msg = err?.response?.data?.detail || err.message
      appendLog(`Optimization error: ${msg}`)
      setNotice({
        tone: 'error',
        title: 'Optimization failed',
        message: msg,
      })
    } finally {
      setOptimizing(false)
    }
  }

  const handleClear = async () => {
    setClearing(true)
    try {
      await clearTimetable()
      setResult(null)
      setConfirmClear(false)
      await loadReadiness()
      appendLog('Cleared saved timetable entries.')
      setNotice({
        tone: 'info',
        title: 'Timetable cleared',
        message: 'All scheduled examination entries have been removed from SQLite.',
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to clear timetable',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setClearing(false)
    }
  }

  if (loading) return <PageSkeleton />

  const stats = result?.stats || null
  const penalties = result?.penalties || null
  const optimization = result?.optimization || null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Generate Timetable</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Run the custom Python CSP &amp; Backtracking solver for {UNIVERSITY_INFO.shortName} (
            {UNIVERSITY_INFO.sessionLabel}).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={existingCount > 0 ? 'success' : 'neutral'}>
            {existingCount} Scheduled Exams
          </Badge>
          {existingCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmClear(true)}
              disabled={running || optimizing}
            >
              <Trash2 size={14} aria-hidden="true" /> Clear Timetable
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader
            title="CSP Solver Configuration & Heuristics"
            description="Toggle search heuristics and resource limits before invoking Backtracking Search."
          />
          <CardBody className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  key: 'use_mrv',
                  label: 'Minimum Remaining Values (MRV)',
                  desc: 'Selects the unassigned exam with the smallest valid domain first.',
                },
                {
                  key: 'use_degree',
                  label: 'Degree Heuristic Tie-Breaker',
                  desc: 'Breaks MRV ties by prioritizing exams sharing students with the most unassigned exams.',
                },
                {
                  key: 'use_lcv',
                  label: 'Least Constraining Value (LCV)',
                  desc: 'Orders candidate slot-room pairs to leave the maximum flexibility for neighbors.',
                },
                {
                  key: 'use_forward_checking',
                  label: 'Forward Checking',
                  desc: 'Prunes conflicting options from neighboring domains after each assignment.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50/50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={options[item.key]}
                    onChange={(e) => setOptions({ ...options, [item.key]: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-950 focus:ring-blue-900"
                  />
                  <div className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900">{item.label}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{item.desc}</span>
                  </div>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Max Backtracks Limit"
                type="number"
                min={1}
                max={1000000}
                value={options.max_backtracks}
                onChange={(e) => setOptions({ ...options, max_backtracks: e.target.value })}
                error={optionErrors.max_backtracks}
                hint="Upper bound on search backtracks before aborting."
              />
              <Input
                label="Solver Timeout (seconds)"
                type="number"
                min={5}
                max={300}
                value={options.timeout_seconds}
                onChange={(e) => setOptions({ ...options, timeout_seconds: e.target.value })}
                error={optionErrors.timeout_seconds}
                hint="CPU wall-clock timeout (5–300 seconds)."
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  onClick={handleGenerate}
                  loading={running}
                  disabled={!readiness.canGenerate || optimizing}
                >
                  <Play size={15} aria-hidden="true" />
                  {running ? 'Solving CSP...' : 'Generate Timetable'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleOptimize}
                  loading={optimizing}
                  disabled={running || existingCount === 0}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  {optimizing ? 'Optimizing...' : 'Optimize Existing'}
                </Button>
              </div>
              <Link
                to="/ai-visualization"
                className="text-xs font-medium text-blue-950 hover:underline inline-flex items-center gap-1"
              >
                Inspect AI Trace <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Pre-Generation Readiness"
            description="All hard prerequisites checked from database."
          />
          <CardBody className="space-y-3">
            {readiness.items.map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-2.5 p-3 rounded-md border border-slate-200 bg-slate-50/70"
              >
                {item.ok ? (
                  <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
            {!readiness.canGenerate && (
              <Alert tone="warning" title="Action required">
                Resolve the highlighted prerequisites in Exam Config, Subjects, or Classrooms before running.
              </Alert>
            )}
          </CardBody>
        </Card>
      </div>

      {(running || stageIndex >= 0) && (
        <Card>
          <CardHeader
            title="Execution Progress & Engine Output"
            description="Real-time status of the Python Backtracking solver."
          />
          <CardBody className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  {running
                    ? PROGRESS_STAGES[Math.max(0, stageIndex)]
                    : result?.status === 'success'
                      ? 'Completed all stages'
                      : 'Execution halted'}
                </span>
                <span className="tabular-nums font-medium">
                  {Math.round(((Math.max(0, stageIndex) + 1) / PROGRESS_STAGES.length) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    result?.status === 'error' || result?.status === 'failed'
                      ? 'bg-red-700'
                      : 'bg-blue-950'
                  }`}
                  style={{
                    width: `${Math.round(((Math.max(0, stageIndex) + 1) / PROGRESS_STAGES.length) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {logs.length > 0 && (
              <pre
                aria-label="Solver execution log"
                className="bg-slate-950 text-slate-100 text-xs font-mono p-4 rounded-lg overflow-x-auto max-h-52 leading-relaxed"
              >
                {logs.join('\n')}
              </pre>
            )}
          </CardBody>
        </Card>
      )}

      {stats && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile
              label="Scheduled Exams"
              value={result?.entries?.length ?? existingCount}
              meta={stats.solution_found ? 'Valid clash-free assignment' : 'No solution found'}
              icon={CalendarDays}
            />
            <StatTile
              label="Nodes Explored"
              value={stats.nodes_expanded ?? 0}
              meta={`${stats.assignments_made ?? 0} total assignments`}
              icon={Cpu}
            />
            <StatTile
              label="Backtracks"
              value={stats.backtracks ?? 0}
              meta={`${stats.domains_pruned ?? 0} values pruned`}
            />
            <StatTile
              label="Execution Time"
              value={`${(stats.time_elapsed_ms ?? 0).toFixed(1)} ms`}
              meta={`${stats.constraint_checks ?? 0} constraint checks`}
            />
          </div>

          {penalties && (
            <Card>
              <CardHeader
                title={
                  <span className="inline-flex items-center gap-1.5">
                    Soft-Constraint Penalty Summary
                    <Tooltip
                      label="About soft-constraint penalties"
                      text="All hard constraints remain 100% satisfied. Lower soft-constraint penalty scores reflect balanced exam days, comfortable student gaps, and well-sized rooms."
                    />
                  </span>
                }
                action={
                  <div className="flex items-center gap-2">
                    <Link to="/timetable">
                      <Button size="sm">View Timetable</Button>
                    </Link>
                    <Link to="/conflicts">
                      <Button variant="secondary" size="sm">
                        Audit Conflicts
                      </Button>
                    </Link>
                  </div>
                }
              />
              <CardBody>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  {[
                    { label: 'Total Penalty', val: penalties.total_penalty ?? optimization?.penalty_after ?? 0 },
                    { label: 'Same-Day / Gap', val: penalties.gap_penalty ?? penalties.student_gap_penalty ?? 0 },
                    { label: 'Consecutive Days', val: penalties.consecutive_day_penalty ?? 0 },
                    { label: 'Daily Overload', val: penalties.daily_load_penalty ?? 0 },
                    { label: 'Room Waste', val: penalties.room_waste_penalty ?? penalties.capacity_waste_penalty ?? 0 },
                    { label: 'Early / Late Slots', val: penalties.early_late_penalty ?? 0 },
                  ].map((p) => (
                    <div key={p.label} className="p-3 rounded-md border border-slate-200 bg-slate-50">
                      <p className="text-slate-500">{p.label}</p>
                      <p className="text-base font-semibold text-slate-900 tabular-nums mt-1">
                        {typeof p.val === 'number' ? p.val.toFixed(1) : p.val}
                      </p>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear Current Timetable"
        message="This will remove all generated timetable entries from the database. Student, subject, and classroom records will remain intact."
        confirmLabel="Clear Timetable"
        loading={clearing}
        onConfirm={handleClear}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  )
}
