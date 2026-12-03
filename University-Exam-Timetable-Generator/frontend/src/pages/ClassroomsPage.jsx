import { useMemo, useState } from 'react'
import { Plus, Edit, Trash2, Building2 } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import {
  getClassrooms, createClassroom, updateClassroom, deleteClassroom, toggleAvailability, getSubjects,
} from '../api/client'
import {
  Button, Card, CardHeader, Badge, Input, Select, Dialog, ConfirmDialog,
  Alert, TableContainer, Th, Td, EmptyState, PageSkeleton,
} from '../components/ui'

const ROOM_TYPES = ['Exam Hall', 'Classroom', 'Computer Lab', 'Seminar Hall', 'Laboratory']
const EMPTY = {
  room_number: '',
  building: '',
  capacity: 60,
  availability: true,
  room_type: 'Classroom',
  facilities: '',
}

function ClassroomFormDialog({ initial, onClose, onSave }) {
  const isEdit = !!initial
  const [form, setForm]     = useState(initial ?? EMPTY)
  const [errors, setErrors] = useState({})
  const [apiErr, setApiErr] = useState('')
  const [saving, setSaving] = useState(false)

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    if (errors[k]) setErrors(e => ({ ...e, [k]: '' }))
  }

  const validate = () => {
    const next = {}
    if (!form.room_number.trim()) next.room_number = 'Enter room number.'
    if (!form.building.trim()) next.building = 'Enter building name.'
    if (Number(form.capacity) < 1 || Number(form.capacity) > 2000) next.capacity = 'Capacity must be 1–2000.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true); setApiErr('')
    try {
      await onSave({ ...form, capacity: Number(form.capacity) })
      onClose()
    } catch (err) {
      setApiErr(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      title={isEdit ? 'Edit Classroom' : 'Add Classroom'}
      description={isEdit ? `Editing ${initial.room_number}` : 'Register an examination hall or classroom with seating capacity.'}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
        {apiErr && <Alert tone="error">{apiErr}</Alert>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Room Number"
            required
            disabled={isEdit}
            value={form.room_number}
            error={errors.room_number}
            onChange={e => set('room_number', e.target.value)}
            placeholder="e.g. LH-101"
          />
          <Input
            label="Seating Capacity"
            type="number"
            min={1}
            max={2000}
            required
            value={form.capacity}
            error={errors.capacity}
            onChange={e => set('capacity', e.target.value)}
          />
        </div>

        <Input
          label="Building"
          required
          value={form.building}
          error={errors.building}
          onChange={e => set('building', e.target.value)}
          placeholder="e.g. Academic Block"
        />

        <Select
          label="Room Type"
          value={form.room_type ?? 'Classroom'}
          onChange={e => set('room_type', e.target.value)}
        >
          {ROOM_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </Select>

        <Input
          label="Facilities"
          value={form.facilities ?? ''}
          onChange={e => set('facilities', e.target.value)}
          placeholder="AC, CCTV, Projector"
          hint="Comma-separated list of facilities."
        />

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={form.availability}
            onChange={e => set('availability', e.target.checked)}
            className="w-4 h-4 accent-blue-950 rounded"
          />
          <span>Available for examination scheduling</span>
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}>
            {isEdit ? 'Save Changes' : 'Add Classroom'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export default function ClassroomsPage() {
  const { data: classrooms, loading, error, refetch } = useApi(getClassrooms)
  const { data: subjects } = useApi(getSubjects)

  const [typeFilter, setTypeFilter] = useState('All')
  const [formModal,  setFormModal]  = useState(null)
  const [deleteItem, setDeleteItem] = useState(null)
  const [deleting,   setDeleting]   = useState(false)
  const [toggling,   setToggling]   = useState(null)
  const [notice,     setNotice]     = useState(null)

  const list = useMemo(() => classrooms ?? [], [classrooms])
  const subjList = useMemo(() => subjects ?? [], [subjects])
  const types = useMemo(() => ['All', ...new Set(list.map(c => c.room_type).filter(Boolean))], [list])
  const filtered = useMemo(
    () => list.filter(c => typeFilter === 'All' || c.room_type === typeFilter),
    [list, typeFilter]
  )

  // Capacity diagnostics against subject enrollments
  const maxAvailableCap = useMemo(() => {
    const avail = list.filter(c => c.availability)
    return avail.length ? Math.max(...avail.map(c => c.capacity)) : 0
  }, [list])
  const minSubjEnrollment = useMemo(
    () => (subjList.length ? Math.min(...subjList.map(s => s.enrolled_students)) : 0),
    [subjList]
  )
  const unservedSubjects = useMemo(
    () => subjList.filter(s => s.enrolled_students > maxAvailableCap),
    [subjList, maxAvailableCap]
  )

  const handleSave = async (form) => {
    if (formModal === 'add') {
      await createClassroom(form)
      setNotice({ tone: 'success', text: `Classroom ${form.room_number} added.` })
    } else {
      await updateClassroom(formModal.id, form)
      setNotice({ tone: 'success', text: `Classroom ${formModal.room_number} updated.` })
    }
    await refetch()
  }

  const handleToggle = async (room) => {
    setToggling(room.id)
    try {
      await toggleAvailability(room.id)
      setNotice({
        tone: 'info',
        text: `${room.room_number} marked as ${room.availability ? 'Unavailable' : 'Available'}.`,
      })
      await refetch()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setToggling(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleteItem) return
    setDeleting(true)
    try {
      await deleteClassroom(deleteItem.id)
      setNotice({ tone: 'success', text: `Deleted classroom ${deleteItem.room_number}.` })
      setDeleteItem(null)
      await refetch()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setDeleting(false)
    }
  }

  if (loading) return <PageSkeleton />

  if (error) {
    return (
      <Alert
        tone="error"
        title="Unable to load classrooms"
        action={<Button variant="secondary" size="sm" onClick={refetch}>Retry</Button>}
      >
        {error}
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      {formModal && (
        <ClassroomFormDialog
          initial={formModal === 'add' ? null : formModal}
          onClose={() => setFormModal(null)}
          onSave={handleSave}
        />
      )}
      <ConfirmDialog
        open={!!deleteItem}
        title="Delete classroom?"
        message={deleteItem ? `Remove ${deleteItem.room_number} (${deleteItem.building})? Any scheduled exams assigned to this room should be regenerated.` : ''}
        confirmLabel="Delete classroom"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteItem(null)}
      />

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Classrooms</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {list.filter(c => c.availability).length} of {list.length} rooms available ·{' '}
            {list.filter(c => c.availability).reduce((a, c) => a + c.capacity, 0)} available seats
          </p>
        </div>
        <Button onClick={() => setFormModal('add')}>
          <Plus size={15} aria-hidden="true" /> Add Classroom
        </Button>
      </div>

      {notice && (
        <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {unservedSubjects.length > 0 && (
        <Alert tone="warning" title="Insufficient classroom capacity detected">
          {unservedSubjects.map(s => `${s.subject_code} (${s.enrolled_students} students)`).join(', ')}{' '}
          exceeds the largest available room capacity ({maxAvailableCap} seats). Increase room capacity or make a larger hall available.
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Room Inventory & Capacity"
          description="Rooms marked Unavailable are excluded by the CSP solver."
          action={
            <select
              aria-label="Filter by room type"
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
            >
              {types.map(t => <option key={t} value={t}>{t === 'All' ? 'All Room Types' : t}</option>)}
            </select>
          }
        />

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Building2}
              title="No classrooms found"
              description="Add examination halls or classrooms so exams can be scheduled."
              action={<Button onClick={() => setFormModal('add')}>Add Classroom</Button>}
            />
          </div>
        ) : (
          <TableContainer>
            <thead>
              <tr>
                <Th>Room Number</Th>
                <Th>Building</Th>
                <Th>Type</Th>
                <Th>Capacity</Th>
                <Th>Availability</Th>
                <Th>Capacity Fit</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(room => {
                const tooSmallForAll = subjList.length > 0 && room.capacity < minSubjEnrollment
                const eligibleCount = subjList.filter(s => s.enrolled_students <= room.capacity).length
                return (
                  <tr key={room.id} className="hover:bg-slate-50/70 transition-colors">
                    <Td className="font-mono text-xs font-semibold text-slate-900">{room.room_number}</Td>
                    <Td className="text-slate-700">{room.building}</Td>
                    <Td><Badge tone="neutral" showIcon={false}>{room.room_type ?? 'Classroom'}</Badge></Td>
                    <Td className="tabular-nums font-medium text-slate-900">{room.capacity} seats</Td>
                    <Td>
                      {room.availability ? (
                        <Badge tone="success">Available</Badge>
                      ) : (
                        <Badge tone="error">Unavailable</Badge>
                      )}
                    </Td>
                    <Td className="text-xs">
                      {!room.availability ? (
                        <span className="text-slate-400">Excluded from scheduling</span>
                      ) : tooSmallForAll ? (
                        <Badge tone="warning">Too small (&lt; {minSubjEnrollment} seats)</Badge>
                      ) : (
                        <span className="text-slate-600">Fits {eligibleCount} / {subjList.length} subjects</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={toggling === room.id}
                          onClick={() => handleToggle(room)}
                        >
                          {room.availability ? 'Set Unavailable' : 'Set Available'}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setFormModal(room)} aria-label={`Edit ${room.room_number}`}>
                          <Edit size={13} aria-hidden="true" /> Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700 hover:bg-red-50"
                          onClick={() => setDeleteItem(room)}
                          aria-label={`Delete ${room.room_number}`}
                        >
                          <Trash2 size={13} aria-hidden="true" /> Delete
                        </Button>
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </TableContainer>
        )}
      </Card>
    </div>
  )
}
