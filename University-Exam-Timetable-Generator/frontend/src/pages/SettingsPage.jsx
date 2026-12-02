import { useEffect, useState } from 'react'
import { Save, Bell, Shield, Database, Palette, University, CheckCircle, AlertCircle, Loader2, Trash2, Sparkles } from 'lucide-react'
import {
  getConfiguration, saveConfiguration, loadSampleData, clearTimetable, checkHealth,
} from '../api/client'
import { UNIVERSITY_INFO } from '../utils/formatters'

const sections = [
  { id: 'university', label: 'Session & Config',   icon: University },
  { id: 'database',   label: 'Database & Seed',    icon: Database   },
  { id: 'notify',     label: 'Notifications',      icon: Bell       },
  { id: 'security',   label: 'Security',           icon: Shield     },
  { id: 'appearance', label: 'Appearance',         icon: Palette    },
]

const PREFS_KEY = 'iiit_raichur_exam_prefs_2026'

const DEFAULT_PREFS = {
  universityName:  UNIVERSITY_INFO.name,
  shortName:       UNIVERSITY_INFO.shortName,
  region:          UNIVERSITY_INFO.region,
  timezone:        UNIVERSITY_INFO.timezoneLabel,
  emailOnGenerate: true,
  emailOnConflict: true,
  emailOnComplete: false,
  theme:           'Light',
  accent:          'bg-indigo-600',
  sidebarStyle:    'Expanded',
}

