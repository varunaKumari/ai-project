"""
optimizer.py — Soft Constraint Penalty Evaluation & Valid-Only Local Search
==========================================================================

VIVA EXPLANATION
----------------
Soft constraints represent PREFERENCES rather than REQUIREMENTS.
Violating them does not invalidate the timetable, but makes it less desirable.

DISTINCTION FROM HARD CONSTRAINTS:
  Hard constraints (constraints.py)  → MUST hold.  Any violation → invalid timetable.
  Soft constraints (this module)     → SHOULD hold.  Violation → penalty score.

This module provides:
  1. Clearly defined weighted soft-constraint penalty functions:
       P1 — Gap penalty              (long idle gaps > 4 h on same day)
       P2 — Daily overload penalty   (> 2 exams/day for same student cohort)
       P3 — Distribution penalty     (uneven spread across ALL available dates)
       P4 — Capacity waste penalty   (unused classroom capacity > 50 % overhead)
       P5 — Time preference penalty  (early < 09:00 or late >= 16:00 slots)
  2. Student consecutive-exam gap analysis & long-gap student identification.
  3. Classroom utilization & unused capacity analytics.
  4. Valid-only Iterative Local Search (Hill Climbing with relocations & swaps):
       • Rejects invalid initial timetables.
       • Checks every candidate move/swap against hard constraints.
       • Validates the final timetable before returning.
       • Returns full before-and-after comparison metrics.
"""

import time
from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Set, Tuple

from app.ai_engine.constraints import is_consistent, validate_complete_assignment
from app.ai_engine.csp import DomainValue, ExamVar, RoomInfo, ScheduleConfig


# ─────────────────────────────────────────────────────────────────────────────
# Penalty weights (tune for the application's priorities)
# ─────────────────────────────────────────────────────────────────────────────
W_GAP           = 1.0    # per hour of large gap (> 4 h between cohort exams, same day)
W_LONG_MULTI    = 0.08   # per hour of excessive consecutive gap (> 72 h across days)
W_OVERLOAD      = 5.0    # per extra exam beyond 2 on the same day for a cohort
W_UNEVEN        = 2.0    # per exam above ideal daily average across available dates
W_WASTE         = 0.05   # per spare seat beyond 50 % excess
W_TIME          = 2.0    # per exam in an early (<09:00) or late (>=16:00) slot

SAME_DAY_LONG_GAP_HOURS  = 4.0
MULTI_DAY_LONG_GAP_HOURS = 72.0


def _to_minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _all_config_dates(config: ScheduleConfig) -> List[str]:
    start = date.fromisoformat(config.start_date)
    end   = date.fromisoformat(config.end_date)
    out, cur = [], start
    while cur <= end:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# P1 — Gap penalty
# ─────────────────────────────────────────────────────────────────────────────

def penalty_gaps(
    assignment:     Dict[int, DomainValue],
    conflict_graph: Dict[int, Set[int]],
) -> float:
    """
    Penalise long student exam gaps:
      1. Same-day idle gaps > 4 hours between conflicting exams.
      2. Excessive multi-day gaps > 72 hours (3 days) between consecutive exams
         for the same connected cohort.
    """
    penalty = 0.0
    seen: set = set()

    for sid_a, val_a in assignment.items():
        for sid_b in conflict_graph.get(sid_a, set()):
            if sid_b not in assignment:
                continue
            pair = frozenset({sid_a, sid_b})
            if pair in seen:
                continue
            seen.add(pair)

            val_b = assignment[sid_b]
            if val_a.timeslot.exam_date != val_b.timeslot.exam_date:
                continue

            end_first  = min(_to_minutes(val_a.timeslot.end_time),
                             _to_minutes(val_b.timeslot.end_time))
            start_last = max(_to_minutes(val_a.timeslot.start_time),
                             _to_minutes(val_b.timeslot.start_time))
            gap_min = max(start_last - end_first, 0)

            if gap_min > 240:   # more than 4 hours on the same day
                penalty += W_GAP * (gap_min - 240) / 60.0

    # Also penalize excessive multi-day gaps (> 72 h) between consecutive cohort exams
    # Group connected exams into cohort timelines
    visited: Set[int] = set()
    for sid in assignment:
        if sid in visited:
            continue
        comp: List[int] = []
        stack = [sid]
        while stack:
            cur = stack.pop()
            if cur in visited or cur not in assignment:
                continue
            visited.add(cur)
            comp.append(cur)
            for nb in conflict_graph.get(cur, set()):
                if nb not in visited and nb in assignment:
                    stack.append(nb)

        if len(comp) < 2:
            continue
        timeline = sorted(
            (assignment[x].timeslot.exam_date, assignment[x].timeslot.start_time, assignment[x].timeslot.end_time)
            for x in comp
        )
        for i in range(len(timeline) - 1):
            d1, _s1, e1 = timeline[i]
            d2,  s2, _e2 = timeline[i + 1]
            days_diff = (date.fromisoformat(d2) - date.fromisoformat(d1)).days
            if days_diff > 0:
                gap_hrs = (days_diff * 1440 + (_to_minutes(s2) - _to_minutes(e1))) / 60.0
                if gap_hrs > MULTI_DAY_LONG_GAP_HOURS:
                    penalty += W_LONG_MULTI * (gap_hrs - MULTI_DAY_LONG_GAP_HOURS)

    return penalty


