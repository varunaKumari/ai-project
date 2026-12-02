import { useState, useEffect } from 'react'
import {
  BrainCircuit, ChevronRight, ChevronLeft, RotateCcw, Play, Pause,
  Zap, Loader2, CheckCircle, Layers, GitBranch, Filter, Undo2, BookOpen,
} from 'lucide-react'
import { getAlgorithmLogs, generateTimetable } from '../api/client'
import { formatDateDDMMYYYY } from '../utils/formatters'

const ACTION_COLORS = {
  'Initialise':        'bg-slate-600',
  'MRV Select':        'bg-indigo-600',
  'Select Next':       'bg-indigo-500',
  'LCV Order':         'bg-violet-600',
  'Forward Check':     'bg-cyan-600',
  'Assign':            'bg-emerald-600',
  'Conflict Detected': 'bg-rose-600',
  'Backtrack':         'bg-amber-600',
  'Complete':          'bg-emerald-700',
}

const VIVA_CONCEPTS = [
  {
    title: 'CSP (Constraint Satisfaction Problem)',
    badge: 'bg-slate-700',
    summary:
      'Models exam scheduling as Variables (each exam), Domains (valid date + time slot + classroom tuples), and Hard Constraints (no student overlap, no room double-booking, sufficient seat capacity).',
  },
  {
    title: 'Backtracking Search',
    badge: 'bg-amber-600',
    summary:
      'Depth-first search that assigns one variable at a time. Whenever a partial assignment hits a dead end or violates a constraint, it undoes the last assignment and tries the next candidate value.',
  },
  {
    title: 'MRV (Minimum Remaining Values)',
    badge: 'bg-indigo-600',
    summary:
      'Fail-first variable selection heuristic: always picks the unassigned exam with the fewest valid domain values left so dead ends are detected as early as possible.',
  },
  {
    title: 'Degree Heuristic',
    badge: 'bg-sky-600',
    summary:
      'Tie-breaker for MRV: when two exams have the same smallest domain size, selects the one sharing constraints with the highest number of other unassigned exams.',
  },
  {
    title: 'LCV (Least Constraining Value)',
    badge: 'bg-violet-600',
    summary:
      'Value ordering heuristic: ranks candidate (timeslot, classroom) options by how few choices they eliminate from neighboring exams, trying the least restrictive option first.',
  },
  {
    title: 'Forward Checking',
    badge: 'bg-cyan-600',
    summary:
      'After committing an exam assignment, immediately prunes conflicting slots and rooms from all remaining unassigned exams. If any neighbor’s domain becomes empty, it backtracks right away.',
  },
]

