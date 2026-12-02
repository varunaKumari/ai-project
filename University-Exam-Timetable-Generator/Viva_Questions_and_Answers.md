# Viva Questions and Answers
## AI-Based University Exam Timetable Generator — IIIT Raichur (Academic Session 2026)

---

### Section A: Artificial Intelligence & Constraint Satisfaction Problems (CSP)

**Q1. What is a Constraint Satisfaction Problem (CSP)?**  
A CSP is a mathematical formulation of a search problem defined by three components `(X, D, C)`: a finite set of **Variables** `X`, a **Domain** `D_i` of allowable values for each variable, and a set of **Constraints** `C` specifying allowable combinations of values. A solution assigns every variable a value from its domain such that all constraints hold simultaneously.

**Q2. Why did you model University Exam Timetabling as a CSP instead of using a greedy heuristic or random search?**  
Greedy heuristics often paint themselves into a corner where later exams have no legal slot left, failing even when a valid timetable exists. CSP with Backtracking Search is **complete** (guaranteed to find a solution if one exists) and **sound** (never returns an invalid timetable), while heuristics make it fast in practice.

**Q3. Why did you implement the AI engine in pure Python without third-party scheduling libraries?**  
This is an Artificial Intelligence course project aimed at demonstrating and understanding the internal mechanics of Backtracking Search, MRV, Degree, LCV, Forward Checking, and Local Search directly. Keeping `backend/app/ai_engine/` free of third-party solvers and free of SQLAlchemy ORM makes every algorithm transparent and independently testable (80 pure in-memory unit tests).

**Q4. Define the Variables (`X`), Domains (`D`), and Constraints (`C`) in your project.**  
- **Variables (`ExamVar`)**: Each subject examination to be scheduled (e.g., `CS-401`, `CS-403`).  
- **Domains (`DomainValue`)**: Every `(exam_date, start_time, end_time, classroom)` tuple passing static filters (`room.availability == True`, `room.capacity >= enrolled_students`, within `[start_date, end_date]`, and matching fixed-date/time rules).  
- **Constraints**: Hard constraints (student non-overlap, room non-overlap, capacity, duration, date range, availability, fixed rules) and weighted soft constraints (gaps, overload, distribution, waste, time preference).

**Q5. How do you model student conflicts when building the CSP conflict graph?**  
In `scheduler.py: build_conflict_graph()`, two exam variables share an undirected edge in `conflict_graph` when they belong to the same `department` and `semester`, meaning the same student cohort takes both exams and they must never overlap.

**Q6. What is Node Consistency (initial domain filtering) in your scheduler?**  
Before starting search, `generate_domains()` eliminates any classroom smaller than `exam.enrolled_students`, any unavailable classroom, and any date/time violating `must_be_on`, `not_on`, or `preferred_time` rules. Removing impossible values upfront prevents the solver from wasting search steps on them.

---

### Section B: Backtracking Search & Heuristics

**Q7. How does Backtracking Search work in `backtracking.py`?**  
`_backtrack()` selects one unassigned variable, iterates over its ordered domain values, checks `is_consistent()` against already-assigned variables, commits the assignment, runs `forward_check()` to prune neighbors, and recurses. If recursion returns `None`, it undoes the assignment, calls `restore_domains()`, increments `stats.backtracks`, and tries the next value.

**Q8. Is Backtracking Search complete and sound? Under what condition might it stop without a solution?**  
Yes, for finite domains it is sound and complete. In production we add a wall-clock `time_limit_s` guard (default 60s) and optional `max_backtracks` limit so an exponentially large infeasible instance does not hang the HTTP server.

**Q9. What is the MRV (Minimum Remaining Values) heuristic, and why is it called "fail-first"?**  
MRV (`heuristics.py: mrv()`) selects the unassigned variable with the **fewest legal domain values remaining**. It is called "fail-first" because if a variable is close to having zero choices, discovering that dead end at the top of the search tree prunes an entire exponential subtree immediately rather than after assigning 15 other exams.

**Q10. Give an example from your IIIT Raichur sample dataset where MRV prioritizes one exam over another.**  
In our 20-subject sample dataset, 180-minute exams like `CS-401` (85 students) fit only in large halls (`HALL-A`, `HALL-B`) and fewer daily start times (`08:00`, `10:30`, `13:00`), giving them `90` domain options compared to `180–360` options for 120-minute smaller courses. MRV schedules the constrained 180-minute courses first.

