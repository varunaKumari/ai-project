"""
heuristics.py — Variable Selection & Value Ordering Heuristics
===============================================================

VIVA EXPLANATION
----------------
Heuristics are INTELLIGENT GUESSES about which variable to assign next and
which value to try first.  They do NOT affect CORRECTNESS (backtracking is
complete regardless), but they dramatically affect EFFICIENCY by reducing the
size of the explored search tree.

Three heuristics are implemented here:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
A)  MRV — Minimum Remaining Values  ("fail-first principle")
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    Always select the UNASSIGNED variable with the FEWEST remaining domain values.

    Why it works:
    If a variable is about to run out of options, we find out EARLY — before
    wasting effort on other variables.  Discovering a dead end near the top of
    the tree prunes a much larger subtree than discovering it near the leaves.

    Example:
    Exam A has 50 valid slots.  Exam B has 2 valid slots.
    MRV picks B first.  If neither of B's 2 slots works, we backtrack immediately
    instead of assigning A first (in any of its 50 slots) only to discover B
    is impossible later.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
B)  Degree Heuristic  (tie-breaker for MRV)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    When two variables are tied on MRV, prefer the one with the MOST constraints
    on other UNASSIGNED variables (highest 'degree' in the constraint graph).

    Why it works:
    Assigning the most-constrained variable first propagates more information
    to remaining variables, allowing Forward Checking to prune more aggressively.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
C)  LCV — Least Constraining Value
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    When ordering VALUES for the chosen variable, try the value that RULES OUT
    THE FEWEST options for neighbouring variables FIRST.

    Why it works:
    We want to keep the search space as large as possible.  Choosing a value
    that eliminates many options from neighbours risks creating a dead end;
    choosing the least-constraining value avoids this.

    Important: LCV is a VALUE ordering heuristic, not a variable selector.
               MRV/Degree are VARIABLE selection heuristics.
               They are complementary and used together.
"""

from typing import Dict, List, Set, Tuple

from app.ai_engine.csp import DomainValue, ExamVar
from app.ai_engine.constraints import slots_overlap


# ─────────────────────────────────────────────────────────────────────────────
# A) MRV — Minimum Remaining Values
# ─────────────────────────────────────────────────────────────────────────────

def mrv(
    unassigned: List[ExamVar],
    domains:    Dict[int, List[DomainValue]],
) -> ExamVar:
    """
    Return the unassigned ExamVar with the smallest remaining domain.

    Ties are broken arbitrarily here — the caller (select_variable) applies
    the Degree heuristic as the official tie-breaker.
    """
    return min(unassigned, key=lambda e: len(domains.get(e.subject_id, [])))


# ─────────────────────────────────────────────────────────────────────────────
# B) Degree Heuristic
# ─────────────────────────────────────────────────────────────────────────────

def degree(
    exam:           ExamVar,
    unassigned_ids: Set[int],
    conflict_graph: Dict[int, Set[int]],
) -> int:
    """
    Return the number of constraints `exam` has with STILL-UNASSIGNED variables.

    We only count constraints with UNASSIGNED neighbours because:
    — Constraints with already-assigned neighbours are already satisfied.
    — Only unassigned neighbours' domains can still be pruned.
    """
    neighbours = conflict_graph.get(exam.subject_id, set())
    return len(neighbours & unassigned_ids)   # intersection: unassigned neighbours


# ─────────────────────────────────────────────────────────────────────────────
# Combined variable selection (MRV + Degree tie-break)
# ─────────────────────────────────────────────────────────────────────────────

def select_variable(
    unassigned:     List[ExamVar],
    domains:        Dict[int, List[DomainValue]],
    conflict_graph: Dict[int, Set[int]],
) -> ExamVar:
    """
    Choose the NEXT variable to assign using MRV with Degree as a tie-breaker.

    Algorithm
    ---------
    1. Find the minimum domain size among all unassigned variables.
    2. Collect all variables tied at that minimum ("tied" set).
    3. If only one variable is tied, return it immediately.
    4. Otherwise, return the tied variable with the HIGHEST degree
       (most constraints on other unassigned variables).

    VIVA NOTE:
    Using BOTH heuristics together consistently outperforms either one alone
    in benchmark CSP problems.  MRV prunes the search tree; Degree ensures
    ties propagate maximum information.
    """
    if not unassigned:
        raise ValueError("select_variable called with empty unassigned list")

    unassigned_ids = {e.subject_id for e in unassigned}
    min_size = min(len(domains.get(e.subject_id, [])) for e in unassigned)
    tied = [e for e in unassigned if len(domains.get(e.subject_id, [])) == min_size]

    if len(tied) == 1:
        return tied[0]

    # Degree tie-break
    return max(tied, key=lambda e: degree(e, unassigned_ids, conflict_graph))


# ─────────────────────────────────────────────────────────────────────────────
# C) LCV — Least Constraining Value
# ─────────────────────────────────────────────────────────────────────────────

def _count_pruned_by_value(
    value:          DomainValue,
    exam:           ExamVar,
    domains:        Dict[int, List[DomainValue]],
    unassigned:     List[ExamVar],
    conflict_graph: Dict[int, Set[int]],
) -> int:
    """
    Estimate how many domain values would be eliminated from neighbours if
    we assign `value` to `exam`.

    Two pruning rules are counted (mirroring forward_checking.py):
      Rule 1 — Student conflict: if exam Y shares a cohort with X, then any
               DomainValue of Y that OVERLAPS with X's timeslot would be pruned.
      Rule 2 — Room conflict: any exam (regardless of cohort) that uses the
               SAME room at an OVERLAPPING time would be pruned.

    VIVA NOTE:
    This is a LIGHTWEIGHT simulation of Forward Checking.  It is O(n·d) where
    n = unassigned variables and d = domain size.  For realistic problem sizes
    (20 exams, domains of ~50 values) this is fast enough.
    """
    neighbours = conflict_graph.get(exam.subject_id, set())
    pruned_count = 0

    for other in unassigned:
        if other.subject_id == exam.subject_id:
            continue
        is_student_neighbour = other.subject_id in neighbours

        for dv in domains.get(other.subject_id, []):
            if is_student_neighbour and slots_overlap(value.timeslot, dv.timeslot):
                pruned_count += 1
                continue   # already counted — don't double-count room conflict
            if dv.classroom_id == value.classroom_id and slots_overlap(value.timeslot, dv.timeslot):
                pruned_count += 1

    return pruned_count


def lcv_with_scores(
    exam:           ExamVar,
    domains:        Dict[int, List[DomainValue]],
    unassigned:     List[ExamVar],
    conflict_graph: Dict[int, Set[int]],
) -> List[Tuple[DomainValue, int]]:
    """
    Return `(DomainValue, eliminated_options_count)` pairs sorted ascending
    by how few options they eliminate for unassigned neighbors.
    """
    domain = domains.get(exam.subject_id, [])
    if not domain:
        return []
    scored = [
        (v, _count_pruned_by_value(v, exam, domains, unassigned, conflict_graph))
        for v in domain
    ]
    scored.sort(key=lambda item: item[1])
    return scored


def lcv(
    exam:           ExamVar,
    domains:        Dict[int, List[DomainValue]],
    unassigned:     List[ExamVar],
    conflict_graph: Dict[int, Set[int]],
) -> List[DomainValue]:
    """
    Return the domain values for `exam` SORTED by LCV score (ascending).
    """
    return [v for v, _score in lcv_with_scores(exam, domains, unassigned, conflict_graph)]
