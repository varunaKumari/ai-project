import { AlertTriangle, CheckCircle, Users, Building2, Clock, Loader2, AlertCircle, RefreshCw } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { getTimetableConflicts } from '../api/client'

const SEVERITY = {
  critical: 'bg-rose-100 text-rose-700 border-rose-200',
  high:     'bg-amber-100 text-amber-700 border-amber-200',
  medium:   'bg-orange-100 text-orange-700 border-orange-200',
}

export default function ConflictDetectionPage() {
  const { data: report, loading, error, refetch } = useApi(getTimetableConflicts)

  if (loading) return <div className="flex items-center justify-center h-64"><Loader2 size={32} className="animate-spin text-indigo-600"/></div>
  if (error) return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 flex items-center gap-3">
      <AlertCircle size={20} className="text-rose-600 shrink-0"/>
      <div>
        <p className="font-semibold text-rose-700">Failed to run conflict audit</p>
        <p className="text-sm text-rose-600">{error}</p>
        <button onClick={refetch} className="mt-2 text-xs text-rose-600 underline">Retry</button>
      </div>
    </div>
  )

  const conflicts     = report?.conflicts ?? []
  const total         = report?.total_conflicts ?? 0
  const criticalCount = report?.critical ?? 0
  const highCount     = report?.high ?? 0
  const examsChecked  = report?.exams_checked ?? 0

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Conflicts', value: total,         color: total > 0 ? 'bg-rose-600' : 'bg-emerald-500' },
          { label: 'Critical',        value: criticalCount, color: 'bg-rose-600' },
          { label: 'High',            value: highCount,     color: 'bg-amber-500' },
          { label: 'Exams Checked',   value: examsChecked,  color: 'bg-indigo-600' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3">
            <div className={`${color} w-10 h-10 rounded-lg flex items-center justify-center`}>
              <AlertTriangle size={18} className="text-white"/>
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">{label}</p>
              <p className="text-2xl font-bold text-slate-800">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Status banner */}
      {total === 0 ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 flex items-center gap-4">
          <div className="bg-emerald-500 w-12 h-12 rounded-xl flex items-center justify-center shrink-0">
            <CheckCircle size={24} className="text-white"/>
          </div>
          <div>
            <h3 className="font-bold text-emerald-800 text-lg">No Conflicts Detected!</h3>
            <p className="text-emerald-700 text-sm">
              {examsChecked === 0
                ? 'Generate a timetable first, then run conflict detection.'
                : `All ${examsChecked} scheduled exams passed all 7 hard-constraint checks cleanly.`}
            </p>
          </div>
          <button onClick={refetch} className="ml-auto p-2 text-emerald-600 hover:bg-emerald-100 rounded-lg" title="Re-check conflicts">
            <RefreshCw size={16}/>
          </button>
        </div>
      ) : (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 flex items-center gap-4">
          <AlertTriangle size={24} className="text-rose-600 shrink-0"/>
          <div>
            <h3 className="font-bold text-rose-800">{total} Conflict{total !== 1 ? 's' : ''} Found</h3>
            <p className="text-rose-700 text-sm">Review the detailed constraint violations below, then re-generate the timetable.</p>
          </div>
          <button onClick={refetch} className="ml-auto p-2 text-rose-600 hover:bg-rose-100 rounded-lg" title="Re-check conflicts">
            <RefreshCw size={16}/>
          </button>
        </div>
      )}

      {/* Conflict list */}
      {conflicts.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="p-4 border-b border-slate-100">
            <h3 className="font-semibold text-slate-800">Conflict Details</h3>
            <p className="text-xs text-slate-500 mt-0.5">Audited by backend constraint validator (GET /api/timetable/conflicts)</p>
          </div>
          <div className="divide-y divide-slate-50">
            {conflicts.map((c, i) => (
              <div key={i} className="p-4 flex items-start gap-4">
                <div className={`mt-0.5 px-2 py-0.5 rounded-full text-xs font-bold border ${SEVERITY[c.severity] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                  {c.severity.toUpperCase()}
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-slate-800 text-sm">{c.type}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">{c.examA}</span>
                    <span className="text-slate-400 text-xs">vs</span>
                    <span className="font-mono text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">{c.examB}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1 font-medium">{c.detail}</p>
                  {c.explanation && <p className="text-xs text-slate-500 mt-0.5">{c.explanation}</p>}
                </div>
                <div className={`w-2 h-2 rounded-full mt-2 ${c.severity === 'critical' ? 'bg-rose-500' : c.severity === 'high' ? 'bg-amber-500' : 'bg-orange-400'}`}/>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Constraint rules */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">Hard Constraints Audited</h3>
          <p className="text-xs text-slate-500 mt-0.5">Checked both during CSP backtracking and via GET /api/timetable/conflicts</p>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { icon: Users,       label: 'No Student Double-Booking', desc: 'Students cannot have two exams at the same time (same dept & semester).' },
            { icon: Building2,   label: 'No Room Double-Booking',    desc: 'A classroom cannot host two exams in overlapping time slots.' },
            { icon: Users,       label: 'Room Capacity',             desc: 'Enrolled student count must not exceed classroom capacity.' },
            { icon: Clock,       label: 'Exam Duration Respected',   desc: 'Each exam occupies exactly its configured duration.' },
            { icon: Clock,       label: 'Within Session Dates',      desc: 'All exams fall between the configured start and end dates.' },
            { icon: CheckCircle, label: 'Fixed-Date & Room Status',  desc: 'Fixed date/time constraints and room availability are enforced.' },
          ].map(({ icon: Icon, label, desc }) => (
            <div key={label} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl">
              <div className="bg-indigo-600 w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
                <Icon size={14} className="text-white"/>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-700">{label}</p>
                <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
