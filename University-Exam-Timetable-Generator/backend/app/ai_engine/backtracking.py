"""
backtracking.py — Recursive Backtracking Search
================================================

VIVA EXPLANATION
----------------
Backtracking Search is a DEPTH-FIRST SEARCH with PRUNING.

ALGORITHM (pseudocode):

    function BACKTRACK(assignment, unassigned):
        if unassigned is empty:
            return assignment          ← base case: complete solution found

        X ← SELECT-VARIABLE(unassigned)    ← MRV + Degree heuristic
        for each value V in ORDER-DOMAIN(X):  ← LCV ordering
            if CONSISTENT(X=V, assignment):    ← hard constraint check
                assignment[X] ← V
                pruned ← FORWARD-CHECK(X, V)  ← prune neighbours' domains
                if pruned is not None (no domain wipeout):
                    result ← BACKTRACK(assignment, unassigned - {X})
                    if result ≠ failure:
                        return result  ← solution propagates up
                UNDO assignment[X]
                RESTORE-DOMAINS(pruned)        ← undo forward checking
        return failure                         ← no value worked → backtrack

CORRECTNESS PROPERTIES:
  • Complete:  if a solution exists, the algorithm will find it.
  • Sound:     it never returns an invalid assignment.
  • Terminates: the search tree is finite (finite variables × finite domains).

COMPLEXITY:
  Worst case O(d^n) — exponential in the number of variables n, where d is the
  maximum domain size.  Heuristics (MRV, LCV) and Forward Checking reduce the
  EFFECTIVE search space dramatically in practice.

TIME LIMIT:
  A configurable time limit is enforced using wall-clock time.  If the solver
  does not find a solution within the budget, it returns None with a partial
  stats object so the caller can explain the timeout to the user.
"""

import time
from typing import Dict, List, Optional, Tuple

from app.ai_engine.csp import DomainValue, ExamVar, ScheduleConfig, SearchStats
from app.ai_engine.constraints import is_consistent
from app.ai_engine.forward_checking import forward_check, restore_domains
from app.ai_engine.heuristics import degree, lcv_with_scores, mrv, select_variable

MAX_TRACE_EVENTS = 250


def _fmt_val(value: DomainValue) -> str:
    return f"{value.timeslot.exam_date} {value.timeslot.start_time}–{value.timeslot.end_time} ({value.room_number})"


def _snapshot_domains(domains: Dict[int, List[DomainValue]], code_map: Dict[int, str]) -> Dict[str, int]:
    return {code_map[sid]: len(vals) for sid, vals in domains.items() if sid in code_map}


def _snapshot_assignments(assignment: Dict[int, DomainValue], code_map: Dict[int, str]) -> Dict[str, str]:
    return {code_map[sid]: _fmt_val(val) for sid, val in assignment.items() if sid in code_map}


def _record_trace(
    trace:        Optional[list],
    action:       str,
    variable:     str,
    value:        str,
    domains_left: int,
    backtracks:   int,
    description:  str,
    extra:        Optional[dict] = None,
) -> None:
    if trace is None or len(trace) >= MAX_TRACE_EVENTS:
        return
    event = {
        "step":        len(trace) + 1,
        "action":      action,
        "variable":    variable,
        "value":       value,
        "domainsLeft": domains_left,
        "backtracks":  backtracks,
        "description": description,
    }
    if extra:
        event.update(extra)
    trace.append(event)


# ─────────────────────────────────────────────────────────────────────────────
# Core recursive function
# ─────────────────────────────────────────────────────────────────────────────

