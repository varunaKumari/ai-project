# AI-Based University Exam Timetable Generator

**Institution:** Indian Institute of Information Technology Raichur (**IIIT Raichur**)  
**Academic Project:** Artificial Intelligence Course Project  
**Academic Session:** 2026  
**Configured Region:** Kolkata, India  
**Configured Timezone:** `Asia/Kolkata` (IST, UTC+05:30)  

---

## 1. Project Introduction

The **AI-Based University Exam Timetable Generator** is a full-stack web application designed for **Indian Institute of Information Technology Raichur (IIIT Raichur)** for **Academic Session 2026**. It models university examination scheduling as a **Constraint Satisfaction Problem (CSP)** solved from scratch in pure Python using **Recursive Backtracking Search** enhanced with **MRV (Minimum Remaining Values)**, **Degree Heuristic**, **LCV (Least Constraining Value)**, and **Forward Checking**, followed by **Valid-Only Local Search Optimization** over soft constraints.

---

## 2. Real-World Problem Statement

Manually preparing an end-semester university examination schedule across multiple departments, semesters, classrooms, and exam durations is time-consuming and error-prone:
- Students enrolled in multiple courses in the same cohort cannot appear in overlapping exams.
- Classrooms have fixed seating capacities and availability windows and cannot host two overlapping exams simultaneously.
- Specific subjects may carry fixed examination dates, blackout dates, or fixed start times.
- Even conflict-free timetables may exhibit poor schedule quality (e.g., long idle gaps between same-day exams, too many exams on one day, oversized halls assigned to small classes, or very early/late exam slots).

---

## 3. Project Objectives

1. Formulate university examination timetabling formally as a CSP `(X, D, C)`.
2. Implement **Backtracking Search, MRV, Degree Heuristic, LCV, and Forward Checking** from scratch in Python without third-party scheduling libraries.
3. Enforce 100% hard-constraint satisfaction and explain infeasible inputs clearly rather than returning invalid schedules.
4. Optimize valid timetables via iterative local search (relocations + swaps) to minimize weighted soft-constraint penalties.
5. Provide an interactive 11-page React + FastAPI web application with live **AI Algorithm Visualization**, **Before-and-After Optimization Analytics**, **Conflict Detection**, and **PDF / Excel / CSV / Print** exports branded for **IIIT Raichur (Session 2026, IST)**.

---

## 4. Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, React Router v7, Recharts, Lucide React, Axios |
| **Backend** | Python 3.12, FastAPI 0.115.5, Uvicorn, Pydantic v2, SQLAlchemy 2.0 |
| **Database** | SQLite (`backend/exam_timetable.db`) |
| **AI Engine** | Custom pure-Python CSP Solver + Hill-Climbing Local Search Optimizer |
| **Exports & Timezone** | ReportLab (PDF), OpenPyXL (Excel `.xlsx`), Python `csv`, `tzdata` (`Asia/Kolkata` IST) |
| **Testing** | Pytest 9.2 + HTTPX / FastAPI `TestClient` |

---

## 5. System Architecture

```
┌───────────────────────────────────────────────────────────────────────────┐
│                      React + Vite Frontend (Port 5173)                    │
│  Dashboard · Students · Subjects · Classrooms · Exam Config · Generate    │
│  View Timetable (Daily/Weekly/Classroom/Table + PDF/Excel/CSV/Print)      │
│  Conflict Detection · AI Algorithm Visualization · Analytics · Settings   │
└───────────────────────────────┬───────────────────────────────────────────┘
                                │ Axios (/api/* Vite Proxy)
┌───────────────────────────────▼───────────────────────────────────────────┐
│                      FastAPI REST Backend (Port 8000)                     │
│  /api/students  /api/subjects  /api/classrooms  /api/configuration        │
│  /api/timetable/{generate,optimize,conflicts,statistics,algorithm-logs}   │
│  /api/timetable/export/{pdf,excel,csv}   /api/sample-data   /api/info     │
└───────────────┬───────────────────────────────────┬───────────────────────┘
                │                                   │
┌───────────────▼───────────────┐   ┌───────────────▼───────────────────────┐
│   SQLAlchemy ORM + SQLite     │   │      Pure-Python AI Engine            │
│   (6 Models: Student, Subject,│   │  csp.py · constraints.py · heuristics │
│   Classroom, ExamConfig,      │   │  forward_checking.py · backtracking   │
│   Timetable, ExamConstraint)  │   │  optimizer.py · scheduler.py          │
└───────────────────────────────┘   └───────────────────────────────────────┘
```

