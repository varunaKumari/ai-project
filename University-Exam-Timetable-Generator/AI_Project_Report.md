# Artificial Intelligence Course Project Report

---

## Title Page

- **Project Title:** AI-Based University Exam Timetable Generator using Constraint Satisfaction Problems (CSP) and Backtracking Search
- **Institution:** Indian Institute of Information Technology Raichur (**IIIT Raichur**)
- **Academic Session:** 2026
- **Course:** Artificial Intelligence
- **Configured Region:** Kolkata, India
- **Configured Timezone:** `Asia/Kolkata` (IST, UTC+05:30)
- **Date Format Standard:** `DD-MM-YYYY` | **Time Format Standard:** 24-hour `HH:MM IST`

---

## 1. Abstract

University examination timetabling is an NP-hard combinatorial scheduling problem requiring the simultaneous satisfaction of student clash-free guarantees, room exclusivity, seating capacity limits, exam durations, and institutional date/time policies. This project presents the design, implementation, and experimental evaluation of an **AI-Based University Exam Timetable Generator** built for **Indian Institute of Information Technology Raichur (IIIT Raichur)** for **Academic Session 2026**. The core scheduler is implemented from scratch in pure Python as a **Constraint Satisfaction Problem (CSP)** solver combining **Recursive Backtracking Search** with **Minimum Remaining Values (MRV)**, **Degree Heuristic**, **Least Constraining Value (LCV)**, and **Forward Checking**, followed by a **Valid-Only Local Search Optimizer** minimizing soft-constraint penalties. Integrated with a FastAPI REST backend, SQLite persistence, and an interactive React dashboard with live algorithm visualization and PDF/Excel/CSV exports, the system achieves 100% hard-constraint compliance across 92 automated unit, scenario, and integration tests, solving the 20-subject university benchmark in ~0.59s with 0 backtracks and reducing soft-constraint penalty by 87.1% (from `75.62` to `9.72`).

---

## 2. Introduction

Preparing conflict-free examination schedules manually across multiple academic departments and semesters is labor-intensive and fragile. A single oversight—such as scheduling two examinations from the same semester simultaneously or assigning an 85-student exam to a 60-seat classroom—invalidates the timetable. Artificial Intelligence provides a principled declarative framework through **Constraint Satisfaction Problems (CSPs)**, separating problem modeling (variables, domains, hard/soft constraints) from domain-independent search and constraint propagation algorithms.

---

## 3. Problem Statement

Given:
- A set of subjects $S = \{s_1, s_2, \dots, s_n\}$ with department, semester, duration $d_i$, and enrolled student count $e_i$;
- A set of classrooms $R = \{r_1, r_2, \dots, r_m\}$ with seating capacity $c_j$ and availability flag;
- An examination window $[D_{\text{start}}, D_{\text{end}}]$ and daily window $[T_{\text{start}}, T_{\text{end}}]$ with slot step $\Delta t$;
- Optional fixed-date, blackout-date, and fixed-time constraints;

find an assignment $A: S \to (\text{date}, \text{start}, \text{end}, r_j)$ such that **every hard constraint holds** and **weighted soft-constraint penalties are minimized**.

---

## 4. Objectives

1. Implement a modular, database-independent CSP solver in Python without third-party scheduling libraries.
2. Combine MRV, Degree Heuristic, LCV, and Forward Checking to prune search spaces aggressively.
3. Guarantee hard-constraint soundness via strict consistency checks (`is_consistent`) and full post-solve validation (`validate_complete_assignment`).
4. Improve schedule quality through valid-only Hill-Climbing local search (`optimize_assignment`).
5. Deliver an interactive web interface for administration, live CSP step-by-step visualization, conflict auditing, analytics, and formatted PDF/Excel/CSV exports.

---

## 5. Literature and Methodology Overview

Examination timetabling belongs to the classical family of timetabling CSPs studied in AI literature (Russell & Norvig, *Artificial Intelligence: A Modern Approach*). Exhaustive search over $n$ exams with domain size $d$ scales as $O(d^n)$. Combining:
- **Fail-First Variable Ordering (MRV + Degree)** to detect dead ends near the root of the search tree,
- **Least Constraining Value (LCV)** to preserve maximum flexibility for unassigned variables, and
- **Forward Checking (1-step lookahead arc propagation)** to detect domain wipeouts immediately

dramatically shrinks the effective branching factor in practice. Once a feasible assignment is obtained, **Hill-Climbing Local Search** (single-variable relocations and pairwise swaps) turns the CSP into a **Constraint Optimization Problem (COP)** while keeping every intermediate state strictly valid.

---

## 6. System Architecture

