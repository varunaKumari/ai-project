import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2,
  Calendar,
  CalendarDays,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Search,
  Table as TableIcon,
} from 'lucide-react'
import { exportTimetableFile, getTimetable } from '../api/client'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  PageSkeleton,
  Select,
  TableContainer,
  Td,
  Th,
} from '../components/ui'
import {
  UNIVERSITY_INFO,
  formatDateDDMMYYYY,
  formatDateShortDDMM,
  getWeekStartDDMMYYYY,
  getWeekdayIST,
} from '../utils/formatters'

const VIEW_TABS = [
  { id: 'table', label: 'Table', icon: TableIcon },
  { id: 'daily', label: 'Daily', icon: Calendar },
  { id: 'weekly', label: 'Weekly', icon: CalendarDays },
  { id: 'classroom', label: 'Classroom-wise', icon: Building2 },
]

function getSessionLabel(startTime) {
  if (!startTime) return 'Session'
  const hour = Number(startTime.split(':')[0])
  if (hour < 12) return 'Morning'
  if (hour < 16) return 'Afternoon'
  return 'Evening'
}

export default function ViewTimetablePage() {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState('table')

  const [search, setSearch] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [subjectFilter, setSubjectFilter] = useState('')
  const [roomFilter, setRoomFilter] = useState('')

  const [exporting, setExporting] = useState('')
  const [notice, setNotice] = useState(null)

  const loadTimetable = useCallback(async () => {
    try {
      const raw = await getTimetable()
      const data = raw?.data ?? raw ?? []
      const sorted = [...data].sort((a, b) => {
        if (a.exam_date !== b.exam_date) return a.exam_date.localeCompare(b.exam_date)
        if (a.start_time !== b.start_time) return a.start_time.localeCompare(b.start_time)
        return (a.subject?.subject_code ?? '').localeCompare(b.subject?.subject_code ?? '')
      })
      setEntries(sorted)
    } catch (err) {
      setNotice({
        tone: 'error',
        title: 'Failed to load timetable',
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTimetable()
  }, [loadTimetable])

  const filterOptions = useMemo(() => {
    const dates = [...new Set(entries.map((e) => e.exam_date))].sort()
    const subjects = [
      ...new Map(
        entries
          .filter((e) => e.subject)
          .map((e) => [e.subject.subject_code, { code: e.subject.subject_code, name: e.subject.subject_name }]),
      ).values(),
    ].sort((a, b) => a.code.localeCompare(b.code))
    const rooms = [
      ...new Map(
        entries
          .filter((e) => e.classroom)
          .map((e) => [
            e.classroom.room_number,
            { room_number: e.classroom.room_number, building: e.classroom.building },
          ]),
      ).values(),
    ].sort((a, b) => a.room_number.localeCompare(b.room_number))
    return { dates, subjects, rooms }
  }, [entries])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entries.filter((item) => {
      if (dateFilter && item.exam_date !== dateFilter) return false
      if (subjectFilter && item.subject?.subject_code !== subjectFilter) return false
      if (roomFilter && item.classroom?.room_number !== roomFilter) return false
      if (q) {
        const hay = [
          item.subject?.subject_code,
          item.subject?.subject_name,
          item.subject?.department,
          item.classroom?.room_number,
          item.classroom?.building,
          formatDateDDMMYYYY(item.exam_date),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [entries, dateFilter, subjectFilter, roomFilter, search])

  const byDate = useMemo(() => {
    const map = new Map()
    filtered.forEach((item) => {
      if (!map.has(item.exam_date)) map.set(item.exam_date, [])
      map.get(item.exam_date).push(item)
    })
    return [...map.entries()]
  }, [filtered])

  const byWeek = useMemo(() => {
    const map = new Map()
    filtered.forEach((item) => {
      const wk = getWeekStartDDMMYYYY(item.exam_date)
      if (!map.has(wk)) map.set(wk, new Map())
      const dayMap = map.get(wk)
      if (!dayMap.has(item.exam_date)) dayMap.set(item.exam_date, [])
      dayMap.get(item.exam_date).push(item)
    })
    return [...map.entries()].map(([weekLabel, dayMap]) => ({
      weekLabel,
      days: [...dayMap.entries()],
    }))
  }, [filtered])

  const byRoom = useMemo(() => {
    const map = new Map()
    filtered.forEach((item) => {
      const key = item.classroom?.room_number || `Room #${item.classroom_id}`
      if (!map.has(key)) {
        map.set(key, {
          classroom: item.classroom,
          items: [],
        })
      }
      map.get(key).items.push(item)
    })
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered])

  const hasFilters = Boolean(search || dateFilter || subjectFilter || roomFilter)

  const handleResetFilters = () => {
    setSearch('')
    setDateFilter('')
    setSubjectFilter('')
    setRoomFilter('')
  }

  const handleExport = async (format) => {
    setExporting(format)
    setNotice(null)
    try {
      const params = {}
      if (dateFilter) params.exam_date = dateFilter
      if (subjectFilter) params.subject_code = subjectFilter
      if (roomFilter) params.room_number = roomFilter
      if (search.trim()) params.search = search.trim()

      const res = await exportTimetableFile(format, params)
      const blob = res?.data instanceof Blob ? res.data : new Blob([res?.data ?? res])
      const ext = format === 'excel' ? 'xlsx' : format
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `IIIT_Raichur_Exam_Timetable_${UNIVERSITY_INFO.session}.${ext}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
      setNotice({
        tone: 'success',
        title: `Exported ${format.toUpperCase()} report`,
        message: `Downloaded ${filtered.length} examination entries for ${UNIVERSITY_INFO.shortName}.`,
      })
    } catch (err) {
      setNotice({
        tone: 'error',
        title: `Failed to export ${format.toUpperCase()}`,
        message: err?.response?.data?.detail || err.message,
      })
    } finally {
      setExporting('')
    }
  }

  if (loading) return <PageSkeleton />

  return (
    <div className="space-y-6">
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-lg font-bold text-slate-900">
          {UNIVERSITY_INFO.name} — Examination Timetable ({UNIVERSITY_INFO.sessionLabel})
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Region: {UNIVERSITY_INFO.region} &bull; Timezone: {UNIVERSITY_INFO.timezoneLabel} &bull;{' '}
          {filtered.length} Examinations
        </p>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Examination Timetable</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {UNIVERSITY_INFO.name} &bull; {UNIVERSITY_INFO.sessionLabel} &bull; Times in 24-hour{' '}
            {UNIVERSITY_INFO.timezone} (IST)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExport('pdf')}
            loading={exporting === 'pdf'}
            disabled={filtered.length === 0 || Boolean(exporting)}
          >
            <FileText size={14} aria-hidden="true" /> PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExport('excel')}
            loading={exporting === 'excel'}
            disabled={filtered.length === 0 || Boolean(exporting)}
          >
            <FileSpreadsheet size={14} aria-hidden="true" /> Excel
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleExport('csv')}
            loading={exporting === 'csv'}
            disabled={filtered.length === 0 || Boolean(exporting)}
          >
            <Download size={14} aria-hidden="true" /> CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
          >
            <Printer size={14} aria-hidden="true" /> Print
          </Button>
        </div>
      </div>

      {notice && (
        <div className="no-print">
          <Alert tone={notice.tone} title={notice.title} onDismiss={() => setNotice(null)}>
            {notice.message}
          </Alert>
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No timetable has been generated yet"
          description="Run the CSP Backtracking solver from Generate Timetable to produce a clash-free examination schedule."
          action={
            <Link to="/generate">
              <Button>Go to Generate Timetable</Button>
            </Link>
          }
        />
      ) : (
        <>
          <Card className="no-print">
            <CardBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Timetable layout views"
                  className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200"
                >
                  {VIEW_TABS.map((tab) => {
                    const Icon = tab.icon
                    const active = viewMode === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setViewMode(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon size={13} aria-hidden="true" />
                        {tab.label}
                      </button>
                    )
                  })}
                </div>

                <div className="text-xs text-slate-500 tabular-nums">
                  Showing <strong className="text-slate-900">{filtered.length}</strong> of{' '}
                  <strong className="text-slate-900">{entries.length}</strong> scheduled exams
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div className="lg:col-span-2 relative">
                  <Input
                    label="Search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Subject code, course name, dept, or room..."
                    className="pl-8"
                  />
                  <Search
                    size={14}
                    className="text-slate-400 absolute left-2.5 bottom-2.5 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>

                <Select
                  label="Exam Date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                >
                  <option value="">All dates</option>
                  {filterOptions.dates.map((d) => (
                    <option key={d} value={d}>
                      {formatDateDDMMYYYY(d)} ({getWeekdayIST(d).slice(0, 3)})
                    </option>
                  ))}
                </Select>

                <Select
                  label="Subject"
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                >
                  <option value="">All subjects</option>
                  {filterOptions.subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>

                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Select
                      label="Classroom"
                      value={roomFilter}
                      onChange={(e) => setRoomFilter(e.target.value)}
                    >
                      <option value="">All rooms</option>
                      {filterOptions.rooms.map((r) => (
                        <option key={r.room_number} value={r.room_number}>
                          {r.room_number} ({r.building})
                        </option>
                      ))}
                    </Select>
                  </div>
                  {hasFilters && (
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={handleResetFilters}
                      aria-label="Reset all filters"
                      title="Reset filters"
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            </CardBody>
          </Card>

          {filtered.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No examinations match these filters"
              description="Try clearing the search query or date, subject, and classroom filters."
              action={
                <Button variant="secondary" onClick={handleResetFilters}>
                  Clear Filters
                </Button>
              }
            />
          ) : viewMode === 'table' ? (
            <Card>
              <TableContainer>
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Time (IST)</Th>
                    <Th>Subject</Th>
                    <Th>Department &amp; Sem</Th>
                    <Th>Classroom</Th>
                    <Th>Occupancy</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const enrolled = item.subject?.enrolled_students ?? 0
                    const cap = item.classroom?.capacity ?? 0
                    const pct = cap > 0 ? Math.min(100, Math.round((enrolled / cap) * 100)) : 0
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <Td className="whitespace-nowrap">
                          <div className="font-medium text-slate-900 tabular-nums">
                            {formatDateDDMMYYYY(item.exam_date)}
                          </div>
                          <div className="text-xs text-slate-500">{getWeekdayIST(item.exam_date)}</div>
                        </Td>
                        <Td className="whitespace-nowrap">
                          <div className="font-medium text-slate-900 tabular-nums">
                            {item.start_time} – {item.end_time} IST
                          </div>
                          <div className="text-xs text-slate-500">{getSessionLabel(item.start_time)}</div>
                        </Td>
                        <Td>
                          <div className="font-medium text-slate-900">
                            {item.subject?.subject_code} — {item.subject?.subject_name}
                          </div>
                          <div className="text-xs text-slate-500">{item.subject?.exam_duration} min</div>
                        </Td>
                        <Td className="whitespace-nowrap text-slate-600">
                          {item.subject?.department} &bull; Sem {item.subject?.semester}
                        </Td>
                        <Td className="whitespace-nowrap">
                          <div className="font-medium text-slate-900">{item.classroom?.room_number}</div>
                          <div className="text-xs text-slate-500">{item.classroom?.building}</div>
                        </Td>
                        <Td className="whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-blue-950" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-xs text-slate-700 tabular-nums">
                              {enrolled}/{cap} ({pct}%)
                            </span>
                          </div>
                        </Td>
                        <Td>
                          <Badge tone="success">{item.status || 'Scheduled'}</Badge>
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </TableContainer>
            </Card>
          ) : viewMode === 'daily' ? (
            <div className="space-y-4">
              {byDate.map(([date, dayItems]) => (
                <Card key={date}>
                  <CardHeader
                    title={`${formatDateDDMMYYYY(date)} (${getWeekdayIST(date)})`}
                    description={`${dayItems.length} examination${dayItems.length === 1 ? '' : 's'} scheduled`}
                  />
                  <CardBody className="divide-y divide-slate-100 p-0">
                    {dayItems.map((item) => (
                      <div
                        key={item.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="w-36 shrink-0">
                            <p className="text-sm font-semibold text-slate-900 tabular-nums flex items-center gap-1.5">
                              <Clock size={13} className="text-slate-400" aria-hidden="true" />
                              {item.start_time} – {item.end_time}
                            </p>
                            <p className="text-xs text-slate-500 pl-5">{getSessionLabel(item.start_time)}</p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">
                              {item.subject?.subject_code} — {item.subject?.subject_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.subject?.department} &bull; Semester {item.subject?.semester} &bull;{' '}
                              {item.subject?.enrolled_students} students
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-medium text-slate-900">{item.classroom?.room_number}</p>
                            <p className="text-xs text-slate-500">{item.classroom?.building}</p>
                          </div>
                          <Badge tone="neutral" showIcon={false}>
                            Cap {item.classroom?.capacity}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </CardBody>
                </Card>
              ))}
            </div>
          ) : viewMode === 'weekly' ? (
            <div className="space-y-6">
              {byWeek.map((week) => (
                <Card key={week.weekLabel}>
                  <CardHeader
                    title={`Week of ${week.weekLabel}`}
                    description={`${week.days.length} exam day${week.days.length === 1 ? '' : 's'} in this week`}
                  />
                  <CardBody>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {week.days.map(([date, dayItems]) => (
                        <div key={date} className="border border-slate-200 rounded-lg bg-slate-50/50 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {getWeekdayIST(date)}, {formatDateShortDDMM(date)}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">
                              {dayItems.length} exam{dayItems.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {dayItems.map((item) => (
                              <div
                                key={item.id}
                                className="bg-white border border-slate-200 rounded-md p-2.5 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between text-slate-500 tabular-nums">
                                  <span>
                                    {item.start_time}–{item.end_time} IST
                                  </span>
                                  <span className="font-medium text-slate-700">{item.classroom?.room_number}</span>
                                </div>
                                <p className="font-semibold text-slate-900">
                                  {item.subject?.subject_code} — {item.subject?.subject_name}
                                </p>
                                <p className="text-slate-500">
                                  {item.subject?.department} &bull; {item.subject?.enrolled_students}/
                                  {item.classroom?.capacity} seats
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {byRoom.map(([roomNumber, group]) => (
                <Card key={roomNumber}>
                  <CardHeader
                    title={`${roomNumber} — ${group.classroom?.building || 'Campus'}`}
                    description={`Capacity ${group.classroom?.capacity ?? 0} seats • ${group.items.length} scheduled exams`}
                    action={
                      <Badge tone="info" showIcon={false}>
                        {group.classroom?.room_type || 'Classroom'}
                      </Badge>
                    }
                  />
                  <CardBody className="divide-y divide-slate-100 p-0">
                    {group.items.map((item) => (
                      <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            {item.subject?.subject_code} — {item.subject?.subject_name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                            {formatDateDDMMYYYY(item.exam_date)} &bull; {item.start_time} – {item.end_time} IST
                          </p>
                        </div>
                        <span className="text-xs font-medium text-slate-700 tabular-nums shrink-0">
                          {item.subject?.enrolled_students}/{group.classroom?.capacity}
                        </span>
                      </div>
                    ))}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