export default function AIVisualizationPage() {
  const [runData,     setRunData]     = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [running,     setRunning]     = useState(false)
  const [error,       setError]       = useState(null)
  const [currentStep, setCurrentStep] = useState(0)
  const [playing,     setPlaying]     = useState(false)
  const [selectedVar, setSelectedVar] = useState(null)
  const [options,     setOptions]     = useState({
    use_mrv:              true,
    use_degree:           true,
    use_lcv:              true,
    use_forward_checking: true,
  })

  const loadLogs = async () => {
    setLoading(true)
    setError(null)
    try {
      const { data } = await getAlgorithmLogs()
      setRunData(data)
      setCurrentStep(0)
      if (data?.csp_model?.variables?.length > 0) {
        setSelectedVar(data.csp_model.variables[0].subject_code)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLogs()
  }, [])

  const trace = runData?.trace ?? []

  // Auto-play timer that supports Play, Pause, and clean completion
  useEffect(() => {
    if (!playing) return undefined
    if (trace.length === 0 || currentStep >= trace.length - 1) {
      setPlaying(false)
      return undefined
    }
    const timer = setTimeout(() => {
      setCurrentStep(prev => Math.min(trace.length - 1, prev + 1))
    }, 650)
    return () => clearTimeout(timer)
  }, [playing, currentStep, trace.length])

  const handleStartAlgorithm = async () => {
    setPlaying(false)
    setRunning(true)
    setError(null)
    try {
      const { data } = await generateTimetable({
        ...options,
        max_backtracks: 5000,
        timeout_seconds: 60,
      })
      const logsRes = await getAlgorithmLogs()
      const payload = logsRes.data?.trace?.length ? logsRes.data : {
        status:    data.status,
        message:   data.message,
        stats:     data.stats ?? {},
        penalties: data.penalties ?? {},
        csp_model: data.csp_model ?? null,
        trace:     data.trace ?? [],
        logs:      (data.trace ?? []).map(ev => `[${ev.action}] ${ev.variable} → ${ev.value} | ${ev.description}`),
      }
      setRunData(payload)
      setCurrentStep(0)
      if (payload?.csp_model?.variables?.length > 0) {
        setSelectedVar(payload.csp_model.variables[0].subject_code)
      }
      if ((payload.trace?.length ?? 0) > 1) {
        setPlaying(true)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setRunning(false)
    }
  }

  const handleReset = () => {
    setPlaying(false)
    setCurrentStep(0)
  }

  const handleNextStep = () => {
    setPlaying(false)
    setCurrentStep(s => Math.min(Math.max(trace.length - 1, 0), s + 1))
  }

  const handlePrevStep = () => {
    setPlaying(false)
    setCurrentStep(s => Math.max(0, s - 1))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={32} className="animate-spin text-indigo-600"/>
      </div>
    )
  }

  const stats      = runData?.stats ?? {}
  const variables  = runData?.csp_model?.variables ?? []
  const step       = trace.length > 0 ? trace[Math.min(currentStep, trace.length - 1)] : null
  const maxDomain  = trace.length > 0 ? Math.max(...trace.map(t => t.domainsLeft || 0), 1) : 1
  const domSnap    = step?.domain_counts ?? {}
  const assignSnap = step?.assignments ?? {}
  const activeVarObj = variables.find(v => v.subject_code === selectedVar) ?? variables[0] ?? null

  return (
    <div className="space-y-6">
      {/* Hero + Heuristic Controls + Playback Bar */}
      <div className="bg-gradient-to-r from-indigo-700 via-indigo-800 to-violet-700 rounded-xl p-5 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <BrainCircuit size={24}/>
              <h2 className="font-bold text-lg">AI CSP &amp; Backtracking Search Visualizer</h2>
            </div>
            <p className="text-indigo-100 text-sm mt-1 max-w-3xl">
              Live trace from the Python CSP engine showing Variables, Domains, MRV selection, Degree tie-breaking, LCV ranking, Forward Checking pruning, and Backtracking.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleStartAlgorithm}
              disabled={running}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-400 text-white text-sm font-bold rounded-lg shadow transition-colors"
            >
              {running ? <Loader2 size={15} className="animate-spin"/> : <Zap size={15}/>}
              {running ? 'Running Python Solver…' : 'Start Algorithm'}
            </button>
          </div>
        </div>

        {/* Interactive heuristic toggles */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/15">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-200">Heuristics:</span>
          {[
            ['use_mrv',              'MRV'],
            ['use_degree',           'Degree'],
            ['use_lcv',              'LCV'],
            ['use_forward_checking', 'Forward Checking'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 px-2.5 py-1.5 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options[key]}
                disabled={running}
                onChange={() => setOptions(o => ({ ...o, [key]: !o[key] }))}
                className="accent-emerald-400"
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Search Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: 'Explored Nodes',    value: stats.nodes_expanded ?? 0 },
          { label: 'Total Backtracks',  value: stats.backtracks ?? 0 },
          { label: 'Constraint Checks', value: stats.constraint_checks ?? 0 },
          { label: 'Execution Time',    value: stats.time_elapsed_ms !== undefined ? `${stats.time_elapsed_ms} ms` : '—' },
          { label: 'Assignments',       value: stats.assignments_made ?? (stats.total_exams ?? 0) },
          {
            label: 'Final Outcome',
            value: runData?.status === 'success' ? 'SUCCESS' : runData?.status && runData.status !== 'none' ? runData.status.toUpperCase() : 'IDLE',
            badge: runData?.status === 'success' ? 'text-emerald-600' : runData?.status === 'none' ? 'text-slate-500' : 'text-rose-600',
          },
        ].map(({ label, value, badge }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">{label}</p>
            <p className={`text-xl font-bold mt-1 truncate ${badge ?? 'text-slate-800'}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Empty state */}
      {trace.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10 text-center">
          <BrainCircuit size={44} className="text-indigo-400 mx-auto mb-3"/>
          <h3 className="font-bold text-slate-800 text-lg">Ready to Trace the CSP Solver</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Click <strong>Start Algorithm</strong> above to execute the Python CSP backtracking solver and capture every real variable selection, LCV ranking, forward-checking prune, and backtrack event.
          </p>
        </div>
      ) : (
        <>
          {/* Interactive Playback Controls */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center gap-3">
            <button onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-xs font-semibold text-slate-600">
              <RotateCcw size={14}/> Reset
            </button>
            <button onClick={handlePrevStep} disabled={currentStep === 0}
              className="flex items-center gap-1 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-xs font-semibold text-slate-600 disabled:opacity-40">
              <ChevronLeft size={14}/> Prev
            </button>
            <button onClick={() => setPlaying(p => !p)} disabled={currentStep >= trace.length - 1 && !playing}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-bold rounded-lg transition-colors">
              {playing ? <><Pause size={14}/> Pause</> : <><Play size={14}/> Play</>}
            </button>
            <button onClick={handleNextStep} disabled={currentStep >= trace.length - 1}
              className="flex items-center gap-1 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-xs font-semibold text-slate-600 disabled:opacity-40">
              Next Step <ChevronRight size={14}/>
            </button>

            <div className="flex-1 min-w-[140px] flex items-center gap-3">
              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-indigo-600 rounded-full transition-all"
                  style={{ width: `${((currentStep + 1) / trace.length) * 100}%` }}/>
              </div>
              <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                Step {currentStep + 1} / {trace.length}
              </span>
            </div>
          </div>

          {/* Step-by-Step Timeline + Live Step Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Timeline */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">Execution Timeline</h3>
                <span className="text-xs text-slate-400">{trace.length} events</span>
              </div>
              <div className="overflow-y-auto max-h-[540px]">
                {trace.map((s, i) => (
                  <button
                    key={s.step}
                    onClick={() => { setPlaying(false); setCurrentStep(i) }}
                    className={`w-full text-left flex items-center gap-3 px-4 py-3 border-b border-slate-50 transition-all hover:bg-slate-50 ${
                      i === currentStep ? 'bg-indigo-50 border-l-4 border-l-indigo-600' : i < currentStep ? 'opacity-70' : ''
                    }`}
                  >
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      i === currentStep ? 'bg-indigo-600 text-white' : i < currentStep ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {i < currentStep ? '✓' : i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded text-white ${ACTION_COLORS[s.action] ?? 'bg-slate-500'}`}>
                        {s.action}
                      </span>
                      <p className="text-xs text-slate-600 truncate mt-1">{s.variable} → {s.value}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Step Inspector */}
            <div className="lg:col-span-2 space-y-4">
              {/* Simple explanation card */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold text-white ${ACTION_COLORS[step.action] ?? 'bg-slate-500'}`}>
                    Step {step.step}: {step.action}
                  </span>
                  <span className="text-xs text-slate-500">
                    Remaining Domain Pool: <strong className="text-indigo-600">{step.domainsLeft}</strong> · Backtracks: <strong>{step.backtracks}</strong>
                  </span>
                </div>

                <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4">
                  <p className="text-xs font-bold text-indigo-700 uppercase tracking-wider mb-1">Step Explanation</p>
                  <p className="text-sm text-indigo-900 font-medium">{step.description}</p>
                </div>

                {/* MRV & Degree Candidates */}
                {step.mrv_candidates?.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                      <GitBranch size={14} className="text-indigo-600"/>
                      Variable Selection (MRV + Degree Heuristic)
                    </div>
                    <div className="overflow-x-auto border border-slate-100 rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-500 border-b border-slate-100">
                            <th className="text-left px-3 py-2">Variable</th>
                            <th className="text-left px-3 py-2">Remaining Domain (MRV)</th>
                            <th className="text-left px-3 py-2">Unassigned Neighbors (Degree)</th>
                            <th className="text-left px-3 py-2">Decision</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {step.mrv_candidates.map(c => (
                            <tr key={c.subject_code} className={c.selected ? 'bg-indigo-50/70 font-semibold' : ''}>
                              <td className="px-3 py-2 font-mono text-indigo-700">{c.subject_code}</td>
                              <td className="px-3 py-2">{c.remaining_domain} options</td>
                              <td className="px-3 py-2">{c.unassigned_degree} neighbors</td>
                              <td className="px-3 py-2">
                                {c.selected
                                  ? <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px]">SELECTED</span>
                                  : <span className="text-slate-400">Waiting</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* LCV Value Ranking */}
                {step.lcv_ranking?.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                      <Layers size={14} className="text-violet-600"/>
                      LCV Candidate Value Ranking (Least Constraining First)
                    </div>
                    <div className="overflow-x-auto border border-slate-100 rounded-lg">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-500 border-b border-slate-100">
                            <th className="text-left px-3 py-2">Rank</th>
                            <th className="text-left px-3 py-2">Candidate (Date, Time, Room)</th>
                            <th className="text-left px-3 py-2">Neighbor Options Eliminated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {step.lcv_ranking.map(item => (
                            <tr key={item.rank} className={item.rank === 1 ? 'bg-violet-50/60 font-semibold' : ''}>
                              <td className="px-3 py-2">#{item.rank}</td>
                              <td className="px-3 py-2 font-mono">{item.value}</td>
                              <td className="px-3 py-2">
                                {item.eliminated_options === null ? 'LCV disabled (input order)' : `${item.eliminated_options} eliminated`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Forward Checking Pruned Details */}
                {step.pruned_details && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                      <Filter size={14} className="text-cyan-600"/>
                      Forward Checking Domain Pruning
                    </div>
                    {step.pruned_details.length === 0 ? (
                      <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
                        No remaining unassigned neighbor domains conflicted with this assignment.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-100 rounded-lg">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 border-b border-slate-100">
                              <th className="text-left px-3 py-2">Neighbor Exam</th>
                              <th className="text-left px-3 py-2">Removed</th>
                              <th className="text-left px-3 py-2">Remaining</th>
                              <th className="text-left px-3 py-2">Sample Pruned Values</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-50">
                            {step.pruned_details.map(p => (
                              <tr key={p.subject_code}>
                                <td className="px-3 py-2 font-mono font-semibold text-cyan-700">{p.subject_code}</td>
                                <td className="px-3 py-2 text-rose-600 font-semibold">-{p.removed}</td>
                                <td className="px-3 py-2">{p.remaining} left</td>
                                <td className="px-3 py-2 text-slate-500 truncate max-w-xs">{p.sample_removed.join(', ')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Backtracking / Conflict Alert */}
                {(step.action === 'Backtrack' || step.action === 'Conflict Detected') && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                    <Undo2 size={18} className="text-amber-600 shrink-0 mt-0.5"/>
                    <div className="text-xs text-amber-900">
                      <p className="font-bold">
                        {step.action === 'Backtrack' ? 'Backtracking Reversal' : 'Dead End / Constraint Conflict'}
                      </p>
                      <p className="mt-1">{step.description}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Domain pool shrink chart */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <h4 className="font-semibold text-slate-800 text-sm mb-3">Remaining Search Space Over Steps</h4>
                <div className="flex items-end gap-1 h-24 overflow-x-auto pb-1">
                  {trace.slice(0, currentStep + 1).map((s, i) => {
                    const height = s.domainsLeft === 0 ? 4 : Math.max(6, Math.round((s.domainsLeft / maxDomain) * 88))
                    return (
                      <div key={i} className="flex-1 min-w-[8px] flex flex-col items-center" title={`Step ${s.step}: ${s.domainsLeft} domain options`}>
                        <div
                          className={`w-full rounded-t transition-all ${
                            s.action === 'Backtrack' ? 'bg-amber-500' :
                            i === currentStep ? 'bg-indigo-600' : 'bg-indigo-200'
                          }`}
                          style={{ height: `${height}px` }}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* CSP Variables & Domains Live Explorer */}
          {variables.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-800">CSP Variables &amp; Live Domains (Step {currentStep + 1})</h3>
                  <p className="text-xs text-slate-500">Click any examination variable to inspect its valid dates, time slots, classrooms, and conflict neighbors</p>
                </div>
                <span className="text-xs bg-indigo-50 text-indigo-700 font-semibold px-3 py-1 rounded-full">
                  {Object.keys(assignSnap).length} / {variables.length} Assigned
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                <div className="lg:col-span-2 overflow-x-auto max-h-96">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                      <tr className="text-slate-500">
                        <th className="text-left px-3 py-2.5">Variable</th>
                        <th className="text-left px-3 py-2.5">Students / Dur</th>
                        <th className="text-left px-3 py-2.5">Degree</th>
                        <th className="text-left px-3 py-2.5">Domain Size</th>
                        <th className="text-left px-3 py-2.5">Assigned Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {variables.map(v => {
                        const rem = domSnap[v.subject_code] ?? v.initial_domain_size
                        const assigned = assignSnap[v.subject_code]
                        const pct = v.initial_domain_size > 0 ? Math.round((rem / v.initial_domain_size) * 100) : 0
                        const isSel = activeVarObj?.subject_code === v.subject_code
                        return (
                          <tr
                            key={v.subject_code}
                            onClick={() => setSelectedVar(v.subject_code)}
                            className={`cursor-pointer transition-colors ${isSel ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                          >
                            <td className="px-3 py-2.5">
                              <span className="font-mono font-bold text-indigo-700">{v.subject_code}</span>
                              <p className="text-[11px] text-slate-500 truncate max-w-[160px]">{v.subject_name}</p>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">{v.enrolled_students} · {v.duration_minutes}m</td>
                            <td className="px-3 py-2.5 text-slate-600">{v.degree} neighbors</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${pct}%` }}/>
                                </div>
                                <span className="font-semibold text-slate-700">{rem}/{v.initial_domain_size}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              {assigned ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">
                                  <CheckCircle size={11}/> {assigned}
                                </span>
                              ) : (
                                <span className="text-slate-400">Unassigned</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Selected Variable Domain Inspector */}
                {activeVarObj && (
                  <div className="p-4 space-y-3 bg-slate-50/50">
                    <div>
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded">
                        {activeVarObj.subject_code}
                      </span>
                      <h4 className="font-bold text-slate-800 mt-1">{activeVarObj.subject_name}</h4>
                      <p className="text-xs text-slate-500">
                        {activeVarObj.department} · Semester {activeVarObj.semester} · {activeVarObj.enrolled_students} students
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Available Dates ({activeVarObj.available_dates.length})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {activeVarObj.available_dates.slice(0, 8).map(d => (
                          <span key={d} className="text-[11px] bg-white border border-slate-200 px-2 py-0.5 rounded">{formatDateDDMMYYYY(d)}</span>
                        ))}
                        {activeVarObj.available_dates.length > 8 && (
                          <span className="text-[11px] text-slate-400 px-1">+{activeVarObj.available_dates.length - 8} more</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Valid Time Slots ({activeVarObj.available_slots.length})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {activeVarObj.available_slots.map(s => (
                          <span key={s} className="text-[11px] bg-white border border-slate-200 px-2 py-0.5 rounded font-mono">{s} IST</span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Suitable Classrooms ({activeVarObj.available_rooms.length})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {activeVarObj.available_rooms.map(r => (
                          <span key={r} className="text-[11px] bg-white border border-slate-200 px-2 py-0.5 rounded">{r}</span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Conflicting Neighbors ({activeVarObj.conflict_neighbors.length})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {activeVarObj.conflict_neighbors.length === 0 ? (
                          <span className="text-xs text-slate-400">None</span>
                        ) : activeVarObj.conflict_neighbors.map(n => (
                          <span key={n} className="text-[11px] bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded font-mono">{n}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Algorithm Execution Logs */}
          {(runData?.logs?.length ?? 0) > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-semibold text-slate-800 text-sm">Python AI Engine Execution Logs (GET /api/timetable/algorithm-logs)</h4>
                <span className="text-xs text-slate-400">{runData.logs.length} log entries</span>
              </div>
              <div className="bg-slate-900 text-slate-200 rounded-lg p-4 max-h-48 overflow-y-auto font-mono text-xs space-y-1">
                {runData.logs.map((line, i) => (
                  <p key={i} className={
                    line.includes('[Complete]') ? 'text-emerald-400' :
                    line.includes('[Backtrack]') || line.includes('[Conflict') ? 'text-amber-400' : 'text-slate-300'
                  }>
                    {line}
                  </p>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Viva Concepts Reference */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen size={18} className="text-indigo-600"/>
          <div>
            <h3 className="font-bold text-slate-800">AI Course Viva Reference — How the Algorithms Work</h3>
            <p className="text-xs text-slate-500">Quick explanation of every algorithm demonstrated above</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {VIVA_CONCEPTS.map(c => (
            <div key={c.title} className="bg-slate-50 border border-slate-100 rounded-xl p-4 space-y-2">
              <span className={`inline-block text-xs font-bold text-white px-2.5 py-0.5 rounded-full ${c.badge}`}>
                {c.title}
              </span>
              <p className="text-xs text-slate-600 leading-relaxed">{c.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
