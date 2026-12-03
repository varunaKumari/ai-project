import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  Database,
  Globe,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  Shield,
  Trash2,
} from 'lucide-react'
import {
  checkHealth,
  clearTimetable,
  getConfiguration,
  loadSampleData,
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
  Input,
  PageSkeleton,
} from '../components/ui'
import { UNIVERSITY_INFO, formatDateDDMMYYYY } from '../utils/formatters'

const PREFS_KEY = 'iiit_raichur_exam_prefs_2026'

function readLocalPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState(null)
  const [configForm, setConfigForm] = useState({
    session_name: UNIVERSITY_INFO.sessionLabel,
    start_date: '2026-05-11',
    end_date: '2026-05-22',
    start_time: '09:00',
    end_time: '17:00',
    slot_duration: 120,
    break_duration: 30,
  })
  const [configErrors, setConfigErrors] = useState({})
  const [savingConfig, setSavingConfig] = useState(false)

  const [prefs, setPrefs] = useState(() => ({
    conflictAlerts: true,
    strictISTDisplay: true,
    compactTables: false,
    ...(readLocalPrefs() || {}),
  }))

  const [seeding, setSeeding] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [notice, setNotice] = useState(null)

  const loadSettings = useCallback(async () => {
    try {
      const [healthRaw, cfgRaw] = await Promise.all([
        checkHealth().catch(() => ({ data: { status: 'unreachable' } })),
        getConfiguration(),
      ])
      const healthRes = healthRaw?.data ?? healthRaw
      const cfgList = cfgRaw?.data ?? cfgRaw ?? []
      setHealth(healthRes)
      const sorted = [...cfgList].sort((a, b) => b.id - a.id)
      if (sorted.length > 0) {
        const active = sorted[0]
        setConfigForm({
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
        title: 'Failed to load settings',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  const handleSaveSession = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!configForm.session_name.trim()) errs.session_name = 'Session name is required.'
    if (!configForm.start_date) errs.start_date = 'Start date is required.'
    if (!configForm.end_date || configForm.end_date < configForm.start_date) {
      errs.end_date = 'End date must be on or after start date.'
    }
    setConfigErrors(errs)
    if (Object.keys(errs).length > 0) return

    setSavingConfig(true)
    setNotice(null)
    try {
      await saveConfiguration({
        ...configForm,
        session_name: configForm.session_name.trim(),
        slot_duration: Number(configForm.slot_duration),
        break_duration: Number(configForm.break_duration),
      })
      setNotice({
        tone: 'success',
        title: 'Session settings updated',
        message: `Saved active session window ${formatDateDDMMYYYY(configForm.start_date)} – ${formatDateDDMMYYYY(configForm.end_date)}.`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to save session settings',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setSavingConfig(false)
    }
  }

  const handleTogglePref = (key, value) => {
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors cleanly
    }
    setNotice({
      tone: 'info',
      title: 'Preference saved',
      message: 'Workspace UI preference updated in browser storage.',
    })
  }

  const handleLoadSample = async () => {
    setSeeding(true)
    setNotice(null)
    try {
      const raw = await loadSampleData()
      const res = raw?.data ?? raw
      setNotice({
        tone: 'success',
        title: 'IIIT Raichur sample dataset loaded',
        message: `Loaded ${res.students ?? 0} students, ${res.subjects ?? 0} subjects, and ${res.classrooms ?? 0} classrooms into SQLite.`,
      })
      await loadSettings()
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to load sample dataset',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setSeeding(false)
    }
  }

  const handleClearTimetable = async () => {
    setClearing(true)
    try {
      await clearTimetable()
      setConfirmClear(false)
      setNotice({
        tone: 'info',
        title: 'Timetable cleared',
        message: 'Removed generated examination assignments while keeping students, subjects, and classrooms.',
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to clear timetable',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setClearing(false)
    }
  }

  if (loading) return <PageSkeleton />

  const apiHealthy = health?.status === 'ok' || health?.status === 'healthy'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">System Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Institutional identity, session defaults, database utilities, and workspace preferences for{' '}
          {UNIVERSITY_INFO.name}.
        </p>
      </div>

      {notice && (
        <Alert tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader
            title="Institution Identity"
            description="Configured academic metadata across UI and exports."
          />
          <CardBody className="space-y-3 text-sm">
            {[
              { label: 'University', value: UNIVERSITY_INFO.name },
              { label: 'Short Name', value: UNIVERSITY_INFO.shortName },
              { label: 'Academic Session', value: UNIVERSITY_INFO.session },
              { label: 'Configured Region', value: UNIVERSITY_INFO.region },
              { label: 'Timezone', value: UNIVERSITY_INFO.timezoneLabel },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-b-0"
              >
                <span className="text-xs text-slate-500">{row.label}</span>
                <span className="text-xs font-medium text-slate-900 text-right">{row.value}</span>
              </div>
            ))}

            <div className="pt-2 flex items-center justify-between">
              <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                <Globe size={13} aria-hidden="true" /> Backend API Status
              </span>
              <Badge tone={apiHealthy ? 'success' : 'error'}>
                {apiHealthy ? 'Connected' : health?.status || 'Offline'}
              </Badge>
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Default Session Configuration"
            description="Quick update for active session name and date window."
          />
          <CardBody>
            <form onSubmit={handleSaveSession} noValidate className="space-y-4">
              <Input
                label="Session Name"
                required
                value={configForm.session_name}
                onChange={(e) => setConfigForm({ ...configForm, session_name: e.target.value })}
                error={configErrors.session_name}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Start Date"
                  type="date"
                  required
                  value={configForm.start_date}
                  onChange={(e) => setConfigForm({ ...configForm, start_date: e.target.value })}
                  error={configErrors.start_date}
                />
                <Input
                  label="End Date"
                  type="date"
                  required
                  value={configForm.end_date}
                  onChange={(e) => setConfigForm({ ...configForm, end_date: e.target.value })}
                  error={configErrors.end_date}
                />
              </div>
              <div className="flex justify-end pt-2 border-t border-slate-100">
                <Button type="submit" loading={savingConfig}>
                  <Save size={14} aria-hidden="true" /> Save Session Settings
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Database & Sample Dataset"
            description="Manage SQLite academic records and scheduled timetables."
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                  <Database size={14} className="text-slate-500" aria-hidden="true" />
                  Load IIIT Raichur Sample Dataset
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Populates realistic students, subjects, classrooms, and Session 2026 config if needed.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleLoadSample} loading={seeding}>
                <RefreshCw size={14} aria-hidden="true" /> Load Dataset
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-red-200 bg-red-50/40">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                  <Shield size={14} className="text-red-700" aria-hidden="true" />
                  Clear Generated Timetable
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Deletes all scheduled exam slots from SQLite without deleting students or subjects.
                </p>
              </div>
              <Button variant="danger" size="sm" onClick={() => setConfirmClear(true)}>
                <Trash2 size={14} aria-hidden="true" /> Clear Timetable
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Workspace & Display Preferences"
            description="Local browser preferences for administrator workflows."
          />
          <CardBody className="space-y-3">
            {[
              {
                key: 'conflictAlerts',
                label: 'Show live conflict alerts in header notification tray',
                desc: 'Checks current timetable integrity via GET /api/timetable/conflicts.',
              },
              {
                key: 'strictISTDisplay',
                label: 'Display 24-hour Asia/Kolkata (IST) suffixes',
                desc: 'Shows explicit IST timezone indicators across schedule tables and exports.',
              },
              {
                key: 'compactTables',
                label: 'Prefer compact table row density',
                desc: 'Reduces vertical row padding when reviewing large cohorts.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-start justify-between gap-4 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
                    <SettingsIcon size={13} className="text-slate-400" aria-hidden="true" />
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key])}
                  onChange={(e) => handleTogglePref(item.key, e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-950 focus:ring-blue-900"
                />
              </label>
            ))}

            <div className="pt-1 text-xs text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-700" aria-hidden="true" />
              Preferences are stored locally and applied immediately.
            </div>
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear Generated Timetable"
        message="Are you sure you want to delete all generated timetable entries from the database?"
        confirmLabel="Clear Timetable"
        loading={clearing}
        onConfirm={handleClearTimetable}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  )
}