**Q11. What is the Degree Heuristic and when is it used?**  
When MRV results in a tie (multiple unassigned exams share the minimum domain size), `select_variable()` breaks the tie using `degree()`, which counts `len(conflict_graph[exam] & unassigned_ids)`—choosing the variable constrained against the largest number of *still-unassigned* exams so Forward Checking propagates maximum pruning early.

**Q12. Why does Degree count only *unassigned* neighbors instead of all neighbors?**  
Constraints with already-assigned variables are already resolved and cannot have their domains pruned further. Only unassigned neighbors can still cause future dead ends.

**Q13. What is the LCV (Least Constraining Value) heuristic, and how is it opposite in philosophy to MRV?**  
MRV picks the **most** constrained *variable* (fail-first, because every variable must eventually be assigned), whereas LCV orders *values* for the selected variable so the **least** constraining value is tried first—keeping maximum options open for remaining variables (`_count_pruned_by_value()`).

**Q14. How does your LCV function estimate the constraining impact of a candidate value?**  
For a candidate `DomainValue`, `_count_pruned_by_value()` counts how many domain entries in unassigned variables would become illegal due to either (a) student conflict (conflicting neighbor with overlapping `TimeSlot`) or (b) room conflict (any unassigned variable using the same `classroom_id` at an overlapping time). Values are sorted ascending by this count.

**Q15. Explain Forward Checking and how domain restoration works on backtrack.**  
When `X = V` is assigned, `forward_check()` scans unassigned variables, temporarily removes any inconsistent values from `domains[Y]`, and records what was removed in `pruned = {Y_id: [removed_values]}`. If any neighbor's domain becomes empty (`wipeout`), `forward_check()` returns `(False, pruned)` so we immediately backtrack without recursing. Crucially, `forward_check()` **always** returns the `pruned` dictionary even on wipeout so `restore_domains(domains, pruned)` puts every removed value back cleanly before trying the next candidate.

**Q16. What is the difference between Forward Checking and Full Arc Consistency (AC-3)?**  
Forward Checking only checks arcs between the newly assigned variable `X` and its unassigned neighbors `Y` (1-step lookahead). AC-3 propagates domain reductions transitively across neighbors of neighbors (`Y -> Z`) until a fixed point. Forward Checking is faster per step (`O(n * d)`) and sufficient for our 20–100 exam scale.

---

### Section C: Hard Constraints, Soft Constraints & Optimization

**Q17. What is the difference between Hard Constraints and Soft Constraints?**  
Hard constraints are **mandatory rules**; violating even one renders a timetable invalid. Soft constraints are **quality preferences**; violating them produces a numerical penalty score rather than invalidating the schedule.

**Q18. How do you check overlapping time intervals accurately?**  
Two intervals `[s1, e1)` and `[s2, e2)` on the same date overlap if and only if `to_minutes(s1) < to_minutes(e2) and to_minutes(s2) < to_minutes(e1)` (`constraints.py: times_overlap`). This handles partial overlaps, containment, and back-to-back adjacent slots (`10:00–12:00` and `12:00–14:00` do **not** overlap).

**Q19. List all 7 Hard Constraints enforced in your project.**  
1. No student cohort (`department + semester`) has overlapping exams.  
2. No classroom hosts overlapping exams.  
3. Classroom capacity `>=` enrolled students.  
4. Exam duration matches the subject's `exam_duration`.  
5. Exam date lies within `[start_date, end_date]`.  
6. `must_be_on`, `not_on`, and `preferred_time` constraints are respected.  
7. Classroom `availability` must be `True`.

**Q20. How does your system handle impossible / over-constrained inputs?**  
It never returns a broken timetable. Empty domains after static filtering or exhaustive search failure returns `status: "infeasible"` (with empty `entries: []`) and a diagnostic explanation (e.g., insufficient capacity, narrow date range, or conflicting fixed constraints).

