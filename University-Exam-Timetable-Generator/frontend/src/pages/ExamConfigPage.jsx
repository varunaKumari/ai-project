import { useCallback, useEffect, useMemo, useState } from 'react'
import { Calendar, Clock, Plus, RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react'
import {
  createConstraint,
  deleteConstraint,
  getConfiguration,
  getConstraints,
  getSubjects,
  saveConfiguration,
} from '../api/client'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Input,
  PageSkeleton,
  Select,
  TableContainer,
  Td,
  Th,
  Tooltip,
} from '../components/ui'
import {
  UNIVERSITY_INFO,
  formatDateDDMMYYYY,
  formatDateTimeIST,
} from '../utils/formatters'

const DEFAULT_FORM = {
  session_name: UNIVERSITY_INFO.sessionLabel,
  start_date: '2026-05-11',
  end_date: '2026-05-22',
  start_time: '09:00',
  end_time: '17:00',
  slot_duration: 120,
  break_duration: 30,
}

const CONSTRAINT_LABELS = {
  must_be_on: { label: 'Fixed Date / Time', tone: 'info' },
  not_on: { label: 'Blocked Date', tone: 'warning' },
  preferred_time: { label: 'Fixed Start Time', tone: 'neutral' },
  preferred_room: { label: 'Preferred Room', tone: 'neutral' },
  no_clashes: { label: 'No Clashes', tone: 'success' },
}

function toMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return NaN
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function fromMinutes(total) {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function computeDailySlots(startTime, endTime, slotDuration, breakDuration) {
  const startMin = toMinutes(startTime)
  const endMin = toMinutes(endTime)
  const dur = Number(slotDuration)
  const brk = Number(breakDuration)
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || dur < 30 || brk < 0) return []
  if (endMin <= startMin) return []

  const slots = []
  let cur = startMin
  while (cur + dur <= endMin && slots.length < 12) {
    slots.push({
      start: fromMinutes(cur),
      end: fromMinutes(cur + dur),
      session: cur < 12 * 60 ? 'Morning' : cur < 16 * 60 ? 'Afternoon' : 'Evening',
    })
    cur += dur + brk
  }
  return slots
}

function countDaysInclusive(startDate, endDate) {
  if (!startDate || !endDate || endDate < startDate) return 0
  const s = new Date(`${startDate}T00:00:00Z`)
  const e = new Date(`${endDate}T00:00:00Z`)
  const diff = Math.round((e - s) / 86400000) + 1
  return Number.isFinite(diff) && diff > 0 ? diff : 0
}

