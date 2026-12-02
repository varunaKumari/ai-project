"""
constraints.py — Hard Constraint Functions
==========================================

VIVA EXPLANATION
----------------
Constraints are the RULES every valid timetable must satisfy.
This module contains only PURE FUNCTIONS — no database access, no side-effects.
That makes them easy to unit-test and reason about independently.

HARD CONSTRAINTS (must never be violated — every violation invalidates the timetable):

  1. No two exams that share students may overlap in time.
     → check_student_conflict()

  2. No room may be double-booked at the same time.
     → check_room_conflict()

  3. Room capacity must be at least as large as the exam's enrolled_students count.
     → check_capacity()

  4. All exams must fall within the configured exam period (start_date – end_date).
     → check_date_range()

  5. Exams with fixed_date or fixed_time hard constraints must respect them.
     → check_fixed_constraints()

  6. Rooms marked as unavailable are excluded at domain-generation time (scheduler.py).

SOFT CONSTRAINTS (preferences — penalised but not forbidden) live in optimizer.py.

DESIGN PRINCIPLE:
  Every check function returns True when a CONFLICT is detected, False when
  the assignment is clean.  This "positive = bad" convention mirrors the
  typical CSP literature where constraint violation = True.
"""

from typing import Dict, Set, Tuple

from app.ai_engine.csp import DomainValue, ExamVar, ScheduleConfig, TimeSlot


# ─────────────────────────────────────────────────────────────────────────────
# Time arithmetic helpers
# ─────────────────────────────────────────────────────────────────────────────

def _to_minutes(hhmm: str) -> int:
    """Convert 'HH:MM' string to integer minutes-since-midnight."""
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def times_overlap(start1: str, end1: str, start2: str, end2: str) -> bool:
    """
    Return True when two time intervals [start1, end1) and [start2, end2)
    have a strictly positive intersection.

    VIVA NOTE — The overlap test:
      Two intervals [s1, e1) and [s2, e2) overlap when:
          s1 < e2  AND  s2 < e1
      We use STRICT less-than so that back-to-back exams (end1 == start2)
      do NOT conflict — the room is available again exactly when the first
      exam ends, so the next exam can begin immediately.

    Examples
    --------
    08:00–10:00 vs 09:00–11:00  → overlap    (09:00 < 10:00 and 08:00 < 11:00)
    08:00–10:00 vs 10:00–12:00  → NO overlap  (10:00 < 10:00 is False)
    08:00–10:00 vs 11:00–13:00  → NO overlap  (11:00 < 10:00 is False)
    """
    s1, e1 = _to_minutes(start1), _to_minutes(end1)
    s2, e2 = _to_minutes(start2), _to_minutes(end2)
    return s1 < e2 and s2 < e1


def slots_overlap(ts1: TimeSlot, ts2: TimeSlot) -> bool:
    """
    Two TimeSlots overlap when they share the SAME date AND their time
    windows intersect.  Different dates → no overlap by definition.
    """
    if ts1.exam_date != ts2.exam_date:
        return False
    return times_overlap(ts1.start_time, ts1.end_time, ts2.start_time, ts2.end_time)


# ─────────────────────────────────────────────────────────────────────────────
# Constraint 1 — Room double-booking check
# ─────────────────────────────────────────────────────────────────────────────

def check_room_conflict(
    timeslot:     TimeSlot,
    classroom_id: int,
    assignment:   Dict[int, DomainValue],
) -> bool:
    """
    Return True when `classroom_id` is already booked at a time that overlaps
    with `timeslot` in the current partial assignment.

    VIVA NOTE:
    We scan ALL committed assignments looking for the same room_id.
    When found, we check for time overlap.  Two exams CAN share a room as long
    as their time windows do not intersect (sequential exams in the same room).
    Time complexity: O(|assignment|).  For realistic problems (≤ 50 exams) this
    is negligible.
    """
    for assigned_val in assignment.values():
        if assigned_val.classroom_id == classroom_id:
            if slots_overlap(timeslot, assigned_val.timeslot):
                return True   # conflict — room is already booked
    return False


