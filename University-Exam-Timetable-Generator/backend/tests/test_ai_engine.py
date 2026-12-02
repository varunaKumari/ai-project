"""
test_ai_engine.py
=================
Unit tests for every module in the CSP AI engine.

Run from the backend directory:
    python -m pytest tests/test_ai_engine.py -v

The tests are PURELY IN-MEMORY — no database connection required.
They build small, hand-crafted problems and verify correct behaviour.

Test modules:
  TestConstraints       — constraint checking functions (constraints.py)
  TestHeuristics        — MRV, Degree, LCV (heuristics.py)
  TestForwardChecking   — domain pruning (forward_checking.py)
  TestBacktracking      — full solver on small problems (backtracking.py)
  TestSchedulerHelpers  — domain generation, conflict graph (scheduler.py)
  TestOptimizer         — soft constraint penalties (optimizer.py)
  TestEdgeCases         — boundary / stress cases
"""

import sys
import os

# Ensure the backend directory is on the path so imports resolve
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from typing import Dict, List, Set

from app.ai_engine.csp import (
    DomainValue, ExamVar, RoomInfo, ScheduleConfig, SearchStats, TimeSlot,
)
from app.ai_engine.constraints import (
    times_overlap, slots_overlap,
    check_room_conflict, check_student_conflict, check_capacity,
    check_date_range, check_fixed_constraints, is_consistent,
    validate_complete_assignment,
)
from app.ai_engine.heuristics import mrv, degree, select_variable, lcv
from app.ai_engine.forward_checking import forward_check, restore_domains
from app.ai_engine.backtracking import solve
from app.ai_engine.scheduler import build_conflict_graph, generate_domains
from app.ai_engine.optimizer import (
    penalty_gaps, penalty_daily_overload, penalty_uneven_distribution,
    penalty_capacity_waste, penalty_time_preference, calculate_penalties,
    compute_student_gap_metrics, compute_schedule_metrics, optimize_assignment,
)


# ─────────────────────────────────────────────────────────────────────────────
# Shared fixtures / helpers
# ─────────────────────────────────────────────────────────────────────────────

def make_exam(
    subject_id: int,
    subject_code: str = "TST101",
    department: str = "CS",
    semester: int = 1,
    duration: int = 120,
    students: int = 30,
    fixed_date: str = None,
    fixed_time: str = None,
    not_on: list = None,
) -> ExamVar:
    return ExamVar(
        subject_id=subject_id,
        subject_name=f"Subject {subject_id}",
        subject_code=subject_code,
        department=department,
        semester=semester,
        duration_minutes=duration,
        enrolled_students=students,
        fixed_date=fixed_date,
        fixed_time=fixed_time,
        not_on_dates=not_on or [],
    )


def make_slot(d: str, s: str, e: str) -> TimeSlot:
    return TimeSlot(exam_date=d, start_time=s, end_time=e)


def make_val(d: str, s: str, e: str, room_id: int = 1,
             room_num: str = "A", cap: int = 100) -> DomainValue:
    return DomainValue(
        timeslot=make_slot(d, s, e),
        classroom_id=room_id,
        room_number=room_num,
        capacity=cap,
    )


def default_config() -> ScheduleConfig:
    return ScheduleConfig(
        start_date="2024-12-01",
        end_date="2024-12-05",
        start_time="08:00",
        end_time="18:00",
        slot_duration=120,
        break_duration=30,
    )


# ═════════════════════════════════════════════════════════════════════════════
# 1. CONSTRAINTS
# ═════════════════════════════════════════════════════════════════════════════