**Q21. Explain your weighted soft-constraint penalty function in `optimizer.py`.**  
`calculate_penalties()` sums five weighted terms:
- `W_GAP = 1.0`: Same-day idle gaps exceeding 4 hours (`> 240` min) between conflicting exams, plus `W_LONG_MULTI = 0.08` per hour for consecutive multi-day cohort gaps `> 72h`.
- `W_OVERLOAD = 5.0`: Each exam beyond 2 on the same day for a cohort.
- `W_UNEVEN = 2.0`: Daily exam counts above the ideal average across **all available dates** in `[start_date, end_date]`.
- `W_WASTE = 0.05`: Unused classroom seats beyond `50%` overhead (`1.5 * enrolled`).
- `W_TIME = 2.0`: Slots starting before `09:00` or at/after `16:00`.

**Q22. How does `optimize_assignment()` work and how do you guarantee it never breaks hard constraints?**  
First, it calls `validate_complete_assignment()` on the initial timetable and raises `ValueError` if invalid ("valid-only optimization"). Then it runs iterative Hill-Climbing local search consisting of **Phase A (single-exam relocations)** and **Phase B (pairwise exam swaps)**. Every candidate move/swap checks `is_consistent()`, and the final assignment is re-verified with `validate_complete_assignment()`.

**Q23. What improvements did optimization achieve on the 20-subject dataset?**  
On the 20-exam benchmark, Hill-Climbing evaluated 11,925 candidate moves (accepting 20 relocations) and reduced total penalty by **87.1%** from `75.62` (`poor`) to `9.72` (`good`), spread exams from `2` active days across all `15` available days, raised classroom utilization from `71.2%` to `76.0%`, cut unused capacity by `140` seats (`637 → 497`), and yielded `0` flagged long-gap students.

**Q24. How do you compute student exam gaps and identify students with long gaps?**  
`compute_student_gap_metrics()` sorts each student's scheduled exams chronologically by `(exam_date, start_time)`, measures `(days_diff * 1440 + start_next - end_prev) / 60.0` in hours between consecutive exams, computes average and maximum gaps, and flags students with `same_day_idle > 4.0h` or `multi_day_gap > 72.0h`.

---

### Section D: Complexity Analysis

**Q25. What is the worst-case time complexity of Backtracking Search?**  
$O(d^n)$ where $n$ is the number of exam variables and $d$ is the maximum domain size per variable. With MRV, Degree, LCV, and Forward Checking, typical academic instances solve near-linearly ($20$ node expansions, $0$ backtracks in ~0.59s on our 20-subject benchmark).

**Q26. What is the space complexity of Backtracking Search with Forward Checking?**  
$O(n \cdot d)$ for storing live domains across $n$ variables plus at most $O(n)$ recursion stack depth and $O(n \cdot d)$ total pruned values across recursion frames.

**Q27. What is the time complexity of `forward_check()` per assignment?**  
$O(n \cdot d)$, because for each of the up to $n - 1$ unassigned variables it scans up to $d$ values in its domain using $O(1)$ interval overlap and set-membership checks.

**Q28. What is the time complexity of `lcv_with_scores()` per node?**  
$O(d \cdot n \cdot d) = O(n \cdot d^2)$ since each of the $d$ candidate values scans unassigned neighbors' domains to count pruned options.

**Q29. What is the complexity of one pass of Hill-Climbing optimization?**  
Phase A (relocations) evaluates up to $O(n \cdot d)$ moves and Phase B (pairwise swaps) evaluates up to $O(n^2)$ swaps per pass, bounded by `max_passes` (default `10`).

---

### Section E: Database, API & System Architecture

**Q30. Which 6 database models exist in SQLite (`models.py`), and how are they related?**  
`Student`, `Subject`, `Classroom`, `ExamConfiguration`, `Timetable` (foreign keys to `subjects.id` and `classrooms.id`), and `ExamConstraint` (foreign key to `subjects.id` with cascade delete).

**Q31. Why did you use SQLite + SQLAlchemy ORM instead of raw SQL strings?**  
SQLAlchemy ORM provides clean object mapping, relationship loading (`Timetable.subject`, `Timetable.classroom`), parameterized queries against SQL injection, and schema creation via `Base.metadata.create_all()`.

**Q32. Why does `database.py` pass `connect_args={"check_same_thread": False}`?**  
FastAPI processes async/sync requests across worker threads; SQLite by default restricts connections to the thread that created them, so `check_same_thread=False` is required alongside per-request `SessionLocal()` dependencies (`get_db`).