The application follows a three-tier architecture:
1. **Presentation Layer (`frontend/`)**: React 19 + Vite 8 + Tailwind CSS v4 + Recharts + Lucide icons, featuring 11 pages including `DashboardPage`, `StudentsPage`, `SubjectsPage`, `ClassroomsPage`, `ExamConfigPage`, `GenerateTimetablePage`, `ViewTimetablePage`, `ConflictDetectionPage`, `AIVisualizationPage`, `AnalyticsPage`, and `SettingsPage`.
2. **Application & API Layer (`backend/app/routes/`)**: FastAPI REST endpoints for full CRUD, CSV bulk upload, solver execution (`/api/timetable/generate`), local-search optimization (`/api/timetable/optimize`), conflict auditing (`/api/timetable/conflicts`), statistics (`/api/timetable/statistics`), live execution logs (`/api/timetable/algorithm-logs`), and exports (`/api/timetable/export/{pdf,excel,csv}`).
3. **Persistence & AI Layer (`backend/app/models/`, `backend/app/ai_engine/`)**: Six SQLAlchemy ORM models backed by SQLite and seven pure-Python AI modules (`csp.py`, `constraints.py`, `heuristics.py`, `forward_checking.py`, `backtracking.py`, `optimizer.py`, `scheduler.py`).

---

## 7. CSP Formulation

- **Variables (`ExamVar`)**: Each subject in the database becomes one CSP variable. Example from sample dataset: `CS-401` (Artificial Intelligence, Computer Science, Sem 7, duration 180 min, 85 enrolled students).
- **Domains (`DomainValue`)**: Generated via `generate_domains()` by taking the Cartesian product of valid `TimeSlot` start times on the grid (`08:00`, `10:30`, `13:00`, `15:30` when `slot_duration=120`, `break_duration=30`) and available classrooms meeting `room.capacity >= exam.enrolled_students`. For `CS-401` (85 students, 180 min) over 15 dates, only 2 rooms (`HALL-A` cap 200, `HALL-B` cap 150) and 3 start times (`08:00–11:00`, `10:30–13:30`, `13:00–16:00`) satisfy static constraints, yielding $15 \times 3 \times 2 = 90$ candidate domain values.
- **Constraints**:
  - **Hard Constraints**: Student cohort non-overlap, classroom non-overlap (`a_start < b_end and b_start < a_end`), room capacity, session date range, duration preservation, room availability, and fixed date/time constraints.
  - **Soft Constraints**: Same-day idle gaps (`>4h`), multi-day consecutive gaps (`>72h`), daily cohort overload (`>2` exams/day), uneven daily spread across all available dates, room seat waste (`>150%`), and early (`<09:00`) / late (`>=16:00`) slots.

---

## 8. AI Algorithms Used

1. **Backtracking Search (`backtracking.py`)**: Depth-first search maintaining a partial `assignment` dictionary and recursively assigning one unassigned `ExamVar` at a time until `unassigned` is empty or time/backtrack budget expires.
2. **MRV (`heuristics.py`)**: `min(unassigned, key=lambda e: len(domains[e.subject_id]))`. Example: In the 20-subject benchmark, `CS-401` and `CS-409` (85 and 72 students, 180m) start with `90` domain values vs `180–360` for 120m subjects, so MRV picks `CS-401` first.
3. **Degree Heuristic (`heuristics.py`)**: Counts `len(conflict_graph[exam] & unassigned_ids)`. Among subjects tied at `90` domain values (`CS-401` and `CS-409`, both CS Sem 7), Degree selects the most constrained node in the unassigned subgraph.
4. **LCV (`heuristics.py`)**: `_count_pruned_by_value()` simulates how many options across remaining unassigned exams would be eliminated by each candidate `(slot, room)` and sorts ascending so the least restrictive option is tried first.
5. **Forward Checking (`forward_checking.py`)**: `forward_check()` removes overlapping slots from conflicting neighbors and overlapping room slots from all unassigned exams, returning `(fc_ok, pruned)`. On backtrack, `restore_domains(domains, pruned)` restores the exact removed entries in `O(pruned)`.

---

## 9. Implementation Details

- **Pure Python Separation**: `csp.py`, `constraints.py`, `heuristics.py`, `forward_checking.py`, `backtracking.py`, and `optimizer.py` have zero SQLAlchemy imports, allowing 80 in-memory unit tests to execute in `<1s`.
- **Conflict Graph Construction (`scheduler.py: build_conflict_graph`)**: Links any pair of subjects sharing `(department, semester)` symmetrically.
- **Timezone & Formatting (`config.py`, `formatters.js`)**: Uses `ZoneInfo("Asia/Kolkata")` (`tzdata`) for IST (`UTC+05:30`) timestamps, `DD-MM-YYYY` UI/export dates, and 24-hour `HH:MM IST` time ranges.
- **Export Pipeline (`export_service.py`)**: Generates landscape A4 PDFs (`reportlab`), styled Excel `.xlsx` workbooks (`openpyxl`), and CSV files stamped with IIIT Raichur, Academic Session 2026, Region: Kolkata, India, and IST timestamps.