class TestConstraints:
    """Tests for all hard constraint checking functions."""

    # ── times_overlap ─────────────────────────────────────────────────────────

    def test_times_overlap_clear_overlap(self):
        """09:00–11:00 clearly overlaps 10:00–12:00."""
        assert times_overlap("09:00", "11:00", "10:00", "12:00") is True

    def test_times_overlap_contained(self):
        """09:00–11:00 fully contained in 08:00–13:00 → overlap."""
        assert times_overlap("09:00", "11:00", "08:00", "13:00") is True

    def test_times_no_overlap_adjacent(self):
        """Back-to-back: 08:00–10:00 and 10:00–12:00 must NOT conflict."""
        assert times_overlap("08:00", "10:00", "10:00", "12:00") is False

    def test_times_no_overlap_disjoint(self):
        """08:00–10:00 and 11:00–13:00 — a 1-hour gap between them."""
        assert times_overlap("08:00", "10:00", "11:00", "13:00") is False

    def test_times_overlap_1_minute(self):
        """09:59 overlap of one minute should still be a conflict."""
        assert times_overlap("08:00", "10:00", "09:59", "11:00") is True

    # ── slots_overlap ─────────────────────────────────────────────────────────

    def test_slots_different_dates_no_overlap(self):
        ts1 = make_slot("2024-12-01", "08:00", "10:00")
        ts2 = make_slot("2024-12-02", "08:00", "10:00")
        assert slots_overlap(ts1, ts2) is False

    def test_slots_same_date_overlap(self):
        ts1 = make_slot("2024-12-01", "08:00", "10:00")
        ts2 = make_slot("2024-12-01", "09:00", "11:00")
        assert slots_overlap(ts1, ts2) is True

    def test_slots_same_date_adjacent(self):
        ts1 = make_slot("2024-12-01", "08:00", "10:00")
        ts2 = make_slot("2024-12-01", "10:00", "12:00")
        assert slots_overlap(ts1, ts2) is False

    # ── check_room_conflict ───────────────────────────────────────────────────

    def test_room_conflict_same_room_overlap(self):
        """Same room, overlapping time → conflict."""
        assignment = {1: make_val("2024-12-01", "08:00", "10:00", room_id=1)}
        assert check_room_conflict(
            make_slot("2024-12-01", "09:00", "11:00"), 1, assignment
        ) is True

    def test_room_conflict_different_room(self):
        """Different room → no conflict even if time overlaps."""
        assignment = {1: make_val("2024-12-01", "08:00", "10:00", room_id=1)}
        assert check_room_conflict(
            make_slot("2024-12-01", "08:00", "10:00"), 2, assignment
        ) is False

    def test_room_conflict_same_room_no_overlap(self):
        """Same room, back-to-back (no time overlap) → no conflict."""
        assignment = {1: make_val("2024-12-01", "08:00", "10:00", room_id=1)}
        assert check_room_conflict(
            make_slot("2024-12-01", "10:00", "12:00"), 1, assignment
        ) is False

    def test_room_conflict_empty_assignment(self):
        """No existing assignments → no conflict."""
        assert check_room_conflict(
            make_slot("2024-12-01", "08:00", "10:00"), 1, {}
        ) is False

    # ── check_student_conflict ────────────────────────────────────────────────

    def test_student_conflict_neighbour_overlaps(self):
        """Neighbouring exam (same cohort) in overlapping slot → conflict."""
        exam = make_exam(1, department="CS", semester=1)
        conflict_graph = {1: {2}}
        assignment = {2: make_val("2024-12-01", "08:00", "10:00")}
        assert check_student_conflict(
            exam, make_slot("2024-12-01", "09:00", "11:00"), assignment, conflict_graph
        ) is True

    def test_student_conflict_neighbour_different_day(self):
        """Neighbouring exam on a DIFFERENT day → no student conflict."""
        exam = make_exam(1, department="CS", semester=1)
        conflict_graph = {1: {2}}
        assignment = {2: make_val("2024-12-01", "08:00", "10:00")}
        assert check_student_conflict(
            exam, make_slot("2024-12-02", "08:00", "10:00"), assignment, conflict_graph
        ) is False

    def test_student_conflict_no_neighbours(self):
        """Exam with no neighbours → never a student conflict."""
        exam = make_exam(1, department="CS", semester=1)
        conflict_graph: Dict[int, Set[int]] = {}
        assignment = {2: make_val("2024-12-01", "08:00", "10:00")}
        assert check_student_conflict(
            exam, make_slot("2024-12-01", "08:00", "10:00"), assignment, conflict_graph
        ) is False

    def test_student_conflict_unassigned_neighbour(self):
        """Neighbour exists in graph but is NOT yet assigned → no conflict."""
        exam = make_exam(1, department="CS", semester=1)
        conflict_graph = {1: {2}}
        assignment: Dict[int, DomainValue] = {}   # 2 not assigned
        assert check_student_conflict(
            exam, make_slot("2024-12-01", "08:00", "10:00"), assignment, conflict_graph
        ) is False

    # ── check_capacity ────────────────────────────────────────────────────────

    def test_capacity_too_small(self):
        exam = make_exam(1, students=50)
        assert check_capacity(exam, 40) is True    # conflict

    def test_capacity_exact_fit(self):
        exam = make_exam(1, students=50)
        assert check_capacity(exam, 50) is False   # no conflict

    def test_capacity_large_room(self):
        exam = make_exam(1, students=50)
        assert check_capacity(exam, 200) is False  # no conflict

    # ── check_date_range ─────────────────────────────────────────────────────

    def test_date_in_range(self):
        cfg = default_config()
        assert check_date_range(make_slot("2024-12-03", "08:00", "10:00"), cfg) is False

    def test_date_before_range(self):
        cfg = default_config()
        assert check_date_range(make_slot("2024-11-30", "08:00", "10:00"), cfg) is True

    def test_date_after_range(self):
        cfg = default_config()
        assert check_date_range(make_slot("2024-12-06", "08:00", "10:00"), cfg) is True

    def test_date_on_boundary(self):
        cfg = default_config()
        assert check_date_range(make_slot("2024-12-01", "08:00", "10:00"), cfg) is False
        assert check_date_range(make_slot("2024-12-05", "08:00", "10:00"), cfg) is False

    # ── check_fixed_constraints ───────────────────────────────────────────────

    def test_fixed_date_matched(self):
        exam = make_exam(1, fixed_date="2024-12-02")
        assert check_fixed_constraints(exam, make_slot("2024-12-02", "08:00", "10:00")) is False

    def test_fixed_date_mismatched(self):
        exam = make_exam(1, fixed_date="2024-12-02")
        assert check_fixed_constraints(exam, make_slot("2024-12-03", "08:00", "10:00")) is True

    def test_fixed_time_matched(self):
        exam = make_exam(1, fixed_time="10:30")
        assert check_fixed_constraints(exam, make_slot("2024-12-02", "10:30", "12:30")) is False

    def test_fixed_time_mismatched(self):
        exam = make_exam(1, fixed_time="10:30")
        assert check_fixed_constraints(exam, make_slot("2024-12-02", "08:00", "10:00")) is True

    def test_not_on_date_blocked(self):
        exam = make_exam(1, not_on=["2024-12-03"])
        assert check_fixed_constraints(exam, make_slot("2024-12-03", "08:00", "10:00")) is True

    def test_not_on_date_other_allowed(self):
        exam = make_exam(1, not_on=["2024-12-03"])
        assert check_fixed_constraints(exam, make_slot("2024-12-04", "08:00", "10:00")) is False

    # ── is_consistent (combined) ──────────────────────────────────────────────

    def test_is_consistent_happy_path(self):
        exam = make_exam(1)
        val  = make_val("2024-12-01", "08:00", "10:00", cap=100)
        cfg  = default_config()
        ok, reason = is_consistent(exam, val, {}, {}, cfg)
        assert ok is True
        assert reason == ""

    def test_is_consistent_capacity_fail(self):
        exam = make_exam(1, students=200)
        val  = make_val("2024-12-01", "08:00", "10:00", cap=50)
        cfg  = default_config()
        ok, reason = is_consistent(exam, val, {}, {}, cfg)
        assert ok is False
        assert "capacity" in reason.lower()

    def test_is_consistent_room_conflict_fail(self):
        exam       = make_exam(2)
        assignment = {1: make_val("2024-12-01", "08:00", "10:00", room_id=5)}
        val        = make_val("2024-12-01", "09:00", "11:00", room_id=5)
        cfg        = default_config()
        ok, reason = is_consistent(exam, val, assignment, {}, cfg)
        assert ok is False
        assert "booked" in reason.lower()


