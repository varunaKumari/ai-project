"""
csp.py — Core CSP Data Structures
===================================

VIVA EXPLANATION
----------------
A Constraint Satisfaction Problem (CSP) is defined by exactly three things:

  1. VARIABLES  — the unknowns we must assign values to.
                  Here: every subject exam (e.g. "CS-401 Artificial Intelligence").

  2. DOMAINS    — the set of possible values each variable can take.
                  Here: every valid (exam_date, start_time, end_time, classroom) combo.

  3. CONSTRAINTS— rules that must hold in every valid solution.
                  Here: no room double-booked, no student sits two simultaneous exams, etc.

The goal is to find a complete ASSIGNMENT — one value per variable — such that
ALL constraints are satisfied simultaneously.

This module defines the Python data-classes that represent these three components.
No solver logic lives here; this file is a pure vocabulary / type-definitions layer.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set


# ─────────────────────────────────────────────────────────────────────────────
# TimeSlot  —  one candidate time window on a specific date
# ─────────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class TimeSlot:
    """
    An immutable (date, start, end) triple that represents a scheduling window.

    frozen=True makes the dataclass hashable, so TimeSlot instances can be used
    as dictionary keys or stored in sets — necessary for fast constraint lookups.

    Times are stored as 'HH:MM' strings for direct DB compatibility and human
    readability.  Arithmetic is done by converting to integer minutes.
    """
    exam_date:  str    # ISO-8601  "YYYY-MM-DD"
    start_time: str    # "HH:MM"
    end_time:   str    # "HH:MM"

    def __str__(self) -> str:
        return f"{self.exam_date}  {self.start_time}–{self.end_time}"


# ─────────────────────────────────────────────────────────────────────────────
# DomainValue  —  one candidate assignment for a single exam variable
# ─────────────────────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class DomainValue:
    """
    A concrete (timeslot, classroom) pair that is a potential assignment for
    one exam variable.

    VIVA NOTE:
    The domain of a variable is the LIST of all DomainValues it may legally take.
    Before search starts we pre-filter this list using static constraints
    (capacity ≥ enrolled, room is available, slot within date range) so the
    solver only ever sees valid candidates.  This is called 'domain filtering'
    or 'initial constraint propagation'.

    frozen=True → hashable → can be stored in sets for O(1) lookup in Forward Checking.
    """
    timeslot:     TimeSlot
    classroom_id: int
    room_number:  str
    capacity:     int

    def __str__(self) -> str:
        return f"[{self.timeslot} | Room {self.room_number} (cap {self.capacity})]"


# ─────────────────────────────────────────────────────────────────────────────
# ExamVar  —  one CSP variable
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class ExamVar:
    """
    One CSP variable — represents ONE subject examination that needs scheduling.

    VIVA NOTE:
    Each exam is modelled as a SEPARATE variable.  The solver must assign exactly
    one DomainValue to every ExamVar.  When all variables are assigned and no
    constraint is violated, we have a complete, valid timetable.

    The optional fixed_date, fixed_time, and not_on_dates fields encode hard
    constraints that come from the ExamConstraint database table.  They are
    applied during domain generation (before search) rather than during search,
    which reduces domain sizes and speeds up the solver.
    """
    subject_id:        int
    subject_name:      str
    subject_code:      str
    department:        str
    semester:          int
    duration_minutes:  int           # exam_duration from Subject table
    enrolled_students: int           # min classroom capacity required

    # Parsed from ExamConstraint table ─────────────────────────────────────
    fixed_date:   Optional[str]  = None          # "YYYY-MM-DD" — must be on this date
    fixed_time:   Optional[str]  = None          # "HH:MM"      — must start at this time
    not_on_dates: List[str]      = field(default_factory=list)  # blacklisted dates

    def __hash__(self) -> int:
        return hash(self.subject_id)

    def __eq__(self, other: object) -> bool:
        return isinstance(other, ExamVar) and self.subject_id == other.subject_id

    def __repr__(self) -> str:
        return (f"ExamVar({self.subject_code}, dur={self.duration_minutes}m, "
                f"dept={self.department}, sem={self.semester}, "
                f"students={self.enrolled_students})")


# ─────────────────────────────────────────────────────────────────────────────
# RoomInfo  —  lightweight classroom representation for the pure-Python solver
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class RoomInfo:
    """
    Stripped-down classroom data used inside the solver.

    VIVA NOTE:
    We deliberately avoid passing SQLAlchemy ORM objects into the solver.
    Keeping the solver free of database objects makes it independently testable
    without spinning up a database connection.
    """
    id:           int
    room_number:  str
    capacity:     int
    availability: bool


# ─────────────────────────────────────────────────────────────────────────────
# ScheduleConfig  —  exam-session parameters
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class ScheduleConfig:
    """
    Mirrors the ExamConfiguration database model in pure-Python form.

    slot_duration  — standard slot length in minutes (e.g. 120).
                     Used to build the start-time grid for domain generation.
    break_duration — gap between consecutive slots (e.g. 30 minutes).
                     Ensures rooms are cleared and students can move between venues.
    """
    start_date:    str    # "YYYY-MM-DD"
    end_date:      str    # "YYYY-MM-DD"
    start_time:    str    # "HH:MM"  — daily window start
    end_time:      str    # "HH:MM"  — daily window end
    slot_duration:  int   # minutes
    break_duration: int   # minutes


# ─────────────────────────────────────────────────────────────────────────────
# SearchStats  —  telemetry collected during backtracking
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class SearchStats:
    """
    Records effort expended during the search so we can compare algorithm variants.

    VIVA NOTE:
    By comparing nodes_expanded and backtracks across configurations we can
    QUANTIFY the benefit of each heuristic:
      • Plain backtracking             → many backtracks
      • + MRV                          → fewer backtracks
      • + MRV + Forward Checking       → even fewer (domain wipeouts caught early)
      • + MRV + FC + LCV               → minimises future pruning impact

    domains_pruned counts how many (variable, value) pairs Forward Checking
    removed without the solver ever explicitly trying them — the 'free' pruning
    that makes FC so effective.
    """
    nodes_expanded:    int   = 0     # times we tried to commit an assignment
    backtracks:        int   = 0     # times we undid an assignment
    constraint_checks: int   = 0     # individual is_consistent() calls
    domains_pruned:    int   = 0     # domain values eliminated by Forward Checking
    assignments_made:  int   = 0     # successful variable assignments committed
    time_elapsed_ms:   float = 0.0
    solution_found:    bool  = False
