import { useState, useRef, useEffect } from 'react'
import {
  Zap, CheckCircle, Clock, RotateCcw, Cpu, Database, Brain, Shield,
  Loader2, XCircle, Building2, BookOpen, CalendarDays, Sparkles,
} from 'lucide-react'
import {
  generateTimetable, optimizeTimetable, getSubjects, getClassrooms, getConfiguration, loadSampleData,
} from '../api/client'
import { useNavigate } from 'react-router-dom'
import { formatTimeIST } from '../utils/formatters'

const STEPS = [
  { id: 1, label: 'Loading Data',           desc: 'Fetch exams, rooms, and configuration from database' },
  { id: 2, label: 'Building CSP Model',     desc: 'Define variables, domains, and constraint graph' },
  { id: 3, label: 'Applying MRV & Degree',  desc: 'Order variables by heuristics to minimise search' },
  { id: 4, label: 'Backtracking Search',    desc: 'Assign values with forward checking & LCV' },
  { id: 5, label: 'Validating Solution',    desc: 'Ensure all hard constraints are satisfied' },
  { id: 6, label: 'Saving Schedule',        desc: 'Persist timetable to database' },
]

const STEP_ICONS = [Database, Brain, Cpu, Zap, Shield, CheckCircle]

export default function GenerateTimetablePage() {
  const navigate = useNavigate()
  const [options, setOptions] = useState({
    use_mrv: true,
    use_degree: true,
    use_lcv: true,
    use_forward_checking: true,
    max_backtracks: 5000,
    timeout_seconds: 60,
  })
  const [summary, setSummary] = useState({
    subjects: null,
    availableRooms: null,
    totalRooms: null,
    configReady: false,
    sessionName: '—',
  })
  const [seeding,     setSeeding]     = useState(false)
  const [status,      setStatus]      = useState('idle')   // idle | running | done | error
  const [progress,    setProgress]    = useState(0)
  const [currentStep, setCurrentStep] = useState(0)
  const [log,         setLog]         = useState([])
  const [result,      setResult]      = useState(null)
  const [errMsg,      setErrMsg]      = useState('')
  const logRef = useRef(null)

  const fetchSummary = () => {
    Promise.allSettled([getSubjects(), getClassrooms(), getConfiguration()]).then(([sub, cls, cfg]) => {
      const subList = sub.status === 'fulfilled' ? sub.value.data : []
      const clsList = cls.status === 'fulfilled' ? cls.value.data : []
      const cfgList = cfg.status === 'fulfilled' ? cfg.value.data : []
      setSummary({
        subjects: subList.length,
        availableRooms: clsList.filter(c => c.availability).length,
        totalRooms: clsList.length,
        configReady: cfgList.length > 0,
        sessionName: cfgList[0]?.session_name ?? 'Not configured',
      })
    })
  }

  useEffect(() => {
    fetchSummary()
  }, [])

  const addLog = (msg, type = 'info') => {
    setLog(prev => {
      const updated = [...prev, { msg, type, time: `${formatTimeIST(new Date())} IST` }]
      setTimeout(() => logRef.current?.scrollTo({ top: 99999, behavior: 'smooth' }), 50)
      return updated
    })
  }

  const simulateSteps = async (totalSteps) => {
    for (let i = 0; i < totalSteps - 1; i++) {
      await new Promise(r => setTimeout(r, 250))
      setCurrentStep(i + 1)
      setProgress(Math.round(((i + 1) / totalSteps) * 85))
      addLog(`[Step ${i + 1}] ${STEPS[i].label} — ${STEPS[i].desc}`)
    }
  }

  const handleLoadSample = async () => {
    setSeeding(true)
    try {
      const { data } = await loadSampleData()
      addLog(`📦 ${data.message} (${data.students} students, ${data.subjects} subjects, ${data.classrooms} rooms)`, 'success')
      fetchSummary()
    } catch (e) {
      addLog(`❌ Failed to load sample data: ${e.message}`, 'error')
    } finally {
      setSeeding(false)
    }
  }

  const handleGenerate = async () => {
    setStatus('running')
    setProgress(0)
    setCurrentStep(0)
    setLog([])
    setResult(null)
    setErrMsg('')

    addLog('🚀 Starting CSP backtracking solver…')

    const stepsPromise = simulateSteps(STEPS.length)
    const apiPromise   = generateTimetable({
      use_mrv:              options.use_mrv,
      use_degree:           options.use_degree,
      use_lcv:              options.use_lcv,
      use_forward_checking: options.use_forward_checking,
      max_backtracks:       options.max_backtracks ? Number(options.max_backtracks) : null,
      timeout_seconds:      Number(options.timeout_seconds) || 60,
    })

    try {
      await stepsPromise
      const { data } = await apiPromise

      if (data.status !== 'success') {
        setErrMsg(data.message || `Solver failed with status: ${data.status}`)
        addLog(`❌ ${data.message}`, 'error')
        if (data.stats?.nodes_expanded !== undefined) {
          addLog(
            `📊 Nodes expanded: ${data.stats.nodes_expanded} | Backtracks: ${data.stats.backtracks} | Time: ${(data.stats.time_elapsed_ms / 1000).toFixed(2)}s`,
            'warning',
          )
        }
        setStatus('error')
        setProgress(0)
        return
      }

      setCurrentStep(STEPS.length)
      setProgress(100)
      addLog(`[Step 6] ${STEPS[5].label} — ${STEPS[5].desc}`)
      addLog(`✅ ${data.message ?? 'Timetable generated!'}`, 'success')

      if (data.stats) {
        addLog(
          `📊 Nodes expanded: ${data.stats.nodes_expanded} | Backtracks: ${data.stats.backtracks} | Domains pruned: ${data.stats.domains_pruned}`,
          'info',
        )
        addLog(`⏱  Time elapsed: ${(data.stats.time_elapsed_ms / 1000).toFixed(3)}s`, 'info')
      }

      if (data.penalties) {
        addLog(
          `🏆 Soft-constraint quality: ${data.penalties.quality ?? 'N/A'} (penalty: ${data.penalties.total_penalty?.toFixed(2) ?? '—'})`,
          'info',
        )
      }

      setResult(data)
      setStatus('done')
    } catch (e) {
      setErrMsg(e.message)
      addLog(`❌ Error: ${e.message}`, 'error')
      setStatus('error')
      setProgress(0)
    }
  }

  const handleReset = () => {
    setStatus('idle'); setProgress(0); setCurrentStep(0); setLog([]); setResult(null); setErrMsg('')
  }

  const handleOptimize = async () => {
    setStatus('running')
    setErrMsg('')
    addLog('🔧 Running Hill-Climbing soft-constraint optimizer…')
    try {
      const { data } = await optimizeTimetable({ max_passes: 10 })
      if (data.status !== 'success') {
        setErrMsg(data.message || 'Optimization failed')
        addLog(`❌ ${data.message}`, 'error')
        setStatus('error')
        return
      }
      setCurrentStep(STEPS.length)
      setProgress(100)
      addLog(`✅ ${data.message}`, 'success')
      if (data.optimization) {
        addLog(
          `📉 Moves evaluated: ${data.optimization.moves_evaluated} | Accepted: ${data.optimization.moves_accepted} | Improvement: -${data.optimization.improvement}`,
          'info',
        )
      }
      setResult(data)
      setStatus('done')
    } catch (e) {
      setErrMsg(e.message)
      addLog(`❌ Error: ${e.message}`, 'error')
      setStatus('error')
    }
  }

  const logColors = {
    info:    'text-slate-300',
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    error:   'text-rose-400',
  }

  const toggleOpt = (key) => setOptions(o => ({ ...o, [key]: !o[key] }))

  return (
    <div className="space-y-6">
      {/* Live database overview cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Subjects to Schedule', value: summary.subjects ?? '…', icon: BookOpen },
          { label: 'Available Rooms',      value: summary.availableRooms !== null ? `${summary.availableRooms} / ${summary.totalRooms}` : '…', icon: Building2 },
          { label: 'Active Session',       value: summary.sessionName, icon: CalendarDays },
          { label: 'Time Limit',           value: `${options.timeout_seconds}s`, icon: Clock },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className="bg-indigo-600 w-10 h-10 rounded-lg flex items-center justify-center shrink-0">
              <Icon size={18} className="text-white"/>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-lg font-bold text-slate-800 truncate">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Warning banner if DB missing prerequisites */}
      {summary.subjects !== null && (summary.subjects === 0 || summary.availableRooms === 0 || !summary.configReady) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-amber-800 text-sm">Database prerequisites incomplete</p>
            <p className="text-xs text-amber-700 mt-0.5">
              Load the sample dataset (50 students, 20 subjects, 8 classrooms, exam configuration) or add your own data before generating.
            </p>
          </div>
          <button onClick={handleLoadSample} disabled={seeding}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white text-xs font-semibold rounded-lg transition-colors">
            {seeding ? <Loader2 size={14} className="animate-spin"/> : <Sparkles size={14}/>}
            Load Sample Data
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Controls */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-4 border-b border-slate-100">
            <h3 className="font-semibold text-slate-800">Algorithm Options</h3>
            <p className="text-xs text-slate-500 mt-0.5">Configure heuristics before running the pure-Python CSP solver</p>
          </div>
          <div className="p-4 space-y-3">
            {[
              { key: 'use_mrv',              label: 'MRV Heuristic',    desc: 'Minimum Remaining Values — pick most constrained exam first', color: 'bg-indigo-100 text-indigo-700' },
              { key: 'use_degree',           label: 'Degree Heuristic', desc: 'Tie-break by number of unassigned conflicting exams',         color: 'bg-cyan-100 text-cyan-700' },
              { key: 'use_lcv',              label: 'LCV Heuristic',    desc: 'Least Constraining Value — try least disruptive slot first',  color: 'bg-violet-100 text-violet-700' },
              { key: 'use_forward_checking', label: 'Forward Checking', desc: 'Prune neighbours’ domains after each assignment',             color: 'bg-emerald-100 text-emerald-700' },
            ].map(({ key, label, desc, color }) => (
              <label key={key} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer">
                <div>
                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${color}`}>{label}</span>
                  <p className="text-xs text-slate-500 mt-1">{desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={options[key]}
                  disabled={status === 'running'}
                  onChange={() => toggleOpt(key)}
                  className="w-4 h-4 accent-indigo-600 shrink-0"
                />
              </label>
            ))}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Max Backtracks</label>
                <input
                  type="number" min={10} max={1000000}
                  value={options.max_backtracks}
                  disabled={status === 'running'}
                  onChange={e => setOptions(o => ({ ...o, max_backtracks: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Timeout (seconds)</label>
                <input
                  type="number" min={5} max={300}
                  value={options.timeout_seconds}
                  disabled={status === 'running'}
                  onChange={e => setOptions(o => ({ ...o, timeout_seconds: +e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button onClick={handleGenerate} disabled={status === 'running'}
                className="flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold rounded-lg transition-colors text-sm">
                {status === 'running'
                  ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"/> Running…</>
                  : <><Zap size={16}/> Generate Timetable</>}
              </button>
              <button onClick={handleOptimize} disabled={status === 'running'}
                className="flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-lg transition-colors text-sm">
                <Sparkles size={15}/> Optimize Timetable
              </button>
              <button onClick={handleReset} disabled={status === 'running'}
                className="p-3 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-slate-500" title="Reset">
                <RotateCcw size={16}/>
              </button>
            </div>

            {status === 'error' && (
              <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-lg p-3">
                <XCircle size={16} className="text-rose-600 shrink-0 mt-0.5"/>
                <p className="text-sm text-rose-700">{errMsg}</p>
              </div>
            )}
          </div>
        </div>

        {/* Progress + steps */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col">
          <div className="p-4 border-b border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-slate-800">Generation Progress</h3>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                status === 'done'    ? 'bg-emerald-100 text-emerald-700' :
                status === 'running' ? 'bg-indigo-100 text-indigo-700'   :
                status === 'error'   ? 'bg-rose-100 text-rose-700'       :
                                       'bg-slate-100 text-slate-500'
              }`}>{status.toUpperCase()}</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${
                status === 'done'  ? 'bg-emerald-500' :
                status === 'error' ? 'bg-rose-500'    : 'bg-indigo-600'
              }`} style={{ width: `${progress}%` }}/>
            </div>
            <p className="text-xs text-slate-500 mt-1 text-right">{progress}% complete</p>
          </div>

          <div className="p-4 space-y-2 max-h-56 overflow-y-auto">
            {STEPS.map((s, i) => {
              const Icon = STEP_ICONS[i]
              return (
                <div key={s.id} className={`flex items-center gap-3 p-2.5 rounded-lg transition-all ${
                  currentStep > i     ? 'bg-emerald-50' :
                  currentStep === i+1 ? 'bg-indigo-50 border border-indigo-100' : 'opacity-40'
                }`}>
                  {currentStep > i
                    ? <CheckCircle size={15} className="text-emerald-500 shrink-0"/>
                    : currentStep === i+1
                    ? <Loader2 size={15} className="text-indigo-600 animate-spin shrink-0"/>
                    : <Icon size={15} className="text-slate-400 shrink-0"/>}
                  <div>
                    <p className="text-xs font-semibold text-slate-700">{s.label}</p>
                    <p className="text-xs text-slate-500">{s.desc}</p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Console */}
          {log.length > 0 && (
            <div className="p-4 border-t border-slate-100 mt-auto">
              <p className="text-xs font-semibold text-slate-500 mb-2">Console Output</p>
              <div ref={logRef} className="bg-slate-900 rounded-lg p-3 max-h-36 overflow-y-auto font-mono text-xs space-y-1">
                {log.map((l, i) => (
                  <p key={i} className={logColors[l.type]}>
                    <span className="text-slate-600">[{l.time}]</span> {l.msg}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Result banner */}
      {status === 'done' && result && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
              <CheckCircle size={24} className="text-white"/>
            </div>
            <div>
              <h4 className="font-bold text-emerald-800">
                {result.optimization ? 'Timetable Optimized Successfully!' : 'Timetable Generated Successfully!'}
              </h4>
              <p className="text-sm text-emerald-700">
                {result.entries?.length ?? 0} exams scheduled
                {result.optimization
                  ? ` · Penalty ${result.optimization.penalty_before} → ${result.optimization.penalty_after} (-${result.optimization.improvement_pct}%)`
                  : result.stats?.time_elapsed_ms !== undefined
                  ? ` · ${result.stats.backtracks} backtracks · ${(result.stats.time_elapsed_ms / 1000).toFixed(2)}s`
                  : ''}
                {result.penalties?.quality ? ` · Quality: ${result.penalties.quality.toUpperCase()}` : ''}
              </p>
            </div>
            <div className="ml-auto flex flex-wrap gap-2">
              <button onClick={() => navigate('/analytics')}
                className="px-4 py-2 bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 text-sm font-semibold rounded-lg transition-colors">
                Optimization Charts
              </button>
              <button onClick={() => navigate('/ai-visualization')}
                className="px-4 py-2 bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 text-sm font-semibold rounded-lg transition-colors">
                Visualize Search Trace
              </button>
              <button onClick={() => navigate('/timetable')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors">
                View Timetable →
              </button>
            </div>
          </div>

          {result.stats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Nodes Expanded',  value: result.stats.nodes_expanded },
                { label: 'Backtracks',      value: result.stats.backtracks },
                { label: 'Domains Pruned',  value: result.stats.domains_pruned },
                { label: 'Time Elapsed',    value: `${(result.stats.time_elapsed_ms / 1000).toFixed(2)}s` },
              ].map(({ label, value }) => (
                <div key={label} className="bg-white rounded-lg p-3 border border-emerald-100">
                  <p className="text-xs text-slate-500 font-medium">{label}</p>
                  <p className="text-xl font-bold text-slate-800">{value}</p>
                </div>
              ))}
            </div>
          )}

          {result.penalties && result.penalties.total_penalty !== undefined && (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              {[
                { label: 'Total Penalty',    value: result.penalties.total_penalty },
                { label: 'Gap Penalty',      value: result.penalties.gap_penalty },
                { label: 'Daily Overload',   value: result.penalties.daily_overload_penalty },
                { label: 'Distribution',     value: result.penalties.distribution_penalty },
                { label: 'Capacity Waste',   value: result.penalties.capacity_waste_penalty },
                { label: 'Time Preference',  value: result.penalties.time_preference_penalty },
              ].map(({ label, value }) => (
                <div key={label} className="bg-white/80 rounded-lg px-3 py-2 border border-emerald-100">
                  <p className="text-[11px] text-slate-500 font-medium">{label}</p>
                  <p className="text-sm font-bold text-slate-800">{value}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