---

## 10. Results and Analysis

Observed metrics from executing the live **20-subject, 8-classroom (7 available), 50-student, 15-day** dataset:

### Initial CSP Solver (`POST /api/timetable/generate`)
- **Status:** `success` (20 / 20 exams scheduled, 0 hard-constraint conflicts)
- **Nodes Expanded:** `20` | **Backtracks:** `0` | **Constraint Checks:** `20` | **Domains Pruned by FC:** `256`
- **Execution Time:** `588.6 ms` – `690 ms`
- **Initial Soft-Constraint Penalty:** `75.62` (`poor`) — initial greedy LCV choices concentrated exams onto the earliest dates (`2` active days), causing daily overload (`10.0`), uneven distribution (`34.67`), capacity waste (`11.95`), early/late time penalties (`18.0`), and same-day gap penalty (`1.0`).

### Valid-Only Local Search Optimization (`POST /api/timetable/optimize`)
- **Moves Evaluated:** `11,925` | **Accepted Relocations:** `20`
- **Penalty Score:** `75.62` → `9.72` (**87.1% reduction**, quality tier: `good`)
- **Active Exam Days:** `2` → `15` (distributed evenly across all available dates)
- **Classroom Utilization:** `71.2%` → `76.0%` (**+4.8%**)
- **Unused Classroom Capacity:** `637` seats → `497` seats (**-140 unused seats**)
- **Student Exam Gaps:** Average `41.96h`, Maximum `70.0h`, **Long-Gap Students Flagged:** `0`
- **Post-Optimization Conflict Audit:** `0` violations across all 7 hard constraints.

---

## 11. Testing and Validation

All **92 automated tests** (`python -m pytest tests/ -v`) passed (`92 passed in 19.20s`), covering:
- Constraint unit tests (`times_overlap`, `check_room_conflict`, `check_student_conflict`, `check_capacity`, `check_date_range`, `check_fixed_constraints`, `validate_complete_assignment`)
- Heuristic and Forward Checking unit tests
- Multi-dataset optimizer tests (including invalid-timetable rejection and long-gap detection)
- 12 isolated `TestClient` SQLite scenario & API integration tests covering normal generation, multi-subject students, common-student clashes, room double-booking prevention, insufficient capacity rejection, fixed date, fixed time, limited slots, impossible scheduling conditions, same-day multi-exam scheduling, mixed durations (`90m`, `120m`, `180m`), optimization, and PDF/Excel/CSV export validation.

---

## 12. Limitations

1. **Curriculum-Level Enrollment Proxy**: Student conflicts are derived from matching `(department, semester)` cohorts rather than an explicit many-to-many `student_enrollments` table for cross-department electives.
2. **Single-Room Assignment**: An exam whose enrollment exceeds the largest available single classroom reports infeasibility instead of splitting across multiple rooms.
3. **In-Memory Trace Cache**: `_LAST_RUN` stores the most recent solver trace in server memory and resets if the backend process restarts.

---

## 13. Future Scope

1. Introduce a `StudentEnrollment` association table to support arbitrary open-elective student graphs.
2. Support multi-classroom exam splitting when single rooms cannot hold large core courses.
3. Add faculty invigilator availability constraints and Simulated Annealing / Tabu Search metaheuristics for larger university-scale datasets.

---

## 14. Conclusion

The **AI-Based University Exam Timetable Generator** successfully demonstrates how classical AI techniques—**CSP formulation, Backtracking Search, MRV, Degree Heuristic, LCV, Forward Checking, and Valid-Only Local Search**—solve real-world academic timetabling reliably. Every generated and optimized timetable is mathematically verified against all hard constraints, scored on weighted soft constraints, visualized transparently step by step, and exportable in institutional PDF, Excel, CSV, and print formats for **IIIT Raichur (Academic Session 2026)**.

---

## 15. References

1. Russell, S., & Norvig, P. *Artificial Intelligence: A Modern Approach* (4th Edition). Pearson, Chapter 6: Constraint Satisfaction Problems.
2. Haralick, R. M., & Elliott, G. L. (1980). Increasing tree search efficiency for constraint satisfaction problems. *Artificial Intelligence*, 14(3), 263–313.
3. Burke, E. K., & Petrovic, S. (2002). Recent research directions in automated timetabling. *European Journal of Operational Research*, 140(2), 266–280.
4. FastAPI Documentation — https://fastapi.tiangolo.com/
5. SQLAlchemy 2.0 Documentation — https://docs.sqlalchemy.org/
