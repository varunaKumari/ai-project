import { useState } from 'react'
import { Search, Plus, Edit, Trash2, Clock, Users, X, Loader2, AlertCircle, Upload } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { getSubjects, createSubject, updateSubject, deleteSubject, uploadSubjectsCSV, getStudents } from '../api/client'

const DEPT_COLORS = {
  'Computer Science':        'bg-indigo-100 text-indigo-700',
  'Electrical Engineering':  'bg-cyan-100 text-cyan-700',
  'Mechanical Engineering':  'bg-amber-100 text-amber-700',
  'Civil Engineering':       'bg-emerald-100 text-emerald-700',
}

const EMPTY = {
  subject_code: '', subject_name: '', department: 'Computer Science',
  semester: 1, exam_duration: 120, enrolled_students: 0, credits: 3, instructor: '',
}

function SubjectModal({ initial, onClose, onSave }) {
  const isEdit = !!initial
  const [form, setForm]     = useState(initial ?? EMPTY)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true); setErr('')
    try { await onSave(form); onClose() }
    catch (e) { setErr(e.message) }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-100 sticky top-0 bg-white">
          <h2 className="font-bold text-slate-800">{isEdit ? 'Edit Subject' : 'Add Subject'}</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X size={18}/></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {err && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Subject Code</label>
              <input required value={form.subject_code} onChange={e => set('subject_code', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase"/>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Credits</label>
              <input type="number" min={1} max={6} value={form.credits} onChange={e => set('credits', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Subject Name</label>
            <input required value={form.subject_name} onChange={e => set('subject_name', e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Instructor</label>
            <input value={form.instructor} onChange={e => set('instructor', e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Department</label>
              <select value={form.department} onChange={e => set('department', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white">
                {Object.keys(DEPT_COLORS).map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Semester</label>
              <input type="number" min={1} max={12} value={form.semester} onChange={e => set('semester', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Duration (min)</label>
              <input type="number" min={30} max={480} value={form.exam_duration} onChange={e => set('exam_duration', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Enrolled Students</label>
              <input type="number" min={0} value={form.enrolled_students} onChange={e => set('enrolled_students', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-600 text-sm font-semibold rounded-lg hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-slate-300 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin"/>}
              {isEdit ? 'Save Changes' : 'Add Subject'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function EnrollmentModal({ subject, onClose, onUpdateCount }) {
  const { data: students, loading } = useApi(getStudents)
  const [count, setCount]   = useState(subject.enrolled_students)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')

  const cohort = (students ?? []).filter(
    s => s.department === subject.department && s.semester === subject.semester
  )

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true); setErr('')
    try {
      await onUpdateCount(subject.id, Number(count))
      onClose()
    } catch (error) {
      setErr(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div>
            <h2 className="font-bold text-slate-800">Manage Enrolled Students</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {subject.subject_code} · {subject.subject_name} ({subject.department}, Sem {subject.semester})
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X size={18}/></button>
        </div>

        <form onSubmit={handleSave} className="p-5 border-b border-slate-100 space-y-3">
          {err && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p>}
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Enrolled Student Count (used for classroom capacity constraints)
              </label>
              <input
                type="number" min={0} required value={count}
                onChange={e => setCount(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setCount(cohort.length)}
              className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50 whitespace-nowrap"
            >
              Sync Cohort ({cohort.length})
            </button>
            <button
              type="submit" disabled={saving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg"
            >
              {saving ? 'Saving…' : 'Update'}
            </button>
          </div>
        </form>

        <div className="p-5 overflow-y-auto flex-1">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Matching Cohort Students ({cohort.length})
            </p>
          </div>
          {loading ? (
            <div className="py-6 flex justify-center"><Loader2 size={20} className="animate-spin text-indigo-600"/></div>
          ) : cohort.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              No individual student rows found for {subject.department} Semester {subject.semester}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
              {cohort.map(st => (
                <div key={st.id} className="px-3 py-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-700">{st.name}</span>
                    <span className="text-slate-400 ml-2 font-mono">{st.roll_number}</span>
                  </div>
                  <span className="text-slate-500">{st.email}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function SubjectsPage() {
  const { data: subjects, loading, error, refetch } = useApi(getSubjects)
  const [search, setSearch]   = useState('')
  const [deptFilter, setDept] = useState('All')
  const [view, setView]       = useState('table')
  const [modal, setModal]     = useState(null)
  const [enrollSubj, setEnrollSubj] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [csvStatus, setCsvStatus] = useState(null)

  const list = subjects ?? []
  const depts = ['All', ...new Set(list.map(s => s.department))]

  const filtered = list.filter(s => {
    const q = search.toLowerCase()
    return (
      (deptFilter === 'All' || s.department === deptFilter) &&
      (s.subject_name.toLowerCase().includes(q) || s.subject_code.toLowerCase().includes(q) || (s.instructor ?? '').toLowerCase().includes(q))
    )
  })

  const handleSave = async (form) => {
    if (modal === 'add') await createSubject(form)
    else await updateSubject(modal.id, { ...form })
    await refetch()
  }

  const handleUpdateEnrollment = async (id, enrolled_students) => {
    await updateSubject(id, { enrolled_students })
    await refetch()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this subject?')) return
    setDeleting(id)
    try { await deleteSubject(id); await refetch() }
    catch (e) { alert(e.message) }
    finally { setDeleting(null) }
  }

  const handleCSV = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    setCsvStatus('Uploading CSV…')
    try {
      const res = await uploadSubjectsCSV(fd)
      setCsvStatus(`✅ Inserted ${res.data.rows_inserted} / ${res.data.rows_processed} rows`)
      await refetch()
    } catch (err) {
      setCsvStatus(`❌ ${err.message}`)
    }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><Loader2 size={32} className="animate-spin text-indigo-600"/></div>

  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to load subjects</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-5">
      {modal && (
        <SubjectModal
          initial={modal === 'add' ? null : modal}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}
      {enrollSubj && (
        <EnrollmentModal
          subject={enrollSubj}
          onClose={() => setEnrollSubj(null)}
          onUpdateCount={handleUpdateEnrollment}
        />
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Subjects',     value: list.length },
          { label: 'Total Enrolled',     value: list.reduce((a,s)=>a+s.enrolled_students,0) },
          { label: 'Avg Duration (min)', value: list.length ? Math.round(list.reduce((a,s)=>a+s.exam_duration,0)/list.length) : 0 },
          { label: 'Departments',        value: new Set(list.map(s=>s.department)).size },
        ].map(({ label, value }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">{value}</p>
          </div>
        ))}
      </div>

      {/* Toolbar + Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
            <input className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Search subjects, codes, instructors…" value={search} onChange={e => setSearch(e.target.value)}/>
          </div>
          <select className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            value={deptFilter} onChange={e => setDept(e.target.value)}>
            {depts.map(d => <option key={d}>{d}</option>)}
          </select>
          <div className="flex border border-slate-200 rounded-lg overflow-hidden">
            {['table','cards'].map(v => (
              <button key={v} onClick={() => setView(v)}
                className={`px-3 py-2 text-xs font-semibold capitalize ${view===v?'bg-indigo-600 text-white':'text-slate-600 hover:bg-slate-50'}`}>
                {v}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 px-4 py-2 border border-indigo-200 text-indigo-600 text-sm font-semibold rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer">
            <Upload size={15}/> CSV
            <input type="file" accept=".csv" className="hidden" onChange={handleCSV}/>
          </label>
          <button onClick={() => setModal('add')}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors">
            <Plus size={15}/> Add Subject
          </button>
        </div>
        {csvStatus && (
          <div className="px-4 py-2 text-xs text-slate-600 bg-slate-50 border-b border-slate-100">{csvStatus}</div>
        )}

        {view === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Code','Subject Name','Dept','Credits','Semester','Students','Duration','Instructor',''].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-400">No subjects found.</td></tr>
                ) : filtered.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-indigo-700 font-semibold">{s.subject_code}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{s.subject_name}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${DEPT_COLORS[s.department]??'bg-slate-100 text-slate-600'}`}>{s.department}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-center">{s.credits}</td>
                    <td className="px-4 py-3 text-slate-600 text-center">{s.semester}</td>
                    <td className="px-4 py-3"><div className="flex items-center gap-1.5 text-slate-600"><Users size={12}/>{s.enrolled_students}</div></td>
                    <td className="px-4 py-3"><div className="flex items-center gap-1.5 text-slate-600"><Clock size={12}/>{s.exam_duration}m</div></td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{s.instructor ?? '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button onClick={() => setEnrollSubj(s)} title="Manage enrolled students"
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"><Users size={14}/></button>
                        <button onClick={() => setModal(s)} title="Edit subject"
                          className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-all"><Edit size={14}/></button>
                        <button onClick={() => handleDelete(s.id)} disabled={deleting===s.id} title="Delete subject"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all">
                          {deleting===s.id ? <Loader2 size={14} className="animate-spin"/> : <Trash2 size={14}/>}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map(s => (
              <div key={s.id} className="border border-slate-200 rounded-xl p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <span className="font-mono text-xs text-indigo-600 font-semibold">{s.subject_code}</span>
                    <h4 className="font-semibold text-slate-800 mt-0.5">{s.subject_name}</h4>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${DEPT_COLORS[s.department]??''}`}>{s.department}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs text-slate-600 mb-3">
                  <div className="bg-slate-50 rounded-lg p-2 text-center"><p className="font-bold text-slate-800">{s.credits}</p><p>Credits</p></div>
                  <div className="bg-slate-50 rounded-lg p-2 text-center"><p className="font-bold text-slate-800">{s.enrolled_students}</p><p>Students</p></div>
                  <div className="bg-slate-50 rounded-lg p-2 text-center"><p className="font-bold text-slate-800">{s.exam_duration}m</p><p>Duration</p></div>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-slate-500">👤 {s.instructor ?? '—'} · Sem {s.semester}</p>
                  <div className="flex gap-1">
                    <button onClick={() => setModal(s)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg"><Edit size={12}/></button>
                    <button onClick={() => handleDelete(s.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"><Trash2 size={12}/></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
          Showing {filtered.length} of {list.length} subjects
        </div>
      </div>
    </div>
  )
}
