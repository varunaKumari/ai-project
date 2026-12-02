"""
Timetable CRUD, AI Generation, Optimization, Conflicts, Statistics & Algorithm Logs.
Routes (under /api/timetable prefix):
  GET    /                  -> list all timetable entries
  POST   /                  -> create manual entry
  DELETE /                  -> clear entire timetable
  POST   /generate          -> run CSP backtracking solver
  POST   /optimize          -> run hill-climbing soft-constraint optimization
  GET    /conflicts         -> audit current timetable against all hard constraints
  GET    /statistics        -> live schedule & penalty statistics
  GET    /algorithm-logs    -> structured solver logs & execution trace
  GET    /last-run          -> latest solver telemetry & trace
  GET    /constraints       -> list constraints
  POST   /constraints       -> create constraint
  DELETE /constraints/{id}  -> delete constraint
  GET    /{entry_id}        -> get single timetable entry
  DELETE /{entry_id}        -> delete single timetable entry
"""

from typing import List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Timetable, ExamConstraint
from app.schemas.schemas import (
    TimetableCreate, TimetableResponse, ExamConstraintCreate, ExamConstraintResponse,
)
from app.services.export_service import (
    export_timetable_csv,
    export_timetable_excel,
    export_timetable_pdf,
)

router = APIRouter()


class GenerateOptions(BaseModel):
    use_mrv:              bool = True
    use_degree:           bool = True
    use_lcv:              bool = True
    use_forward_checking: bool = True
    max_backtracks:       Optional[int] = Field(default=None, ge=1, le=1000000)
    timeout_seconds:      int = Field(default=60, ge=5, le=300)


class OptimizeOptions(BaseModel):
    max_passes: int = Field(default=10, ge=1, le=50)


# ── Timetable Collection ───────────────────────────────────────────────────
@router.get("/", response_model=List[TimetableResponse], summary="Get current timetable")
def get_timetable(db: Session = Depends(get_db)):
    return (
        db.query(Timetable)
        .join(Timetable.subject)
        .join(Timetable.classroom)
        .all()
    )


@router.post("/", response_model=TimetableResponse, status_code=status.HTTP_201_CREATED, summary="Add timetable entry manually")
def create_timetable_entry(payload: TimetableCreate, db: Session = Depends(get_db)):
    entry = Timetable(**payload.model_dump())
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return db.query(Timetable).filter(Timetable.id == entry.id).first()


@router.delete("/", status_code=status.HTTP_204_NO_CONTENT, summary="Clear entire timetable")
def clear_timetable(db: Session = Depends(get_db)):
    db.query(Timetable).delete()
    db.commit()


# ── AI Solver & Optimizer ──────────────────────────────────────────────────
@router.post("/generate", summary="Generate timetable using CSP backtracking solver")
def generate_timetable(
    options: Optional[GenerateOptions] = Body(default=None),
    db: Session = Depends(get_db),
):
    from app.ai_engine.scheduler import generate_schedule
    opts = options or GenerateOptions()
    return generate_schedule(
        db,
        time_limit_s         = opts.timeout_seconds,
        use_mrv              = opts.use_mrv,
        use_degree           = opts.use_degree,
        use_lcv              = opts.use_lcv,
        use_forward_checking = opts.use_forward_checking,
        max_backtracks       = opts.max_backtracks,
    )


@router.post("/optimize", summary="Optimize generated timetable for soft-constraint quality")
def optimize_timetable(
    options: Optional[OptimizeOptions] = Body(default=None),
    db: Session = Depends(get_db),
):
    from app.ai_engine.scheduler import optimize_existing_schedule
    opts = options or OptimizeOptions()
    return optimize_existing_schedule(db, max_passes=opts.max_passes)


# ── Diagnostics, Statistics & Logs (declared BEFORE /{entry_id}) ───────────
@router.get("/conflicts", summary="Detect hard-constraint conflicts in current timetable")
def get_timetable_conflicts(db: Session = Depends(get_db)):
    from app.ai_engine.scheduler import detect_timetable_conflicts
    return detect_timetable_conflicts(db)


@router.get("/statistics", summary="Get live timetable statistics and soft-constraint scores")
def get_statistics(db: Session = Depends(get_db)):
    from app.ai_engine.scheduler import get_timetable_statistics
    return get_timetable_statistics(db)


