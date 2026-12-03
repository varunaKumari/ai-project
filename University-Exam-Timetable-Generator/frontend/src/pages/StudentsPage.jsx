import { useMemo, useState } from 'react'
import {
  Search, Plus, Eye, Edit, Trash2, Upload, ArrowUpDown, ArrowUp, ArrowDown, Users,
} from 'lucide-react'
import { useApi } from '../hooks/useApi'
import {
  getStudents, createStudent, updateStudent, deleteStudent, uploadStudentsCSV, getSubjects,
} from '../api/client'
import {
  Button, Card, CardHeader, Badge, Input, Select, Dialog, ConfirmDialog,
  Alert, TableContainer, Th, Td, Pagination, EmptyState, PageSkeleton,
} from '../components/ui'

const DEPARTMENTS = [
  'Computer Science',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
]

const EMPTY_FORM = {
  name: '',
  roll_number: '',
  email: '',
  department: 'Computer Science',
  semester: 1,
}

const PAGE_SIZE = 10

function StudentFormDialog({ initial, onClose, onSave }) {
  const isEdit = !!initial
  const [form, setForm]     = useState(initial ?? EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [apiErr, setApiErr] = useState('')
  const [saving, setSaving] = useState(false)

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    if (errors[k]) setErrors(e => ({ ...e, [k]: '' }))
  }

  const validate = () => {
    const next = {}
    if (!form.name.trim() || form.name.trim().length < 2) next.name = 'Enter full name (min 2 characters).'
    if (!form.roll_number.trim() || form.roll_number.trim().length < 2) next.roll_number = 'Enter a valid roll number.'
    if (!form.email.includes('@') || !form.email.split('@')[1]?.includes('.')) next.email = 'Enter a valid email address.'
    if (Number(form.semester) < 1 || Number(form.semester) > 12) next.semester = 'Semester must be between 1 and 12.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return
    setSaving(true); setApiErr('')
    try {
      await onSave({ ...form, semester: Number(form.semester) })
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
      title={isEdit ? 'Edit Student' : 'Add Student'}
      description={isEdit ? `Updating record for ${initial.roll_number}` : 'Register a new student in the academic directory.'}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
        {apiErr && <Alert tone="error">{apiErr}</Alert>}

        <Input
          label="Full Name"
          required
          value={form.name}
          error={errors.name}
          onChange={e => set('name', e.target.value)}
          placeholder="e.g. Ananya Sen"
        />
        <Input
          label="Roll Number"
          required
          disabled={isEdit}
          hint={isEdit ? 'Roll number cannot be changed after registration.' : undefined}
          value={form.roll_number}
          error={errors.roll_number}
          onChange={e => set('roll_number', e.target.value)}
          placeholder="e.g. CS-26-001"
        />
        <Input
          label="Email Address"
          type="email"
          required
          value={form.email}
          error={errors.email}
          onChange={e => set('email', e.target.value)}
          placeholder="student@iiitr.ac.in"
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

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}>
            {isEdit ? 'Save Changes' : 'Add Student'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function StudentDetailDialog({ student, subjects, onClose }) {
  const cohortSubjects = (subjects ?? []).filter(
    s => s.department === student.department && s.semester === student.semester
  )
  return (
    <Dialog
      open
      title="Student Details"
      description={`${student.name} · ${student.roll_number}`}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="p-5 space-y-5">
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Full Name</dt>
            <dd className="font-medium text-slate-900 mt-0.5">{student.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Roll Number</dt>
            <dd className="font-mono text-slate-900 mt-0.5">{student.roll_number}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Department</dt>
            <dd className="text-slate-800 mt-0.5">{student.department}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Semester</dt>
            <dd className="text-slate-800 mt-0.5">Semester {student.semester}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-slate-500">Email</dt>
            <dd className="text-slate-800 mt-0.5">{student.email}</dd>
          </div>
        </dl>

        <div className="border-t border-slate-200 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Cohort Subjects ({cohortSubjects.length})
          </h3>
          {cohortSubjects.length === 0 ? (
            <p className="text-xs text-slate-500">No subjects registered for {student.department} Semester {student.semester}.</p>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {cohortSubjects.map(sub => (
                <li key={sub.id} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span>
                    <strong className="font-mono text-blue-950 mr-2">{sub.subject_code}</strong>
                    <span className="text-slate-800">{sub.subject_name}</span>
                  </span>
                  <span className="text-slate-500">{sub.exam_duration} min</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Dialog>
  )
}

export default function StudentsPage() {
  const { data: students, loading, error, refetch } = useApi(getStudents)
  const { data: subjects } = useApi(getSubjects)

  const [search,     setSearch]     = useState('')
  const [deptFilter, setDeptFilter] = useState('All')
  const [semFilter,  setSemFilter]  = useState('All')
  const [sortField,  setSortField]  = useState('roll_number')
  const [sortAsc,    setSortAsc]    = useState(true)
  const [page,       setPage]       = useState(1)

  const [formModal,  setFormModal]  = useState(null)  // null | 'add' | student
  const [viewItem,   setViewItem]   = useState(null)
  const [deleteItem, setDeleteItem] = useState(null)
  const [deleting,   setDeleting]   = useState(false)
  const [notice,     setNotice]     = useState(null)
  const [uploading,  setUploading]  = useState(false)

  const list = useMemo(() => students ?? [], [students])
  const departments = useMemo(() => ['All', ...new Set(list.map(s => s.department))], [list])
  const semesters = useMemo(
    () => ['All', ...Array.from(new Set(list.map(s => s.semester))).sort((a, b) => a - b)],
    [list]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return list
      .filter(s => {
        if (deptFilter !== 'All' && s.department !== deptFilter) return false
        if (semFilter !== 'All' && String(s.semester) !== String(semFilter)) return false
        if (q) {
          return (
            s.name.toLowerCase().includes(q) ||
            s.roll_number.toLowerCase().includes(q) ||
            s.email.toLowerCase().includes(q)
          )
        }
        return true
      })
      .sort((a, b) => {
        const av = a[sortField]
        const bv = b[sortField]
        const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv))
        return sortAsc ? cmp : -cmp
      })
  }, [list, deptFilter, semFilter, search, sortField, sortAsc])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage   = Math.min(page, totalPages)
  const paged      = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const toggleSort = (field) => {
    if (sortField === field) setSortAsc(prev => !prev)
    else { setSortField(field); setSortAsc(true) }
  }

  const handleSave = async (form) => {
    if (formModal === 'add') {
      await createStudent(form)
      setNotice({ tone: 'success', text: `Student ${form.name} (${form.roll_number}) added.` })
    } else {
      await updateStudent(formModal.id, {
        name: form.name,
        email: form.email,
        department: form.department,
        semester: form.semester,
      })
      setNotice({ tone: 'success', text: `Student ${form.name} updated.` })
    }
    await refetch()
  }

  const confirmDelete = async () => {
    if (!deleteItem) return
    setDeleting(true)
    try {
      await deleteStudent(deleteItem.id)
      setNotice({ tone: 'success', text: `Deleted student ${deleteItem.name} (${deleteItem.roll_number}).` })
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
      const res = await uploadStudentsCSV(fd)
      const d = res.data
      setNotice({
        tone: d.rows_skipped > 0 && d.rows_inserted === 0 ? 'warning' : 'success',
        text: `CSV processed: ${d.rows_inserted} inserted, ${d.rows_skipped} skipped out of ${d.rows_processed} rows.${
          d.errors?.length ? ` First notice: ${d.errors[0]}` : ''
        }`,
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
        title="Unable to load students"
        action={<Button variant="secondary" size="sm" onClick={refetch}>Retry</Button>}
      >
        {error}
      </Alert>
    )
  }

  const SortButton = ({ field, label }) => {
    const active = sortField === field
    return (
      <button
        type="button"
        onClick={() => toggleSort(field)}
        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
      >
        <span>{label}</span>
        {active ? (
          sortAsc ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />
        ) : (
          <ArrowUpDown size={12} className="text-slate-400" aria-hidden="true" />
        )}
      </button>
    )
  }

  return (
    <div className="space-y-6">
      {formModal && (
        <StudentFormDialog
          initial={formModal === 'add' ? null : formModal}
          onClose={() => setFormModal(null)}
          onSave={handleSave}
        />
      )}
      {viewItem && (
        <StudentDetailDialog
          student={viewItem}
          subjects={subjects}
          onClose={() => setViewItem(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleteItem}
        title="Delete student record?"
        message={deleteItem ? `Are you sure you want to remove ${deleteItem.name} (${deleteItem.roll_number})? This action cannot be undone.` : ''}
        confirmLabel="Delete student"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteItem(null)}
      />

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Students</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {list.length} registered students across {new Set(list.map(s => s.department)).size} departments
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 h-9 px-3.5 text-sm font-medium bg-white text-slate-700 hover:bg-slate-50 border border-slate-300 rounded-md cursor-pointer transition-colors">
            <Upload size={14} aria-hidden="true" />
            <span>{uploading ? 'Uploading…' : 'Import CSV'}</span>
            <input
              type="file"
              accept=".csv"
              disabled={uploading}
              onChange={handleCSV}
              className="sr-only"
            />
          </label>
          <Button onClick={() => setFormModal('add')}>
            <Plus size={15} aria-hidden="true" />
            Add Student
          </Button>
        </div>
      </div>

      {notice && (
        <Alert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {/* Table Card */}
      <Card>
        <CardHeader
          title="Student Directory"
          description="Search by name, roll number, or email. CSV requires columns: name, roll_number, email, department, semester."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search students"
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1) }}
                  placeholder="Search students…"
                  className="h-9 pl-8 pr-3 text-sm border border-slate-300 rounded-md w-52 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
              </div>
              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={e => { setDeptFilter(e.target.value); setPage(1) }}
                className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {departments.map(d => <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>)}
              </select>
              <select
                aria-label="Filter by semester"
                value={semFilter}
                onChange={e => { setSemFilter(e.target.value); setPage(1) }}
                className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {semesters.map(s => <option key={s} value={s}>{s === 'All' ? 'All Semesters' : `Semester ${s}`}</option>)}
              </select>
            </div>
          }
        />

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No matching students found"
              description="Try clearing your search or filters, or add a new student record."
              action={
                list.length === 0 ? (
                  <Button onClick={() => setFormModal('add')}>Add first student</Button>
                ) : (
                  <Button variant="secondary" onClick={() => { setSearch(''); setDeptFilter('All'); setSemFilter('All') }}>
                    Reset filters
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            <TableContainer>
              <thead>
                <tr>
                  <Th aria-sort={sortField === 'roll_number' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <SortButton field="roll_number" label="Roll No" />
                  </Th>
                  <Th aria-sort={sortField === 'name' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <SortButton field="name" label="Student Name" />
                  </Th>
                  <Th aria-sort={sortField === 'department' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <SortButton field="department" label="Department" />
                  </Th>
                  <Th aria-sort={sortField === 'semester' ? (sortAsc ? 'ascending' : 'descending') : 'none'}>
                    <SortButton field="semester" label="Semester" />
                  </Th>
                  <Th>Email</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {paged.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <Td className="font-mono text-xs font-medium text-slate-900 whitespace-nowrap">{s.roll_number}</Td>
                    <Td className="font-medium text-slate-900">{s.name}</Td>
                    <Td><Badge tone="neutral" showIcon={false}>{s.department}</Badge></Td>
                    <Td className="tabular-nums">Sem {s.semester}</Td>
                    <Td className="text-slate-500">{s.email}</Td>
                    <Td className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setViewItem(s)} aria-label={`View ${s.name}`}>
                          <Eye size={13} aria-hidden="true" /> View
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setFormModal(s)} aria-label={`Edit ${s.name}`}>
                          <Edit size={13} aria-hidden="true" /> Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700 hover:bg-red-50"
                          onClick={() => setDeleteItem(s)}
                          aria-label={`Delete ${s.name}`}
                        >
                          <Trash2 size={13} aria-hidden="true" /> Delete
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableContainer>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </Card>
    </div>
  )
}
