/**
 * Shared University Branding, IST Timezone (Asia/Kolkata), and DD-MM-YYYY Formatting
 */

export const UNIVERSITY_INFO = {
  name: 'Indian Institute of Information Technology Raichur',
  shortName: 'IIIT Raichur',
  region: 'Kolkata, India',
  timezone: 'Asia/Kolkata',
  timezoneLabel: 'Asia/Kolkata (IST, UTC+05:30)',
  session: '2026',
  sessionLabel: 'Academic Session 2026',
  projectName: 'AI-Based University Exam Timetable Generator',
  courseLabel: 'Artificial Intelligence Course Project',
}

/**
 * Format ISO date 'YYYY-MM-DD' -> 'DD-MM-YYYY'.
 */
export function formatDateDDMMYYYY(isoDate) {
  if (!isoDate) return '—'
  const str = String(isoDate).slice(0, 10)
  const parts = str.split('-')
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`
  }
  return str
}

/**
 * Format short ISO date 'YYYY-MM-DD' -> 'DD-MM' (for chart axes).
 */
export function formatDateShortDDMM(isoDate) {
  if (!isoDate) return '—'
  const str = String(isoDate).slice(0, 10)
  const parts = str.split('-')
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}`
  }
  return str
}

/**
 * Format Date or ISO timestamp in Asia/Kolkata (IST) 24-hour HH:MM format.
 */
export function formatTimeIST(value = new Date()) {
  const dt = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(dt.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(dt)
}

/**
 * Format ISO timestamp to 'DD-MM-YYYY HH:MM IST'.
 */
export function formatDateTimeIST(value = new Date()) {
  const dt = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(dt.getTime())) return '—'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt)
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]))
  return `${map.day}-${map.month}-${map.year} ${map.hour}:${map.minute} IST`
}

/**
 * Get weekday name in Asia/Kolkata from 'YYYY-MM-DD'.
 */
export function getWeekdayIST(isoDate) {
  if (!isoDate) return ''
  const dt = new Date(`${String(isoDate).slice(0, 10)}T12:00:00+05:30`)
  if (Number.isNaN(dt.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
  }).format(dt)
}

/**
 * Get ISO week key 'YYYY-Www' or Monday-start week label 'DD-MM-YYYY' for grouping.
 */
export function getWeekStartDDMMYYYY(isoDate) {
  if (!isoDate) return '—'
  const dt = new Date(`${String(isoDate).slice(0, 10)}T12:00:00+05:30`)
  if (Number.isNaN(dt.getTime())) return isoDate
  const day = dt.getUTCDay() || 7 // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() - (day - 1))
  const d = String(dt.getUTCDate()).padStart(2, '0')
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const y = dt.getUTCFullYear()
  return `${d}-${m}-${y}`
}