@router.get("/algorithm-logs", summary="Get AI algorithm execution logs and search trace")
def get_algo_logs():
    from app.ai_engine.scheduler import get_algorithm_logs
    return get_algorithm_logs()


@router.get("/last-run", summary="Get telemetry and trace from the most recent solver run")
def get_last_solver_run():
    from app.ai_engine.scheduler import get_last_run
    last = get_last_run()
    if not last:
        return {
            "status":    "none",
            "message":   "No solver run recorded yet in this session.",
            "stats":     {},
            "penalties": {},
            "trace":     [],
            "options":   {},
        }
    return last


# ── Exports: PDF, Excel, CSV ───────────────────────────────────────────────
def _load_export_rows(db: Session) -> List[Timetable]:
    rows = (
        db.query(Timetable)
        .join(Timetable.subject)
        .join(Timetable.classroom)
        .all()
    )
    if not rows:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "No scheduled timetable entries found to export. Generate a timetable first.",
        )
    return rows


@router.get("/export/pdf", summary="Export timetable as PDF (IIIT Raichur, Session 2026, IST)")
def export_pdf(
    exam_date:    Optional[str] = Query(None),
    subject_code: Optional[str] = Query(None),
    room_number:  Optional[str] = Query(None),
    search:       Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    rows = _load_export_rows(db)
    pdf_bytes = export_timetable_pdf(rows, exam_date, subject_code, room_number, search)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="IIIT_Raichur_Exam_Timetable_2026.pdf"'},
    )


@router.get("/export/excel", summary="Export timetable as Excel .xlsx (IIIT Raichur, Session 2026, IST)")
def export_excel(
    exam_date:    Optional[str] = Query(None),
    subject_code: Optional[str] = Query(None),
    room_number:  Optional[str] = Query(None),
    search:       Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    rows = _load_export_rows(db)
    xlsx_bytes = export_timetable_excel(rows, exam_date, subject_code, room_number, search)
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="IIIT_Raichur_Exam_Timetable_2026.xlsx"'},
    )


@router.get("/export/csv", summary="Export timetable as CSV (IIIT Raichur, Session 2026, IST)")
def export_csv(
    exam_date:    Optional[str] = Query(None),
    subject_code: Optional[str] = Query(None),
    room_number:  Optional[str] = Query(None),
    search:       Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    rows = _load_export_rows(db)
    csv_bytes = export_timetable_csv(rows, exam_date, subject_code, room_number, search)
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="IIIT_Raichur_Exam_Timetable_2026.csv"'},
    )


# ── Constraints ────────────────────────────────────────────────────────────
@router.get("/constraints", response_model=List[ExamConstraintResponse], summary="List all exam constraints")
def list_constraints(db: Session = Depends(get_db)):
    return db.query(ExamConstraint).all()


@router.post("/constraints", response_model=ExamConstraintResponse, status_code=status.HTTP_201_CREATED, summary="Add exam constraint")
def create_constraint(payload: ExamConstraintCreate, db: Session = Depends(get_db)):
    constraint = ExamConstraint(**payload.model_dump())
    db.add(constraint)
    db.commit()
    db.refresh(constraint)
    return constraint


@router.delete("/constraints/{constraint_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete constraint")
def delete_constraint(constraint_id: int, db: Session = Depends(get_db)):
    c = db.query(ExamConstraint).filter(ExamConstraint.id == constraint_id).first()
    if not c:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Constraint not found")
    db.delete(c)
    db.commit()


# ── Single Entry Get / Delete ──────────────────────────────────────────────
@router.get("/{entry_id}", response_model=TimetableResponse, summary="Get a single timetable entry by ID")
def get_timetable_entry(entry_id: int, db: Session = Depends(get_db)):
    entry = db.query(Timetable).filter(Timetable.id == entry_id).first()
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Timetable entry not found")
    return entry


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a timetable entry")
def delete_timetable_entry(entry_id: int, db: Session = Depends(get_db)):
    entry = db.query(Timetable).filter(Timetable.id == entry_id).first()
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Timetable entry not found")
    db.delete(entry)
    db.commit()