# ═════════════════════════════════════════════════════════════════════════════
# 2. HEURISTICS
# ═════════════════════════════════════════════════════════════════════════════

class TestHeuristics:
    """Tests for MRV, Degree, select_variable, and LCV."""

    def _make_domains(self, sizes: Dict[int, int]) -> Dict[int, List[DomainValue]]:
        """Build domains of a given size for each subject_id."""
        domains = {}
        for sid, n in sizes.items():
            domains[sid] = [
                make_val(f"2024-12-0{i+1}", "08:00", "10:00", room_id=sid * 10 + i)
                for i in range(n)
            ]
        return domains

    def test_mrv_selects_smallest(self):
        exams   = [make_exam(1), make_exam(2), make_exam(3)]
        domains = self._make_domains({1: 10, 2: 3, 3: 7})
        result  = mrv(exams, domains)
        assert result.subject_id == 2   # smallest domain

    def test_mrv_single_exam(self):
        exams   = [make_exam(1)]
        domains = self._make_domains({1: 5})
        assert mrv(exams, domains).subject_id == 1

    def test_degree_counts_unassigned_neighbours(self):
        exam            = make_exam(1)
        unassigned_ids  = {1, 2, 3}
        conflict_graph  = {1: {2, 3, 4}}   # 4 is NOT in unassigned_ids
        d = degree(exam, unassigned_ids, conflict_graph)
        assert d == 2   # only 2 and 3 are unassigned

    def test_degree_no_neighbours(self):
        exam           = make_exam(1)
        unassigned_ids = {1, 2}
        d = degree(exam, unassigned_ids, {})
        assert d == 0

    def test_select_variable_mrv_wins(self):
        exams   = [make_exam(1), make_exam(2)]
        domains = self._make_domains({1: 10, 2: 2})
        result  = select_variable(exams, domains, {})
        assert result.subject_id == 2

    def test_select_variable_degree_tiebreak(self):
        """When MRV is tied, highest degree should win."""
        exams   = [make_exam(1), make_exam(2)]
        domains = self._make_domains({1: 5, 2: 5})   # tied
        # exam 1 has 2 unassigned neighbours, exam 2 has 1
        conflict_graph = {1: {2, 3}, 2: {1}}
        result = select_variable(exams, domains, conflict_graph)
        assert result.subject_id == 1   # higher degree

    def test_lcv_orders_by_pruning_ascending(self):
        """Value that prunes fewer neighbours should come first."""
        exam  = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)   # same cohort

        # value_a is in a timeslot that overlaps exam2's domain → prunes more
        value_a = make_val("2024-12-01", "08:00", "10:00", room_id=1)
        # value_b is on a different date → prunes nothing from exam2's domain
        value_b = make_val("2024-12-04", "08:00", "10:00", room_id=1)

        domains = {
            1: [value_a, value_b],
            2: [make_val("2024-12-01", "08:00", "10:00", room_id=2)],  # overlaps value_a
        }
        conflict_graph = {1: {2}, 2: {1}}

        ordered = lcv(exam, domains, [exam2], conflict_graph)
        # value_b (less pruning) should come first
        assert ordered[0] == value_b

    def test_lcv_empty_domain(self):
        exam   = make_exam(1)
        result = lcv(exam, {1: []}, [], {})
        assert result == []


# ═════════════════════════════════════════════════════════════════════════════
# 3. FORWARD CHECKING
# ═════════════════════════════════════════════════════════════════════════════