# ─────────────────────────────────────────────────────────────────────────────
# P2 — Daily overload penalty
# ─────────────────────────────────────────────────────────────────────────────

def penalty_daily_overload(
    assignment: Dict[int, DomainValue],
    exam_vars:  Dict[int, ExamVar],
) -> float:
    """
    Penalise days where a student cohort (department + semester) has more
    than 2 exams.
    """
    day_cohort: Dict[str, Dict[Tuple, int]] = defaultdict(lambda: defaultdict(int))
    for sid, val in assignment.items():
        exam   = exam_vars[sid]
        cohort = (exam.department, exam.semester)
        day_cohort[val.timeslot.exam_date][cohort] += 1

    penalty = 0.0
    for _date, cohort_counts in day_cohort.items():
        for _cohort, count in cohort_counts.items():
            if count > 2:
                penalty += W_OVERLOAD * (count - 2)
    return penalty


# ─────────────────────────────────────────────────────────────────────────────
# P3 — Distribution penalty across available dates
# ─────────────────────────────────────────────────────────────────────────────

def penalty_uneven_distribution(
    assignment: Dict[int, DomainValue],
    config:     Optional[ScheduleConfig] = None,
) -> float:
    """
    Penalise uneven spread of exams across available exam dates.
    When `config` is supplied, ALL dates in [start_date, end_date] are included
    so empty days lower the average target and encourage spreading exams out.
    """
    if not assignment:
        return 0.0

    day_counts: Dict[str, int] = defaultdict(int)
    if config is not None:
        for d in _all_config_dates(config):
            day_counts[d] = 0

    for val in assignment.values():
        day_counts[val.timeslot.exam_date] += 1

    if not day_counts:
        return 0.0

    avg = sum(day_counts.values()) / len(day_counts)
    return sum(W_UNEVEN * max(count - avg, 0.0) for count in day_counts.values())


# ─────────────────────────────────────────────────────────────────────────────
# P4 — Capacity waste penalty
# ─────────────────────────────────────────────────────────────────────────────

def penalty_capacity_waste(
    assignment: Dict[int, DomainValue],
    exam_vars:  Dict[int, ExamVar],
) -> float:
    """
    Penalise assigning a room far larger than necessary.
    Zero penalty if capacity <= 150 % of enrolled students.
    """
    penalty = 0.0
    for sid, val in assignment.items():
        enrolled  = exam_vars[sid].enrolled_students
        cap       = val.capacity
        threshold = int(enrolled * 1.5)
        if cap > threshold:
            penalty += W_WASTE * (cap - threshold)
    return penalty


# ─────────────────────────────────────────────────────────────────────────────
# P5 — Time preference penalty
# ─────────────────────────────────────────────────────────────────────────────

def penalty_time_preference(assignment: Dict[int, DomainValue]) -> float:
    """
    Penalise very early (before 09:00) or very late (16:00 or later) exam starts.
    """
    penalty = 0.0
    for val in assignment.values():
        start_min = _to_minutes(val.timeslot.start_time)
        if start_min < 9 * 60 or start_min >= 16 * 60:
            penalty += W_TIME
    return penalty