def _backtrack(
    assignment:           Dict[int, DomainValue],
    unassigned:           List[ExamVar],
    domains:              Dict[int, List[DomainValue]],
    conflict_graph:       Dict[int, set],
    config:               ScheduleConfig,
    stats:                SearchStats,
    deadline:             float,
    use_mrv:              bool = True,
    use_degree:           bool = True,
    use_lcv:              bool = True,
    use_forward_checking: bool = True,
    max_backtracks:       Optional[int] = None,
    trace:                Optional[list] = None,
    code_map:             Optional[Dict[int, str]] = None,
) -> Optional[Dict[int, DomainValue]]:
    """
    Recursive backtracking — returns a complete assignment or None.
    """
    cmap = code_map or {}

    # ── Base case ─────────────────────────────────────────────────────────────
    if not unassigned:
        stats.solution_found = True
        _record_trace(
            trace, "Complete", "All Exams", f"{len(assignment)} scheduled",
            0, stats.backtracks,
            f"All {len(assignment)} examinations assigned without violating any hard constraints.",
            extra={
                "domain_counts": _snapshot_domains(domains, cmap) if trace is not None else {},
                "assignments":   _snapshot_assignments(assignment, cmap) if trace is not None else {},
            },
        )
        return dict(assignment)   # defensive copy to freeze the solution

    # ── Time-limit & backtrack guards ─────────────────────────────────────────
    if time.time() > deadline:
        return None   # signal timeout without throwing an exception
    if max_backtracks is not None and stats.backtracks >= max_backtracks:
        return None

    # ── Step 1: Variable selection (MRV + Degree) ─────────────────────────────
    if use_mrv and use_degree:
        exam = select_variable(unassigned, domains, conflict_graph)
        select_label = "MRV Select"
    elif use_mrv:
        exam = mrv(unassigned, domains)
        select_label = "MRV Select"
    else:
        exam = unassigned[0]
        select_label = "Select Next"

    remaining = [e for e in unassigned if e.subject_id != exam.subject_id]
    total_dom = sum(len(domains.get(e.subject_id, [])) for e in unassigned)
    exam_dom_len = len(domains.get(exam.subject_id, []))
    unassigned_ids = {e.subject_id for e in unassigned}
    sel_deg = degree(exam, unassigned_ids, conflict_graph)

    stats.nodes_expanded += 1

    # ── Step 2: Value ordering (LCV) ──────────────────────────────────────────
    if use_lcv:
        scored_values = lcv_with_scores(exam, domains, remaining, conflict_graph)
        ordered_values = [v for v, _s in scored_values]
    else:
        ordered_values = list(domains.get(exam.subject_id, []))
        scored_values = [(v, None) for v in ordered_values]

    if trace is not None:
        mrv_candidates = sorted(
            [
                {
                    "subject_code":      e.subject_code,
                    "remaining_domain":  len(domains.get(e.subject_id, [])),
                    "unassigned_degree": degree(e, unassigned_ids, conflict_graph),
                    "selected":          e.subject_id == exam.subject_id,
                }
                for e in unassigned
            ],
            key=lambda item: (item["remaining_domain"], -item["unassigned_degree"]),
        )[:8]
        lcv_ranking = [
            {
                "rank":               idx + 1,
                "value":              _fmt_val(v),
                "eliminated_options": sc,
            }
            for idx, (v, sc) in enumerate(scored_values[:8])
        ]
        why_str = (
            f"MRV picked {exam.subject_code} (domain={exam_dom_len}, tie-broken by Degree={sel_deg} unassigned neighbors)."
            if use_mrv else
            f"Selected next unassigned variable {exam.subject_code} (domain={exam_dom_len}, Degree={sel_deg})."
        )
        _record_trace(
            trace,
            select_label,
            exam.subject_code,
            f"{exam_dom_len} candidate slots · Degree {sel_deg}",
            total_dom,
            stats.backtracks,
            why_str,
            extra={
                "unassigned_degree": sel_deg,
                "mrv_candidates":    mrv_candidates,
                "lcv_ranking":       lcv_ranking,
                "domain_counts":     _snapshot_domains(domains, cmap),
                "assignments":       _snapshot_assignments(assignment, cmap),
            },
        )

    # ── Step 3: Try each value in LCV order ───────────────────────────────────
    for value in ordered_values:
        if time.time() > deadline:
            return None
        if max_backtracks is not None and stats.backtracks >= max_backtracks:
            return None

        # Step 3a: Hard constraint check
        stats.constraint_checks += 1
        ok, reason = is_consistent(exam, value, assignment, conflict_graph, config)
        if not ok:
            if trace is not None:
                _record_trace(
                    trace,
                    "Conflict Detected",
                    exam.subject_code,
                    _fmt_val(value),
                    total_dom,
                    stats.backtracks,
                    f"Skipped {_fmt_val(value)}: {reason}",
                    extra={
                        "reason":        reason,
                        "domain_counts": _snapshot_domains(domains, cmap),
                        "assignments":   _snapshot_assignments(assignment, cmap),
                    },
                )
            continue   # value violates a hard constraint — skip it

        # Step 3b: Commit the assignment
        assignment[exam.subject_id] = value
        stats.assignments_made += 1
        val_str = _fmt_val(value)

        # Step 3c: Forward Checking — prune neighbours' domains
        if use_forward_checking:
            fc_ok, pruned = forward_check(exam, value, domains, remaining, conflict_graph, stats)
            pruned_count = sum(len(v) for v in pruned.values())
        else:
            fc_ok, pruned, pruned_count = True, {}, 0

        rem_dom = sum(len(domains.get(e.subject_id, [])) for e in remaining)

        if fc_ok:
            if trace is not None:
                pruned_details = [
                    {
                        "subject_code":    cmap.get(nb_sid, f"#{nb_sid}"),
                        "removed":         len(removed_vals),
                        "remaining":       len(domains.get(nb_sid, [])),
                        "sample_removed":  [_fmt_val(rv) for rv in removed_vals[:3]],
                    }
                    for nb_sid, removed_vals in pruned.items()
                    if removed_vals
                ]
                _record_trace(
                    trace,
                    "Assign" if not use_forward_checking else "Forward Check",
                    exam.subject_code,
                    val_str,
                    rem_dom,
                    stats.backtracks,
                    (
                        f"Assigned {exam.subject_code} to {val_str}. "
                        + (f"Forward checking pruned {pruned_count} conflicting option(s) across {len(pruned_details)} exam(s)."
                           if use_forward_checking else "Proceeding to next unassigned exam.")
                    ),
                    extra={
                        "pruned_details": pruned_details,
                        "domain_counts":  _snapshot_domains(domains, cmap),
                        "assignments":    _snapshot_assignments(assignment, cmap),
                    },
                )
            # Step 3d: Recurse on remaining variables
            result = _backtrack(
                assignment, remaining, domains,
                conflict_graph, config, stats, deadline,
                use_mrv=use_mrv,
                use_degree=use_degree,
                use_lcv=use_lcv,
                use_forward_checking=use_forward_checking,
                max_backtracks=max_backtracks,
                trace=trace,
                code_map=cmap,
            )
            if result is not None:
                return result   # ✓ complete solution found — propagate up
        else:
            if trace is not None:
                wiped_out = [
                    cmap.get(e.subject_id, f"#{e.subject_id}")
                    for e in remaining if len(domains.get(e.subject_id, [])) == 0
                ]
                _record_trace(
                    trace,
                    "Conflict Detected",
                    exam.subject_code,
                    val_str,
                    rem_dom,
                    stats.backtracks,
                    f"Forward check wipeout! Assigning {exam.subject_code} to {val_str} emptied domain(s) of {', '.join(wiped_out) or 'neighbor'} — dead end.",
                    extra={
                        "wiped_out":     wiped_out,
                        "domain_counts": _snapshot_domains(domains, cmap),
                        "assignments":   _snapshot_assignments(assignment, cmap),
                    },
                )

        # Step 3e: Backtrack — undo assignment and domain pruning
        stats.backtracks += 1
        del assignment[exam.subject_id]
        restore_domains(domains, pruned)   # always restore, even if fc_ok=False
        if trace is not None:
            _record_trace(
                trace,
                "Backtrack",
                exam.subject_code,
                val_str,
                sum(len(domains.get(e.subject_id, [])) for e in unassigned),
                stats.backtracks,
                f"Dead end reached: reversed {exam.subject_code} = {val_str} and restored {pruned_count} pruned domain value(s).",
                extra={
                    "restored_count": pruned_count,
                    "domain_counts":  _snapshot_domains(domains, cmap),
                    "assignments":    _snapshot_assignments(assignment, cmap),
                },
            )

    # No value worked for this variable → signal failure to caller
    return None