const ToggleSwitch = ({ checked, onChange }) => (
  <button type="button" onClick={onChange}
    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${checked ? 'bg-indigo-600' : 'bg-slate-300'}`}>
    <span className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all"
      style={{ left: checked ? '1.375rem' : '0.125rem' }}/>
  </button>
)

export default function SettingsPage() {
  const [active, setActive] = useState('university')
  const [prefs, setPrefs]   = useState(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY)
      return saved ? { ...DEFAULT_PREFS, ...JSON.parse(saved) } : DEFAULT_PREFS
    } catch {
      return DEFAULT_PREFS
    }
  })
  const [sessionCfg, setSessionCfg] = useState({
    session_name:   'Academic Session 2026',
    start_date:     '2026-05-04',
    end_date:       '2026-05-18',
    start_time:     '08:00',
    end_time:       '18:00',
    slot_duration:  120,
    break_duration: 30,
  })
  const [apiHealth, setApiHealth] = useState(null)
  const [saving,    setSaving]    = useState(false)
  const [dbBusy,    setDbBusy]    = useState(false)
  const [banner,    setBanner]    = useState(null)

  useEffect(() => {
    getConfiguration()
      .then(({ data }) => {
        if (data?.length > 0) {
          const c = data[0]
          setSessionCfg({
            session_name:   c.session_name,
            start_date:     c.start_date,
            end_date:       c.end_date,
            start_time:     c.start_time,
            end_time:       c.end_time,
            slot_duration:  c.slot_duration,
            break_duration: c.break_duration,
          })
        }
      })
      .catch(() => {})

    checkHealth()
      .then(({ data }) => setApiHealth(data?.status ?? 'ok'))
      .catch(() => setApiHealth('offline'))
  }, [])

  const showBanner = (type, text) => {
    setBanner({ type, text })
    setTimeout(() => setBanner(null), 4000)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
      if (active === 'university') {
        await saveConfiguration(sessionCfg)
      }
      showBanner('success', active === 'university'
        ? 'University preferences & exam configuration saved to database!'
        : 'Preferences saved locally!')
    } catch (e) {
      showBanner('error', e.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSeed = async () => {
    setDbBusy(true)
    try {
      const { data } = await loadSampleData()
      showBanner('success', `${data.message} — ${data.students} students, ${data.subjects} subjects, ${data.classrooms} classrooms.`)
    } catch (e) {
      showBanner('error', e.message)
    } finally {
      setDbBusy(false)
    }
  }

  const handleClearTimetable = async () => {
    if (!window.confirm('Clear all generated timetable entries from the database?')) return
    setDbBusy(true)
    try {
      await clearTimetable()
      showBanner('success', 'Timetable cleared from database.')
    } catch (e) {
      showBanner('error', e.message)
    } finally {
      setDbBusy(false)
    }
  }

  return (
    <div className="flex flex-col md:flex-row gap-6">
      {/* Sidebar nav */}
      <div className="w-full md:w-56 shrink-0">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {sections.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActive(id)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium border-b border-slate-50 last:border-0 transition-all ${
                active === id
                  ? 'bg-indigo-50 text-indigo-700 border-l-4 border-l-indigo-600'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}>
              <Icon size={15}/> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 space-y-4">
        {banner && (
          <div className={`flex items-center gap-2 text-sm px-4 py-3 rounded-xl border ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}>
            {banner.type === 'success' ? <CheckCircle size={16}/> : <AlertCircle size={16}/>}
            {banner.text}
          </div>
        )}

        {active === 'university' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100">
              <h3 className="font-semibold text-slate-800">University & Active Exam Session</h3>
              <p className="text-xs text-slate-500 mt-0.5">Session dates and timings sync directly with the FastAPI backend</p>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">University Name</label>
                <input type="text" value={prefs.universityName}
                  onChange={e => setPrefs(p => ({ ...p, universityName: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Short Name</label>
                <input type="text" value={prefs.shortName}
                  onChange={e => setPrefs(p => ({ ...p, shortName: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Exam Session Name</label>
                <input type="text" value={sessionCfg.session_name}
                  onChange={e => setSessionCfg(c => ({ ...c, session_name: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Timezone</label>
                <input type="text" value={prefs.timezone}
                  onChange={e => setPrefs(p => ({ ...p, timezone: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Configured Region</label>
                <input type="text" value={prefs.region}
                  onChange={e => setPrefs(p => ({ ...p, region: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Session Start Date</label>
                <input type="date" value={sessionCfg.start_date}
                  onChange={e => setSessionCfg(c => ({ ...c, start_date: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Session End Date</label>
                <input type="date" value={sessionCfg.end_date}
                  onChange={e => setSessionCfg(c => ({ ...c, end_date: e.target.value }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"/>
              </div>
            </div>
          </div>
        )}

        {active === 'database' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-800">Backend Database Management</h3>
                <p className="text-xs text-slate-500 mt-0.5">Manage SQLite seed data and generated schedules</p>
              </div>
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                apiHealth === 'ok' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
              }`}>
                API: {apiHealth ?? 'checking…'}
              </span>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-4 bg-slate-50 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-800 text-sm">Load Sample University Dataset</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Idempotently seeds 50 students, 20 subjects, 8 classrooms, and exam configuration.
                  </p>
                </div>
                <button onClick={handleSeed} disabled={dbBusy}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors">
                  {dbBusy ? <Loader2 size={14} className="animate-spin"/> : <Sparkles size={14}/>}
                  Load Sample Data
                </button>
              </div>

              <div className="p-4 bg-rose-50 border border-rose-100 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-rose-800 text-sm">Clear Generated Timetable</p>
                  <p className="text-xs text-rose-600 mt-0.5">
                    Deletes all scheduled timetable rows while keeping students, subjects, and rooms intact.
                  </p>
                </div>
                <button onClick={handleClearTimetable} disabled={dbBusy}
                  className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors">
                  <Trash2 size={14}/> Clear Timetable
                </button>
              </div>
            </div>
          </div>
        )}

        {active === 'notify' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100"><h3 className="font-semibold text-slate-800">Notification Preferences</h3></div>
            <div className="p-5 space-y-4">
              {[
                { key: 'emailOnGenerate', label: 'Email on timetable generation',   desc: 'Send an email when a new schedule is generated' },
                { key: 'emailOnConflict', label: 'Email on conflict detection',     desc: 'Alert when scheduling conflicts are found' },
                { key: 'emailOnComplete', label: 'Email when schedule is published', desc: 'Notify when timetable is published to students' },
              ].map(({ key, label, desc }) => (
                <div key={key} className="flex items-center justify-between p-4 bg-slate-50 rounded-xl">
                  <div>
                    <p className="font-semibold text-slate-700 text-sm">{label}</p>
                    <p className="text-xs text-slate-500">{desc}</p>
                  </div>
                  <ToggleSwitch checked={prefs[key]} onChange={() => setPrefs(p => ({ ...p, [key]: !p[key] }))}/>
                </div>
              ))}
            </div>
          </div>
        )}

        {active === 'security' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100"><h3 className="font-semibold text-slate-800">Security Settings</h3></div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {['Current Password', 'New Password', 'Confirm New Password'].map((l) => (
                  <div key={l}>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">{l}</label>
                    <input type="password" placeholder="••••••••" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
                  </div>
                ))}
              </div>
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-xs font-semibold text-amber-700">Single-admin local mode is active for this university scheduler instance.</p>
              </div>
            </div>
          </div>
        )}

        {active === 'appearance' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
            <div className="p-5 border-b border-slate-100"><h3 className="font-semibold text-slate-800">Appearance</h3></div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Theme</label>
                <div className="flex gap-3">
                  {['Light', 'Dark', 'System'].map(t => (
                    <button key={t} type="button" onClick={() => setPrefs(p => ({ ...p, theme: t }))}
                      className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-all ${
                        prefs.theme === t ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}>{t}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Accent Colour</label>
                <div className="flex gap-2">
                  {['bg-indigo-600', 'bg-cyan-600', 'bg-violet-600', 'bg-emerald-600', 'bg-rose-600'].map(c => (
                    <button key={c} type="button" onClick={() => setPrefs(p => ({ ...p, accent: c }))}
                      className={`w-8 h-8 rounded-full ${c} ring-offset-2 ${prefs.accent === c ? 'ring-2 ring-indigo-600' : ''}`}/>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Sidebar Style</label>
                <div className="flex gap-3">
                  {['Expanded', 'Compact'].map(s => (
                    <button key={s} type="button" onClick={() => setPrefs(p => ({ ...p, sidebarStyle: s }))}
                      className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-all ${
                        prefs.sidebarStyle === s ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}>{s}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Save button */}
        {active !== 'database' && (
          <div className="flex justify-end">
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 font-semibold rounded-lg transition-all text-sm bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white">
              {saving ? <Loader2 size={15} className="animate-spin"/> : <Save size={15}/>}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
