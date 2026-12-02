import { useState } from 'react'
import { Plus, Edit, Trash2, Building2, Users, CheckCircle, XCircle, X, Loader2, AlertCircle } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { getClassrooms, createClassroom, updateClassroom, deleteClassroom, toggleAvailability } from '../api/client'

const TYPE_COLORS = {
  'Exam Hall':    'bg-indigo-100 text-indigo-700',
  'Classroom':    'bg-cyan-100 text-cyan-700',
  'Computer Lab': 'bg-violet-100 text-violet-700',
  'Seminar Hall': 'bg-amber-100 text-amber-700',
  'Laboratory':   'bg-emerald-100 text-emerald-700',
}

const EMPTY = { room_number: '', building: '', capacity: 50, availability: true, room_type: 'Classroom', facilities: '' }

function ClassroomModal({ initial, onClose, onSave }) {
  const isEdit = !!initial
  const [form, setForm]     = useState(initial ?? EMPTY)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault(); setSaving(true); setErr('')
    try { await onSave(form); onClose() }
    catch (e) { setErr(e.message) }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h2 className="font-bold text-slate-800">{isEdit ? 'Edit Classroom' : 'Add Classroom'}</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg"><X size={18}/></button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {err && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Room Number</label>
              <input required value={form.room_number} onChange={e => set('room_number', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Capacity</label>
              <input type="number" min={1} required value={form.capacity} onChange={e => set('capacity', +e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Building</label>
            <input required value={form.building} onChange={e => set('building', e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Room Type</label>
            <select value={form.room_type} onChange={e => set('room_type', e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white">
              {Object.keys(TYPE_COLORS).map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">Facilities (comma-separated)</label>
            <input value={form.facilities} onChange={e => set('facilities', e.target.value)} placeholder="AC, Projector, WiFi"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={form.availability} onChange={e => set('availability', e.target.checked)} className="w-4 h-4 accent-indigo-600"/>
            <span className="text-sm font-medium text-slate-700">Available for exams</span>
          </label>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-600 text-sm font-semibold rounded-lg hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-slate-300 flex items-center justify-center gap-2">
              {saving && <Loader2 size={14} className="animate-spin"/>}
              {isEdit ? 'Save Changes' : 'Add Classroom'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function ClassroomsPage() {
  const { data: classrooms, loading, error, refetch } = useApi(getClassrooms)
  const [filter, setFilter]   = useState('All')
  const [modal, setModal]     = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [toggling, setToggling] = useState(null)

  const list = classrooms ?? []
  const types = ['All', ...new Set(list.map(c => c.room_type).filter(Boolean))]
  const filtered = list.filter(c => filter === 'All' || c.room_type === filter)

  const handleSave = async (form) => {
    if (modal === 'add') await createClassroom(form)
    else await updateClassroom(modal.id, form)
    await refetch()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this classroom?')) return
    setDeleting(id)
    try { await deleteClassroom(id); await refetch() }
    catch (e) { alert(e.message) }
    finally { setDeleting(null) }
  }

  const handleToggle = async (id) => {
    setToggling(id)
    try { await toggleAvailability(id); await refetch() }
    catch (e) { alert(e.message) }
    finally { setToggling(null) }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><Loader2 size={32} className="animate-spin text-indigo-600"/></div>

  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to load classrooms</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-5">
      {modal && (
        <ClassroomModal
          initial={modal === 'add' ? null : modal}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Rooms',    value: list.length,                              color: 'bg-indigo-600' },
          { label: 'Available',      value: list.filter(c=>c.availability).length,    color: 'bg-emerald-500' },
          { label: 'Unavailable',    value: list.filter(c=>!c.availability).length,   color: 'bg-rose-500' },
          { label: 'Total Capacity', value: list.reduce((a,c)=>a+c.capacity,0),       color: 'bg-cyan-600' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`${color} w-10 h-10 rounded-lg flex items-center justify-center`}>
              <Building2 size={18} className="text-white"/>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-2xl font-bold text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-1 bg-white border border-slate-200 rounded-lg p-1">
          {types.map(t => (
            <button key={t} onClick={() => setFilter(t)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${filter===t?'bg-indigo-600 text-white shadow':'text-slate-600 hover:bg-slate-100'}`}>
              {t}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <button onClick={() => setModal('add')}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors">
            <Plus size={15}/> Add Room
          </button>
        </div>
      </div>

      {/* Grid cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.length === 0 ? (
          <div className="col-span-3 text-center py-16 text-slate-400">No classrooms found.</div>
        ) : filtered.map(room => (
          <div key={room.id} className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow p-5">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h4 className="font-bold text-slate-800 text-base">{room.room_number}</h4>
                <p className="text-xs text-slate-500 mt-0.5">{room.building}</p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${TYPE_COLORS[room.room_type]??'bg-slate-100 text-slate-600'}`}>
                  {room.room_type ?? 'Classroom'}
                </span>
                <span className={`flex items-center gap-1 text-xs font-semibold ${room.availability?'text-emerald-600':'text-rose-500'}`}>
                  {room.availability ? <CheckCircle size={12}/> : <XCircle size={12}/>}
                  {room.availability ? 'Available' : 'Unavailable'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-3">
              <Users size={14} className="text-slate-400"/>
              Capacity: <span className="text-indigo-600">{room.capacity} seats</span>
            </div>

            {room.facilities && (
              <div className="flex flex-wrap gap-1.5 mb-4">
                {room.facilities.split(',').map(f => f.trim()).filter(Boolean).map(f => (
                  <span key={f} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{f}</span>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <button onClick={() => setModal(room)}
                className="flex-1 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50 transition-colors flex items-center justify-center gap-1">
                <Edit size={12}/> Edit
              </button>
              <button onClick={() => handleToggle(room.id)} disabled={toggling === room.id}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1 ${
                  room.availability
                    ? 'text-rose-600 border border-rose-200 hover:bg-rose-50'
                    : 'text-emerald-600 border border-emerald-200 hover:bg-emerald-50'
                }`}>
                {toggling === room.id ? <Loader2 size={12} className="animate-spin"/> : null}
                {room.availability ? 'Mark Unavailable' : 'Mark Available'}
              </button>
              <button onClick={() => handleDelete(room.id)} disabled={deleting === room.id}
                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg transition-colors">
                {deleting === room.id ? <Loader2 size={12} className="animate-spin"/> : <Trash2 size={12}/>}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