# ─────────────────────────────────────────────────────────────────────────────
# Aggregated penalty report
# ─────────────────────────────────────────────────────────────────────────────

def calculate_penalties(
    assignment:     Dict[int, DomainValue],
    exam_vars:      Dict[int, ExamVar],
    conflict_graph: Dict[int, Set[int]],
    config:         Optional[ScheduleConfig] = None,
) -> dict:
    """
    Compute all weighted soft-constraint penalties and return a structured breakdown.
    """
    p_gap   = penalty_gaps(assignment, conflict_graph)
    p_load  = penalty_daily_overload(assignment, exam_vars)
    p_dist  = penalty_uneven_distribution(assignment, config=config)
    p_waste = penalty_capacity_waste(assignment, exam_vars)
    p_time  = penalty_time_preference(assignment)
    total   = p_gap + p_load + p_dist + p_waste + p_time

    quality = (
        "excellent" if total < 5 else
        "good"      if total < 20 else
        "fair"      if total < 50 else
        "poor"
    )

    return {
        "gap_penalty":             round(p_gap,   2),
        "daily_overload_penalty":  round(p_load,  2),
        "distribution_penalty":    round(p_dist,  2),
        "capacity_waste_penalty":  round(p_waste, 2),
        "time_preference_penalty": round(p_time,  2),
        "total_penalty":           round(total,   2),
        "quality":                 quality,
        "penalty_weights": {
            "gap":      W_GAP,
            "overload": W_OVERLOAD,
            "uneven":   W_UNEVEN,
            "waste":    W_WASTE,
            "time":     W_TIME,
        },
    }


# ─────────────────────────────────────────────────────────────────────────────
# Student Exam Gap & Long-Gap Identification
# ─────────────────────────────────────────────────────────────────────────────

def _extract_student_field(st: Any, field: str, default: Any = None) -> Any:
    if isinstance(st, dict):
        return st.get(field, default)
    return getattr(st, field, default)


def compute_student_gap_metrics(
    assignment: Dict[int, DomainValue],
    exam_vars:  Dict[int, ExamVar],
    students:   Optional[List[Any]] = None,
) -> dict:
    """
    Calculate the chronological gap between consecutive examinations for each
    student and identify students experiencing long gaps:
      • same_day_idle : consecutive exams on the same day separated by > 4 hours
      • multi_day_gap : consecutive exams separated by > 72 hours (3 days)
    """
    cohort_exams: Dict[Tuple[str, int], List[Tuple[str, str, str, str]]] = defaultdict(list)
    for sid, val in assignment.items():
        exam = exam_vars[sid]
        cohort_exams[(exam.department, exam.semester)].append((
            val.timeslot.exam_date,
            val.timeslot.start_time,
            val.timeslot.end_time,
            exam.subject_code,
        ))

    for k in cohort_exams:
        cohort_exams[k].sort(key=lambda item: (item[0], item[1]))

    # If no explicit student records are passed (e.g., pure unit tests),
    # create one representative record per active cohort.
    student_records = list(students) if students else [
        {
            "id":          idx + 1,
            "name":        f"{dept} Sem {sem} Cohort",
            "roll_number": f"{dept[:2].upper()}-S{sem}",
            "department":  dept,
            "semester":    sem,
        }
        for idx, (dept, sem) in enumerate(sorted(cohort_exams.keys()))
    ]

    all_gaps_hours:      List[float] = []
    same_day_gaps_hours: List[float] = []
    long_gap_entries:    List[dict]  = []
    long_gap_student_ids: Set[Any]   = set()

    for st in student_records:
        dept = _extract_student_field(st, "department", "")
        sem  = _extract_student_field(st, "semester", 0)
        timeline = cohort_exams.get((dept, sem), [])
        if len(timeline) < 2:
            continue

        sid         = _extract_student_field(st, "id")
        name        = _extract_student_field(st, "name", "Student")
        roll_number = _extract_student_field(st, "roll_number", "")

        for i in range(len(timeline) - 1):
            d1, _s1, e1, code1 = timeline[i]
            d2,  s2, _e2, code2 = timeline[i + 1]
            days_diff = (date.fromisoformat(d2) - date.fromisoformat(d1)).days
            gap_mins  = days_diff * 1440 + (_to_minutes(s2) - _to_minutes(e1))
            gap_hrs   = round(max(gap_mins, 0) / 60.0, 2)
            all_gaps_hours.append(gap_hrs)

            if days_diff == 0:
                same_day_gaps_hours.append(gap_hrs)
                if gap_hrs > SAME_DAY_LONG_GAP_HOURS:
                    long_gap_student_ids.add(sid)
                    long_gap_entries.append({
                        "student_id":  sid,
                        "name":        name,
                        "roll_number": roll_number,
                        "department":  dept,
                        "semester":    sem,
                        "gap_hours":   gap_hrs,
                        "gap_type":    "same_day_idle",
                        "exam_a":      f"{code1} ({d1} {e1})",
                        "exam_b":      f"{code2} ({d2} {s2})",
                    })
            elif gap_hrs > MULTI_DAY_LONG_GAP_HOURS:
                long_gap_student_ids.add(sid)
                long_gap_entries.append({
                    "student_id":  sid,
                    "name":        name,
                    "roll_number": roll_number,
                    "department":  dept,
                    "semester":    sem,
                    "gap_hours":   gap_hrs,
                    "gap_type":    "multi_day_gap",
                    "exam_a":      f"{code1} ({d1} {e1})",
                    "exam_b":      f"{code2} ({d2} {s2})",
                })

    long_gap_entries.sort(key=lambda item: item["gap_hours"], reverse=True)

    return {
        "avg_student_gap_hours":   round(sum(all_gaps_hours) / len(all_gaps_hours), 2) if all_gaps_hours else 0.0,
        "max_student_gap_hours":   round(max(all_gaps_hours), 2) if all_gaps_hours else 0.0,
        "avg_same_day_gap_hours":  round(sum(same_day_gaps_hours) / len(same_day_gaps_hours), 2) if same_day_gaps_hours else 0.0,
        "long_gap_students_count": len(long_gap_student_ids),
        "long_gap_students":       long_gap_entries[:40],
    }


