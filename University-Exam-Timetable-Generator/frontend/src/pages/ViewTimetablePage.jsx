import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarDays, Clock, Users, Building2, Loader2, AlertCircle, RefreshCw,
  Search, X, Printer, FileSpreadsheet, FileText, FileDown, CheckCircle, GraduationCap,
} from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { exportTimetableFile, getTimetable } from '../api/client'
import {
  UNIVERSITY_INFO,
  formatDateDDMMYYYY,
  formatDateTimeIST,
  getWeekdayIST,
  getWeekStartDDMMYYYY,
} from '../utils/formatters'

const STATUS_COLORS = {
  scheduled: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  pending:   'bg-amber-100  text-amber-700  border-amber-200',
  confirmed: 'bg-indigo-100 text-indigo-700 border-indigo-200',
}

const DEPT_BG = {
  'Computer Science':       'bg-indigo-600',
  'Electrical Engineering': 'bg-cyan-600',
  'Mechanical Engineering': 'bg-amber-600',
  'Civil Engineering':      'bg-emerald-600',
}

function getDeptBg(dept) { return DEPT_BG[dept] ?? 'bg-slate-600' }

export default function ViewTimetablePage() {
  const [searchParams] = useSearchParams()
  const { data: entries, loading, error, refetch } = useApi(getTimetable)
  const [view,            setView]            = useState('daily')   // daily | weekly | classroom | table
  const [search,          setSearch]          = useState(() => searchParams.get('q') ?? '')
  const [dateFilter,      setDateFilter]      = useState('All')
  const [subjectFilter,   setSubjectFilter]   = useState('All')
  const [classroomFilter, setClassroomFilter] = useState('All')
  const [exporting,       setExporting]       = useState(null)      // 'pdf' | 'excel' | 'csv' | null
  const [notice,          setNotice]          = useState(null)

  useEffect(() => {
    const qParam = searchParams.get('q')
    if (qParam !== null) setSearch(qParam)
  }, [searchParams])

  const list = useMemo(() => entries ?? [], [entries])

  const dates = useMemo(
    () => ['All', ...Array.from(new Set(list.map(e => e.exam_date))).sort()],
    [list],
  )
  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(list.map(e => e.subject?.subject_code).filter(Boolean))).sort()],
    [list],
  )
  const classrooms = useMemo(
    () => ['All', ...Array.from(new Set(list.map(e => e.classroom?.room_number).filter(Boolean))).sort()],
    [list],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return list
      .filter(e => {
        if (dateFilter !== 'All' && e.exam_date !== dateFilter) return false
        if (subjectFilter !== 'All' && e.subject?.subject_code !== subjectFilter) return false
        if (classroomFilter !== 'All' && e.classroom?.room_number !== classroomFilter) return false
        if (q) {
          const hay = [
            e.subject?.subject_code,
            e.subject?.subject_name,
            e.subject?.department,
            e.subject?.instructor,
            e.classroom?.room_number,
            e.classroom?.building,
            e.exam_date,
            formatDateDDMMYYYY(e.exam_date),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (
        a.exam_date.localeCompare(b.exam_date) ||
        a.start_time.localeCompare(b.start_time) ||
        (a.subject?.subject_code ?? '').localeCompare(b.subject?.subject_code ?? '')
      ))
  }, [list, dateFilter, subjectFilter, classroomFilter, search])

  const groupedByDate = useMemo(() => {
    const map = {}
    for (const e of filtered) {
      if (!map[e.exam_date]) map[e.exam_date] = []
      map[e.exam_date].push(e)
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [filtered])

  const groupedByWeek = useMemo(() => {
    const map = {}
    for (const e of filtered) {
      const wk = getWeekStartDDMMYYYY(e.exam_date)
      if (!map[wk]) map[wk] = []
      map[wk].push(e)
    }
    return Object.entries(map)
  }, [filtered])

  const groupedByClassroom = useMemo(() => {
    const map = {}
    for (const e of filtered) {
      const key = e.classroom
        ? `${e.classroom.room_number} — ${e.classroom.building} (Cap ${e.classroom.capacity})`
        : `Room #${e.classroom_id}`
      if (!map[key]) map[key] = []
      map[key].push(e)
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [filtered])

  const clearFilters = () => {
    setSearch('')
    setDateFilter('All')
    setSubjectFilter('All')
    setClassroomFilter('All')
  }

  const handleExport = async (format) => {
    setExporting(format)
    setNotice(null)
    try {
      const params = {}
      if (dateFilter !== 'All') params.exam_date = dateFilter
      if (subjectFilter !== 'All') params.subject_code = subjectFilter
      if (classroomFilter !== 'All') params.room_number = classroomFilter
      if (search.trim()) params.search = search.trim()

      const res = await exportTimetableFile(format, params)
      const ext = format === 'excel' ? 'xlsx' : format
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `IIIT_Raichur_Exam_Timetable_2026.${ext}`
      a.click()
      URL.revokeObjectURL(url)
      setNotice({ type: 'success', text: `Exported timetable as ${format.toUpperCase()} cleanly.` })
    } catch (err) {
      setNotice({ type: 'error', text: err.message || `Failed to export ${format.toUpperCase()}.` })
    } finally {
      setExporting(null)
      setTimeout(() => setNotice(null), 4000)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  if (loading) return <div className="flex items-center justify-center h-64"><Loader2 size={32} className="animate-spin text-indigo-600"/></div>

  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to load timetable</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  if (list.length === 0) return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center">
      <CalendarDays size={40} className="text-amber-400 mx-auto mb-3"/>
      <h3 className="font-bold text-amber-800 text-lg">No Timetable Generated Yet</h3>
      <p className="text-amber-700 text-sm mt-1">
        Go to <strong>Generate Timetable</strong> to run the AI CSP solver for {UNIVERSITY_INFO.shortName} ({UNIVERSITY_INFO.sessionLabel}).
      </p>
    </div>
  )

  const hasFilters = search || dateFilter !== 'All' || subjectFilter !== 'All' || classroomFilter !== 'All'

  return (
    <div className="space-y-5">
      {/* Official IIIT Raichur Header (always visible including print) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-slate-900 rounded-xl flex items-center justify-center shrink-0">
            <GraduationCap size={22} className="text-white"/>
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base md:text-lg">{UNIVERSITY_INFO.name}</h2>
            <p className="text-xs text-indigo-700 font-semibold">
              Examination Timetable — {UNIVERSITY_INFO.sessionLabel} · {UNIVERSITY_INFO.timezoneLabel}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right text-xs text-slate-500">
          <p className="font-semibold text-slate-700">Region: {UNIVERSITY_INFO.region}</p>
          <p>Printed/Viewed: {formatDateTimeIST(new Date())}</p>
        </div>
      </div>

      {notice && (
        <div className={`no-print flex items-center gap-2 text-sm px-4 py-3 rounded-xl border ${
          notice.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : 'bg-rose-50 border-rose-200 text-rose-700'
        }`}>
          {notice.type === 'success' ? <CheckCircle size={16}/> : <AlertCircle size={16}/>}
          {notice.text}
        </div>
      )}

      {/* Summary */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Scheduled', value: list.length,                                                   color: 'bg-indigo-600' },
          { label: 'Exam Days',       value: new Set(list.map(e => e.exam_date)).size,                     color: 'bg-cyan-600' },
          { label: 'Rooms Used',      value: new Set(list.map(e => e.classroom_id)).size,                  color: 'bg-emerald-500' },
          { label: 'Total Students',  value: list.reduce((a, e) => a + (e.subject?.enrolled_students ?? 0), 0), color: 'bg-violet-600' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`${color} w-10 h-10 rounded-lg flex items-center justify-center`}>
              <CalendarDays size={18} className="text-white"/>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-2xl font-bold text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search + Multi-Filter + Export Toolbar */}
      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by code, subject, department, room, instructor, DD-MM-YYYY…"
              className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select value={dateFilter} onChange={e => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {dates.map(d => (
              <option key={d} value={d}>{d === 'All' ? 'All Dates' : formatDateDDMMYYYY(d)}</option>
            ))}
          </select>

          <select value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {subjects.map(s => <option key={s} value={s}>{s === 'All' ? 'All Subjects' : s}</option>)}
          </select>

          <select value={classroomFilter} onChange={e => setClassroomFilter(e.target.value)}
            aria-label="Filter by classroom"
            className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {classrooms.map(r => <option key={r} value={r}>{r === 'All' ? 'All Classrooms' : r}</option>)}
          </select>

          {hasFilters && (
            <button onClick={clearFilters}
              className="flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors">
              <X size={13}/> Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 items-center justify-between pt-2 border-t border-slate-100">
          {/* Schedule view tabs: Daily / Weekly / Classroom / Table */}
          <div className="flex border border-slate-200 rounded-lg overflow-hidden bg-white">
            {[
              ['daily',     'Daily'],
              ['weekly',    'Weekly'],
              ['classroom', 'Classroom-wise'],
              ['table',     'Table'],
            ].map(([id, label]) => (
              <button key={id} onClick={() => setView(id)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                  view === id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                }`}>
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center ml-auto">
            <span className="text-xs text-slate-500 mr-1">{filtered.length} of {list.length} exams</span>
            <button onClick={refetch} className="p-2 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 text-slate-500" title="Refresh">
              <RefreshCw size={14}/>
            </button>
            <button onClick={() => handleExport('pdf')} disabled={!!exporting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors">
              {exporting === 'pdf' ? <Loader2 size={13} className="animate-spin"/> : <FileText size={13}/>}
              Export PDF
            </button>
            <button onClick={() => handleExport('excel')} disabled={!!exporting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors">
              {exporting === 'excel' ? <Loader2 size={13} className="animate-spin"/> : <FileSpreadsheet size={13}/>}
              Export Excel
            </button>
            <button onClick={() => handleExport('csv')} disabled={!!exporting}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg transition-colors">
              {exporting === 'csv' ? <Loader2 size={13} className="animate-spin"/> : <FileDown size={13}/>}
              Export CSV
            </button>
            <button onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg transition-colors">
              <Printer size={13}/> Print
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          No scheduled exams match the current search or filters.
        </div>
      ) : view === 'daily' ? (
        <div className="space-y-4">
          {groupedByDate.map(([date, dayEntries]) => (
            <div key={date} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-100 flex items-center gap-3">
                <CalendarDays size={16} className="text-indigo-600"/>
                <span className="font-bold text-slate-800">{formatDateDDMMYYYY(date)}</span>
                <span className="text-xs text-slate-500">({getWeekdayIST(date)})</span>
                <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-semibold ml-auto">
                  {dayEntries.length} exam{dayEntries.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {dayEntries.map(e => (
                  <div key={e.id} className={`${getDeptBg(e.subject?.department)} rounded-xl p-3.5 text-white`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-sm">{e.subject?.subject_code ?? '—'}</p>
                      <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full">Sem {e.subject?.semester ?? '—'}</span>
                    </div>
                    <p className="text-xs opacity-95 truncate mt-0.5 font-medium">{e.subject?.subject_name ?? '—'}</p>
                    <div className="flex items-center gap-3 mt-2 text-xs opacity-90">
                      <span className="flex items-center gap-1"><Clock size={11}/>{e.start_time}–{e.end_time} IST</span>
                      <span className="flex items-center gap-1"><Building2 size={11}/>{e.classroom?.room_number ?? '—'}</span>
                    </div>
                    <div className="flex items-center justify-between mt-1 text-xs opacity-85">
                      <span className="flex items-center gap-1"><Users size={11}/>{e.subject?.enrolled_students ?? 0} students</span>
                      <span className="truncate max-w-[140px]">{e.subject?.department ?? ''}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : view === 'weekly' ? (
        <div className="space-y-4">
          {groupedByWeek.map(([weekStart, weekEntries], idx) => (
            <div key={weekStart} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarDays size={16} className="text-indigo-600"/>
                  <span className="font-bold text-slate-800">Week {idx + 1} (Starting {weekStart})</span>
                </div>
                <span className="text-xs bg-indigo-100 text-indigo-700 px-2.5 py-0.5 rounded-full font-semibold">
                  {weekEntries.length} exams
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-100 text-xs text-slate-500">
                      <th className="text-left px-4 py-2.5">Date (DD-MM-YYYY)</th>
                      <th className="text-left px-4 py-2.5">Day</th>
                      <th className="text-left px-4 py-2.5">Time (IST)</th>
                      <th className="text-left px-4 py-2.5">Subject</th>
                      <th className="text-left px-4 py-2.5">Classroom</th>
                      <th className="text-left px-4 py-2.5">Students</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {weekEntries.map(e => (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{formatDateDDMMYYYY(e.exam_date)}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-600">{getWeekdayIST(e.exam_date)}</td>
                        <td className="px-4 py-2.5 text-xs font-mono text-slate-700">{e.start_time}–{e.end_time} IST</td>
                        <td className="px-4 py-2.5">
                          <span className="font-mono text-xs font-bold text-indigo-700 mr-2">{e.subject?.subject_code}</span>
                          <span className="text-slate-800">{e.subject?.subject_name}</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600">{e.classroom?.room_number} ({e.classroom?.building})</td>
                        <td className="px-4 py-2.5 text-xs font-semibold text-slate-700">{e.subject?.enrolled_students ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : view === 'classroom' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {groupedByClassroom.map(([roomLabel, roomEntries]) => (
            <div key={roomLabel} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 size={16} className="text-indigo-600 shrink-0"/>
                  <span className="font-bold text-slate-800 text-sm truncate">{roomLabel}</span>
                </div>
                <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-semibold shrink-0">
                  {roomEntries.length} exams
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {roomEntries.map(e => (
                  <div key={e.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700">{e.subject?.subject_code}</span>
                        <span className="text-sm font-medium text-slate-800 truncate">{e.subject?.subject_name}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {e.subject?.department} · Sem {e.subject?.semester} · {e.subject?.enrolled_students ?? 0} students
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-slate-700">{formatDateDDMMYYYY(e.exam_date)}</p>
                      <p className="text-xs font-mono text-slate-500">{e.start_time}–{e.end_time} IST</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Code', 'Subject', 'Dept', 'Exam Date (DD-MM-YYYY)', 'Time (IST)', 'Classroom', 'Students', 'Status'].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map(e => (
                  <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-indigo-700 font-semibold">{e.subject?.subject_code ?? '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-800 max-w-48 truncate">{e.subject?.subject_name ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{e.subject?.department ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-700 font-mono text-xs">{formatDateDDMMYYYY(e.exam_date)}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono text-xs">{e.start_time}–{e.end_time} IST</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{e.classroom?.room_number ?? '—'} ({e.classroom?.building ?? ''})</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-slate-600"><Users size={12}/>{e.subject?.enrolled_students ?? 0}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${STATUS_COLORS[e.status] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {e.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
            Showing {filtered.length} of {list.length} entries
          </div>
        </div>
      )}
    </div>
  )
}