class TestForwardChecking:
    """Tests for forward_check() and restore_domains()."""

    def test_forward_check_prunes_student_conflict(self):
        """After assigning exam 1 to Monday 08:00, exam 2 (same cohort) must
        lose all Monday 08:00 values from its domain."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)

        value_assigned = make_val("2024-12-01", "08:00", "10:00", room_id=1)

        # exam2 domain: one slot that overlaps, one that doesn't
        overlap_val    = make_val("2024-12-01", "08:00", "10:00", room_id=2)
        non_overlap_val = make_val("2024-12-01", "10:30", "12:30", room_id=2)
        domains = {
            1: [value_assigned],
            2: [overlap_val, non_overlap_val],
        }
        conflict_graph = {1: {2}, 2: {1}}
        stats = SearchStats()

        ok, pruned = forward_check(exam1, value_assigned, domains, [exam2],
                                   conflict_graph, stats)

        assert ok is True
        assert len(domains[2]) == 1          # overlap_val removed
        assert non_overlap_val in domains[2]
        assert 2 in pruned
        assert overlap_val in pruned[2]

    def test_forward_check_prunes_room_conflict(self):
        """After assigning exam 1 to room 1 at 08:00, non-conflicting exam 2
        must lose room 1 at 08:00 from its domain."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="EE", semester=1)  # different dept — no student conflict

        value_assigned = make_val("2024-12-01", "08:00", "10:00", room_id=1)
        same_room_overlap = make_val("2024-12-01", "08:00", "10:00", room_id=1)
        diff_room_val     = make_val("2024-12-01", "08:00", "10:00", room_id=2)

        domains = {1: [value_assigned], 2: [same_room_overlap, diff_room_val]}
        conflict_graph: Dict[int, Set[int]] = {}
        stats = SearchStats()

        ok, pruned = forward_check(exam1, value_assigned, domains, [exam2],
                                   conflict_graph, stats)

        assert ok is True
        assert len(domains[2]) == 1
        assert diff_room_val in domains[2]

    def test_forward_check_wipeout_returns_false(self):
        """If neighbour's domain is wiped out, forward_check returns False."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)  # same cohort

        # Only one slot available for exam2 — same as exam1's assignment
        value_assigned = make_val("2024-12-01", "08:00", "10:00", room_id=1)
        only_val       = make_val("2024-12-01", "08:00", "10:00", room_id=2)

        domains = {1: [value_assigned], 2: [only_val]}
        conflict_graph = {1: {2}, 2: {1}}
        stats = SearchStats()

        ok, pruned = forward_check(exam1, value_assigned, domains, [exam2],
                                   conflict_graph, stats)

        assert ok is False    # wipeout detected
        assert len(domains[2]) == 0

    def test_restore_domains(self):
        """restore_domains must put every pruned value back into the domain."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)

        value_assigned  = make_val("2024-12-01", "08:00", "10:00", room_id=1)
        to_be_pruned    = make_val("2024-12-01", "08:00", "10:00", room_id=2)
        to_be_kept      = make_val("2024-12-01", "10:30", "12:30", room_id=2)

        domains = {1: [value_assigned], 2: [to_be_pruned, to_be_kept]}
        conflict_graph = {1: {2}, 2: {1}}
        stats = SearchStats()

        _, pruned = forward_check(exam1, value_assigned, domains, [exam2],
                                  conflict_graph, stats)
        assert len(domains[2]) == 1   # pruned

        restore_domains(domains, pruned)
        assert len(domains[2]) == 2   # restored
        assert to_be_pruned in domains[2]
        assert to_be_kept in domains[2]


# ═════════════════════════════════════════════════════════════════════════════
# 4. BACKTRACKING SOLVER
# ═════════════════════════════════════════════════════════════════════════════

class TestBacktracking:
    """End-to-end solver tests using hand-crafted problems."""

    def _build_and_solve(self, exams, rooms, config=None):
        if config is None:
            config = default_config()
        conflict_graph = build_conflict_graph(exams)
        domains        = generate_domains(exams, rooms, config)
        return solve(exams, domains, conflict_graph, config, time_limit_s=30)

    def test_trivial_single_exam(self):
        """One exam, one room — must always find a solution."""
        exams  = [make_exam(1)]
        rooms  = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)
        assert result is not None
        assert len(result) == 1
        assert 1 in result

    def test_two_non_conflicting_exams_same_slot(self):
        """Two exams from different departments CAN share the same timeslot in different rooms."""
        exams = [
            make_exam(1, department="CS", semester=1),
            make_exam(2, department="EE", semester=1),  # different dept — no conflict
        ]
        rooms = [
            RoomInfo(id=1, room_number="A", capacity=100, availability=True),
            RoomInfo(id=2, room_number="B", capacity=100, availability=True),
        ]
        result, stats = self._build_and_solve(exams, rooms)
        assert result is not None
        assert len(result) == 2

    def test_two_conflicting_exams_cannot_overlap(self):
        """Two same-cohort exams (CS semester 1) must NOT be in overlapping slots."""
        exams = [
            make_exam(1, department="CS", semester=1),
            make_exam(2, department="CS", semester=1),
        ]
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)

        assert result is not None
        assert len(result) == 2

        val1, val2 = result[1], result[2]
        # They must NOT overlap
        assert slots_overlap(val1.timeslot, val2.timeslot) is False

    def test_three_conflicting_exams_all_on_different_times(self):
        """Three same-cohort exams need three non-overlapping slots."""
        exams = [make_exam(i, department="CS", semester=1) for i in range(1, 4)]
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        # 5 days × 4 slots = 20 possible slots → easy problem
        result, stats = self._build_and_solve(exams, rooms)

        assert result is not None
        assert len(result) == 3

        # Verify no pairwise overlap
        vals = list(result.values())
        for i in range(len(vals)):
            for j in range(i + 1, len(vals)):
                assert slots_overlap(vals[i].timeslot, vals[j].timeslot) is False, \
                    f"Exams {i} and {j} overlap!"

    def test_infeasible_no_room(self):
        """No available room → no solution."""
        exams = [make_exam(1, students=1000)]   # needs 1000 seats
        rooms = [RoomInfo(id=1, room_number="A", capacity=50, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)
        # Domain will be empty → solve returns None
        assert result is None

    def test_infeasible_too_many_conflicts_one_slot(self):
        """3 same-cohort exams but only 1 day and only 1 slot → infeasible."""
        exams = [make_exam(i, department="CS", semester=1) for i in range(1, 4)]
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        config = ScheduleConfig(
            start_date="2024-12-01",
            end_date="2024-12-01",    # only 1 day
            start_time="08:00",
            end_time="10:00",         # only 1 slot (0:00–10:00, duration 120 min)
            slot_duration=120,
            break_duration=30,
        )
        conflict_graph = build_conflict_graph(exams)
        domains        = generate_domains(exams, rooms, config)
        result, stats  = solve(exams, domains, conflict_graph, config, time_limit_s=5)
        assert result is None

    def test_fixed_date_constraint_honoured(self):
        """Exam with fixed_date must land on that date."""
        exams = [make_exam(1, fixed_date="2024-12-03")]
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)

        assert result is not None
        assert result[1].timeslot.exam_date == "2024-12-03"

    def test_not_on_constraint_honoured(self):
        """Exam with not_on_dates must not land on those dates."""
        blocked = ["2024-12-01", "2024-12-02", "2024-12-03", "2024-12-04"]
        exams   = [make_exam(1, not_on=blocked)]
        rooms   = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)

        assert result is not None
        assert result[1].timeslot.exam_date not in blocked

    def test_solver_returns_stats(self):
        """Solver must always return a SearchStats object."""
        exams = [make_exam(1)]
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        result, stats = self._build_and_solve(exams, rooms)
        assert stats is not None
        assert stats.nodes_expanded >= 0
        assert stats.time_elapsed_ms >= 0

    def test_room_capacity_satisfied(self):
        """Every assigned room must have capacity ≥ enrolled_students."""
        exams = [
            make_exam(1, students=80),
            make_exam(2, students=45, department="EE", semester=1),
        ]
        rooms = [
            RoomInfo(id=1, room_number="A", capacity=100, availability=True),
            RoomInfo(id=2, room_number="B", capacity=50,  availability=True),
        ]
        result, stats = self._build_and_solve(exams, rooms)
        assert result is not None

        for sid, val in result.items():
            exam = next(e for e in exams if e.subject_id == sid)
            assert val.capacity >= exam.enrolled_students, \
                f"{exam.subject_code}: capacity {val.capacity} < {exam.enrolled_students}"