# ─────────────────────────────────────────────────────────────────────────────
# Schedule Snapshot Metrics (Exams/Day, Classroom Utilization, Unused Capacity)
# ─────────────────────────────────────────────────────────────────────────────

def compute_schedule_metrics(
    assignment:     Dict[int, DomainValue],
    exam_vars:      Dict[int, ExamVar],
    conflict_graph: Dict[int, Set[int]],
    config:         Optional[ScheduleConfig] = None,
    rooms:          Optional[List[RoomInfo]] = None,
    students:       Optional[List[Any]] = None,
) -> dict:
    """
    Build a complete evaluation snapshot for a valid timetable assignment.
    """
    penalties = calculate_penalties(assignment, exam_vars, conflict_graph, config=config)
    gap_stats = compute_student_gap_metrics(assignment, exam_vars, students=students)

    # Exams per day (across all configured dates if available)
    day_counts: Dict[str, int] = {}
    if config is not None:
        for d in _all_config_dates(config):
            day_counts[d] = 0
    for val in assignment.values():
        day_counts[val.timeslot.exam_date] = day_counts.get(val.timeslot.exam_date, 0) + 1

    exams_per_day = [
        {"date": d, "count": cnt}
        for d, cnt in sorted(day_counts.items())
    ]

    # Classroom utilization & unused capacity
    total_enrolled = 0
    total_assigned_cap = 0
    room_acc: Dict[int, dict] = {}

    if rooms:
        for r in rooms:
            room_acc[r.id] = {
                "classroom_id":        r.id,
                "room_number":         r.room_number,
                "capacity":            r.capacity,
                "exams_hosted":        0,
                "total_enrolled":      0,
                "total_capacity_used": 0,
                "unused_capacity":     0,
                "utilization_pct":     0.0,
            }

    for sid, val in assignment.items():
        enrolled = exam_vars[sid].enrolled_students
        cap = val.capacity
        total_enrolled += enrolled
        total_assigned_cap += cap

        if val.classroom_id not in room_acc:
            room_acc[val.classroom_id] = {
                "classroom_id":        val.classroom_id,
                "room_number":         val.room_number,
                "capacity":            cap,
                "exams_hosted":        0,
                "total_enrolled":      0,
                "total_capacity_used": 0,
                "unused_capacity":     0,
                "utilization_pct":     0.0,
            }
        ru = room_acc[val.classroom_id]
        ru["exams_hosted"]        += 1
        ru["total_enrolled"]      += enrolled
        ru["total_capacity_used"] += cap
        ru["unused_capacity"]     += max(cap - enrolled, 0)

    for ru in room_acc.values():
        if ru["total_capacity_used"] > 0:
            ru["utilization_pct"] = round(
                (ru["total_enrolled"] / ru["total_capacity_used"]) * 100.0, 1
            )

    unused_classroom_capacity = max(total_assigned_cap - total_enrolled, 0)
    classroom_utilization_pct = (
        round((total_enrolled / total_assigned_cap) * 100.0, 1)
        if total_assigned_cap > 0 else 0.0
    )

    return {
        "penalty_score":             penalties["total_penalty"],
        "quality":                   penalties["quality"],
        "penalty_breakdown":         penalties,
        "avg_student_gap_hours":     gap_stats["avg_student_gap_hours"],
        "max_student_gap_hours":     gap_stats["max_student_gap_hours"],
        "avg_same_day_gap_hours":    gap_stats["avg_same_day_gap_hours"],
        "long_gap_students_count":   gap_stats["long_gap_students_count"],
        "long_gap_students":         gap_stats["long_gap_students"],
        "classroom_utilization_pct": classroom_utilization_pct,
        "unused_classroom_capacity": unused_classroom_capacity,
        "total_enrolled_seats":      total_enrolled,
        "total_assigned_capacity":   total_assigned_cap,
        "active_exam_days":          sum(1 for d in exams_per_day if d["count"] > 0),
        "exams_per_day":             exams_per_day,
        "room_utilization":          list(room_acc.values()),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Local Search Optimizer (Valid-Only Hill Climbing: Relocations + Swaps)
# ─────────────────────────────────────────────────────────────────────────────

def optimize_assignment(
    initial_assignment: Dict[int, DomainValue],
    domains:            Dict[int, List[DomainValue]],
    exam_vars:          Dict[int, ExamVar],
    conflict_graph:     Dict[int, Set[int]],
    config:             ScheduleConfig,
    max_passes:         int = 10,
    rooms:              Optional[List[RoomInfo]] = None,
    students:           Optional[List[Any]] = None,
) -> Tuple[Dict[int, DomainValue], dict, dict, dict]:
    """
    Improve a VALID timetable using Iterative Hill-Climbing Local Search
    (single-exam relocations + pairwise exam slot/room swaps) while strictly
    preserving all hard constraints.

    Raises ValueError if `initial_assignment` violates any hard constraint.

    Returns
    -------
    (best_assignment, before_penalties, after_penalties, optimization_summary)
    where `optimization_summary` includes full `before`, `after`, and `deltas`
    comparison metrics.
    """
    start_t = time.time()

    # ── Guard: ONLY optimize valid timetables ─────────────────────────────────
    valid_init, init_errors = validate_complete_assignment(
        initial_assignment, exam_vars, conflict_graph, config
    )
    if not valid_init:
        raise ValueError(
            "Cannot optimize an invalid timetable. Hard constraint violations found: "
            + "; ".join(init_errors[:5])
        )

    current = dict(initial_assignment)
    before_snapshot = compute_schedule_metrics(
        current, exam_vars, conflict_graph, config=config, rooms=rooms, students=students
    )
    before_penalties = before_snapshot["penalty_breakdown"]
    best_score = before_penalties["total_penalty"]

    moves_evaluated  = 0
    moves_accepted   = 0
    swaps_accepted   = 0
    passes_completed = 0

    domain_sets: Dict[int, Set[DomainValue]] = {
        sid: set(vals) for sid, vals in domains.items()
    }
    ordered_sids = sorted(
        current.keys(), key=lambda k: exam_vars[k].enrolled_students, reverse=True
    )

    for _pass_idx in range(max_passes):
        passes_completed += 1
        improved = False

        # Phase A: Single-exam relocations across valid domain values
        for sid in ordered_sids:
            exam     = exam_vars[sid]
            orig_val = current[sid]
            others   = {k: v for k, v in current.items() if k != sid}

            best_val_for_sid   = orig_val
            best_score_for_sid = best_score

            for cand in domains.get(sid, []):
                if cand == orig_val:
                    continue
                moves_evaluated += 1

                ok, _reason = is_consistent(exam, cand, others, conflict_graph, config)
                if not ok:
                    continue

                current[sid] = cand
                cand_score = calculate_penalties(
                    current, exam_vars, conflict_graph, config=config
                )["total_penalty"]
                if cand_score + 1e-6 < best_score_for_sid:
                    best_score_for_sid = cand_score
                    best_val_for_sid   = cand

            if best_val_for_sid != orig_val:
                current[sid] = best_val_for_sid
                best_score   = best_score_for_sid
                moves_accepted += 1
                improved = True
            else:
                current[sid] = orig_val

        # Phase B: Pairwise exam swaps (escaped capacity/slot bottlenecks)
        n = len(ordered_sids)
        for i in range(n):
            sid_a = ordered_sids[i]
            for j in range(i + 1, n):
                sid_b = ordered_sids[j]
                val_a = current[sid_a]
                val_b = current[sid_b]

                # Construct compatible swapped DomainValues preserving each exam's duration
                exam_a = exam_vars[sid_a]
                exam_b = exam_vars[sid_b]
                if exam_a.duration_minutes != exam_b.duration_minutes:
                    continue
                if val_b not in domain_sets.get(sid_a, set()):
                    continue
                if val_a not in domain_sets.get(sid_b, set()):
                    continue

                moves_evaluated += 1
                others_ab = {k: v for k, v in current.items() if k not in (sid_a, sid_b)}
                ok_a, _ = is_consistent(exam_a, val_b, others_ab, conflict_graph, config)
                if not ok_a:
                    continue
                others_ab[sid_a] = val_b
                ok_b, _ = is_consistent(exam_b, val_a, others_ab, conflict_graph, config)
                if not ok_b:
                    continue

                current[sid_a] = val_b
                current[sid_b] = val_a
                swap_score = calculate_penalties(
                    current, exam_vars, conflict_graph, config=config
                )["total_penalty"]

                if swap_score + 1e-6 < best_score:
                    best_score = swap_score
                    swaps_accepted += 1
                    improved = True
                else:
                    current[sid_a] = val_a
                    current[sid_b] = val_b

        if not improved:
            break

    # Final hard-constraint safety net — never return an invalid schedule
    valid_final, _final_errors = validate_complete_assignment(
        current, exam_vars, conflict_graph, config
    )
    if not valid_final:
        current = dict(initial_assignment)

    after_snapshot = compute_schedule_metrics(
        current, exam_vars, conflict_graph, config=config, rooms=rooms, students=students
    )
    after_penalties = after_snapshot["penalty_breakdown"]

    elapsed_ms = round((time.time() - start_t) * 1000, 1)
    before_score = before_penalties["total_penalty"]
    after_score  = after_penalties["total_penalty"]
    reduction    = round(before_score - after_score, 2)
    reduction_pct = round((reduction / before_score) * 100.0, 1) if before_score > 0 else 0.0

    opt_summary = {
        "moves_evaluated":  moves_evaluated,
        "moves_accepted":   moves_accepted,
        "swaps_accepted":   swaps_accepted,
        "passes_completed": passes_completed,
        "time_elapsed_ms":  elapsed_ms,
        "penalty_before":   before_score,
        "penalty_after":    after_score,
        "improvement":      reduction,
        "improvement_pct":  reduction_pct,
        "before":           before_snapshot,
        "after":            after_snapshot,
        "deltas": {
            "penalty_reduction":      reduction,
            "penalty_reduction_pct":  reduction_pct,
            "avg_gap_change_hours":   round(after_snapshot["avg_student_gap_hours"] - before_snapshot["avg_student_gap_hours"], 2),
            "max_gap_change_hours":   round(after_snapshot["max_student_gap_hours"] - before_snapshot["max_student_gap_hours"], 2),
            "utilization_change_pct": round(after_snapshot["classroom_utilization_pct"] - before_snapshot["classroom_utilization_pct"], 1),
            "unused_capacity_change": after_snapshot["unused_classroom_capacity"] - before_snapshot["unused_classroom_capacity"],
        },
    }
    return current, before_penalties, after_penalties, opt_summary
