import { useState } from 'react'
import { Search, Plus, Mail, Edit, Trash2, Users, Upload, X, Loader2, AlertCircle } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { getStudents, createStudent, updateStudent, deleteStudent, uploadStudentsCSV } from '../api/client'

const DEPT_COLORS = {
  'Computer Science':        'bg-indigo-100 text-indigo-700',
  'Electrical Engineering':  'bg-cyan-100 text-cyan-700',
  'Mechanical Engineering':  'bg-amber-100 text-amber-700',
  'Civil Engineering':       'bg-emerald-100 text-emerald-700',
}

const EMPTY_FORM = { name: '', roll_number: '', email: '', department: 'Computer Science', semester: 1 }

function StudentModal({ initial, onClose, onSave }) {
  const isEdit = !!initial
  const [form, setForm]     = useState(initial ?? EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true); setErr('')
    try {
      await onSave(form)
      onClose()
    } catch (e) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h2 className="font-bold text-slate-800">{isEdit ? 'Edit Student' : 'Add Student'}</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X size={18}/></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {err && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p>}
          {[
            ['Name', 'name', 'text'],
            ['Roll Number', 'roll_number', 'text'],
            ['Email', 'email', 'email'],
          ].map(([label, key, type]) => (
            <div key={key}>
              <label className="text-xs font-semibold text-slate-600 block mb-1">{label}</label>
              <input type={type} required value={form[key]} onChange={e => set(key, e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          ))}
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
              <input type="number" min={1} max={12} required value={form.semester} onChange={e => set('semester', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-600 text-sm font-semibold rounded-lg hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-slate-300 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin"/>}
              {isEdit ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function StudentsPage() {
  const { data: students, loading, error, refetch } = useApi(getStudents)
  const [search, setSearch]     = useState('')
  const [deptFilter, setDept]   = useState('All')
  const [modal, setModal]       = useState(null)   // null | 'add' | student object
  const [deleting, setDeleting] = useState(null)
  const [csvStatus, setCsvStatus] = useState(null)

  const list = students ?? []

  const departments = ['All', ...new Set(list.map(s => s.department))]

  const filtered = list.filter(s => {
    const q = search.toLowerCase()
    return (
      (deptFilter === 'All' || s.department === deptFilter) &&
      (s.name.toLowerCase().includes(q) || s.roll_number.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))
    )
  })

  const handleSave = async (form) => {
    if (modal === 'add') {
      await createStudent(form)
    } else {
      await updateStudent(modal.id, {
        name: form.name, email: form.email,
        department: form.department, semester: form.semester,
      })
    }
    await refetch()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this student?')) return
    setDeleting(id)
    try { await deleteStudent(id); await refetch() }
    catch (e) { alert(e.message) }
    finally { setDeleting(null) }
  }

  const handleCSV = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    setCsvStatus('uploading')
    try {
      const res = await uploadStudentsCSV(fd)
      setCsvStatus(`✅ Inserted ${res.data.rows_inserted} / ${res.data.rows_processed} rows`)
      await refetch()
    } catch (err) {
      setCsvStatus(`❌ ${err.message}`)
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <Loader2 size={32} className="animate-spin text-indigo-600"/>
    </div>
  )

  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to load students</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-5">
      {modal && (
        <StudentModal
          initial={modal === 'add' ? null : modal}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Students', value: list.length,                                   color: 'bg-indigo-600' },
          { label: 'Departments',    value: new Set(list.map(s => s.department)).size,      color: 'bg-cyan-600' },
          { label: 'Avg Semester',   value: list.length ? (list.reduce((a,s)=>a+s.semester,0)/list.length).toFixed(1) : 0, color: 'bg-emerald-500' },
          { label: 'Showing',        value: filtered.length,                               color: 'bg-violet-600' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`${color} w-10 h-10 rounded-lg flex items-center justify-center`}>
              <Users size={18} className="text-white"/>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-2xl font-bold text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Table card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
            <input className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Search by name, roll no or email…" value={search} onChange={e => setSearch(e.target.value)}/>
          </div>
          <select className="text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            value={deptFilter} onChange={e => setDept(e.target.value)}>
            {departments.map(d => <option key={d}>{d}</option>)}
          </select>
          {/* CSV upload */}
          <label className="flex items-center gap-2 px-4 py-2 border border-indigo-200 text-indigo-600 text-sm font-semibold rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer">
            <Upload size={15}/> CSV
            <input type="file" accept=".csv" className="hidden" onChange={handleCSV}/>
          </label>
          <button onClick={() => setModal('add')}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors">
            <Plus size={15}/> Add Student
          </button>
        </div>
        {csvStatus && (
          <div className="px-4 py-2 text-xs text-slate-600 bg-slate-50 border-b border-slate-100">{csvStatus}</div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                {['Name','Roll No','Department','Sem','Email','Actions'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">No students found.</td></tr>
              ) : filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-xs">
                        {s.name.split(' ').map(n=>n[0]).join('').slice(0,2)}
                      </div>
                      <span className="font-medium text-slate-800">{s.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 font-mono text-xs">{s.roll_number}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${DEPT_COLORS[s.department] ?? 'bg-slate-100 text-slate-600'}`}>
                      {s.department}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 text-center">{s.semester}</td>
                  <td className="px-4 py-3 text-slate-500">{s.email}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <a href={`mailto:${s.email}`} className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"><Mail size={14}/></a>
                      <button onClick={() => setModal(s)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-all"><Edit size={14}/></button>
                      <button onClick={() => handleDelete(s.id)} disabled={deleting === s.id}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all">
                        {deleting === s.id ? <Loader2 size={14} className="animate-spin"/> : <Trash2 size={14}/>}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
          Showing {filtered.length} of {list.length} students
        </div>
      </div>
    </div>
  )
}
