"""
scheduler.py — Main Scheduling Orchestrator
============================================

VIVA EXPLANATION
----------------
This module is the BRIDGE between the database layer (Phase 3) and the
pure CSP solver (Phase 4).  It orchestrates the full pipeline:

  Step 1: Load subjects, classrooms, configuration, and constraints from DB.
  Step 2: Convert DB rows into pure-Python ExamVar / RoomInfo objects.
  Step 3: Build the conflict graph (which exams share students).
  Step 4: Generate domains (all valid timeslot × classroom pairs per exam).
  Step 5: Run the backtracking solver.
  Step 6: Validate the returned assignment (safety check).
  Step 7: Compute soft-constraint penalties.
  Step 8: Write the result to the Timetable database table.
  Step 9: Return a structured response to the API layer.

Keeping the solver (backtracking.py) independent of this file means the solver
can be unit-tested without a database connection.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import date, timedelta
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy.orm import Session

from app.config import ist_now

from app.ai_engine.backtracking import solve
from app.ai_engine.constraints import (
    check_capacity,
    check_date_range,
    check_fixed_constraints,
    times_overlap,
    validate_complete_assignment,
)
from app.ai_engine.csp import (
    DomainValue, ExamVar, RoomInfo, ScheduleConfig, TimeSlot,
)
from app.ai_engine.optimizer import (
    calculate_penalties, compute_schedule_metrics, optimize_assignment,
)
from app.models.models import (
    Classroom, ExamConfiguration, ExamConstraint, Student, Subject, Timetable,
)

logger = logging.getLogger(__name__)

# In-memory cache of the most recent solver run for AI visualization / telemetry
_LAST_RUN: Optional[dict] = None


def get_last_run() -> Optional[dict]:
    """Return telemetry and execution trace from the most recent solver run."""
    return _LAST_RUN


# ─────────────────────────────────────────────────────────────────────────────
# Step 2a — Build ExamVar objects from DB Subject rows
# ─────────────────────────────────────────────────────────────────────────────

def _build_exam_vars(
    subjects:               List[Subject],
    constraints_by_subject: Dict[int, list],
) -> List[ExamVar]:
    """
    Convert SQLAlchemy Subject rows → pure-Python ExamVar objects.
    Applies hard constraints from the ExamConstraint table.
    """
    exam_vars: List[ExamVar] = []
    for subj in subjects:
        exam = ExamVar(
            subject_id        = subj.id,
            subject_name      = subj.subject_name,
            subject_code      = subj.subject_code,
            department        = subj.department,
            semester          = subj.semester,
            duration_minutes  = subj.exam_duration,
            enrolled_students = subj.enrolled_students,
        )
        # Translate ExamConstraint rows into ExamVar fields
        for c in constraints_by_subject.get(subj.id, []):
            if c.constraint_type == "must_be_on" and c.required_date:
                exam.fixed_date = c.required_date
            elif c.constraint_type == "not_on" and c.required_date:
                exam.not_on_dates.append(c.required_date)
            elif c.constraint_type == "preferred_time" and c.required_time:
                exam.fixed_time = c.required_time
        exam_vars.append(exam)
    return exam_vars


# ─────────────────────────────────────────────────────────────────────────────
# Step 3 — Build conflict graph
# ─────────────────────────────────────────────────────────────────────────────

def build_conflict_graph(exams: List[ExamVar]) -> Dict[int, Set[int]]:
    """
    Determine which pairs of exams share students and therefore CANNOT overlap.

    Two exams conflict when their student populations overlap.  We approximate
    this using curriculum structure:
      same department + same semester → students take BOTH subjects.

    VIVA NOTE:
    Without an explicit student-subject enrolment table we use the curriculum
    structure as a proxy.  In a production system you would query:

        SELECT a.id, b.id
        FROM subjects a, subjects b
        WHERE EXISTS (
            SELECT 1 FROM enrolments e1 JOIN enrolments e2
            ON e1.student_id = e2.student_id
            WHERE e1.subject_id = a.id AND e2.subject_id = b.id
        )

    The conflict_graph is an ADJACENCY LIST:
        conflict_graph[subject_id] = set of subject_ids that conflict with it.
    """
    graph: Dict[int, Set[int]] = defaultdict(set)
    for i, e1 in enumerate(exams):
        for e2 in exams[i + 1:]:
            if e1.department == e2.department and e1.semester == e2.semester:
                graph[e1.subject_id].add(e2.subject_id)
                graph[e2.subject_id].add(e1.subject_id)
    return dict(graph)


# ─────────────────────────────────────────────────────────────────────────────
# Step 4a — Time slot generation helpers
# ─────────────────────────────────────────────────────────────────────────────

def _date_range(start_str: str, end_str: str) -> List[date]:
    """Return every calendar date in [start_str, end_str] inclusive."""
    start = date.fromisoformat(start_str)
    end   = date.fromisoformat(end_str)
    result, cur = [], start
    while cur <= end:
        result.append(cur)
        cur += timedelta(days=1)
    return result


def _to_minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _from_minutes(mins: int) -> str:
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _generate_slots_for_exam(exam: ExamVar, config: ScheduleConfig) -> List[TimeSlot]:
    """
    Enumerate every valid TimeSlot for `exam` within the config window.

    Start-time grid:
      grid[0] = config.start_time
      grid[k] = grid[k-1] + config.slot_duration + config.break_duration

    A start time t is valid if  t + exam.duration_minutes ≤ config.end_time.

    VIVA NOTE:
    Using a regular grid means exams always start at predictable times
    (e.g. 08:00, 10:30, 13:00) rather than arbitrary offsets.  Using each
    exam's OWN duration to compute end time allows exams of different lengths
    (120 min vs 180 min) to co-exist on the same timetable grid.
    """
    slot_step = config.slot_duration + config.break_duration
    day_start = _to_minutes(config.start_time)
    day_end   = _to_minutes(config.end_time)
    dates     = _date_range(config.start_date, config.end_date)
    slots: List[TimeSlot] = []

    for d in dates:
        d_str = d.isoformat()

        # Apply hard date constraints early
        if exam.fixed_date and d_str != exam.fixed_date:
            continue
        if d_str in exam.not_on_dates:
            continue

        start_min = day_start
        while True:
            end_min = start_min + exam.duration_minutes
            if end_min > day_end:
                break   # exam doesn't fit within the daily window

            start_str = _from_minutes(start_min)

            # Apply fixed-time constraint
            if exam.fixed_time and start_str != exam.fixed_time:
                start_min += slot_step
                continue

            slots.append(TimeSlot(
                exam_date  = d_str,
                start_time = start_str,
                end_time   = _from_minutes(end_min),
            ))
            start_min += slot_step

    return slots


# ─────────────────────────────────────────────────────────────────────────────
# Step 4b — Domain generation
# ─────────────────────────────────────────────────────────────────────────────

def generate_domains(
    exams:  List[ExamVar],
    rooms:  List[RoomInfo],
    config: ScheduleConfig,
) -> Dict[int, List[DomainValue]]:
    """
    For every exam variable, build the full list of valid DomainValues
    (timeslot × classroom pairs satisfying STATIC hard constraints).

    Static means: capacity ≥ enrolled, room is available, slot in date range.
    Dynamic constraints (room double-booking, student clash) are checked during
    the search itself because they depend on other variables' assignments.

    VIVA NOTE:
    Pre-filtering domains before search is called 'initial constraint propagation'
    or 'node consistency checking'.  Removing obviously invalid values BEFORE
    search reduces the search space and speeds up the solver — often dramatically
    (e.g. a 200-student exam immediately eliminates all small rooms from its domain).
    """
    available_rooms = [r for r in rooms if r.availability]
    domains: Dict[int, List[DomainValue]] = {}

    for exam in exams:
        slots  = _generate_slots_for_exam(exam, config)
        values: List[DomainValue] = []

        for slot in slots:
            for room in available_rooms:
                if room.capacity >= exam.enrolled_students:
                    values.append(DomainValue(
                        timeslot     = slot,
                        classroom_id = room.id,
                        room_number  = room.room_number,
                        capacity     = room.capacity,
                    ))

        domains[exam.subject_id] = values

    return domains


# ─────────────────────────────────────────────────────────────────────────────
# Step 8 — Persist assignment to the Timetable table
# ─────────────────────────────────────────────────────────────────────────────

def _save_to_db(assignment: Dict[int, DomainValue], db: Session) -> None:
    """Clear the existing timetable and write the new assignment to the DB."""
    db.query(Timetable).delete()
    db.commit()

    for subject_id, val in assignment.items():
        entry = Timetable(
            subject_id   = subject_id,
            classroom_id = val.classroom_id,
            exam_date    = val.timeslot.exam_date,
            start_time   = val.timeslot.start_time,
            end_time     = val.timeslot.end_time,
            status       = "scheduled",
            notes        = "Generated by CSP backtracking solver (MRV + Degree + LCV + FC)",
        )
        db.add(entry)
    db.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Error response helper
# ─────────────────────────────────────────────────────────────────────────────

def _error_response(status: str, message: str,
                    stats: Optional[dict] = None,
                    errors: Optional[list] = None,
                    trace: Optional[list] = None) -> dict:
    return {
        "status":    status,
        "message":   message,
        "entries":   [],
        "stats":     stats or {},
        "penalties": {},
        "errors":    errors or [],
        "trace":     trace or [],
    }


# ─────────────────────────────────────────────────────────────────────────────
# Main entry point
# ─────────────────────────────────────────────────────────────────────────────

def generate_schedule(
    db:                   Session,
    time_limit_s:         int = 60,
    use_mrv:              bool = True,
    use_degree:           bool = True,
    use_lcv:              bool = True,
    use_forward_checking: bool = True,
    max_backtracks:       Optional[int] = None,
) -> dict:
    """
    Full scheduling pipeline.  Returns a structured result dict.

    Success response
    ----------------
    {
        "status":   "success",
        "message":  "Timetable generated for N exams.",
        "entries":  [ { subject_code, exam_date, start_time, ... }, ... ],
        "stats":    { nodes_expanded, backtracks, ... },
        "penalties": { gap_penalty, total_penalty, quality, ... },
        "errors":   [],
    }

    Failure response
    ----------------
    {
        "status":   "infeasible" | "timeout" | "no_data" | "validation_failed",
        "message":  "Human-readable explanation.",
        "entries":  [],
        ...
    }
    """

    # ── 1. Load data from DB ─────────────────────────────────────────────────
    students    = db.query(Student).all()
    subjects    = db.query(Subject).all()
    classrooms  = db.query(Classroom).filter(Classroom.availability == True).all()
    configs     = db.query(ExamConfiguration).all()
    raw_constr  = db.query(ExamConstraint).all()

    if not subjects:
        return _error_response("no_data", "No subjects found. Load sample data first.")
    if not classrooms:
        return _error_response("no_data", "No available classrooms found.")
    if not configs:
        return _error_response("no_data", "No exam configuration found. Create one first.")

    # Use the most recently created configuration
    cfg_row = max(configs, key=lambda c: c.id)
    config  = ScheduleConfig(
        start_date    = cfg_row.start_date,
        end_date      = cfg_row.end_date,
        start_time    = cfg_row.start_time,
        end_time      = cfg_row.end_time,
        slot_duration = cfg_row.slot_duration,
        break_duration= cfg_row.break_duration,
    )

    # ── 2. Build pure-Python objects ─────────────────────────────────────────
    rooms = [
        RoomInfo(id=c.id, room_number=c.room_number,
                 capacity=c.capacity, availability=c.availability)
        for c in classrooms
    ]

    constr_by_subj: Dict[int, list] = defaultdict(list)
    for c in raw_constr:
        constr_by_subj[c.subject_id].append(c)

    exam_vars_list = _build_exam_vars(subjects, constr_by_subj)
    exam_vars_map  = {e.subject_id: e for e in exam_vars_list}

    # ── 3. Conflict graph ─────────────────────────────────────────────────────
    conflict_graph = build_conflict_graph(exam_vars_list)

    # ── 4. Domain generation ─────────────────────────────────────────────────
    domains = generate_domains(exam_vars_list, rooms, config)

    # Build pure CSP model snapshot (variables, domains, neighbors) for visualization
    csp_variables = []
    for exam in exam_vars_list:
        dom = domains.get(exam.subject_id, [])
        dates = sorted({dv.timeslot.exam_date for dv in dom})
        slots = sorted({f"{dv.timeslot.start_time}–{dv.timeslot.end_time}" for dv in dom})
        dom_rooms = sorted({f"{dv.room_number} (cap {dv.capacity})" for dv in dom})
        neighbors = sorted(
            exam_vars_map[nid].subject_code
            for nid in conflict_graph.get(exam.subject_id, set())
            if nid in exam_vars_map
        )
        csp_variables.append({
            "subject_id":          exam.subject_id,
            "subject_code":        exam.subject_code,
            "subject_name":        exam.subject_name,
            "department":          exam.department,
            "semester":            exam.semester,
            "duration_minutes":    exam.duration_minutes,
            "enrolled_students":   exam.enrolled_students,
            "initial_domain_size": len(dom),
            "conflict_neighbors":  neighbors,
            "degree":              len(neighbors),
            "available_dates":     dates,
            "available_slots":     slots,
            "available_rooms":     dom_rooms,
            "sample_values": [
                f"{dv.timeslot.exam_date} {dv.timeslot.start_time}–{dv.timeslot.end_time} ({dv.room_number})"
                for dv in dom[:10]
            ],
        })
    csp_model = {
        "variables": csp_variables,
        "total_variables": len(csp_variables),
        "total_domain_values": sum(v["initial_domain_size"] for v in csp_variables),
        "config": {
            "start_date":     config.start_date,
            "end_date":       config.end_date,
            "start_time":     config.start_time,
            "end_time":       config.end_time,
            "slot_duration":  config.slot_duration,
            "break_duration": config.break_duration,
        },
    }

    # Detect empty domains before wasting time on the solver
    empty = [e.subject_code for e in exam_vars_list
             if len(domains.get(e.subject_id, [])) == 0]
    if empty:
        return _error_response(
            "infeasible",
            f"The following exams have no valid (timeslot, classroom) combination: "
            f"{empty}. "
            f"Likely causes: no room has sufficient capacity, the date range is too "
            f"short, or fixed-date/time constraints are impossible to satisfy.",
        )

    logger.info(
        "CSP solver starting: %d exams, %d rooms, config %s→%s",
        len(exam_vars_list), len(rooms), config.start_date, config.end_date,
    )

    # ── 5. Run solver ─────────────────────────────────────────────────────────
    trace: list = []
    assignment, stats = solve(
        variables            = exam_vars_list,
        domains              = domains,
        conflict_graph       = conflict_graph,
        config               = config,
        time_limit_s         = time_limit_s,
        use_mrv              = use_mrv,
        use_degree           = use_degree,
        use_lcv              = use_lcv,
        use_forward_checking = use_forward_checking,
        max_backtracks       = max_backtracks,
        trace                = trace,
    )

    stats_dict = {
        "nodes_expanded":    stats.nodes_expanded,
        "backtracks":        stats.backtracks,
        "constraint_checks": stats.constraint_checks,
        "domains_pruned":    stats.domains_pruned,
        "assignments_made":  stats.assignments_made,
        "time_elapsed_ms":   round(stats.time_elapsed_ms, 1),
        "solution_found":    stats.solution_found,
        "total_exams":       len(exam_vars_list),
        "total_rooms":       len(rooms),
        "total_students":    len(students),
    }

    run_options = {
        "use_mrv":              use_mrv,
        "use_degree":           use_degree,
        "use_lcv":              use_lcv,
        "use_forward_checking": use_forward_checking,
        "max_backtracks":       max_backtracks,
        "time_limit_s":         time_limit_s,
    }

    global _LAST_RUN

    # ── 6. Handle solver failure ───────────────────────────────────────────────
    if assignment is None:
        if stats.time_elapsed_ms >= time_limit_s * 950:   # 95 % of limit
            res = _error_response(
                "timeout",
                f"Solver exceeded {time_limit_s}s time limit without finding a solution. "
                "Try: expanding the date range, adding more classrooms, or relaxing "
                "fixed-date constraints.",
                stats_dict,
                trace=trace,
            )
        elif max_backtracks is not None and stats.backtracks >= max_backtracks:
            res = _error_response(
                "infeasible",
                f"Solver reached max_backtracks limit ({max_backtracks}) without finding a solution. "
                "Try increasing Max Backtracks or enabling all heuristics (MRV + Degree + LCV + Forward Checking).",
                stats_dict,
                trace=trace,
            )
        else:
            res = _error_response(
                "infeasible",
                "No valid timetable exists for the current configuration. "
                "Common causes: too many same-semester subjects for available slots/rooms, "
                "or conflicting fixed-date/time constraints.",
                stats_dict,
                trace=trace,
            )
        _LAST_RUN = {
            "status":    res["status"],
            "message":   res["message"],
            "stats":     stats_dict,
            "penalties": {},
            "csp_model": csp_model,
            "trace":     trace,
            "options":   run_options,
            "timestamp": ist_now().isoformat(),
        }
        return res

    # ── 7. Validate assignment ────────────────────────────────────────────────
    valid, errors = validate_complete_assignment(
        assignment, exam_vars_map, conflict_graph, config
    )
    if not valid:
        res = _error_response(
            "validation_failed",
            "Solver returned an assignment that failed final validation. "
            "This is an internal bug — please report it.",
            stats_dict,
            errors,
            trace=trace,
        )
        _LAST_RUN = {
            "status":    res["status"],
            "message":   res["message"],
            "stats":     stats_dict,
            "penalties": {},
            "csp_model": csp_model,
            "trace":     trace,
            "options":   run_options,
            "timestamp": ist_now().isoformat(),
        }
        return res

    # ── 8. Soft-constraint penalties & schedule metrics ───────────────────────
    metrics   = compute_schedule_metrics(
        assignment, exam_vars_map, conflict_graph,
        config=config, rooms=rooms, students=students,
    )
    penalties = metrics["penalty_breakdown"]

    # ── 9. Save to DB ─────────────────────────────────────────────────────────
    _save_to_db(assignment, db)

    logger.info(
        "Schedule saved: %d entries, penalty=%.1f (%s), backtracks=%d, time=%.0fms",
        len(assignment), penalties["total_penalty"], penalties["quality"],
        stats.backtracks, stats.time_elapsed_ms,
    )

    # ── 10. Build response ────────────────────────────────────────────────────
    entries = []
    for sid, val in sorted(
        assignment.items(),
        key=lambda kv: (kv[1].timeslot.exam_date, kv[1].timeslot.start_time),
    ):
        exam = exam_vars_map[sid]
        entries.append({
            "subject_id":        sid,
            "subject_code":      exam.subject_code,
            "subject_name":      exam.subject_name,
            "department":        exam.department,
            "semester":          exam.semester,
            "enrolled_students": exam.enrolled_students,
            "exam_date":         val.timeslot.exam_date,
            "start_time":        val.timeslot.start_time,
            "end_time":          val.timeslot.end_time,
            "classroom_id":      val.classroom_id,
            "room_number":       val.room_number,
            "capacity":          val.capacity,
        })

    result = {
        "status":    "success",
        "message":   f"Timetable generated successfully for {len(entries)} exams.",
        "entries":   entries,
        "stats":     stats_dict,
        "penalties": penalties,
        "metrics":   metrics,
        "csp_model": csp_model,
        "errors":    [],
        "trace":     trace,
    }
    _LAST_RUN = {
        "status":    "success",
        "message":   result["message"],
        "stats":     stats_dict,
        "penalties": penalties,
        "metrics":   metrics,
        "csp_model": csp_model,
        "trace":     trace,
        "options":   run_options,
        "timestamp": ist_now().isoformat(),
    }
    return result


# ─────────────────────────────────────────────────────────────────────────────
# Soft-Constraint Optimizer Pipeline (POST /timetable/optimize)
# ─────────────────────────────────────────────────────────────────────────────

def optimize_existing_schedule(db: Session, max_passes: int = 10) -> dict:
    """
    Optimize the existing valid timetable in SQLite using Hill-Climbing local search
    to reduce soft-constraint penalties (gaps, daily overload, uneven distribution,
    room capacity waste, early/late slots) while keeping all hard constraints intact.
    If no timetable exists yet, generates one first and then optimizes it.
    """
    existing_rows = db.query(Timetable).all()
    if not existing_rows:
        gen_res = generate_schedule(db)
        if gen_res["status"] != "success":
            return gen_res
        existing_rows = db.query(Timetable).all()

    students   = db.query(Student).all()
    subjects   = db.query(Subject).all()
    classrooms = db.query(Classroom).filter(Classroom.availability == True).all()
    configs    = db.query(ExamConfiguration).all()
    raw_constr = db.query(ExamConstraint).all()

    if not subjects or not classrooms or not configs:
        return _error_response("no_data", "Missing subjects, available classrooms, or configuration.")

    cfg_row = max(configs, key=lambda c: c.id)
    config  = ScheduleConfig(
        start_date     = cfg_row.start_date,
        end_date       = cfg_row.end_date,
        start_time     = cfg_row.start_time,
        end_time       = cfg_row.end_time,
        slot_duration  = cfg_row.slot_duration,
        break_duration = cfg_row.break_duration,
    )
    rooms = [
        RoomInfo(id=c.id, room_number=c.room_number, capacity=c.capacity, availability=c.availability)
        for c in classrooms
    ]
    room_map = {r.id: r for r in rooms}

    constr_by_subj: Dict[int, list] = defaultdict(list)
    for c in raw_constr:
        constr_by_subj[c.subject_id].append(c)

    exam_vars_list = _build_exam_vars(subjects, constr_by_subj)
    exam_vars_map  = {e.subject_id: e for e in exam_vars_list}
    conflict_graph = build_conflict_graph(exam_vars_list)
    domains        = generate_domains(exam_vars_list, rooms, config)

    initial_assignment: Dict[int, DomainValue] = {}
    for row in existing_rows:
        room_info = room_map.get(row.classroom_id)
        if row.subject_id not in exam_vars_map or room_info is None:
            continue
        initial_assignment[row.subject_id] = DomainValue(
            timeslot     = TimeSlot(row.exam_date, row.start_time, row.end_time),
            classroom_id = row.classroom_id,
            room_number  = room_info.room_number,
            capacity     = room_info.capacity,
        )

    if len(initial_assignment) != len(exam_vars_list):
        gen_res = generate_schedule(db)
        if gen_res["status"] != "success":
            return gen_res
        return optimize_existing_schedule(db, max_passes=max_passes)

    # Validate existing timetable — optimize ONLY valid schedules
    valid_init, init_errors = validate_complete_assignment(
        initial_assignment, exam_vars_map, conflict_graph, config
    )
    if not valid_init:
        return _error_response(
            "invalid_timetable",
            "Existing timetable violates hard constraints and cannot be optimized. "
            "Re-generate a valid timetable first.",
            errors=init_errors,
        )

    best_assignment, before_pen, after_pen, opt_stats = optimize_assignment(
        initial_assignment = initial_assignment,
        domains            = domains,
        exam_vars          = exam_vars_map,
        conflict_graph     = conflict_graph,
        config             = config,
        max_passes         = max_passes,
        rooms              = rooms,
        students           = students,
    )

    _save_to_db(best_assignment, db)

    entries = []
    for sid, val in sorted(
        best_assignment.items(),
        key=lambda kv: (kv[1].timeslot.exam_date, kv[1].timeslot.start_time),
    ):
        exam = exam_vars_map[sid]
        entries.append({
            "subject_id":        sid,
            "subject_code":      exam.subject_code,
            "subject_name":      exam.subject_name,
            "department":        exam.department,
            "semester":          exam.semester,
            "enrolled_students": exam.enrolled_students,
            "exam_date":         val.timeslot.exam_date,
            "start_time":        val.timeslot.start_time,
            "end_time":          val.timeslot.end_time,
            "classroom_id":      val.classroom_id,
            "room_number":       val.room_number,
            "capacity":          val.capacity,
        })

    global _LAST_RUN
    prev_stats = (_LAST_RUN or {}).get("stats", {})
    prev_trace = (_LAST_RUN or {}).get("trace", [])
    opt_trace_step = {
        "step":        len(prev_trace) + 1,
        "action":      "Complete",
        "variable":    "Hill Climbing",
        "value":       f"Penalty {before_pen['total_penalty']} → {after_pen['total_penalty']}",
        "domainsLeft": 0,
        "backtracks":  prev_stats.get("backtracks", 0),
        "description": (
            f"Soft-constraint optimization evaluated {opt_stats['moves_evaluated']} candidate moves "
            f"and accepted {opt_stats['moves_accepted']} improvements "
            f"(quality: {before_pen['quality']} → {after_pen['quality']})."
        ),
    }

    updated_stats = {
        **prev_stats,
        "total_exams":    len(entries),
        "total_rooms":    len(rooms),
        "total_students": len(students),
        "optimization":   opt_stats,
    }
    _LAST_RUN = {
        "status":       "success",
        "message":      f"Optimized timetable: penalty reduced from {before_pen['total_penalty']} to {after_pen['total_penalty']} ({after_pen['quality']}).",
        "stats":        updated_stats,
        "penalties":    after_pen,
        "optimization": opt_stats,
        "csp_model":    (_LAST_RUN or {}).get("csp_model"),
        "trace":        prev_trace + [opt_trace_step],
        "options":      (_LAST_RUN or {}).get("options", {}),
        "timestamp":    ist_now().isoformat(),
    }

    return {
        "status":           "success",
        "message":          _LAST_RUN["message"],
        "entries":          entries,
        "stats":            updated_stats,
        "penalties":        after_pen,
        "before_penalties": before_pen,
        "optimization":     opt_stats,
        "errors":           [],
    }


# ─────────────────────────────────────────────────────────────────────────────
# Conflict Detection Report (GET /timetable/conflicts)
# ─────────────────────────────────────────────────────────────────────────────

def detect_timetable_conflicts(db: Session) -> dict:
    """
    Audit the persisted Timetable rows in SQLite against all 7 hard constraints
    and return detailed explanations for any violation.
    """
    rows       = db.query(Timetable).all()
    configs    = db.query(ExamConfiguration).all()
    raw_constr = db.query(ExamConstraint).all()

    cfg_row = max(configs, key=lambda c: c.id) if configs else None
    config  = ScheduleConfig(
        start_date     = cfg_row.start_date,
        end_date       = cfg_row.end_date,
        start_time     = cfg_row.start_time,
        end_time       = cfg_row.end_time,
        slot_duration  = cfg_row.slot_duration,
        break_duration = cfg_row.break_duration,
    ) if cfg_row else None

    constr_by_subj: Dict[int, list] = defaultdict(list)
    for c in raw_constr:
        constr_by_subj[c.subject_id].append(c)

    conflicts: List[dict] = []

    # Pairwise checks: room double-booking & student cohort clashes
    for i in range(len(rows)):
        a = rows[i]
        for j in range(i + 1, len(rows)):
            b = rows[j]
            if a.exam_date != b.exam_date:
                continue
            if not times_overlap(a.start_time, a.end_time, b.start_time, b.end_time):
                continue

            if a.classroom_id == b.classroom_id:
                conflicts.append({
                    "type":        "Room Conflict",
                    "severity":    "critical",
                    "examA":       a.subject.subject_code if a.subject else f"Subject #{a.subject_id}",
                    "examB":       b.subject.subject_code if b.subject else f"Subject #{b.subject_id}",
                    "detail":      (
                        f"Both scheduled in {a.classroom.room_number if a.classroom else a.classroom_id} "
                        f"on {a.exam_date} ({a.start_time}–{a.end_time} overlaps {b.start_time}–{b.end_time})."
                    ),
                    "explanation": "A single classroom cannot host two overlapping examinations simultaneously.",
                })

            if (
                a.subject and b.subject
                and a.subject.department == b.subject.department
                and a.subject.semester == b.subject.semester
            ):
                conflicts.append({
                    "type":        "Student Conflict",
                    "severity":    "high",
                    "examA":       a.subject.subject_code,
                    "examB":       b.subject.subject_code,
                    "detail":      (
                        f"{a.subject.department} Semester {a.subject.semester} students have overlapping exams "
                        f"on {a.exam_date} ({a.start_time}–{a.end_time} vs {b.start_time}–{b.end_time})."
                    ),
                    "explanation": "Students in the same department and semester cannot sit two overlapping exams.",
                })

    # Per-entry checks: capacity, room availability, date range, duration, fixed constraints
    for r in rows:
        if not r.subject or not r.classroom:
            continue
        code = r.subject.subject_code
        exam = ExamVar(
            subject_id        = r.subject.id,
            subject_name      = r.subject.subject_name,
            subject_code      = code,
            department        = r.subject.department,
            semester          = r.subject.semester,
            duration_minutes  = r.subject.exam_duration,
            enrolled_students = r.subject.enrolled_students,
        )
        for c in constr_by_subj.get(r.subject_id, []):
            if c.constraint_type == "must_be_on" and c.required_date:
                exam.fixed_date = c.required_date
            elif c.constraint_type == "not_on" and c.required_date:
                exam.not_on_dates.append(c.required_date)
            elif c.constraint_type == "preferred_time" and c.required_time:
                exam.fixed_time = c.required_time

        val = DomainValue(
            timeslot     = TimeSlot(r.exam_date, r.start_time, r.end_time),
            classroom_id = r.classroom_id,
            room_number  = r.classroom.room_number,
            capacity     = r.classroom.capacity,
        )

        if check_capacity(exam, val.capacity):
            conflicts.append({
                "type":        "Capacity Overflow",
                "severity":    "critical",
                "examA":       code,
                "examB":       r.classroom.room_number,
                "detail":      f"{code} has {exam.enrolled_students} students but {r.classroom.room_number} capacity is {r.classroom.capacity}.",
                "explanation": "Classroom seating capacity must be greater than or equal to enrolled student count.",
            })

        if not r.classroom.availability:
            conflicts.append({
                "type":        "Room Unavailable",
                "severity":    "critical",
                "examA":       code,
                "examB":       r.classroom.room_number,
                "detail":      f"{code} is assigned to {r.classroom.room_number}, which is currently marked unavailable.",
                "explanation": "Exams may only be scheduled in available classrooms.",
            })

        if config and check_date_range(val.timeslot, config):
            conflicts.append({
                "type":        "Date Out of Range",
                "severity":    "high",
                "examA":       code,
                "examB":       r.exam_date,
                "detail":      f"{code} is on {r.exam_date}, outside configured period {config.start_date}–{config.end_date}.",
                "explanation": "All exams must fall within the configured examination date window.",
            })

        dur_actual = _to_minutes(r.end_time) - _to_minutes(r.start_time)
        if dur_actual != exam.duration_minutes:
            conflicts.append({
                "type":        "Duration Mismatch",
                "severity":    "medium",
                "examA":       code,
                "examB":       f"{dur_actual}m",
                "detail":      f"{code} requires {exam.duration_minutes} min, but slot {r.start_time}–{r.end_time} is {dur_actual} min.",
                "explanation": "Allocated slot length must match the subject's configured exam duration.",
            })

        if check_fixed_constraints(exam, val.timeslot):
            conflicts.append({
                "type":        "Fixed Constraint Violation",
                "severity":    "high",
                "examA":       code,
                "examB":       r.exam_date,
                "detail":      f"{code} at {r.exam_date} {r.start_time} violates a fixed-date, blackout-date, or fixed-time constraint.",
                "explanation": "Subject-level date/time scheduling constraint was violated.",
            })

    return {
        "total_conflicts": len(conflicts),
        "critical":        sum(1 for c in conflicts if c["severity"] == "critical"),
        "high":            sum(1 for c in conflicts if c["severity"] == "high"),
        "medium":          sum(1 for c in conflicts if c["severity"] == "medium"),
        "exams_checked":   len(rows),
        "is_valid":        len(conflicts) == 0,
        "conflicts":       conflicts,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Statistics & Algorithm Logs (GET /timetable/statistics, /algorithm-logs)
# ─────────────────────────────────────────────────────────────────────────────

def get_timetable_statistics(db: Session) -> dict:
    """Compute live timetable, student gap, room utilization, and soft-constraint statistics."""
    rows       = db.query(Timetable).all()
    students   = db.query(Student).all()
    subjects   = db.query(Subject).all()
    classrooms = db.query(Classroom).all()
    configs    = db.query(ExamConfiguration).all()

    cfg_row = max(configs, key=lambda c: c.id) if configs else None
    config  = ScheduleConfig(
        start_date     = cfg_row.start_date,
        end_date       = cfg_row.end_date,
        start_time     = cfg_row.start_time,
        end_time       = cfg_row.end_time,
        slot_duration  = cfg_row.slot_duration,
        break_duration = cfg_row.break_duration,
    ) if cfg_row else None

    rooms = [
        RoomInfo(id=c.id, room_number=c.room_number, capacity=c.capacity, availability=c.availability)
        for c in classrooms
    ]

    exams_per_day: Dict[str, int]  = defaultdict(int)
    exams_per_dept: Dict[str, int] = defaultdict(int)
    room_usage: Dict[int, dict]    = {}

    for c in classrooms:
        room_usage[c.id] = {
            "classroom_id":  c.id,
            "room_number":   c.room_number,
            "building":      c.building,
            "capacity":      c.capacity,
            "availability":  c.availability,
            "exams_hosted":  0,
            "peak_students": 0,
            "peak_fill_pct": 0,
        }

    exam_vars_map: Dict[int, ExamVar] = {}
    assignment: Dict[int, DomainValue] = {}

    for r in rows:
        exams_per_day[r.exam_date] += 1
        if r.subject:
            exams_per_dept[r.subject.department] += 1
            exam_vars_map[r.subject_id] = ExamVar(
                subject_id        = r.subject.id,
                subject_name      = r.subject.subject_name,
                subject_code      = r.subject.subject_code,
                department        = r.subject.department,
                semester          = r.subject.semester,
                duration_minutes  = r.subject.exam_duration,
                enrolled_students = r.subject.enrolled_students,
            )
        if r.classroom:
            assignment[r.subject_id] = DomainValue(
                timeslot     = TimeSlot(r.exam_date, r.start_time, r.end_time),
                classroom_id = r.classroom_id,
                room_number  = r.classroom.room_number,
                capacity     = r.classroom.capacity,
            )
            ru = room_usage.get(r.classroom_id)
            if ru and r.subject:
                ru["exams_hosted"] += 1
                ru["peak_students"] = max(ru["peak_students"], r.subject.enrolled_students)
                ru["peak_fill_pct"] = round((ru["peak_students"] / r.classroom.capacity) * 100) if r.classroom.capacity else 0

    metrics = {}
    penalties = {}
    if assignment:
        conflict_graph = build_conflict_graph(list(exam_vars_map.values()))
        metrics = compute_schedule_metrics(
            assignment, exam_vars_map, conflict_graph,
            config=config, rooms=rooms, students=students,
        )
        penalties = metrics["penalty_breakdown"]

    return {
        "totals": {
            "students":        len(students),
            "subjects":        len(subjects),
            "classrooms":      len(classrooms),
            "available_rooms": sum(1 for c in classrooms if c.availability),
            "scheduled_exams": len(rows),
            "exam_days":       len(exams_per_day),
            "rooms_used":      len({r.classroom_id for r in rows}),
        },
        "exams_per_day": [
            {"date": d, "exams": cnt} for d, cnt in sorted(exams_per_day.items())
        ],
        "exams_per_department": [
            {"department": dept, "exams": cnt} for dept, cnt in sorted(exams_per_dept.items())
        ],
        "room_utilization":          list(room_usage.values()),
        "penalties":                 penalties,
        "metrics":                   metrics,
        "last_solver_stats":         (_LAST_RUN or {}).get("stats", {}),
        "last_optimization":         (_LAST_RUN or {}).get("optimization"),
    }


def get_algorithm_logs() -> dict:
    """Return structured solver execution logs and step trace."""
    if not _LAST_RUN:
        return {
            "status":    "none",
            "message":   "No AI solver execution recorded yet in this server session.",
            "timestamp": None,
            "stats":     {},
            "penalties": {},
            "options":   {},
            "logs":      [],
            "trace":     [],
        }

    stats = _LAST_RUN.get("stats", {})
    trace = _LAST_RUN.get("trace", [])
    logs = [
        f"[{ev.get('action')}] {ev.get('variable')} → {ev.get('value')} | {ev.get('description')}"
        for ev in trace
    ]
    return {
        "status":       _LAST_RUN.get("status"),
        "message":      _LAST_RUN.get("message"),
        "timestamp":    _LAST_RUN.get("timestamp"),
        "stats":        stats,
        "penalties":    _LAST_RUN.get("penalties", {}),
        "optimization": _LAST_RUN.get("optimization"),
        "csp_model":    _LAST_RUN.get("csp_model"),
        "options":      _LAST_RUN.get("options", {}),
        "logs":         logs,
        "trace":        trace,
    }