# ═════════════════════════════════════════════════════════════════════════════
# 5. SCHEDULER HELPERS
# ═════════════════════════════════════════════════════════════════════════════

class TestSchedulerHelpers:
    """Tests for build_conflict_graph() and generate_domains()."""

    def test_conflict_graph_same_dept_sem(self):
        exams = [
            make_exam(1, department="CS", semester=1),
            make_exam(2, department="CS", semester=1),
        ]
        graph = build_conflict_graph(exams)
        assert 2 in graph[1]
        assert 1 in graph[2]

    def test_conflict_graph_different_dept(self):
        exams = [
            make_exam(1, department="CS", semester=1),
            make_exam(2, department="EE", semester=1),
        ]
        graph = build_conflict_graph(exams)
        assert 1 not in graph.get(2, set())
        assert 2 not in graph.get(1, set())

    def test_conflict_graph_different_semester(self):
        exams = [
            make_exam(1, department="CS", semester=1),
            make_exam(2, department="CS", semester=3),
        ]
        graph = build_conflict_graph(exams)
        assert 2 not in graph.get(1, set())

    def test_conflict_graph_symmetric(self):
        exams = [make_exam(i, department="CS", semester=1) for i in range(1, 5)]
        graph = build_conflict_graph(exams)
        for sid, neighbours in graph.items():
            for n in neighbours:
                assert sid in graph[n], f"{sid} should be in {n}'s neighbours"

    def test_generate_domains_capacity_filter(self):
        """Rooms too small for the exam should be excluded from its domain."""
        exam  = make_exam(1, students=100)
        rooms = [
            RoomInfo(id=1, room_number="A", capacity=50,  availability=True),  # too small
            RoomInfo(id=2, room_number="B", capacity=100, availability=True),  # exact fit
            RoomInfo(id=3, room_number="C", capacity=200, availability=True),  # plenty
        ]
        cfg     = default_config()
        domains = generate_domains([exam], rooms, cfg)
        room_ids = {dv.classroom_id for dv in domains[1]}
        assert 1 not in room_ids   # too small
        assert 2 in room_ids
        assert 3 in room_ids

    def test_generate_domains_unavailable_room_excluded(self):
        """Rooms with availability=False must not appear in any domain."""
        exam  = make_exam(1, students=10)
        rooms = [
            RoomInfo(id=1, room_number="A", capacity=100, availability=False),  # unavailable
            RoomInfo(id=2, room_number="B", capacity=100, availability=True),
        ]
        cfg     = default_config()
        domains = generate_domains([exam], rooms, cfg)
        room_ids = {dv.classroom_id for dv in domains[1]}
        assert 1 not in room_ids
        assert 2 in room_ids

    def test_generate_domains_fixed_date_filter(self):
        """With fixed_date, every domain value must be on that specific date."""
        exam  = make_exam(1, fixed_date="2024-12-03")
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        cfg   = default_config()
        domains = generate_domains([exam], rooms, cfg)
        for dv in domains[1]:
            assert dv.timeslot.exam_date == "2024-12-03"

    def test_generate_domains_not_on_excludes_dates(self):
        """not_on_dates must not appear in domain."""
        exam  = make_exam(1, not_on=["2024-12-01", "2024-12-02"])
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        cfg   = default_config()
        domains = generate_domains([exam], rooms, cfg)
        for dv in domains[1]:
            assert dv.timeslot.exam_date not in ["2024-12-01", "2024-12-02"]

    def test_generate_domains_slot_grid_correct(self):
        """Verify start times follow the grid: 08:00, 10:30, 13:00 for 120+30."""
        exam  = make_exam(1, duration=120)
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        cfg   = ScheduleConfig("2024-12-01", "2024-12-01", "08:00", "18:00", 120, 30)
        domains = generate_domains([exam], rooms, cfg)
        starts = sorted({dv.timeslot.start_time for dv in domains[1]})
        assert starts == ["08:00", "10:30", "13:00", "15:30"]

    def test_generate_domains_long_exam_fewer_slots(self):
        """A 180-min exam fits in fewer slots than a 120-min exam on the same day."""
        rooms = [RoomInfo(id=1, room_number="A", capacity=100, availability=True)]
        cfg   = ScheduleConfig("2024-12-01", "2024-12-01", "08:00", "18:00", 120, 30)

        exam_120 = make_exam(1, duration=120)
        exam_180 = make_exam(2, duration=180, department="EE")

        d120 = generate_domains([exam_120], rooms, cfg)
        d180 = generate_domains([exam_180], rooms, cfg)

        # 180-min exam should have FEWER or equal valid slots on the same day
        slots_120 = {dv.timeslot.start_time for dv in d120[1]}
        slots_180 = {dv.timeslot.start_time for dv in d180[2]}
        assert len(slots_180) <= len(slots_120)