# ─────────────────────────────────────────────────────────────────────────────
# Public entry point
# ─────────────────────────────────────────────────────────────────────────────

def solve(
    variables:            List[ExamVar],
    domains:              Dict[int, List[DomainValue]],
    conflict_graph:       Dict[int, set],
    config:               ScheduleConfig,
    time_limit_s:         int = 60,
    use_mrv:              bool = True,
    use_degree:           bool = True,
    use_lcv:              bool = True,
    use_forward_checking: bool = True,
    max_backtracks:       Optional[int] = None,
    trace:                Optional[list] = None,
) -> Tuple[Optional[Dict[int, DomainValue]], SearchStats]:
    """
    Run backtracking search and return (assignment, stats).

    Parameters
    ----------
    variables      : list of all ExamVar objects (one per subject)
    domains        : initial domain for each variable (pre-filtered by scheduler)
    conflict_graph : adjacency dict encoding student cohort overlaps
    config         : exam session configuration
    time_limit_s   : wall-clock seconds before giving up (default 60)

    Returns
    -------
    (assignment, stats) where assignment is None if no solution was found
    within the time limit or if the problem is infeasible.

    VIVA NOTE:
    Setting a time limit is essential for practical use: an over-constrained
    problem might have an exponentially large search tree with no solution.
    Without a limit, the solver would run indefinitely.  The stats object
    lets the user understand how hard the problem was even when no solution
    is found.
    """
    stats    = SearchStats()
    deadline = time.time() + time_limit_s
    start_t  = time.time()

    # Work on a COPY of the domains so the original is not modified
    # (important for repeated calls and testing)
    domains_copy: Dict[int, List[DomainValue]] = {
        sid: list(vals) for sid, vals in domains.items()
    }

    code_map = {e.subject_id: e.subject_code for e in variables}
    init_dom = sum(len(v) for v in domains_copy.values())
    _record_trace(
        trace,
        "Initialise",
        f"{len(variables)} Exams",
        f"{init_dom} total domain options",
        init_dom,
        0,
        f"Initialized CSP with {len(variables)} exam variables and {init_dom} pre-filtered (timeslot, classroom) domain options.",
        extra={
            "domain_counts": _snapshot_domains(domains_copy, code_map) if trace is not None else {},
            "assignments":   {},
        },
    )

    result = _backtrack(
        assignment           = {},
        unassigned           = list(variables),
        domains              = domains_copy,
        conflict_graph       = conflict_graph,
        config               = config,
        stats                = stats,
        deadline             = deadline,
        use_mrv              = use_mrv,
        use_degree           = use_degree,
        use_lcv              = use_lcv,
        use_forward_checking = use_forward_checking,
        max_backtracks       = max_backtracks,
        trace                = trace,
        code_map             = code_map,
    )

    stats.time_elapsed_ms = (time.time() - start_t) * 1000
    return result, stats
