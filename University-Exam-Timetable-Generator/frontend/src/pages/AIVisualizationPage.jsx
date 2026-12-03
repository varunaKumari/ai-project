import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  Terminal,
} from 'lucide-react'
import { generateTimetable, getAlgorithmLogs } from '../api/client'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageSkeleton,
  Select,
  StatTile,
  TableContainer,
  Td,
  Th,
  Tooltip,
} from '../components/ui'
import { UNIVERSITY_INFO, formatDateTimeIST } from '../utils/formatters'

const ACTION_TONE = {
  'MRV Select': 'info',
  'Select Next': 'info',
  'Forward Check': 'success',
  Assign: 'success',
  'Conflict Detected': 'warning',
  'Domain Wipeout': 'error',
  Backtrack: 'error',
  Complete: 'success',
}

const VIVA_CONCEPTS = [
  {
    term: 'Constraint Satisfaction Problem (CSP)',
    summary:
      'Models each examination as a variable, (Date, Time Slot, Classroom) tuples as its domain, and clash/capacity/window rules as hard constraints.',
  },
  {
    term: 'Recursive Backtracking Search',
    summary:
      'Depth-first search that assigns one examination at a time and undoes choices whenever a dead end or domain wipeout occurs.',
  },
  {
    term: 'Minimum Remaining Values (MRV)',
    summary:
      'Fail-first variable ordering heuristic that picks the unassigned examination with the fewest remaining valid options.',
  },
  {
    term: 'Degree Heuristic',
    summary:
      'Tie-breaker for MRV that chooses the examination sharing enrolled students with the largest number of unassigned examinations.',
  },
  {
    term: 'Least Constraining Value (LCV)',
    summary:
      'Orders candidate (Date, Slot, Room) values so options eliminating the fewest choices for neighboring examinations are tried first.',
  },
  {
    term: 'Forward Checking',
    summary:
      'Immediately prunes conflicting options from unassigned neighboring domains after each assignment, detecting dead ends early.',
  },
]

