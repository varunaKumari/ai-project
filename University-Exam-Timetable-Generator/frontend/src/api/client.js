/**
 * Axios-based API client — Phase 5 (full backend integration)
 * Vite proxy forwards /api/* → http://127.0.0.1:8000
 */

import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 90000, // 90 s — CSP solver may take a while
})

// ── Global response interceptor ─────────────────────────────────────────────
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const msg =
      err.response?.data?.detail ||
      err.response?.data?.message ||
      err.message ||
      'Unknown error'
    return Promise.reject(new Error(msg))
  }
)

export default api

// ═══════════════════════════════════════════════════════════════════════════
// Health & Info
// ═══════════════════════════════════════════════════════════════════════════
export const checkHealth = () => api.get('/health')
export const getSystemInfo = () => api.get('/info')

// ═══════════════════════════════════════════════════════════════════════════
// Students   GET /students  POST /students  PUT /students/{id}  DELETE ...
// ═══════════════════════════════════════════════════════════════════════════
export const getStudents       = ()           => api.get('/students/')
export const createStudent     = (data)       => api.post('/students/', data)
export const updateStudent     = (id, data)   => api.put(`/students/${id}`, data)
export const deleteStudent     = (id)         => api.delete(`/students/${id}`)
export const uploadStudentsCSV = (formData)   =>
  api.post('/students/upload-csv', formData, { headers: { 'Content-Type': 'multipart/form-data' } })

// ═══════════════════════════════════════════════════════════════════════════
// Subjects
// ═══════════════════════════════════════════════════════════════════════════
export const getSubjects       = ()           => api.get('/subjects/')
export const createSubject     = (data)       => api.post('/subjects/', data)
export const updateSubject     = (id, data)   => api.put(`/subjects/${id}`, data)
export const deleteSubject     = (id)         => api.delete(`/subjects/${id}`)
export const uploadSubjectsCSV = (formData)   =>
  api.post('/subjects/upload-csv', formData, { headers: { 'Content-Type': 'multipart/form-data' } })

// ═══════════════════════════════════════════════════════════════════════════
// Classrooms
// ═══════════════════════════════════════════════════════════════════════════
export const getClassrooms       = ()         => api.get('/classrooms/')
export const createClassroom     = (data)     => api.post('/classrooms/', data)
export const updateClassroom     = (id, data) => api.put(`/classrooms/${id}`, data)
export const deleteClassroom     = (id)       => api.delete(`/classrooms/${id}`)
export const toggleAvailability  = (id)       => api.patch(`/classrooms/${id}/toggle-availability`)

// ═══════════════════════════════════════════════════════════════════════════
// Configuration
// ═══════════════════════════════════════════════════════════════════════════
export const getConfiguration    = ()         => api.get('/configuration/')
export const getActiveConfig     = ()         => api.get('/configuration/active')
export const saveConfiguration   = (data)     => api.post('/configuration/', data)

// ═══════════════════════════════════════════════════════════════════════════
// Timetable & Constraints
// ═══════════════════════════════════════════════════════════════════════════
export const getTimetable           = ()         => api.get('/timetable/')
export const getTimetableEntry      = (id)       => api.get(`/timetable/${id}`)
export const generateTimetable      = (opts)     => api.post('/timetable/generate', opts)
export const optimizeTimetable      = (opts)     => api.post('/timetable/optimize', opts)
export const clearTimetable         = ()         => api.delete('/timetable/')
export const getTimetableConflicts  = ()         => api.get('/timetable/conflicts')
export const getTimetableStatistics = ()         => api.get('/timetable/statistics')
export const getAlgorithmLogs       = ()         => api.get('/timetable/algorithm-logs')
export const getLastSolverRun       = ()         => api.get('/timetable/last-run')
export const getConstraints         = ()         => api.get('/timetable/constraints')
export const createConstraint       = (data)     => api.post('/timetable/constraints', data)
export const deleteConstraint       = (id)       => api.delete(`/timetable/constraints/${id}`)

export const exportTimetableFile = (format, params = {}) =>
  api.get(`/timetable/export/${format}`, {
    params,
    responseType: 'blob',
  })

// ═══════════════════════════════════════════════════════════════════════════
// Sample data
// ═══════════════════════════════════════════════════════════════════════════
export const loadSampleData      = ()         => api.post('/sample-data/load')