---

## 6. AI Methodology & CSP Formulation

### CSP Formulation (`(X, D, C)`)
- **Variables (`X`)**: One `ExamVar` per subject (`CS-401`, `CS-403`, ..., `CE-301`).
- **Domains (`D`)**: Pre-filtered list of `DomainValue(TimeSlot(date, start, end), classroom_id, room_number, capacity)` pairs where `room.availability == True`, `room.capacity >= exam.enrolled_students`, and date/time satisfy any fixed `ExamConstraint`.
- **Constraints (`C`)**: Conflict graph `G = (V, E)` connecting exam pairs sharing the same `(department, semester)` student cohort, plus room exclusivity, capacity, date range, duration, and fixed constraints.

### Algorithms Implemented (`backend/app/ai_engine/`)
1. **Backtracking Search (`backtracking.py`)**: Recursive DFS over unassigned variables; commits consistent assignments and undoes assignments + restores pruned domains on dead ends.
2. **MRV Heuristic (`heuristics.py: mrv`)**: Fail-first variable ordering — selects the unassigned exam with the smallest remaining domain.
3. **Degree Heuristic (`heuristics.py: degree`)**: Tie-breaks MRV by selecting the exam with the highest number of unassigned conflicting neighbors.
4. **LCV Heuristic (`heuristics.py: lcv_with_scores`)**: Ranks candidate `(timeslot, classroom)` values ascending by how many domain choices they eliminate from unassigned neighbors.
5. **Forward Checking (`forward_checking.py: forward_check`)**: After assigning `X = V`, prunes conflicting slots (same cohort) and overlapping room bookings from unassigned neighbors' domains; triggers immediate backtrack on domain wipeout.

### Hard Constraints (`constraints.py`)
1. No overlapping exams for students in the same `(department, semester)` cohort.
2. No overlapping bookings in the same classroom (`times_overlap` checks `a_start < b_end and b_start < a_end`).
3. Classroom capacity `>=` enrolled students.
4. Exact exam duration preserved (`start_time + duration_minutes <= config.end_time`).
5. All dates within `[config.start_date, config.end_date]`.
6. Fixed-date (`must_be_on`), blackout-date (`not_on`), and fixed-time (`preferred_time`) constraints honoured.
7. Only classrooms with `availability == True` are used.

### Soft Constraints & Optimization (`optimizer.py`)
Weighted penalty function evaluated on valid schedules:
- `W_GAP = 1.0`: Same-day idle gaps `> 4h` between conflicting exams.
- `W_LONG_MULTI = 0.08`: Consecutive multi-day cohort gaps `> 72h`.
- `W_OVERLOAD = 5.0`: More than `2` same-cohort exams on the same day.
- `W_UNEVEN = 2.0`: Daily exam counts exceeding ideal average across **all available dates**.
- `W_WASTE = 0.05`: Unused classroom seats beyond `50%` capacity overhead.
- `W_TIME = 2.0`: Early (`< 09:00`) or late (`>= 16:00`) start times.

`optimize_assignment()` validates the initial timetable, applies iterative Hill Climbing (single-exam relocations + pairwise exam swaps) checking `is_consistent()` on every move, and re-validates the final schedule.

---

## 7. Database Structure (`backend/app/models/models.py`)

| Table | Key Columns |
|---|---|
| `students` | `id`, `name`, `roll_number`, `email`, `department`, `semester` |
| `subjects` | `id`, `subject_code`, `subject_name`, `department`, `semester`, `exam_duration`, `enrolled_students`, `credits`, `instructor` |
| `classrooms` | `id`, `room_number`, `building`, `capacity`, `availability`, `room_type`, `facilities` |
| `exam_configurations` | `id`, `session_name`, `start_date`, `end_date`, `start_time`, `end_time`, `slot_duration`, `break_duration` |
| `timetable` | `id`, `subject_id`, `classroom_id`, `exam_date`, `start_time`, `end_time`, `status`, `notes` |
| `exam_constraints` | `id`, `subject_id`, `constraint_type`, `required_date`, `required_time`, `description` |

---

## 8. Installation & Running Instructions

### Prerequisites
- Python 3.12+
- Node.js 18+ and npm 9+

### Backend Setup & Run
```bash
cd backend
python -m venv venv
# Windows:
.\venv\Scripts\activate
# macOS / Linux:
source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend Setup & Run
```bash
cd frontend
npm install
npm run dev
```

### Local Access URLs
- **Frontend Web App:** `http://127.0.0.1:5173` (or `http://localhost:5173`)
- **Backend API Base:** `http://127.0.0.1:8000/api`
- **Swagger API Docs:** `http://127.0.0.1:8000/docs`
- **ReDoc API Docs:** `http://127.0.0.1:8000/redoc`

