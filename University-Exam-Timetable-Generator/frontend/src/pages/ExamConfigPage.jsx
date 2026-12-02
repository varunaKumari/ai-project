import { useEffect, useState } from 'react'
import { Calendar, Clock, Save, Loader2, AlertCircle, CheckCircle, RefreshCw, Plus, Trash2, Lock } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import {
  getConfiguration, saveConfiguration, getSubjects,
  getConstraints, createConstraint, deleteConstraint,
} from '../api/client'
import { formatDateDDMMYYYY } from '../utils/formatters'

const DEFAULTS = {
  session_name:   'Academic Session 2026',
  start_date:     '2026-05-04',
  end_date:       '2026-05-18',
  start_time:     '08:00',
  end_time:       '18:00',
  slot_duration:  120,
  break_duration: 30,
}

const CONSTRAINT_LABELS = {
  must_be_on:     'Fixed Date (Must Be On)',
  not_on:         'Blackout Date (Not On)',
  preferred_time: 'Fixed Start Time',
}

export default function ExamConfigPage() {
  const { data: configs, loading, error, refetch } = useApi(getConfiguration)
  const { data: subjects }                         = useApi(getSubjects)
  const { data: constraints, refetch: refetchConstraints } = useApi(getConstraints)

  const [form, setForm]     = useState(DEFAULTS)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState(null)

  const [newConstraint, setNewConstraint] = useState({
    subject_id:      '',
    constraint_type: 'must_be_on',
    required_date:   '2026-05-06',
    required_time:   '',
    description:     '',
  })
  const [addingConstraint, setAddingConstraint] = useState(false)
  const [constraintErr, setConstraintErr]       = useState('')

  useEffect(() => {
    if (configs?.length > 0) {
      const c = configs[0]
      setForm({
        session_name:   c.session_name,
        start_date:     c.start_date,
        end_date:       c.end_date,
        start_time:     c.start_time,
        end_time:       c.end_time,
        slot_duration:  c.slot_duration,
        break_duration: c.break_duration,
      })
    }
  }, [configs])

  useEffect(() => {
    if (subjects?.length > 0 && !newConstraint.subject_id) {
      setNewConstraint(prev => ({ ...prev, subject_id: String(subjects[0].id) }))
    }
  }, [subjects, newConstraint.subject_id])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async (e) => {
    e.preventDefault()
    if (form.end_date < form.start_date) {
      setSaveMsg({ type: 'error', text: 'End date must be on or after Start date.' })
      return
    }
    if (form.end_time <= form.start_time) {
      setSaveMsg({ type: 'error', text: 'Day end time must be after Day start time.' })
      return
    }
    setSaving(true); setSaveMsg(null)
    try {
      await saveConfiguration(form)
      await refetch()
      setSaveMsg({ type: 'success', text: 'Configuration saved successfully!' })
    } catch (e) {
      setSaveMsg({ type: 'error', text: e.message })
    } finally {
      setSaving(false)
    }
  }

  const handleAddConstraint = async (e) => {
    e.preventDefault()
    if (!newConstraint.subject_id) return
    setAddingConstraint(true); setConstraintErr('')
    try {
      const payload = {
        subject_id:      Number(newConstraint.subject_id),
        constraint_type: newConstraint.constraint_type,
        required_date:   newConstraint.constraint_type === 'preferred_time' ? null : (newConstraint.required_date || null),
        required_time:   newConstraint.constraint_type === 'preferred_time' ? (newConstraint.required_time || '08:00') : null,
        description:     newConstraint.description || null,
      }
      await createConstraint(payload)
      setNewConstraint(prev => ({ ...prev, description: '' }))
      await refetchConstraints()
    } catch (err) {
      setConstraintErr(err.message)
    } finally {
      setAddingConstraint(false)
    }
  }

  const handleDeleteConstraint = async (id) => {
    try {
      await deleteConstraint(id)
      await refetchConstraints()
    } catch (err) {
      alert(err.message)
    }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><Loader2 size={32} className="animate-spin text-indigo-600"/></div>

  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to load configuration</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  const latestConfig = configs?.[0]
  const subjectMap = Object.fromEntries((subjects ?? []).map(s => [s.id, s]))

  return (
    <div className="space-y-6">
      {/* Header cards — from latest saved config */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Exam Session',        value: latestConfig?.session_name ?? '—' },
          { label: 'Session Start (IST)', value: formatDateDDMMYYYY(latestConfig?.start_date) },
          { label: 'Session End (IST)',   value: formatDateDDMMYYYY(latestConfig?.end_date) },
        ].map(({ label, value }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className="bg-indigo-600 w-10 h-10 rounded-lg flex items-center justify-center">
              <Calendar size={18} className="text-white"/>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="font-bold text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Configuration form */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-800">Exam Session Settings</h3>
              <p className="text-xs text-slate-500 mt-0.5">Configure the exam period and time slots</p>
            </div>
            <button onClick={refetch} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all">
              <RefreshCw size={14}/>
            </button>
          </div>
          <form onSubmit={handleSave} className="p-4 space-y-4">
            {saveMsg && (
              <div className={`flex items-center gap-2 text-sm px-3 py-2 rounded-lg border ${
                saveMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}>
                {saveMsg.type === 'success' ? <CheckCircle size={14}/> : <AlertCircle size={14}/>}
                {saveMsg.text}
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Session Name</label>
              <input value={form.session_name} onChange={e => set('session_name', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Start Date</label>
                <input type="date" required value={form.start_date} onChange={e => set('start_date', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">End Date</label>
                <input type="date" required value={form.end_date} onChange={e => set('end_date', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Day Start Time</label>
                <input type="time" required value={form.start_time} onChange={e => set('start_time', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Day End Time</label>
                <input type="time" required value={form.end_time} onChange={e => set('end_time', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Slot Duration (min)</label>
                <input type="number" min={30} max={480} value={form.slot_duration} onChange={e => set('slot_duration', +e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Break Duration (min)</label>
                <input type="number" min={0} max={120} value={form.break_duration} onChange={e => set('break_duration', +e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
            </div>
            <button type="submit" disabled={saving}
              className="w-full py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-slate-300 flex items-center justify-center gap-2 transition-colors">
              {saving ? <><Loader2 size={14} className="animate-spin"/> Saving…</> : <><Save size={14}/> Save Configuration</>}
            </button>
          </form>
        </div>

        {/* Configuration history */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-4 border-b border-slate-100">
            <h3 className="font-semibold text-slate-800">Configuration History</h3>
            <p className="text-xs text-slate-500 mt-0.5">All saved configurations (latest is active)</p>
          </div>
          <div className="p-4 space-y-3 max-h-96 overflow-y-auto">
            {configs?.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">No configuration saved yet.</p>
            ) : configs?.map((c, i) => (
              <div key={c.id} className={`p-3 rounded-lg border ${i === 0 ? 'border-indigo-200 bg-indigo-50' : 'border-slate-100 bg-slate-50'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-sm text-slate-800">{c.session_name}</span>
                  {i === 0 && <span className="text-xs bg-indigo-600 text-white px-2 py-0.5 rounded-full">Active</span>}
                </div>
                <div className="grid grid-cols-2 gap-x-4 text-xs text-slate-600">
                  <span>📅 {formatDateDDMMYYYY(c.start_date)} → {formatDateDDMMYYYY(c.end_date)}</span>
                  <span>🕐 {c.start_time} – {c.end_time} IST</span>
                  <span>⏱ Slot: {c.slot_duration} min</span>
                  <span>☕ Break: {c.break_duration} min</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fixed-Date / Fixed-Time Exam Constraints */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100 flex items-center gap-2">
          <Lock size={16} className="text-indigo-600"/>
          <div>
            <h3 className="font-semibold text-slate-800">Subject Hard Constraints</h3>
            <p className="text-xs text-slate-500">Pin an exam to a specific date/time or block a date before solving</p>
          </div>
        </div>
        <div className="p-4 space-y-4">
          <form onSubmit={handleAddConstraint} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Subject</label>
              <select value={newConstraint.subject_id}
                onChange={e => setNewConstraint(c => ({ ...c, subject_id: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {(subjects ?? []).map(s => (
                  <option key={s.id} value={s.id}>{s.subject_code} — {s.subject_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Constraint Type</label>
              <select value={newConstraint.constraint_type}
                onChange={e => setNewConstraint(c => ({ ...c, constraint_type: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {Object.entries(CONSTRAINT_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            {newConstraint.constraint_type === 'preferred_time' ? (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Start Time</label>
                <input type="time" required value={newConstraint.required_time || '08:00'}
                  onChange={e => setNewConstraint(c => ({ ...c, required_time: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
            ) : (
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Date</label>
                <input type="date" required value={newConstraint.required_date}
                  onChange={e => setNewConstraint(c => ({ ...c, required_date: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Note (optional)</label>
              <input type="text" placeholder="e.g. Lab availability" value={newConstraint.description}
                onChange={e => setNewConstraint(c => ({ ...c, description: e.target.value }))}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
            <button type="submit" disabled={addingConstraint || !(subjects?.length)}
              className="flex items-center justify-center gap-2 py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors">
              {addingConstraint ? <Loader2 size={14} className="animate-spin"/> : <Plus size={14}/>}
              Add Rule
            </button>
          </form>

          {constraintErr && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{constraintErr}</p>
          )}

          <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
            {!(constraints?.length) ? (
              <p className="text-xs text-slate-400 text-center py-6">No custom subject constraints added.</p>
            ) : constraints.map(c => {
              const subj = subjectMap[c.subject_id]
              return (
                <div key={c.id} className="flex items-center justify-between px-4 py-3 text-sm bg-white hover:bg-slate-50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded font-semibold">
                      {subj ? subj.subject_code : `Subject #${c.subject_id}`}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {CONSTRAINT_LABELS[c.constraint_type] ?? c.constraint_type}
                    </span>
                    {c.required_date && <span className="text-xs text-slate-600">📅 {formatDateDDMMYYYY(c.required_date)}</span>}
                    {c.required_time && <span className="text-xs text-slate-600">🕐 {c.required_time} IST</span>}
                    {c.description && <span className="text-xs text-slate-400">({c.description})</span>}
                  </div>
                  <button onClick={() => handleDeleteConstraint(c.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                    <Trash2 size={14}/>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* CSP algorithm info */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">CSP Algorithm Reference</h3>
          <p className="text-xs text-slate-500 mt-0.5">Configure heuristic toggles on the Generate Timetable page</p>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'MRV Heuristic',    desc: 'Minimum Remaining Values — pick the most constrained exam variable first to reduce search space.', color: 'bg-indigo-50 border-indigo-200', badge: 'bg-indigo-600' },
            { label: 'Degree Heuristic', desc: 'Tie-break by counting unassigned conflicting exams — prefer exam with most conflicts.', color: 'bg-cyan-50 border-cyan-200', badge: 'bg-cyan-600' },
            { label: 'LCV Heuristic',    desc: 'Least Constraining Value — assign time/room that eliminates fewest options for neighbours.', color: 'bg-violet-50 border-violet-200', badge: 'bg-violet-600' },
            { label: 'Forward Checking', desc: 'After each assignment, prune inconsistent values from remaining domains. Backtrack if any domain empties.', color: 'bg-emerald-50 border-emerald-200', badge: 'bg-emerald-600' },
          ].map(({ label, desc, color, badge }) => (
            <div key={label} className={`p-4 rounded-xl border ${color}`}>
              <div className={`w-8 h-8 ${badge} rounded-lg flex items-center justify-center mb-2`}>
                <Clock size={14} className="text-white"/>
              </div>
              <p className="font-semibold text-sm text-slate-800 mb-1">{label}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
