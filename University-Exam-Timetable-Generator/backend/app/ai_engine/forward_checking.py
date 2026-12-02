"""
forward_checking.py — Domain Pruning After Each Assignment
==========================================================

VIVA EXPLANATION
----------------
Forward Checking (FC) is a CONSTRAINT PROPAGATION technique applied AFTER
each variable assignment during backtracking search.

HOW IT WORKS:
  After we assign exam X to value V = (timeslot T, classroom R):

  For every UNASSIGNED variable Y that shares a constraint with X:
    Scan Y's current domain and REMOVE any value that is inconsistent with V.

  Two kinds of inconsistency to remove from Y's domain:

    1. STUDENT CONFLICT (Y is a neighbour of X in the conflict graph):
       Remove any DomainValue of Y whose timeslot OVERLAPS with T.
       Reason: X and Y share students — they cannot run simultaneously.

    2. ROOM CONFLICT (any unassigned Y):
       Remove any DomainValue of Y that uses the SAME room R at an overlapping time.
       Reason: a room cannot host two exams at once.

  If ANY variable's domain becomes EMPTY after pruning:
    → This branch CANNOT lead to a valid solution.
    → Return immediately (before recursing) to trigger backtracking.
    → This is the key advantage of FC over simple backtracking: we detect
      failure EARLY without wasting time assigning further variables.

BACKTRACKING / DOMAIN RESTORATION:
  When we backtrack (undo assignment X=V), we must RESTORE the domain values
  that were removed by this forward check.  The `pruned` dict acts as an
  UNDO LOG: it maps each affected variable to the list of values we removed.

  Calling restore_domains(domains, pruned) puts every removed value back,
  returning the search state to exactly what it was before we tried X=V.

  This is essential for COMPLETENESS: without restoration, pruned values would
  be permanently lost and we might miss valid solutions.

RETURN CONVENTION:
  forward_check() returns (success: bool, pruned: Dict).
  success=True  → no domain became empty; recursion can continue.
  success=False → at least one domain was wiped out; must backtrack.
  In BOTH cases the pruned dict is returned so restore_domains can undo the
  modifications regardless of whether the check succeeded or failed.
"""

from typing import Dict, List, Set, Tuple

from app.ai_engine.csp import DomainValue, ExamVar, SearchStats
from app.ai_engine.constraints import slots_overlap


def forward_check(
    exam:           ExamVar,
    value:          DomainValue,
    domains:        Dict[int, List[DomainValue]],
    unassigned:     List[ExamVar],
    conflict_graph: Dict[int, Set[int]],
    stats:          SearchStats,
) -> Tuple[bool, Dict[int, List[DomainValue]]]:
    """
    Prune domains of unassigned variables after assigning `exam = value`.

    Parameters
    ----------
    exam           : the variable just assigned
    value          : the DomainValue just committed to `exam`
    domains        : the LIVE domain dict (modified in place during pruning)
    unassigned     : ExamVars not yet assigned (does NOT include `exam`)
    conflict_graph : {subject_id: set of conflicting subject_ids}
    stats          : mutable statistics accumulator

    Returns
    -------
    (True,  pruned) — pruning done, no wipeout, search can continue.
    (False, pruned) — domain wipeout detected, caller must restore and backtrack.

    The `pruned` dict is always populated with everything removed so far,
    enabling correct restoration on backtrack regardless of success/failure.
    """
    pruned: Dict[int, List[DomainValue]] = {}
    neighbours = conflict_graph.get(exam.subject_id, set())
    value_set = {value}   # pre-build set for fast membership test (not needed here)

    for other in unassigned:
        other_id = other.subject_id
        is_student_neighbour = other_id in neighbours

        # Collect values to remove from other's domain
        to_remove: List[DomainValue] = []
        keep:      List[DomainValue] = []

        for dv in domains.get(other_id, []):
            remove = False

            # Rule 1: student conflict — same cohort, overlapping time
            if is_student_neighbour and slots_overlap(value.timeslot, dv.timeslot):
                remove = True

            # Rule 2: room conflict — same room, overlapping time (all exams)
            elif dv.classroom_id == value.classroom_id and slots_overlap(value.timeslot, dv.timeslot):
                remove = True

            if remove:
                to_remove.append(dv)
            else:
                keep.append(dv)

        if to_remove:
            # Record removals for undo log
            pruned.setdefault(other_id, []).extend(to_remove)
            stats.domains_pruned += len(to_remove)
            # Update live domain
            domains[other_id] = keep

            # Domain wipeout check — return immediately but include this variable's
            # pruning in the dict so restore_domains can still undo it.
            if len(domains[other_id]) == 0:
                return False, pruned   # signal backtrack

    return True, pruned   # no wipeout — pruning successful


def restore_domains(
    domains: Dict[int, List[DomainValue]],
    pruned:  Dict[int, List[DomainValue]],
) -> None:
    """
    Undo ALL domain pruning recorded in `pruned`.

    Called on EVERY backtrack step — regardless of whether forward_check
    returned success=True or success=False.

    VIVA NOTE:
    This is the UNDO step that makes backtracking correct (complete).  Without
    restoration, once a value is removed from a domain during one branch it
    would be permanently lost, potentially causing the solver to miss valid
    solutions in other branches.

    After restore_domains the search state is identical to what it was just
    before the corresponding forward_check call.
    """
    for subject_id, removed_values in pruned.items():
        domains[subject_id].extend(removed_values)