# ═════════════════════════════════════════════════════════════════════════════
# 6. OPTIMIZER (soft constraints)
# ═════════════════════════════════════════════════════════════════════════════

class TestOptimizer:
    """Tests for soft-constraint penalty functions."""

    def _make_assignment_and_vars(self, specs):
        """
        specs = [(subject_id, dept, sem, start_time, room_id, cap, students)]
        All on 2024-12-01, 120-min exams.
        """
        assignment: Dict[int, DomainValue] = {}
        exam_vars:  Dict[int, ExamVar]     = {}
        for sid, dept, sem, start, rid, cap, students in specs:
            from app.ai_engine.constraints import _to_minutes
            end_m = _to_minutes(start) + 120
            end   = f"{end_m//60:02d}:{end_m%60:02d}"
            assignment[sid] = make_val("2024-12-01", start, end, room_id=rid, cap=cap)
            exam_vars[sid]  = make_exam(sid, department=dept, semester=sem, students=students)
        return assignment, exam_vars

    def test_no_penalty_for_perfect_schedule(self):
        """
        Two exams in different cohorts, mid-morning slots, appropriate rooms.
        All penalties should be 0.
        """
        specs = [
            (1, "CS", 1, "09:00", 1, 60, 30),
            (2, "EE", 2, "09:00", 2, 60, 30),
        ]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        graph = build_conflict_graph(list(exam_vars.values()))

        result = calculate_penalties(assignment, exam_vars, graph)
        assert result["gap_penalty"]             == 0.0
        assert result["daily_overload_penalty"]  == 0.0
        assert result["time_preference_penalty"] == 0.0

    def test_time_preference_penalty_early_slot(self):
        """Exam starting before 09:00 incurs a time preference penalty."""
        specs = [(1, "CS", 1, "07:00", 1, 100, 30)]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        p = penalty_time_preference(assignment)
        assert p > 0

    def test_time_preference_penalty_good_slot(self):
        """Exam starting at 09:00 incurs no time preference penalty."""
        specs = [(1, "CS", 1, "09:00", 1, 100, 30)]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        p = penalty_time_preference(assignment)
        assert p == 0.0

    def test_capacity_waste_penalty_large_room(self):
        """Using a 300-seat room for 10 students should have high waste penalty."""
        specs = [(1, "CS", 1, "09:00", 1, 300, 10)]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        p = penalty_capacity_waste(assignment, exam_vars)
        assert p > 0

    def test_capacity_waste_no_penalty_exact_fit(self):
        """Room with exactly enrolled_students seats → no waste penalty."""
        specs = [(1, "CS", 1, "09:00", 1, 30, 30)]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        p = penalty_capacity_waste(assignment, exam_vars)
        assert p == 0.0

    def test_daily_overload_penalty(self):
        """3 exams in the same cohort on the same day → overload penalty."""
        specs = [
            (1, "CS", 1, "08:00", 1, 100, 30),
            (2, "CS", 1, "10:30", 2, 100, 30),
            (3, "CS", 1, "13:00", 3, 100, 30),  # 3rd exam — overload
        ]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        p = penalty_daily_overload(assignment, exam_vars)
        assert p > 0

    def test_calculate_penalties_returns_quality(self):
        """calculate_penalties must return a quality string."""
        specs = [(1, "CS", 1, "09:00", 1, 60, 30)]
        assignment, exam_vars = self._make_assignment_and_vars(specs)
        graph  = build_conflict_graph(list(exam_vars.values()))
        result = calculate_penalties(assignment, exam_vars, graph)
        assert "quality" in result
        assert result["quality"] in {"excellent", "good", "fair", "poor"}


# ═════════════════════════════════════════════════════════════════════════════
# 7. EDGE CASES & INTEGRATION
# ═════════════════════════════════════════════════════════════════════════════