export default function AIVisualizationPage() {
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const [heuristics, setHeuristics] = useState({
    use_mrv: true,
    use_degree: true,
    use_lcv: true,
    use_forward_checking: true,
  })

  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speedMs, setSpeedMs] = useState(900)
  const [expandedVar, setExpandedVar] = useState(null)

  const loadLogs = useCallback(async () => {
    try {
      const raw = await getAlgorithmLogs()
      const data = raw?.data ?? raw
      setPayload(data)
      if ((data?.trace ?? []).length > 0) {
        setStepIndex(0)
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail || err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  const trace = useMemo(() => payload?.trace ?? [], [payload])
  const variables = useMemo(() => payload?.csp_model?.variables ?? [], [payload])
  const stats = payload?.stats ?? {}
  const logs = payload?.logs ?? []

  useEffect(() => {
    if (!playing || trace.length === 0) return undefined
    const id = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= trace.length - 1) {
          setPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, speedMs)
    return () => window.clearInterval(id)
  }, [playing, speedMs, trace.length])

  const handleRunSolver = async () => {
    setRunning(true)
    setPlaying(false)
    setErrorMsg('')
    try {
      await generateTimetable({
        ...heuristics,
        timeout_seconds: 60,
      })
      const updatedRaw = await getAlgorithmLogs()
      const updated = updatedRaw?.data ?? updatedRaw
      setPayload(updated)
      setStepIndex(0)
      if ((updated?.trace ?? []).length > 0) {
        setPlaying(true)
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail || err.message)
    } finally {
      setRunning(false)
    }
  }

  if (loading) return <PageSkeleton />

  const currentEvent = trace[stepIndex] ?? null
  const solutionStatus =
    payload?.status === 'success'
      ? 'Solution Found'
      : payload?.status === 'none' || !payload?.status
        ? 'Not Run'
        : 'Infeasible / Stopped'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            AI Algorithm Visualization
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live step-by-step execution inspector for CSP Backtracking, MRV, Degree, LCV, and Forward
            Checking ({UNIVERSITY_INFO.shortName}).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            tone={
              payload?.status === 'success'
                ? 'success'
                : payload?.status === 'none' || !payload?.status
                  ? 'neutral'
                  : 'error'
            }
          >
            {solutionStatus}
          </Badge>
          {payload?.timestamp && (
            <span className="text-xs text-slate-500 tabular-nums">
              {formatDateTimeIST(payload.timestamp)}
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <Alert tone="error" title="Solver error" onDismiss={() => setErrorMsg('')}>
          {errorMsg}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Algorithm Execution & Playback Controls"
          description="Run the real Python solver with chosen heuristics or step through the captured search trace."
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-700">
              {[
                { key: 'use_mrv', label: 'MRV' },
                { key: 'use_degree', label: 'Degree' },
                { key: 'use_lcv', label: 'LCV' },
                { key: 'use_forward_checking', label: 'Forward Checking' },
              ].map((h) => (
                <label key={h.key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={heuristics[h.key]}
                    onChange={(e) => setHeuristics({ ...heuristics, [h.key]: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-950 focus:ring-blue-900"
                  />
                  <span className="font-medium text-xs">{h.label}</span>
                </label>
              ))}
            </div>

            <Button onClick={handleRunSolver} loading={running}>
              <Cpu size={14} aria-hidden="true" /> Start Algorithm
            </Button>
          </div>

          {trace.length > 0 && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? (
                    <>
                      <Pause size={14} aria-hidden="true" /> Pause
                    </>
                  ) : (
                    <>
                      <Play size={14} aria-hidden="true" /> Play
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPlaying(false)
                    setStepIndex((i) => Math.max(0, i - 1))
                  }}
                  disabled={stepIndex <= 0}
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPlaying(false)
                    setStepIndex((i) => Math.min(trace.length - 1, i + 1))
                  }}
                  disabled={stepIndex >= trace.length - 1}
                >
                  Next Step <ChevronRight size={14} aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPlaying(false)
                    setStepIndex(0)
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" /> Reset
                </Button>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-32">
                  <Select
                    aria-label="Playback interval"
                    value={speedMs}
                    onChange={(e) => setSpeedMs(Number(e.target.value))}
                  >
                    <option value={450}>Fast (0.45s)</option>
                    <option value={900}>Normal (0.9s)</option>
                    <option value={1600}>Slow (1.6s)</option>
                  </Select>
                </div>
                <span className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                  Step {stepIndex + 1} / {trace.length}
                </span>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatTile label="Variables" value={variables.length} meta="Subject exams" />
        <StatTile label="Explored Nodes" value={stats.nodes_expanded ?? 0} meta="Search states" />
        <StatTile label="Backtracks" value={stats.backtracks ?? 0} meta="Dead-end reversals" />
        <StatTile
          label="Constraint Checks"
          value={stats.constraint_checks ?? 0}
          meta={`${stats.domains_pruned ?? 0} pruned`}
        />
        <StatTile
          label="Execution Time"
          value={`${Number(stats.time_elapsed_ms ?? 0).toFixed(1)} ms`}
          meta={`${stats.assignments_made ?? 0} assignments`}
        />
      </div>

      {trace.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title="No search trace captured yet"
          description="Click Start Algorithm above to run the live Python CSP Backtracking solver and inspect every MRV selection, LCV ranking, Forward Check prune, and Backtrack."
          action={<Button onClick={handleRunSolver}>Start Algorithm</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {currentEvent && (
              <Card>
                <CardHeader
                  title={`Step ${currentEvent.step}: ${currentEvent.variable}`}
                  description={currentEvent.value}
                  action={
                    <Badge tone={ACTION_TONE[currentEvent.action] ?? 'neutral'}>
                      {currentEvent.action}
                    </Badge>
                  }
                />
                <CardBody className="space-y-4">
                  <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3">
                    {currentEvent.description}
                  </p>

                  {currentEvent.mrv_candidates && currentEvent.mrv_candidates.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        MRV &amp; Degree Variable Selection
                      </h3>
                      <TableContainer className="border border-slate-200 rounded-lg">
                        <thead>
                          <tr>
                            <Th>Variable</Th>
                            <Th>Remaining Domain</Th>
                            <Th>Unassigned Degree</Th>
                            <Th>Choice</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentEvent.mrv_candidates.map((c) => (
                            <tr
                              key={c.subject_code}
                              className={c.selected ? 'bg-blue-50/70' : undefined}
                            >
                              <Td className="font-medium text-slate-900">{c.subject_code}</Td>
                              <Td className="tabular-nums">{c.remaining_domain}</Td>
                              <Td className="tabular-nums">{c.unassigned_degree}</Td>
                              <Td>
                                {c.selected ? (
                                  <Badge tone="info">Selected</Badge>
                                ) : (
                                  <span className="text-xs text-slate-400">Deferred</span>
                                )}
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </TableContainer>
                    </div>
                  )}

                  {currentEvent.lcv_ranking && currentEvent.lcv_ranking.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        LCV Value Ordering (Top Candidates)
                      </h3>
                      <TableContainer className="border border-slate-200 rounded-lg">
                        <thead>
                          <tr>
                            <Th>Rank</Th>
                            <Th>Candidate Slot &amp; Room</Th>
                            <Th>Neighbor Options Eliminated</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentEvent.lcv_ranking.map((r) => (
                            <tr key={r.rank}>
                              <Td className="tabular-nums font-medium">#{r.rank}</Td>
                              <Td className="text-xs font-mono text-slate-800">{r.value}</Td>
                              <Td className="tabular-nums">
                                {r.eliminated_options == null ? '—' : `${r.eliminated_options} eliminated`}
                              </Td>
                            </tr>
                          ))}
                        </tbody>
                      </TableContainer>
                    </div>
                  )}

                  {currentEvent.pruned_details && currentEvent.pruned_details.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Forward Checking Pruned Domains
                      </h3>
                      <TableContainer className="border border-slate-200 rounded-lg">
                        <thead>
                          <tr>
                            <Th>Neighbor Exam</Th>
                            <Th>Values Removed</Th>
                            <Th>Remaining Domain</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentEvent.pruned_details.map((p) => (
                            <tr key={p.subject_code}>
                              <Td className="font-medium text-slate-900">{p.subject_code}</Td>
                              <Td className="tabular-nums text-amber-800">-{p.removed}</Td>
                              <Td className="tabular-nums">{p.remaining} left</Td>
                            </tr>
                          ))}
                        </tbody>
                      </TableContainer>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}

            <Card>
              <CardHeader
                title="CSP Variables & Live Domain Sizes"
                description="Inspect each examination variable, initial domain, conflict degree, and current assignment."
              />
              <TableContainer>
                <thead>
                  <tr>
                    <Th>Subject</Th>
                    <Th>Students</Th>
                    <Th>
                      <span className="inline-flex items-center gap-1">
                        Degree
                        <Tooltip
                          label="Conflict graph degree"
                          text="Number of other subjects sharing at least one enrolled student."
                        />
                      </span>
                    </Th>
                    <Th>Domain (Now / Init)</Th>
                    <Th>Assigned Slot at Step {stepIndex + 1}</Th>
                  </tr>
                </thead>
                <tbody>
                  {variables.map((v) => {
                    const liveDomain = currentEvent?.domain_counts?.[v.subject_code]
                    const assignedVal = currentEvent?.assignments?.[v.subject_code]
                    const isOpen = expandedVar === v.subject_code
                    return (
                      <tr
                        key={v.subject_id}
                        onClick={() => setExpandedVar(isOpen ? null : v.subject_code)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <Td>
                          <div className="font-medium text-slate-900">
                            {v.subject_code} — {v.subject_name}
                          </div>
                          {isOpen && (v.sample_values ?? []).length > 0 && (
                            <div className="mt-1.5 text-xs text-slate-500 space-y-0.5">
                              <p className="font-medium text-slate-700">Sample domain options:</p>
                              {v.sample_values.slice(0, 3).map((sv, idx) => (
                                <p key={idx} className="font-mono">
                                  {sv.date} {sv.start_time}–{sv.end_time} ({sv.room_number})
                                </p>
                              ))}
                            </div>
                          )}
                        </Td>
                        <Td className="tabular-nums">{v.enrolled_students}</Td>
                        <Td className="tabular-nums">{v.degree}</Td>
                        <Td className="tabular-nums">
                          {liveDomain ?? v.initial_domain_size} / {v.initial_domain_size}
                        </Td>
                        <Td className="text-xs font-mono">
                          {assignedVal ? (
                            <Badge tone="success">{assignedVal}</Badge>
                          ) : (
                            <span className="text-slate-400">Unassigned</span>
                          )}
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </TableContainer>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader
                title="Execution Timeline"
                description="Click any event to inspect the search state."
              />
              <CardBody className="p-0 max-h-96 overflow-y-auto divide-y divide-slate-100">
                {trace.map((ev, idx) => {
                  const active = idx === stepIndex
                  return (
                    <button
                      key={ev.step ?? idx}
                      type="button"
                      onClick={() => {
                        setPlaying(false)
                        setStepIndex(idx)
                      }}
                      className={`w-full text-left px-4 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                        active ? 'bg-blue-50/90 border-l-2 border-blue-950' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          #{ev.step} {ev.variable} — {ev.action}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{ev.value}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        BT:{ev.backtracks}
                      </span>
                    </button>
                  )
                })}
              </CardBody>
            </Card>

            {logs.length > 0 && (
              <Card>
                <CardHeader
                  title={
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal size={14} className="text-slate-500" aria-hidden="true" />
                      Engine Logs
                    </span>
                  }
                />
                <CardBody>
                  <pre className="bg-slate-950 text-slate-100 text-xs font-mono p-3 rounded-md overflow-x-auto max-h-52 leading-relaxed">
                    {logs.join('\n')}
                  </pre>
                </CardBody>
              </Card>
            )}

            <Card>
              <CardHeader
                title="CSP Concepts Reference"
                description="Concise summary for viva walkthrough."
              />
              <CardBody className="space-y-3">
                {VIVA_CONCEPTS.map((item) => (
                  <div key={item.term} className="border-b border-slate-100 last:border-b-0 pb-2.5 last:pb-0">
                    <p className="text-xs font-semibold text-slate-900">{item.term}</p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.summary}</p>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