export default function ExamConfigPage() {
  const [configs, setConfigs] = useState([])
  const [constraints, setConstraints] = useState([])
  const [subjects, setSubjects] = useState([])
  const [loading, setLoading] = useState(true)

  const [form, setForm] = useState(DEFAULT_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [savingConfig, setSavingConfig] = useState(false)

  const [constraintForm, setConstraintForm] = useState({
    subject_id: '',
    constraint_type: 'must_be_on',
    required_date: '',
    required_time: '',
    description: '',
  })
  const [constraintErrors, setConstraintErrors] = useState({})
  const [savingConstraint, setSavingConstraint] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deletingConstraint, setDeletingConstraint] = useState(false)
  const [notice, setNotice] = useState(null)

  const loadData = useCallback(async () => {
    try {
      const [cfgRes, cstRes, subjRes] = await Promise.all([
        getConfiguration(),
        getConstraints(),
        getSubjects(),
      ])
      const cfgList = cfgRes?.data ?? cfgRes ?? []
      const cstList = cstRes?.data ?? cstRes ?? []
      const subjList = subjRes?.data ?? subjRes ?? []
      const sortedCfgs = [...cfgList].sort((a, b) => b.id - a.id)
      setConfigs(sortedCfgs)
      setConstraints(cstList)
      setSubjects(subjList)
      if (sortedCfgs.length > 0) {
        const active = sortedCfgs[0]
        setForm({
          session_name: active.session_name || UNIVERSITY_INFO.sessionLabel,
          start_date: active.start_date,
          end_date: active.end_date,
          start_time: active.start_time,
          end_time: active.end_time,
          slot_duration: active.slot_duration,
          break_duration: active.break_duration,
        })
      }
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to load configuration',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const dailySlots = useMemo(
    () => computeDailySlots(form.start_time, form.end_time, form.slot_duration, form.break_duration),
    [form.start_time, form.end_time, form.slot_duration, form.break_duration],
  )

  const examDaysCount = useMemo(
    () => countDaysInclusive(form.start_date, form.end_date),
    [form.start_date, form.end_date],
  )

  const subjectMap = useMemo(() => {
    const map = new Map()
    subjects.forEach((s) => map.set(s.id, s))
    return map
  }, [subjects])

  const validateConfig = () => {
    const errors = {}
    if (!form.session_name.trim()) {
      errors.session_name = 'Session name is required.'
    }
    if (!form.start_date) {
      errors.start_date = 'Start date is required.'
    }
    if (!form.end_date) {
      errors.end_date = 'End date is required.'
    } else if (form.start_date && form.end_date < form.start_date) {
      errors.end_date = 'End date must be on or after the start date.'
    }

    const sMin = toMinutes(form.start_time)
    const eMin = toMinutes(form.end_time)
    if (!Number.isFinite(sMin)) errors.start_time = 'Valid start time (HH:MM) is required.'
    if (!Number.isFinite(eMin)) {
      errors.end_time = 'Valid end time (HH:MM) is required.'
    } else if (Number.isFinite(sMin) && eMin <= sMin) {
      errors.end_time = 'End time must be after daily start time.'
    }

    const dur = Number(form.slot_duration)
    if (!Number.isFinite(dur) || dur < 30 || dur > 480) {
      errors.slot_duration = 'Slot duration must be between 30 and 480 minutes.'
    } else if (Number.isFinite(sMin) && Number.isFinite(eMin) && eMin - sMin < dur) {
      errors.slot_duration = 'Slot duration exceeds the daily examination window.'
    }

    const brk = Number(form.break_duration)
    if (!Number.isFinite(brk) || brk < 0 || brk > 120) {
      errors.break_duration = 'Break duration must be between 0 and 120 minutes.'
    }

    setFormErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSaveConfig = async (e) => {
    e.preventDefault()
    if (!validateConfig()) return
    setSavingConfig(true)
    setNotice(null)
    try {
      await saveConfiguration({
        session_name: form.session_name.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
        start_time: form.start_time,
        end_time: form.end_time,
        slot_duration: Number(form.slot_duration),
        break_duration: Number(form.break_duration),
      })
      await loadData()
      setNotice({
        tone: 'success',
        title: 'Exam configuration saved',
        message: `Active window updated to ${formatDateDDMMYYYY(form.start_date)} – ${formatDateDDMMYYYY(form.end_date)} (${dailySlots.length} daily IST slots).`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Could not save configuration',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setSavingConfig(false)
    }
  }

  const handleAddConstraint = async (e) => {
    e.preventDefault()
    const errors = {}
    if (!constraintForm.subject_id) {
      errors.subject_id = 'Select a subject.'
    }
    if (
      (constraintForm.constraint_type === 'must_be_on' || constraintForm.constraint_type === 'not_on') &&
      !constraintForm.required_date
    ) {
      errors.required_date = 'Date is required for this constraint type.'
    }
    if (constraintForm.constraint_type === 'preferred_time' && !constraintForm.required_time) {
      errors.required_time = 'Time is required for a fixed start time rule.'
    }
    if (
      constraintForm.required_date &&
      form.start_date &&
      form.end_date &&
      (constraintForm.required_date < form.start_date || constraintForm.required_date > form.end_date)
    ) {
      errors.required_date = `Date must lie within ${formatDateDDMMYYYY(form.start_date)} – ${formatDateDDMMYYYY(form.end_date)}.`
    }

    setConstraintErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSavingConstraint(true)
    setNotice(null)
    try {
      await createConstraint({
        subject_id: Number(constraintForm.subject_id),
        constraint_type: constraintForm.constraint_type,
        required_date: constraintForm.required_date || null,
        required_time: constraintForm.required_time || null,
        description: constraintForm.description.trim() || null,
      })
      setConstraintForm({
        subject_id: '',
        constraint_type: 'must_be_on',
        required_date: '',
        required_time: '',
        description: '',
      })
      await loadData()
      setNotice({
        tone: 'success',
        title: 'Scheduling constraint added',
        message: 'The CSP domain builder will enforce this rule during timetable generation.',
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to add constraint',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setSavingConstraint(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeletingConstraint(true)
    try {
      await deleteConstraint(deleteTarget.id)
      setDeleteTarget(null)
      await loadData()
      setNotice({
        tone: 'info',
        title: 'Constraint removed',
        message: 'Re-generate the timetable to apply updated domains.',
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Delete failed',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setDeletingConstraint(false)
    }
  }

  if (loading) return <PageSkeleton />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Exam Configuration</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Define examination dates, daily IST time windows, and subject-level hard constraints for{' '}
            {UNIVERSITY_INFO.shortName}.
          </p>
        </div>
        <Badge tone="info">{UNIVERSITY_INFO.timezoneLabel}</Badge>
      </div>

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title="Examination Window & Slot Structure"
              description="CSP solver builds candidate time slots strictly within this window."
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setForm(DEFAULT_FORM)
                    setFormErrors({})
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" /> Reset Defaults
                </Button>
              }
            />
            <CardBody>
              <form onSubmit={handleSaveConfig} noValidate className="space-y-4">
                <Input
                  label="Academic Session Name"
                  required
                  value={form.session_name}
                  onChange={(e) => setForm({ ...form, session_name: e.target.value })}
                  error={formErrors.session_name}
                  placeholder="e.g. Academic Session 2026"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="First Exam Date"
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    error={formErrors.start_date}
                    hint={form.start_date ? `Formatted: ${formatDateDDMMYYYY(form.start_date)}` : undefined}
                  />
                  <Input
                    label="Last Exam Date"
                    type="date"
                    required
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    error={formErrors.end_date}
                    hint={form.end_date ? `Formatted: ${formatDateDDMMYYYY(form.end_date)}` : undefined}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Daily Start Time (IST)"
                    type="time"
                    required
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    error={formErrors.start_time}
                  />
                  <Input
                    label="Daily End Time (IST)"
                    type="time"
                    required
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                    error={formErrors.end_time}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Base Slot Duration (minutes)"
                    type="number"
                    min={30}
                    max={480}
                    required
                    value={form.slot_duration}
                    onChange={(e) => setForm({ ...form, slot_duration: e.target.value })}
                    error={formErrors.slot_duration}
                    hint="30–480 min. Individual subject durations are still enforced."
                  />
                  <Input
                    label="Turnaround Break (minutes)"
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={form.break_duration}
                    onChange={(e) => setForm({ ...form, break_duration: e.target.value })}
                    error={formErrors.break_duration}
                    hint="Buffer between consecutive examinations in a room."
                  />
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Total horizon: <strong className="text-slate-800">{examDaysCount} days</strong> &bull;{' '}
                    <strong className="text-slate-800">{dailySlots.length} daily slots</strong> &bull;{' '}
                    <strong className="text-slate-800">{examDaysCount * dailySlots.length} date-slot pairs</strong>
                  </span>
                  <Button type="submit" loading={savingConfig}>
                    <Save size={15} aria-hidden="true" /> Save Configuration
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Generated Daily Slots (IST)"
            description="Live preview of 24-hour examination windows."
          />
          <CardBody className="space-y-3">
            {dailySlots.length === 0 ? (
              <Alert tone="warning" title="No valid slots">
                Check that daily end time minus start time fits at least one slot duration.
              </Alert>
            ) : (
              <ul className="space-y-2" aria-label="Daily examination time slots">
                {dailySlots.map((slot, idx) => (
                  <li
                    key={`${slot.start}-${slot.end}`}
                    className="flex items-center justify-between px-3 py-2.5 rounded-md border border-slate-200 bg-slate-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <Clock size={14} className="text-slate-500" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-medium text-slate-900 tabular-nums">
                          {slot.start} – {slot.end} IST
                        </p>
                        <p className="text-xs text-slate-500">Slot {idx + 1}</p>
                      </div>
                    </div>
                    <Badge tone="neutral" showIcon={false}>
                      {slot.session}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 space-y-1">
              <div className="flex items-center justify-between">
                <span>Configured date range</span>
                <span className="font-medium text-slate-700 tabular-nums">
                  {formatDateDDMMYYYY(form.start_date)} – {formatDateDDMMYYYY(form.end_date)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Region / Timezone</span>
                <span className="font-medium text-slate-700">Asia/Kolkata</span>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-1.5">
              Subject Scheduling Constraints
              <Tooltip
                label="How constraints affect CSP domains"
                text="Hard constraints restrict a subject's CSP domain prior to backtracking search: fixing a date/time or excluding specific dates."
              />
            </span>
          }
          description="Pin fixed examination dates or block unavailable dates for specific subjects."
        />
        <CardBody className="space-y-5">
          <form onSubmit={handleAddConstraint} noValidate className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
            <div className="md:col-span-3">
              <Select
                label="Subject"
                required
                value={constraintForm.subject_id}
                onChange={(e) => setConstraintForm({ ...constraintForm, subject_id: e.target.value })}
                error={constraintErrors.subject_id}
              >
                <option value="">Select subject...</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject_code} — {s.subject_name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select
                label="Rule Type"
                value={constraintForm.constraint_type}
                onChange={(e) => setConstraintForm({ ...constraintForm, constraint_type: e.target.value })}
              >
                <option value="must_be_on">Must Be On Date</option>
                <option value="not_on">Block Date</option>
                <option value="preferred_time">Fixed Start Time</option>
              </Select>
            </div>
            <div className="md:col-span-2">
              <Input
                label="Date"
                type="date"
                value={constraintForm.required_date}
                onChange={(e) => setConstraintForm({ ...constraintForm, required_date: e.target.value })}
                error={constraintErrors.required_date}
                disabled={constraintForm.constraint_type === 'preferred_time'}
              />
            </div>
            <div className="md:col-span-2">
              <Input
                label="Start Time (IST)"
                type="time"
                value={constraintForm.required_time}
                onChange={(e) => setConstraintForm({ ...constraintForm, required_time: e.target.value })}
                error={constraintErrors.required_time}
                disabled={constraintForm.constraint_type === 'not_on'}
              />
            </div>
            <div className="md:col-span-2">
              <Input
                label="Notes"
                value={constraintForm.description}
                onChange={(e) => setConstraintForm({ ...constraintForm, description: e.target.value })}
                placeholder="Reason (optional)"
              />
            </div>
            <div className="md:col-span-1 md:pt-5">
              <Button type="submit" loading={savingConstraint} className="w-full">
                <Plus size={15} aria-hidden="true" /> Add
              </Button>
            </div>
          </form>

          {constraints.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No subject-specific constraints"
              description="All subjects can be scheduled on any valid date and slot within the session window."
            />
          ) : (
            <TableContainer className="border border-slate-200 rounded-lg">
              <thead>
                <tr>
                  <Th>Subject</Th>
                  <Th>Rule Type</Th>
                  <Th>Date (DD-MM-YYYY)</Th>
                  <Th>Time (IST)</Th>
                  <Th>Notes</Th>
                  <Th className="text-right">Action</Th>
                </tr>
              </thead>
              <tbody>
                {constraints.map((c) => {
                  const subj = subjectMap.get(c.subject_id)
                  const meta = CONSTRAINT_LABELS[c.constraint_type] ?? { label: c.constraint_type, tone: 'neutral' }
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <Td className="font-medium text-slate-900">
                        {subj ? `${subj.subject_code} — ${subj.subject_name}` : `Subject #${c.subject_id}`}
                      </Td>
                      <Td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </Td>
                      <Td className="tabular-nums">
                        {c.required_date ? formatDateDDMMYYYY(c.required_date) : '—'}
                      </Td>
                      <Td className="tabular-nums">
                        {c.required_time ? `${c.required_time} IST` : '—'}
                      </Td>
                      <Td className="text-slate-500">{c.description || '—'}</Td>
                      <Td className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(c)}
                          aria-label={`Delete constraint for ${subj?.subject_code ?? c.subject_id}`}
                        >
                          <Trash2 size={14} className="text-red-700" aria-hidden="true" />
                        </Button>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </TableContainer>
          )}
        </CardBody>
      </Card>

      {configs.length > 0 && (
        <Card>
          <CardHeader
            title="Configuration History"
            description="Previously saved examination session windows (most recent record is active)."
          />
          <TableContainer>
            <thead>
              <tr>
                <Th>Session</Th>
                <Th>Date Window</Th>
                <Th>Daily Hours (IST)</Th>
                <Th>Slot / Break</Th>
                <Th>Saved At</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {configs.slice(0, 5).map((cfg, idx) => (
                <tr key={cfg.id} className="hover:bg-slate-50/60">
                  <Td className="font-medium text-slate-900">{cfg.session_name}</Td>
                  <Td className="tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar size={13} className="text-slate-400" aria-hidden="true" />
                      {formatDateDDMMYYYY(cfg.start_date)} – {formatDateDDMMYYYY(cfg.end_date)}
                    </span>
                  </Td>
                  <Td className="tabular-nums">
                    {cfg.start_time} – {cfg.end_time} IST
                  </Td>
                  <Td className="tabular-nums">
                    {cfg.slot_duration}m / {cfg.break_duration}m
                  </Td>
                  <Td className="text-xs text-slate-500 tabular-nums">
                    {formatDateTimeIST(cfg.updated_at || cfg.created_at)}
                  </Td>
                  <Td>
                    {idx === 0 ? <Badge tone="info">Active</Badge> : <Badge tone="neutral">Archived</Badge>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableContainer>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Scheduling Constraint"
        message="Are you sure you want to delete this subject constraint? You will need to re-run the timetable generator for changes to take effect."
        confirmLabel="Remove Constraint"
        loading={deletingConstraint}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