# ─────────────────────────────────────────────────────────────────────────────
# Constraint 2 — Student (cohort) conflict check
# ─────────────────────────────────────────────────────────────────────────────

def check_student_conflict(
    exam:           ExamVar,
    timeslot:       TimeSlot,
    assignment:     Dict[int, DomainValue],
    conflict_graph: Dict[int, Set[int]],
) -> bool:
    """
    Return True when a neighbouring exam (one that shares students) is already
    assigned to a timeslot that overlaps with `timeslot`.

    VIVA NOTE:
    We approximate student conflict using the CONFLICT GRAPH, which encodes
    pairs of exams that share a student cohort (same department + same semester).
    Two subjects in the same cohort cannot run simultaneously.

    Real-world note: without an explicit student-subject enrolment table we use
    curriculum structure as a proxy: students in the same department and semester
    follow the same timetable.  In a production system you would query:
        SELECT s.id FROM students s
        JOIN enrolments e1 ON e1.student_id = s.id AND e1.subject_id = A
        JOIN enrolments e2 ON e2.student_id = s.id AND e2.subject_id = B
    and test whether the result is non-empty.
    """
    neighbours = conflict_graph.get(exam.subject_id, set())
    for nbr_id in neighbours:
        if nbr_id in assignment:
            if slots_overlap(timeslot, assignment[nbr_id].timeslot):
                return True   # student clash
    return False


# ─────────────────────────────────────────────────────────────────────────────
# Constraint 3 — Capacity check
# ─────────────────────────────────────────────────────────────────────────────

def check_capacity(exam: ExamVar, capacity: int) -> bool:
    """
    Return True (conflict) when the room has fewer seats than enrolled students.

    VIVA NOTE:
    This constraint is checked at DOMAIN GENERATION time (before search),
    so by the time the backtracking solver sees a DomainValue it already satisfies
    capacity.  We also include it in is_consistent() as a safety net.
    """
    return capacity < exam.enrolled_students


# ─────────────────────────────────────────────────────────────────────────────
# Constraint 4 — Date-range check
# ─────────────────────────────────────────────────────────────────────────────

def check_date_range(timeslot: TimeSlot, config: ScheduleConfig) -> bool:
    """
    Return True (conflict) when the timeslot's date is outside [start_date, end_date].

    String comparison works for ISO-8601 dates because they sort lexicographically.
    """
    return not (config.start_date <= timeslot.exam_date <= config.end_date)


# ─────────────────────────────────────────────────────────────────────────────
# Constraint 5 — Fixed-date / fixed-time check
# ─────────────────────────────────────────────────────────────────────────────

def check_fixed_constraints(exam: ExamVar, timeslot: TimeSlot) -> bool:
    """
    Return True (conflict) when the exam's hard scheduling requirements are violated.

    Three types of hard ExamConstraint:
      • must_be_on  → the exam MUST fall on exam.fixed_date
      • not_on      → the exam MUST NOT fall on any date in exam.not_on_dates
      • preferred_time (treated as hard) → the exam MUST start at exam.fixed_time

    VIVA NOTE:
    Fixed constraints come from the ExamConstraint database table.  They are
    loaded into ExamVar fields before domain generation, so most violating
    slots are filtered out early.  This check acts as a final guard during search.
    """
    if exam.fixed_date and timeslot.exam_date != exam.fixed_date:
        return True
    if exam.fixed_time and timeslot.start_time != exam.fixed_time:
        return True
    if timeslot.exam_date in exam.not_on_dates:
        return True
    return False


# ─────────────────────────────────────────────────────────────────────────────
# Combined consistency check — called by the backtracking solver
# ─────────────────────────────────────────────────────────────────────────────

