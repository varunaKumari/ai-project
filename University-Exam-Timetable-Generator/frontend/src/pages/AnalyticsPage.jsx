import { useEffect, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts'
import {
  TrendingUp, Award, Users, Clock, Loader2, AlertCircle, Sparkles, CheckCircle, AlertTriangle, ArrowRight,
} from 'lucide-react'
import { getSubjects, getTimetableStatistics, optimizeTimetable } from '../api/client'
import { formatDateShortDDMM } from '../utils/formatters'

const PIE_COLORS = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']

export default function AnalyticsPage() {
  const [subjects,     setSubjects]     = useState([])
  const [stats,        setStats]        = useState(null)
  const [optimization, setOptimization] = useState(null)
  const [loading,      setLoading]      = useState(true)
  const [optimizing,   setOptimizing]   = useState(false)
  const [error,        setError]        = useState(null)
  const [optMessage,   setOptMessage]   = useState(null)

  const loadAll = () => {
    setLoading(true)
    setError(null)
    Promise.all([getSubjects(), getTimetableStatistics()])
      .then(([sub, st]) => {
        setSubjects(sub.data ?? [])
        const stData = st.data ?? null
        setStats(stData)
        if (stData?.last_optimization) {
          setOptimization(stData.last_optimization)
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleOptimize = async () => {
    setOptimizing(true)
    setOptMessage(null)
    try {
      const { data } = await optimizeTimetable({ max_passes: 10 })
      if (data.status !== 'success') {
        setOptMessage({ type: 'error', text: data.message || 'Optimization failed.' })
        return
      }
      if (data.optimization) {
        setOptimization(data.optimization)
      }
      setOptMessage({ type: 'success', text: data.message })
      const stRes = await getTimetableStatistics()
      setStats(stRes.data ?? null)
    } catch (e) {
      setOptMessage({ type: 'error', text: e.message })
    } finally {
      setOptimizing(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={32} className="animate-spin text-indigo-600"/>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
        <AlertCircle size={20} className="text-rose-600 shrink-0"/>
        <div>
          <p className="font-semibold text-rose-700">Failed to load analytics</p>
          <p className="text-sm text-rose-600">{error}</p>
          <button onClick={loadAll} className="mt-2 text-xs text-rose-600 underline">Retry</button>
        </div>
      </div>
    )
  }

  const totals      = stats?.totals ?? {}
  const liveMetrics = stats?.metrics ?? {}
  const penalties   = stats?.penalties ?? {}

  const avgStudents = subjects.length
    ? Math.round(subjects.reduce((a, s) => a + s.enrolled_students, 0) / subjects.length)
    : 0
  const avgDuration = subjects.length
    ? Math.round(subjects.reduce((a, s) => a + s.exam_duration, 0) / subjects.length)
    : 0
  const qualityTier = penalties.quality
    ? `${penalties.quality.toUpperCase()} (${penalties.total_penalty})`
    : (totals.scheduled_exams ?? 0) > 0 ? `${totals.scheduled_exams} scheduled` : 'No schedule'

  const before = optimization?.before ?? null
  const after  = optimization?.after  ?? null

  // Exams per date (Before vs After if optimization ran, otherwise current, formatted DD-MM)
  const examPerDayComparison = (() => {
    if (before?.exams_per_day && after?.exams_per_day) {
      const afterMap = Object.fromEntries(after.exams_per_day.map(d => [d.date, d.count]))
      return before.exams_per_day.map(d => ({
        date:   formatDateShortDDMM(d.date),
        before: d.count,
        after:  afterMap[d.date] ?? 0,
      }))
    }
    return (liveMetrics.exams_per_day ?? stats?.exams_per_day ?? []).map(d => ({
      date:  formatDateShortDDMM(d.date),
      after: d.count ?? d.exams ?? 0,
    }))
  })()

  // Penalty breakdown Before vs After
  const penaltyComparisonData = before?.penalty_breakdown && after?.penalty_breakdown
    ? [
        { name: 'Gaps',         before: before.penalty_breakdown.gap_penalty,             after: after.penalty_breakdown.gap_penalty },
        { name: 'Overload',     before: before.penalty_breakdown.daily_overload_penalty,  after: after.penalty_breakdown.daily_overload_penalty },
        { name: 'Distribution', before: before.penalty_breakdown.distribution_penalty,    after: after.penalty_breakdown.distribution_penalty },
        { name: 'Cap Waste',    before: before.penalty_breakdown.capacity_waste_penalty,  after: after.penalty_breakdown.capacity_waste_penalty },
        { name: 'Time Pref',    before: before.penalty_breakdown.time_preference_penalty, after: after.penalty_breakdown.time_preference_penalty },
      ]
    : penalties.total_penalty !== undefined
    ? [
        { name: 'Gaps',         after: penalties.gap_penalty ?? 0 },
        { name: 'Overload',     after: penalties.daily_overload_penalty ?? 0 },
        { name: 'Distribution', after: penalties.distribution_penalty ?? 0 },
        { name: 'Cap Waste',    after: penalties.capacity_waste_penalty ?? 0 },
        { name: 'Time Pref',    after: penalties.time_preference_penalty ?? 0 },
      ]
    : []

  const departmentData = (() => {
    const src = stats?.exams_per_department?.length
      ? stats.exams_per_department.map(d => ({ name: d.department, value: d.exams }))
      : Object.entries(
          subjects.reduce((acc, s) => {
            acc[s.department] = (acc[s.department] ?? 0) + 1
            return acc
          }, {})
        ).map(([name, value]) => ({ name, value }))
    return src.map((item, i) => ({ ...item, color: PIE_COLORS[i % PIE_COLORS.length] }))
  })()

  const roomUtilRows = after?.room_utilization ?? liveMetrics.room_utilization ?? []
  const roomUtilizationData = roomUtilRows.length > 0
    ? roomUtilRows.map(r => ({
        name:        r.room_number,
        utilPct:     r.utilization_pct,
        unusedSeats: r.unused_capacity,
        examsHosted: r.exams_hosted,
      }))
    : (stats?.room_utilization ?? []).map(r => ({
        name:        r.room_number,
        utilPct:     r.peak_fill_pct,
        unusedSeats: 0,
        examsHosted: r.exams_hosted,
      }))

  const activeLongGapStudents = after?.long_gap_students ?? liveMetrics.long_gap_students ?? []
  const activeLongGapCount    = after?.long_gap_students_count ?? liveMetrics.long_gap_students_count ?? 0

  return (
    <div className="space-y-6">
      {/* Optimization Action Banner */}
      <div className="bg-gradient-to-r from-indigo-700 to-emerald-700 rounded-xl p-5 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="font-bold text-lg">Timetable Analytics &amp; Soft-Constraint Optimization</h2>
          <p className="text-indigo-100 text-sm mt-0.5">
            Run valid-only local search (relocations &amp; swaps) to minimize student gaps, balance daily exam load, and improve classroom utilization.
          </p>
        </div>
        <button
          onClick={handleOptimize}
          disabled={optimizing}
          className="flex items-center gap-2 px-5 py-2.5 bg-white text-indigo-700 hover:bg-indigo-50 disabled:bg-slate-200 font-bold text-sm rounded-lg shadow transition-colors shrink-0"
        >
          {optimizing ? <Loader2 size={16} className="animate-spin"/> : <Sparkles size={16}/>}
          {optimizing ? 'Optimizing Timetable…' : 'Optimize Timetable'}
        </button>
      </div>

      {optMessage && (
        <div className={`flex items-center gap-2 text-sm px-4 py-3 rounded-xl border ${
          optMessage.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          {optMessage.type === 'success' ? <CheckCircle size={16}/> : <AlertCircle size={16}/>}
          {optMessage.text}
        </div>
      )}

      {/* Top Live KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Schedule Quality',   value: qualityTier, icon: TrendingUp, color: 'bg-emerald-600' },
          { label: 'Avg / Max Gap',      value: `${liveMetrics.avg_student_gap_hours ?? 0}h / ${liveMetrics.max_student_gap_hours ?? 0}h`, icon: Clock, color: 'bg-indigo-600' },
          { label: 'Room Utilization',   value: `${liveMetrics.classroom_utilization_pct ?? 0}% (${liveMetrics.unused_classroom_capacity ?? 0} unused)`, icon: Award, color: 'bg-cyan-600' },
          { label: 'Avg Students / Dur', value: `${avgStudents} / ${avgDuration}m`, icon: Users, color: 'bg-violet-600' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`${color} w-10 h-10 rounded-lg flex items-center justify-center shrink-0`}>
              <Icon size={18} className="text-white"/>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-lg font-bold text-slate-800 truncate">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Before-and-After Optimization Comparison Cards */}
      {before && after && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800">Before vs After Optimization Comparison</h3>
              <p className="text-xs text-slate-500">
                Evaluated {optimization.moves_evaluated} candidate moves · Accepted {optimization.moves_accepted} relocations &amp; {optimization.swaps_accepted} swaps · {optimization.time_elapsed_ms}ms
              </p>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-700">
              Penalty Reduced {optimization.improvement_pct}% (-{optimization.improvement})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {[
              {
                label: 'Penalty Score',
                b: before.penalty_score,
                a: after.penalty_score,
                good: after.penalty_score <= before.penalty_score,
              },
              {
                label: 'Avg Exam Gap',
                b: `${before.avg_student_gap_hours}h`,
                a: `${after.avg_student_gap_hours}h`,
                good: true,
              },
              {
                label: 'Max Exam Gap',
                b: `${before.max_student_gap_hours}h`,
                a: `${after.max_student_gap_hours}h`,
                good: after.max_student_gap_hours <= 72,
              },
              {
                label: 'Room Utilization',
                b: `${before.classroom_utilization_pct}%`,
                a: `${after.classroom_utilization_pct}%`,
                good: after.classroom_utilization_pct >= before.classroom_utilization_pct,
              },
              {
                label: 'Unused Capacity',
                b: `${before.unused_classroom_capacity}`,
                a: `${after.unused_classroom_capacity}`,
                good: after.unused_classroom_capacity <= before.unused_classroom_capacity,
              },
              {
                label: 'Active Exam Days',
                b: before.active_exam_days,
                a: after.active_exam_days,
                good: after.active_exam_days >= before.active_exam_days,
              },
            ].map(({ label, b, a, good }) => (
              <div key={label} className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">{label}</p>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-xs text-slate-400 line-through">{b}</span>
                  <ArrowRight size={12} className="text-slate-400 shrink-0"/>
                  <span className={`text-sm font-bold ${good ? 'text-emerald-600' : 'text-amber-600'}`}>{a}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts row 1: Examinations Per Day & Penalty Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-800 mb-1">
            Examinations Per Day {before && after ? '(Before vs After Optimization)' : ''}
          </h3>
          <p className="text-xs text-slate-500 mb-4">Distribution of scheduled examinations across all available dates</p>
          {examPerDayComparison.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-sm text-slate-400">
              Generate a timetable to view date distribution.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={examPerDayComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }}/>
                {before && <Bar dataKey="before" name="Initial Schedule" fill="#cbd5e1" radius={[4, 4, 0, 0]}/>}
                <Bar dataKey="after" name={before ? 'Optimized Schedule' : 'Exams Scheduled'} fill="#4f46e5" radius={[4, 4, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-800 mb-1">
            Soft-Constraint Penalty Breakdown {before && after ? '(Before vs After)' : ''}
          </h3>
          <p className="text-xs text-slate-500 mb-4">Lower penalty indicates better schedule comfort and resource fit</p>
          {penaltyComparisonData.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-sm text-slate-400">
              Generate or optimize a timetable to view penalty scores.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={penaltyComparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }}/>
                {before && <Bar dataKey="before" name="Initial Penalty" fill="#f59e0b" radius={[4, 4, 0, 0]}/>}
                <Bar dataKey="after" name={before ? 'Optimized Penalty' : 'Current Penalty'} fill="#10b981" radius={[4, 4, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Charts row 2: Department Pie + Classroom Utilization & Unused Capacity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="font-semibold text-slate-800 mb-1">Department Distribution</h3>
          <p className="text-xs text-slate-500 mb-4">Exams per academic department</p>
          {departmentData.length === 0 ? (
            <div className="h-[210px] flex items-center justify-center text-sm text-slate-400">No subjects found.</div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <PieChart>
                <Pie data={departmentData} cx="50%" cy="50%" outerRadius={78} paddingAngle={3} dataKey="value">
                  {departmentData.map((entry, i) => <Cell key={i} fill={entry.color}/>)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }}/>
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm lg:col-span-2">
          <h3 className="font-semibold text-slate-800 mb-1">Classroom Utilization &amp; Unused Capacity</h3>
          <p className="text-xs text-slate-500 mb-4">Seat utilization % vs cumulative unused seats per room</p>
          {roomUtilizationData.length === 0 ? (
            <div className="h-[210px] flex items-center justify-center text-sm text-slate-400">No classrooms found.</div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={roomUtilizationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }}/>
                <Bar dataKey="utilPct"     name="Utilization %" fill="#4f46e5" radius={[4, 4, 0, 0]}/>
                <Bar dataKey="unusedSeats" name="Unused Seats"  fill="#cbd5e1" radius={[4, 4, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Students with Long Gaps */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-800">Students with Long Examination Gaps</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Flags same-day idle gaps &gt; 4h or consecutive multi-day gaps &gt; 72h
            </p>
          </div>
          <span className={`text-xs font-bold px-3 py-1 rounded-full ${
            activeLongGapCount === 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
          }`}>
            {activeLongGapCount} student{activeLongGapCount !== 1 ? 's' : ''} flagged
          </span>
        </div>
        {activeLongGapStudents.length === 0 ? (
          <div className="p-6 flex items-center gap-3 text-emerald-700 text-sm">
            <CheckCircle size={18} className="text-emerald-600 shrink-0"/>
            <span>No students have excessive same-day (&gt;4h) or multi-day (&gt;72h) gaps between consecutive exams.</span>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Student', 'Roll No', 'Cohort', 'Gap Type', 'Gap Hours', 'Consecutive Exams'].map(h => (
                    <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {activeLongGapStudents.map((g, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-800">{g.name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{g.roll_number}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{g.department} Sem {g.semester}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                        <AlertTriangle size={11}/> {g.gap_type === 'same_day_idle' ? 'Same-Day Idle' : 'Multi-Day Gap'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-800">{g.gap_hours}h</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{g.exam_a} → {g.exam_b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Subject summary table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">Subject Enrollment Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                {['Rank', 'Code', 'Subject', 'Dept', 'Sem', 'Students', 'Duration', 'Instructor'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {subjects.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-400">No subjects found.</td></tr>
              ) : [...subjects].sort((a, b) => b.enrolled_students - a.enrolled_students).map((s, i) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                      i === 0 ? 'bg-amber-500 text-white' :
                      i === 1 ? 'bg-slate-400 text-white' :
                      i === 2 ? 'bg-orange-700 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {i + 1}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-indigo-700 font-semibold">{s.subject_code}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{s.subject_name}</td>
                  <td className="px-4 py-3 text-slate-600">{s.department}</td>
                  <td className="px-4 py-3 text-slate-600">{s.semester}</td>
                  <td className="px-4 py-3 font-semibold text-slate-700">{s.enrolled_students}</td>
                  <td className="px-4 py-3 text-slate-600">{s.exam_duration}m</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{s.instructor ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