**Q33. Why must static routes like `/api/timetable/conflicts` be declared before `/api/timetable/{entry_id}` in FastAPI?**  
FastAPI evaluates routes top-to-bottom. If `/{entry_id}` were declared first, a request to `/conflicts` would try to parse `"conflicts"` as an integer `entry_id` and return a 422 validation error.

**Q34. How do you handle `Asia/Kolkata` (IST) timezone and `DD-MM-YYYY` formatting consistently?**  
`backend/app/config.py` uses Python `zoneinfo.ZoneInfo("Asia/Kolkata")` backed by `tzdata` so `ist_now()` always produces `+05:30` IST timestamps on Windows and Linux. On the frontend, `utils/formatters.js` formats ISO dates to `DD-MM-YYYY` and uses `Intl.DateTimeFormat(..., { timeZone: 'Asia/Kolkata', hour12: false })` for 24-hour IST display.

**Q35. How do the PDF, Excel, and CSV export endpoints work?**  
`export_service.py` queries the joined `Timetable` rows, applies optional query filters (`exam_date`, `subject_code`, `room_number`, `search`), formats dates as `DD-MM-YYYY` and times as `HH:MM - HH:MM IST`, embeds IIIT Raichur & Academic Session 2026 headers, and streams binary bytes via `reportlab` (PDF), `openpyxl` (Excel `.xlsx`), or Python `csv`.

**Q36. Why did `/api/sample-data/load` return counts properly after your fix?**  
It inserts missing sample records idempotently (checking existing `roll_number`, `subject_code`, `room_number`) and returns actual `db.query(Model).count()` totals rather than only the count of rows inserted in the current call.

**Q37. How does the AI Visualization page get real solver events without faking data?**  
`solve()` in `backtracking.py` accepts a `trace` list and records real `Initialise`, `MRV Select`, `LCV` scores, `Forward Check` pruned neighbors, `Conflict Detected`, `Backtrack`, and `Complete` events, which `scheduler.py` caches in `_LAST_RUN` and serves via `GET /api/timetable/algorithm-logs`.

---

### Section F: Testing & Validation

**Q38. How did you verify that the AI solver works independently of the database?**  
`tests/test_ai_engine.py` constructs pure `ExamVar`, `RoomInfo`, and `ScheduleConfig` objects in memory without opening SQLite and runs 80 unit tests covering constraints, heuristics, forward checking, backtracking, domain generation, and multi-dataset optimization.

**Q39. How did you test end-to-end scenarios like room double booking, fixed dates, and impossible schedules?**  
`tests/test_scenarios_and_api.py` spins up an isolated temporary SQLite database via FastAPI `TestClient` and runs all 11 required scenarios (including insufficient capacity, fixed date/time, limited slots, impossible conditions, same-day multiple exams, mixed `90m/120m/180m` durations, optimization, and PDF/Excel/CSV exports). All 92 tests pass.

**Q40. What happens if a user requests `POST /api/timetable/generate` with insufficient classroom capacity?**  
`generate_domains()` yields an empty domain for the oversized subject; `generate_schedule()` detects the empty domain before running backtracking, leaves the database clean, and returns `status: "infeasible"` with a message citing capacity/date/constraint causes.

**Q41. How does Conflict Detection (`GET /api/timetable/conflicts`) audit a schedule?**  
`detect_timetable_conflicts()` inspects every persisted `Timetable` row against all 7 hard constraints (room clashes, student cohort clashes, capacity overflow, room availability, date window, exam duration match, and fixed constraints) and returns structured severity and explanations.

**Q42. What happens if someone tries to optimize an invalid timetable?**  
Both `optimize_assignment()` (raises `ValueError`) and `optimize_existing_schedule()` (returns `status: "invalid_timetable"`) reject optimization if `validate_complete_assignment()` fails—ensuring optimization operates strictly on valid timetables.

**Q43. How do the Daily, Weekly, Classroom-wise, and Table views on `/timetable` organize results?**  
All four views consume the same live `GET /api/timetable/` data filtered by search text, date, subject, and classroom, grouping entries by exam date (`DD-MM-YYYY`), ISO week start (`DD-MM-YYYY`), classroom + building, or flat sortable rows.

**Q44. What are the main limitations of the current prototype and how would you extend it?**  
Currently, student overlap is approximated by `(department, semester)` cohorts and each exam uses one classroom. Extending the schema with a `StudentEnrollment` many-to-many table and multi-room splitting for mega-courses would generalize it to arbitrary elective structures.