def is_consistent(
    exam:           ExamVar,
    value:          DomainValue,
    assignment:     Dict[int, DomainValue],
    conflict_graph: Dict[int, Set[int]],
    config:         ScheduleConfig,
) -> Tuple[bool, str]:
    """
    Check ALL hard constraints for a proposed (exam → value) assignment
    against the current partial assignment.

    Returns
    -------
    (True,  "")        — value is consistent; safe to assign.
    (False, reason)    — which constraint failed and why.

    VIVA NOTE:
    This is the CONSTRAINT CHECK step in the backtracking algorithm.
    Before we commit exam=value we call is_consistent().  If it returns False
    we skip this value entirely without recursing — pruning an entire subtree
    of the search tree with a single check.  This is what makes backtracking
    far more efficient than exhaustive enumeration.
    """
    ts = value.timeslot

    if check_date_range(ts, config):
        return False, f"date {ts.exam_date} outside configured exam period"

    if check_fixed_constraints(exam, ts):
        return False, f"violates fixed-date or fixed-time constraint for {exam.subject_code}"

    if check_capacity(exam, value.capacity):
        return False, (f"room {value.room_number} capacity {value.capacity} "
                       f"< enrolled {exam.enrolled_students}")

    if check_room_conflict(ts, value.classroom_id, assignment):
        return False, f"room {value.room_number} already booked at {ts}"

    if check_student_conflict(exam, ts, assignment, conflict_graph):
        return False, f"student cohort clash at {ts} for {exam.subject_code}"

    return True, ""


# ─────────────────────────────────────────────────────────────────────────────
# Full-timetable validation — run AFTER the solver returns
# ─────────────────────────────────────────────────────────────────────────────

def validate_complete_assignment(
    assignment:     Dict[int, DomainValue],
    exam_vars:      Dict[int, ExamVar],
    conflict_graph: Dict[int, Set[int]],
    config:         ScheduleConfig,
) -> Tuple[bool, list]:
    """
    Re-check every hard constraint on a COMPLETE assignment.
    Acts as a safety net before writing to the database.

    Returns (True, []) for a fully valid timetable.
    Returns (False, [list of violation strings]) otherwise.

    VIVA NOTE:
    Running a final validation pass is good engineering practice.  It guards
    against subtle implementation bugs where a constraint was mis-checked during
    search and an invalid timetable was returned anyway.  For an AI course
    project it also demonstrates rigour: we never blindly trust the solver's output.
    """
    errors = []
    items = list(assignment.items())   # [(subject_id, DomainValue)]

    for i, (sid_a, val_a) in enumerate(items):
        exam_a = exam_vars[sid_a]

        if check_date_range(val_a.timeslot, config):
            errors.append(f"{exam_a.subject_code}: date {val_a.timeslot.exam_date} outside exam period")

        if check_capacity(exam_a, val_a.capacity):
            errors.append(f"{exam_a.subject_code}: capacity {val_a.capacity} "
                          f"< {exam_a.enrolled_students} enrolled students")

        if check_fixed_constraints(exam_a, val_a.timeslot):
            errors.append(f"{exam_a.subject_code}: fixed-date/time constraint violated")

        for sid_b, val_b in items[i + 1:]:
            exam_b = exam_vars[sid_b]

            # Room double-booking
            if (val_a.classroom_id == val_b.classroom_id
                    and slots_overlap(val_a.timeslot, val_b.timeslot)):
                errors.append(
                    f"Room {val_a.room_number} double-booked: "
                    f"{exam_a.subject_code} and {exam_b.subject_code} at {val_a.timeslot}"
                )

            # Student clash
            if (sid_b in conflict_graph.get(sid_a, set())
                    and slots_overlap(val_a.timeslot, val_b.timeslot)):
                errors.append(
                    f"Student clash: {exam_a.subject_code} and {exam_b.subject_code} "
                    f"both on {val_a.timeslot.exam_date} at {val_a.timeslot.start_time}"
                )

    return (len(errors) == 0, errors)