class TestEdgeCases:
    """Boundary conditions and integration-level tests."""

    def test_validate_complete_assignment_valid(self):
        """validate_complete_assignment should return True for a correct assignment."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)

        assignment = {
            1: make_val("2024-12-01", "08:00", "10:00", room_id=1),
            2: make_val("2024-12-01", "10:30", "12:30", room_id=1),  # sequential
        }
        exam_vars = {1: exam1, 2: exam2}
        conflict_graph = build_conflict_graph([exam1, exam2])
        cfg = default_config()

        valid, errors = validate_complete_assignment(assignment, exam_vars, conflict_graph, cfg)
        assert valid is True
        assert errors == []

    def test_validate_complete_assignment_room_clash(self):
        """validate_complete_assignment should catch a room double-booking."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="EE", semester=3)

        assignment = {
            1: make_val("2024-12-01", "08:00", "10:00", room_id=1),
            2: make_val("2024-12-01", "08:00", "10:00", room_id=1),  # same room, same time!
        }
        exam_vars = {1: exam1, 2: exam2}
        conflict_graph = build_conflict_graph([exam1, exam2])
        cfg = default_config()

        valid, errors = validate_complete_assignment(assignment, exam_vars, conflict_graph, cfg)
        assert valid is False
        assert any("double-booked" in e.lower() for e in errors)

    def test_validate_complete_assignment_student_clash(self):
        """validate_complete_assignment should catch a student cohort clash."""
        exam1 = make_exam(1, department="CS", semester=1)
        exam2 = make_exam(2, department="CS", semester=1)  # same cohort!

        assignment = {
            1: make_val("2024-12-01", "08:00", "10:00", room_id=1),
            2: make_val("2024-12-01", "08:00", "10:00", room_id=2),  # same time, diff room
        }
        exam_vars = {1: exam1, 2: exam2}
        conflict_graph = build_conflict_graph([exam1, exam2])
        cfg = default_config()

        valid, errors = validate_complete_assignment(assignment, exam_vars, conflict_graph, cfg)
        assert valid is False
        assert any("clash" in e.lower() for e in errors)

    def test_full_pipeline_many_exams(self):
        """10 exams across 3 cohorts, 3 rooms — solver should find a schedule."""
        exams = (
            [make_exam(i, department="CS", semester=1) for i in range(1, 5)] +   # 4 CS-sem1
            [make_exam(i, department="EE", semester=1) for i in range(5, 8)] +   # 3 EE-sem1
            [make_exam(i, department="ME", semester=1) for i in range(8, 11)]    # 3 ME-sem1
        )
        rooms = [
            RoomInfo(id=1, room_number="HALL-A", capacity=200, availability=True),
            RoomInfo(id=2, room_number="HALL-B", capacity=100, availability=True),
            RoomInfo(id=3, room_number="HALL-C", capacity=100, availability=True),
        ]
        config = ScheduleConfig(
            start_date="2024-12-01",
            end_date="2024-12-10",    # 10 days — plenty of room
            start_time="08:00",
            end_time="18:00",
            slot_duration=120,
            break_duration=30,
        )
        conflict_graph = build_conflict_graph(exams)
        domains        = generate_domains(exams, rooms, config)
        result, stats  = solve(exams, domains, conflict_graph, config, time_limit_s=30)

        assert result is not None, f"Solver failed: stats={stats}"
        assert len(result) == 10

        # Verify full validity
        exam_vars_map = {e.subject_id: e for e in exams}
        valid, errors = validate_complete_assignment(result, exam_vars_map, conflict_graph, config)
        assert valid, f"Validation errors: {errors}"


# ═════════════════════════════════════════════════════════════════════════════
# 8. OPTIMIZER & MULTI-DATASET LOCAL SEARCH TESTS
# ═════════════════════════════════════════════════════════════════════════════

