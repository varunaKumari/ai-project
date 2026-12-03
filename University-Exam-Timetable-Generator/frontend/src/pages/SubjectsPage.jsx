import { useMemo, useState } from 'react'
import { Search, Plus, Edit, Trash2, Users, Upload, BookOpen } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import {
  getSubjects, createSubject, updateSubject, deleteSubject, uploadSubjectsCSV, getStudents,
} from '../api/client'
import {
  Button, Card, CardHeader, Badge, Input, Select, Dialog, ConfirmDialog,
  Alert, TableContainer, Th, Td, EmptyState, PageSkeleton,
} from '../components/ui'

const DEPARTMENTS = [
  'Computer Science',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
]

const EMPTY = {
  subject_code: '',
  subject_name: '',
  department: 'Computer Science',
  semester: 1,
  exam_duration: 120,
  enrolled_students: 0,
  credits: 3,
  instructor: '',
}

function SubjectFormDialog({ initial, onClose, onSave }) {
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
    if (!form.subject_code.trim() || form.subject_code.trim().length < 2) next.subject_code = 'Enter subject code (e.g. CS-401).'
    if (!form.subject_name.trim() || form.subject_name.trim().length < 2) next.subject_name = 'Enter subject name.'
    if (Number(form.semester) < 1 || Number(form.semester) > 12) next.semester = 'Semester must be 1–12.'
    if (Number(form.exam_duration) < 30 || Number(form.exam_duration) > 480) next.exam_duration = 'Duration must be 30–480 minutes.'
    if (Number(form.enrolled_students) < 0) next.enrolled_students = 'Enrollment cannot be negative.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true); setApiErr('')
    try {
      await onSave({
        ...form,
        semester: Number(form.semester),
        exam_duration: Number(form.exam_duration),
        enrolled_students: Number(form.enrolled_students),
        credits: Number(form.credits),
      })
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
      title={isEdit ? 'Edit Subject' : 'Add Subject'}
      description={isEdit ? `Editing ${initial.subject_code}` : 'Create an examination subject and set its duration and enrollment.'}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
        {apiErr && <Alert tone="error">{apiErr}</Alert>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Subject Code"
            required
            disabled={isEdit}
            value={form.subject_code}
            error={errors.subject_code}
            onChange={e => set('subject_code', e.target.value.toUpperCase())}
            placeholder="e.g. CS-401"
          />
          <Input
            label="Credits"
            type="number"
            min={1}
            max={6}
            value={form.credits}
            onChange={e => set('credits', e.target.value)}
          />
        </div>

        <Input
          label="Subject Name"
          required
          value={form.subject_name}
          error={errors.subject_name}
          onChange={e => set('subject_name', e.target.value)}
          placeholder="e.g. Artificial Intelligence"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Department"
            required
            value={form.department}
            onChange={e => set('department', e.target.value)}
          >
            {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
          </Select>
          <Input
            label="Semester"
            type="number"
            min={1}
            max={12}
            required
            value={form.semester}
            error={errors.semester}
            onChange={e => set('semester', e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Exam Duration (minutes)"
            type="number"
            min={30}
            max={480}
            required
            value={form.exam_duration}
            error={errors.exam_duration}
            onChange={e => set('exam_duration', e.target.value)}
          />
          <Input
            label="Enrolled Students"
            type="number"
            min={0}
            required
            value={form.enrolled_students}
            error={errors.enrolled_students}
            onChange={e => set('enrolled_students', e.target.value)}
          />
        </div>

        <Input
          label="Faculty Instructor"
          value={form.instructor ?? ''}
          onChange={e => set('instructor', e.target.value)}
          placeholder="e.g. Dr. Asad Ali"
        />

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}>
            {isEdit ? 'Save Changes' : 'Add Subject'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function EnrollmentDialog({ subject, onClose, onUpdateCount }) {
  const { data: students, loading } = useApi(getStudents)
  const [count,  setCount]  = useState(subject.enrolled_students)
  const [saving, setSaving] = useState(false)
  const [err,    setErr]    = useState('')

  const cohort = (students ?? []).filter(
    s => s.department === subject.department && s.semester === subject.semester
  )

  const handleSave = async (e) => {
    e.preventDefault()
    if (Number(count) < 0) {
      setErr('Enrollment count cannot be negative.')
      return
    }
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
    <Dialog
      open
      title="Manage Enrolled Students"
      description={`${subject.subject_code} · ${subject.subject_name} (${subject.department}, Semester ${subject.semester})`}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="p-5 space-y-5">
        <form onSubmit={handleSave} className="space-y-3 pb-4 border-b border-slate-200">
          {err && <Alert tone="error">{err}</Alert>}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-44">
              <Input
                label="Exam Seat Enrollment Count"
                type="number"
                min={0}
                required
                value={count}
                onChange={e => setCount(e.target.value)}
                hint="Determines minimum classroom capacity needed during scheduling."
              />
            </div>
            <Button
              variant="secondary"
              onClick={() => setCount(cohort.length)}
              title="Set enrollment to matching student directory count"
            >
              Sync Cohort ({cohort.length})
            </Button>
            <Button type="submit" loading={saving}>Update</Button>
          </div>
        </form>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Students in Cohort ({cohort.length})
          </h3>
          {loading ? (
            <p className="text-xs text-slate-500 py-4">Loading cohort directory…</p>
          ) : cohort.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No individual student records match {subject.department} Semester {subject.semester}.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-60 overflow-y-auto">
              {cohort.map(st => (
                <li key={st.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-medium text-slate-900">{st.name}</span>
                    <span className="text-slate-500 font-mono ml-2">{st.roll_number}</span>
                  </div>
                  <span className="text-slate-500 truncate">{st.email}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export default function SubjectsPage() {
  const { data: subjects, loading, error, refetch } = useApi(getSubjects)
  const [search,     setSearch]     = useState('')
  const [deptFilter, setDeptFilter] = useState('All')
  const [formModal,  setFormModal]  = useState(null)
  const [enrollSubj, setEnrollSubj] = useState(null)
  const [deleteItem, setDeleteItem] = useState(null)
  const [deleting,   setDeleting]   = useState(false)
  const [uploading,  setUploading]  = useState(false)
  const [notice,     setNotice]     = useState(null)

  const list = useMemo(() => subjects ?? [], [subjects])
  const depts = useMemo(() => ['All', ...new Set(list.map(s => s.department))], [list])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return list.filter(s => (
      (deptFilter === 'All' || s.department === deptFilter) &&
      (!q ||
        s.subject_name.toLowerCase().includes(q) ||
        s.subject_code.toLowerCase().includes(q) ||
        (s.instructor ?? '').toLowerCase().includes(q))
    ))
  }, [list, deptFilter, search])

  const handleSave = async (form) => {
    if (formModal === 'add') {
      await createSubject(form)
      setNotice({ tone: 'success', text: `Subject ${form.subject_code} added.` })
    } else {
      await updateSubject(formModal.id, { ...form })
      setNotice({ tone: 'success', text: `Subject ${formModal.subject_code} updated.` })
    }
    await refetch()
  }

  const handleUpdateEnrollment = async (id, enrolled_students) => {
    await updateSubject(id, { enrolled_students })
    setNotice({ tone: 'success', text: `Updated enrollment count to ${enrolled_students}.` })
    await refetch()
  }

  const confirmDelete = async () => {
    if (!deleteItem) return
    setDeleting(true)
    try {
      await deleteSubject(deleteItem.id)
      setNotice({ tone: 'success', text: `Deleted subject ${deleteItem.subject_code}.` })
      setDeleteItem(null)
      await refetch()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setDeleting(false)
    }
  }

  const handleCSV = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    setUploading(true)
    setNotice(null)
    try {
      const res = await uploadSubjectsCSV(fd)
      const d = res.data
      setNotice({
        tone: d.rows_skipped > 0 && d.rows_inserted === 0 ? 'warning' : 'success',
        text: `CSV processed: ${d.rows_inserted} inserted, ${d.rows_skipped} skipped out of ${d.rows_processed} rows.`,
      })
      await refetch()
    } catch (err) {
      setNotice({ tone: 'error', text: `CSV upload failed: ${err.message}` })
    } finally {
      setUploading(false)
    }
  }

  if (loading) return <PageSkeleton />

  if (error) {
    return (
      <Alert
        tone="error"
        title="Unable to load subjects"
        action={<Button variant="secondary" size="sm" onClick={refetch}>Retry</Button>}
      >
        {error}
      </Alert>
    )
  }

  return (
    <div className="space-y-6">
      {formModal && (
        <SubjectFormDialog
          initial={formModal === 'add' ? null : formModal}
          onClose={() => setFormModal(null)}
          onSave={handleSave}
        />
      )}
      {enrollSubj && (
        <EnrollmentDialog
          subject={enrollSubj}
          onClose={() => setEnrollSubj(null)}
          onUpdateCount={handleUpdateEnrollment}
        />
      )}
      <ConfirmDialog
        open={!!deleteItem}
        title="Delete subject?"
        message={deleteItem ? `Delete ${deleteItem.subject_code} (${deleteItem.subject_name})? Any associated scheduling constraints will also be removed.` : ''}
        confirmLabel="Delete subject"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteItem(null)}
      />

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Subjects</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {list.length} examination subjects · {list.reduce((a, s) => a + s.enrolled_students, 0)} total enrollments
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 h-9 px-3.5 text-sm font-medium bg-white text-slate-700 hover:bg-slate-50 border border-slate-300 rounded-md cursor-pointer transition-colors">
            <Upload size={14} aria-hidden="true" />
            <span>{uploading ? 'Uploading…' : 'Import CSV'}</span>
            <input type="file" accept=".csv" disabled={uploading} onChange={handleCSV} className="sr-only" />
          </label>
          <Button onClick={() => setFormModal('add')}>
            <Plus size={15} aria-hidden="true" /> Add Subject
          </Button>
        </div>
      </div>

      {notice && (
        <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Subject Catalogue"
          description="Course codes, examination durations, and enrolled seat counts"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search subjects"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search subjects…"
                  className="h-9 pl-8 pr-3 text-sm border border-slate-300 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>
              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={e => setDeptFilter(e.target.value)}
                className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {depts.map(d => <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>)}
              </select>
            </div>
          }
        />

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BookOpen}
              title="No matching subjects found"
              description="Adjust your search filter or add a new subject."
              action={
                list.length === 0 ? (
                  <Button onClick={() => setFormModal('add')}>Add first subject</Button>
                ) : (
                  <Button variant="secondary" onClick={() => { setSearch(''); setDeptFilter('All') }}>Reset filters</Button>
                )
              }
            />
          </div>
        ) : (
          <TableContainer>
            <thead>
              <tr>
                <Th>Code</Th>
                <Th>Subject Name</Th>
                <Th>Department</Th>
                <Th>Sem</Th>
                <Th>Enrollment</Th>
                <Th>Duration</Th>
                <Th>Instructor</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                  <Td className="font-mono text-xs font-semibold text-blue-950 whitespace-nowrap">{s.subject_code}</Td>
                  <Td className="font-medium text-slate-900">{s.subject_name}</Td>
                  <Td><Badge tone="neutral" showIcon={false}>{s.department}</Badge></Td>
                  <Td className="tabular-nums">Sem {s.semester}</Td>
                  <Td className="tabular-nums font-medium text-slate-900">{s.enrolled_students} students</Td>
                  <Td className="tabular-nums whitespace-nowrap">{s.exam_duration} min</Td>
                  <Td className="text-slate-500 text-xs">{s.instructor ?? '—'}</Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEnrollSubj(s)} aria-label={`Manage enrollment for ${s.subject_code}`}>
                        <Users size={13} aria-hidden="true" /> Enrollment
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setFormModal(s)} aria-label={`Edit ${s.subject_code}`}>
                        <Edit size={13} aria-hidden="true" /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-700 hover:bg-red-50"
                        onClick={() => setDeleteItem(s)}
                        aria-label={`Delete ${s.subject_code}`}
                      >
                        <Trash2 size={13} aria-hidden="true" /> Delete
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableContainer>
        )}
      </Card>
    </div>
  )
}