---

## 9. API Documentation

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Server health status |
| `/api/info` | `GET` | IIIT Raichur, Session 2026, IST metadata |
| `/api/students/` (+ `/upload-csv`) | `GET/POST/PUT/DELETE` | Student management & CSV import |
| `/api/subjects/` (+ `/upload-csv`) | `GET/POST/PUT/DELETE` | Subject management & CSV import |
| `/api/classrooms/` (+ `/{id}/toggle-availability`) | `GET/POST/PUT/DELETE/PATCH` | Classroom management & availability |
| `/api/configuration/` (+ `/active`) | `GET/POST/PUT/DELETE` | Exam session & slot configuration |
| `/api/timetable/generate` | `POST` | Run CSP backtracking solver |
| `/api/timetable/optimize` | `POST` | Run local-search soft-constraint optimizer |
| `/api/timetable/` & `/api/timetable/{id}` | `GET/POST/DELETE` | View, add, or clear timetable entries |
| `/api/timetable/conflicts` | `GET` | Hard-constraint conflict audit report |
| `/api/timetable/statistics` | `GET` | Live schedule, gap & utilization analytics |
| `/api/timetable/algorithm-logs` | `GET` | Real Python solver logs, CSP model & step trace |
| `/api/timetable/export/{pdf,excel,csv}` | `GET` | Download formatted PDF, Excel, or CSV |
| `/api/timetable/constraints` | `GET/POST/DELETE` | Manage `must_be_on`, `not_on`, `preferred_time` rules |
| `/api/sample-data/load` & `/clear` | `POST/DELETE` | Seed/clear 50 students, 20 subjects, 8 rooms |

---

## 10. Sample Screenshots & UI Views

> Interactive views available in the running application (`http://127.0.0.1:5173/`):
- **Dashboard (`/`)**: IIIT Raichur Academic Session 2026 banner, 6 KPI cards, exam distribution bar chart, department pie chart, classroom utilization, and quick actions.
- **View Timetable (`/timetable`)**: Daily, Weekly, Classroom-wise, and Table views with `DD-MM-YYYY` dates, `HH:MM IST` times, multi-filter search, Print, and PDF/Excel/CSV export buttons.
- **AI Algorithm Visualization (`/ai-visualization`)**: Step-by-step live CSP solver timeline (`Start Algorithm`, `Pause`, `Next Step`, `Reset`), MRV/Degree table, LCV option-elimination ranking, Forward Checking pruning breakdown, CSP Variables & Domains inspector, live Python logs, and Viva Concept cards.
- **Analytics & Optimization (`/analytics`)**: One-click **Optimize Timetable**, Before-vs-After penalty/gap/utilization comparison cards, grouped Recharts charts, and Long-Gap Student detection table.

---

## 11. Testing Results

Executed via `python -m pytest tests/ -v`: **92 passed / 92 total (100% pass rate)**:
- **75 Core AI Engine Unit Tests** (`test_ai_engine.py: TestConstraints, TestHeuristics, TestForwardChecking, TestBacktracking, TestSchedulerHelpers, TestOptimizer, TestEdgeCases`).
- **5 Multi-Dataset Optimization & Guard Tests** (`TestOptimizerComparison` including invalid-timetable rejection, long student gap reduction, tight 6-exam, 12-exam multi-department, and mixed-duration capacity tests).
- **12 End-to-End Scenario & API Integration Tests** (`test_scenarios_and_api.py`: normal generation, multi-subject cohorts, common-student clash prevention, classroom double-booking prevention, insufficient capacity rejection, fixed date, fixed time, limited slots, impossible conditions rejection, same-day multiple exams, variable exam durations `90m/120m/180m`, optimization, and PDF/Excel/CSV export verification).

---

## 12. Limitations & Future Improvements

- **Cohort Conflict Proxy**: Without an explicit student-to-subject enrolment join table, student overlaps are inferred by `(department, semester)` matching; elective cross-department clashes would require an explicit `StudentEnrollment` table.
- **Single-Room-Per-Exam Constraint**: Subjects whose enrolled count exceeds the largest single classroom cannot be split across multiple rooms automatically.
- **Future Scope**: Adding explicit `StudentEnrollment` many-to-many mapping, multi-room split support for large cohorts, invigilator assignment constraints, and Simulated Annealing / Tabu Search enhancements.