class TestOptimizerComparison:
    """Test valid-only optimization, student gap detection, and multi-dataset behavior."""

    def test_rejects_invalid_initial_timetable(self):
        """Optimizer must refuse to run on an assignment with hard-constraint violations."""
        e1 = make_exam(1, department="CS", semester=1, students=40)
        e2 = make_exam(2, department="CS", semester=1, students=40)
        rooms = [RoomInfo(id=1, room_number="R1", capacity=100, availability=True)]
        cfg = default_config()
        exam_vars = {1: e1, 2: e2}
        graph = build_conflict_graph([e1, e2])
        domains = generate_domains([e1, e2], rooms, cfg)

        # Both in same slot & room -> invalid!
        bad_assignment = {
            1: make_val("2024-12-01", "08:00", "10:00", room_id=1, room_num="R1", cap=100),
            2: make_val("2024-12-01", "08:00", "10:00", room_id=1, room_num="R1", cap=100),
        }
        with pytest.raises(ValueError, match="invalid timetable"):
            optimize_assignment(bad_assignment, domains, exam_vars, graph, cfg)

    def test_identifies_long_student_gaps_and_optimizes(self):
        """Detect students with >4h same-day idle gap and verify optimizer eliminates it."""
        e1 = make_exam(1, subject_code="CS-101", department="CS", semester=1, students=35)
        e2 = make_exam(2, subject_code="CS-102", department="CS", semester=1, students=35)
        rooms = [
            RoomInfo(id=1, room_number="R-40", capacity=40, availability=True),
            RoomInfo(id=2, room_number="R-300", capacity=300, availability=True),
        ]
        cfg = ScheduleConfig("2024-12-01", "2024-12-03", "08:00", "18:00", 120, 30)
        students = [
            {"id": 1, "name": "Alice", "roll_number": "CS-01", "department": "CS", "semester": 1},
            {"id": 2, "name": "Bob",   "roll_number": "CS-02", "department": "CS", "semester": 1},
        ]
        exam_vars = {1: e1, 2: e2}
        graph = build_conflict_graph([e1, e2])
        domains = generate_domains([e1, e2], rooms, cfg)

        # Poor valid initial timetable: same day 08:00-10:00 and 15:30-17:30 (5.5h idle gap!) + wasted 300-seat room
        init = {
            1: make_val("2024-12-01", "08:00", "10:00", room_id=2, room_num="R-300", cap=300),
            2: make_val("2024-12-01", "15:30", "17:30", room_id=2, room_num="R-300", cap=300),
        }
        gap_before = compute_student_gap_metrics(init, exam_vars, students=students)
        assert gap_before["long_gap_students_count"] == 2
        assert gap_before["avg_same_day_gap_hours"] == 5.5

        best, before_pen, after_pen, opt = optimize_assignment(
            init, domains, exam_vars, graph, cfg, rooms=rooms, students=students
        )
        valid, errs = validate_complete_assignment(best, exam_vars, graph, cfg)
        assert valid, errs
        assert after_pen["total_penalty"] < before_pen["total_penalty"]
        assert opt["after"]["unused_classroom_capacity"] < opt["before"]["unused_classroom_capacity"]
        assert opt["after"]["classroom_utilization_pct"] > opt["before"]["classroom_utilization_pct"]
        assert opt["after"]["active_exam_days"] >= opt["before"]["active_exam_days"]

    def test_dataset_tight_small_schedule(self):
        """Dataset 1: 6 exams across 2 cohorts, 2 rooms, 4 days."""
        exams = (
            [make_exam(i, f"CS-{i}", "CS", 1, students=45) for i in range(1, 4)] +
            [make_exam(i, f"EE-{i}", "EE", 1, students=45) for i in range(4, 7)]
        )
        rooms = [
            RoomInfo(id=1, room_number="SMALL", capacity=50, availability=True),
            RoomInfo(id=2, room_number="MEGA",  capacity=250, availability=True),
        ]
        cfg = ScheduleConfig("2024-12-01", "2024-12-04", "08:00", "18:00", 120, 30)
        graph = build_conflict_graph(exams)
        domains = generate_domains(exams, rooms, cfg)
        init, _ = solve(exams, domains, graph, cfg)
        assert init is not None

        exam_vars = {e.subject_id: e for e in exams}
        best, before_pen, after_pen, opt = optimize_assignment(
            init, domains, exam_vars, graph, cfg, rooms=rooms
        )
        valid, errs = validate_complete_assignment(best, exam_vars, graph, cfg)
        assert valid, errs
        assert after_pen["total_penalty"] <= before_pen["total_penalty"]
        assert "before" in opt and "after" in opt and "deltas" in opt

    def test_dataset_multi_department_distribution(self):
        """Dataset 2: 12 exams across 4 departments, 4 rooms, 6 available days."""
        exams = []
        for idx, dept in enumerate(["CS", "EE", "ME", "CE"]):
            for j in range(3):
                sid = idx * 3 + j + 1
                exams.append(make_exam(sid, f"{dept}-{j+1}", dept, 3, students=30 + j * 15))
        rooms = [
            RoomInfo(id=1, room_number="R1", capacity=40,  availability=True),
            RoomInfo(id=2, room_number="R2", capacity=60,  availability=True),
            RoomInfo(id=3, room_number="R3", capacity=80,  availability=True),
            RoomInfo(id=4, room_number="R4", capacity=200, availability=True),
        ]
        cfg = ScheduleConfig("2024-12-01", "2024-12-06", "08:00", "18:00", 120, 30)
        graph = build_conflict_graph(exams)
        domains = generate_domains(exams, rooms, cfg)
        init, _ = solve(exams, domains, graph, cfg)
        assert init is not None

        exam_vars = {e.subject_id: e for e in exams}
        best, before_pen, after_pen, opt = optimize_assignment(
            init, domains, exam_vars, graph, cfg, rooms=rooms
        )
        valid, errs = validate_complete_assignment(best, exam_vars, graph, cfg)
        assert valid, errs
        assert after_pen["total_penalty"] < before_pen["total_penalty"]
        assert opt["after"]["active_exam_days"] >= opt["before"]["active_exam_days"]
        assert len(opt["after"]["exams_per_day"]) == 6

    def test_dataset_mixed_durations_and_capacity_fit(self):
        """Dataset 3: Mixed 120m and 180m exams optimizing room capacity & early slots."""
        exams = [
            make_exam(1, "CS-1", "CS", 5, duration=180, students=25),
            make_exam(2, "CS-2", "CS", 5, duration=120, students=25),
            make_exam(3, "EE-1", "EE", 5, duration=180, students=90),
            make_exam(4, "EE-2", "EE", 5, duration=120, students=90),
        ]
        rooms = [
            RoomInfo(id=1, room_number="C-30",  capacity=30,  availability=True),
            RoomInfo(id=2, room_number="H-100", capacity=100, availability=True),
            RoomInfo(id=3, room_number="H-300", capacity=300, availability=True),
        ]
        cfg = ScheduleConfig("2024-12-01", "2024-12-04", "08:00", "18:00", 120, 30)
        graph = build_conflict_graph(exams)
        domains = generate_domains(exams, rooms, cfg)
        exam_vars = {e.subject_id: e for e in exams}

        # Valid but poor initial assignment (all in H-300 at 08:00 on first two days)
        init = {
            1: make_val("2024-12-01", "08:00", "11:00", room_id=3, room_num="H-300", cap=300),
            2: make_val("2024-12-02", "08:00", "10:00", room_id=3, room_num="H-300", cap=300),
            3: make_val("2024-12-01", "08:00", "11:00", room_id=2, room_num="H-100", cap=100),
            4: make_val("2024-12-02", "08:00", "10:00", room_id=2, room_num="H-100", cap=100),
        }
        best, before_pen, after_pen, opt = optimize_assignment(
            init, domains, exam_vars, graph, cfg, rooms=rooms
        )
        valid, errs = validate_complete_assignment(best, exam_vars, graph, cfg)
        assert valid, errs
        assert after_pen["total_penalty"] < before_pen["total_penalty"]
        assert after_pen["time_preference_penalty"] == 0.0
        assert opt["after"]["classroom_utilization_pct"] > opt["before"]["classroom_utilization_pct"]
