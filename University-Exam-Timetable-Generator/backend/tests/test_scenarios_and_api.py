"""
test_scenarios_and_api.py
=========================
End-to-end scenario and API integration tests using an isolated temporary
SQLite database and FastAPI TestClient.

Covers all 11 required scheduling scenarios + exports + IST timezone checks:
  1. Normal timetable generation (20 subjects, 8 rooms, 50 students)
  2. Students enrolled in multiple subjects (same cohort)
  3. Two exams with common students (never overlap)
  4. Classroom double-booking prevention (disjoint cohorts at same time use different rooms)
  5. Insufficient classroom capacity (fails gracefully with explanation)
  6. Fixed examination date (must_be_on / not_on)
  7. Fixed examination time (preferred_time)
  8. Limited available time slots (triggers backtracking & validates constraints)
  9. Impossible scheduling conditions (returns infeasible, never invalid schedule)
 10. Multiple exams on the same day (non-overlapping slots in shared room)
 11. Different examination durations (90m, 120m, 180m)
 12. Optimization, conflict audit, statistics, algorithm logs, and PDF/Excel/CSV exports
"""

import io
import os
import sys

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.database import Base, get_db
from app.main import app


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_exam.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
    engine.dispose()


def _seed_base(client, start_date="2026-05-04", end_date="2026-05-10",
               start_time="08:00", end_time="18:00", slot_duration=120, break_duration=30):
    res = client.post("/api/configuration/", json={
        "session_name":   "Academic Session 2026",
        "start_date":     start_date,
        "end_date":       end_date,
        "start_time":     start_time,
        "end_time":       end_time,
        "slot_duration":  slot_duration,
        "break_duration": break_duration,
    })
    assert res.status_code == 201


def _add_subject(client, code, name, dept="Computer Science", sem=5, duration=120, students=40):
    r = client.post("/api/subjects/", json={
        "subject_code":      code,
        "subject_name":      name,
        "department":        dept,
        "semester":          sem,
        "exam_duration":     duration,
        "enrolled_students": students,
        "credits":           3,
        "instructor":        "Faculty IIITR",
    })
    assert r.status_code == 201, r.text
    return r.json()


def _add_room(client, num, capacity=60, available=True, building="Academic Block"):
    r = client.post("/api/classrooms/", json={
        "room_number":  num,
        "building":     building,
        "capacity":     capacity,
        "availability": available,
        "room_type":    "Classroom",
    })
    assert r.status_code == 201, r.text
    return r.json()


def test_system_info_and_ist_timezone(client):
    res = client.get("/api/info")
    assert res.status_code == 200
    data = res.json()
    assert data["university_name"] == "Indian Institute of Information Technology Raichur"
    assert data["university_short_name"] == "IIIT Raichur"
    assert data["region"] == "Kolkata, India"
    assert data["timezone"] == "Asia/Kolkata"
    assert data["academic_session"] == "2026"
    assert data["current_time_ist"].endswith("IST")


def test_scenario_01_normal_timetable_generation(client):
    seed = client.post("/api/sample-data/load")
    assert seed.status_code == 200
    assert seed.json()["students"] == 50
    assert seed.json()["subjects"] == 20
    assert seed.json()["classrooms"] == 8

    gen = client.post("/api/timetable/generate")
    assert gen.status_code == 200
    body = gen.json()
    assert body["status"] == "success"
    assert len(body["entries"]) == 20

    audit = client.get("/api/timetable/conflicts").json()
    assert audit["total_conflicts"] == 0
    assert audit["is_valid"] is True


def test_scenario_02_03_students_multiple_subjects_common_students(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-04")
    # Same cohort (CS Sem 5) => students enrolled in all 3 subjects
    _add_subject(client, "CS-501", "Algorithms",    "Computer Science", 5, 120, 50)
    _add_subject(client, "CS-502", "OS",            "Computer Science", 5, 120, 50)
    _add_subject(client, "CS-503", "Compilers",     "Computer Science", 5, 120, 50)
    _add_room(client, "LH-1", capacity=80)
    _add_room(client, "LH-2", capacity=80)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    slots = [(e["start_time"], e["end_time"]) for e in gen["entries"]]
    assert len(set(slots)) == 3  # None may share a start/end slot

    audit = client.get("/api/timetable/conflicts").json()
    assert audit["total_conflicts"] == 0


def test_scenario_04_classroom_double_booking_prevented(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-04", start_time="08:00", end_time="11:00")
    # Only 1 time slot fits on 1 day, 2 disjoint cohorts, 2 rooms -> must use distinct rooms!
    _add_subject(client, "CS-101", "CS Intro", "Computer Science",       1, 120, 40)
    _add_subject(client, "EE-101", "EE Intro", "Electrical Engineering", 1, 120, 40)
    _add_room(client, "R-101", capacity=50)
    _add_room(client, "R-102", capacity=50)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    rooms_used = {e["room_number"] for e in gen["entries"]}
    assert rooms_used == {"R-101", "R-102"}
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_scenario_05_insufficient_classroom_capacity(client):
    _seed_base(client)
    _add_subject(client, "CS-901", "Mega Course", "Computer Science", 1, 120, 250)
    _add_room(client, "SMALL-1", capacity=60)
    _add_room(client, "SMALL-2", capacity=100)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "infeasible"
    assert gen["entries"] == []
    assert "capacity" in gen["message"].lower() or "no valid" in gen["message"].lower()
    assert client.get("/api/timetable/").json() == []


def test_scenario_06_fixed_examination_date(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-08")
    s1 = _add_subject(client, "CS-601", "AI Systems", "Computer Science", 7, 120, 40)
    _add_room(client, "LH-A", capacity=60)

    c = client.post("/api/timetable/constraints", json={
        "subject_id":      s1["id"],
        "constraint_type": "must_be_on",
        "required_date":   "2026-05-07",
    })
    assert c.status_code == 201

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    assert gen["entries"][0]["exam_date"] == "2026-05-07"
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_scenario_07_fixed_examination_time(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-06")
    s1 = _add_subject(client, "CS-701", "Deep Learning", "Computer Science", 7, 120, 40)
    _add_room(client, "LH-A", capacity=60)

    c = client.post("/api/timetable/constraints", json={
        "subject_id":      s1["id"],
        "constraint_type": "preferred_time",
        "required_time":   "13:00",
    })
    assert c.status_code == 201

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    assert gen["entries"][0]["start_time"] == "13:00"
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_scenario_08_limited_available_time_slots(client):
    # 1 day, 2 slots (08:00-10:00, 10:30-12:30), 2 rooms => max 4 exam-room slots; schedule 4 exams across 2 cohorts
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-04", start_time="08:00", end_time="13:00")
    _add_subject(client, "CS-1", "CS-1", "Computer Science",       1, 120, 30)
    _add_subject(client, "CS-2", "CS-2", "Computer Science",       1, 120, 30)
    _add_subject(client, "EE-1", "EE-1", "Electrical Engineering", 1, 120, 30)
    _add_subject(client, "EE-2", "EE-2", "Electrical Engineering", 1, 120, 30)
    _add_room(client, "R1", capacity=50)
    _add_room(client, "R2", capacity=50)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    assert len(gen["entries"]) == 4
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_scenario_09_impossible_scheduling_conditions(client):
    # 3 same-cohort exams on 1 day that only fits 2 non-overlapping slots => impossible!
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-04", start_time="08:00", end_time="13:00")
    _add_subject(client, "CS-1", "CS-1", "Computer Science", 1, 120, 30)
    _add_subject(client, "CS-2", "CS-2", "Computer Science", 1, 120, 30)
    _add_subject(client, "CS-3", "CS-3", "Computer Science", 1, 120, 30)
    _add_room(client, "R1", capacity=50)
    _add_room(client, "R2", capacity=50)
    _add_room(client, "R3", capacity=50)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "infeasible"
    assert gen["entries"] == []
    assert "no valid timetable" in gen["message"].lower()


def test_scenario_10_multiple_exams_same_day_shared_room(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-04", start_time="08:00", end_time="18:00")
    _add_subject(client, "CS-1", "Sub 1", "Computer Science", 1, 120, 30)
    _add_subject(client, "CS-2", "Sub 2", "Computer Science", 1, 120, 30)
    _add_subject(client, "CS-3", "Sub 3", "Computer Science", 1, 120, 30)
    _add_room(client, "SINGLE-HALL", capacity=60)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    assert len(gen["entries"]) == 3
    assert all(e["exam_date"] == "2026-05-04" for e in gen["entries"])
    assert all(e["room_number"] == "SINGLE-HALL" for e in gen["entries"])
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_scenario_11_different_exam_durations(client):
    _seed_base(client, start_date="2026-05-04", end_date="2026-05-05", start_time="08:00", end_time="18:00")
    _add_subject(client, "CS-90",  "Short Lab",   "Computer Science", 3, 90,  30)
    _add_subject(client, "CS-120", "Mid Theory",  "Computer Science", 3, 120, 30)
    _add_subject(client, "CS-180", "Long Design", "Computer Science", 3, 180, 30)
    _add_room(client, "HALL-1", capacity=60)

    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"
    by_code = {e["subject_code"]: e for e in gen["entries"]}

    def _mins(t):
        h, m = t.split(":")
        return int(h) * 60 + int(m)

    assert _mins(by_code["CS-90"]["end_time"])  - _mins(by_code["CS-90"]["start_time"])  == 90
    assert _mins(by_code["CS-120"]["end_time"]) - _mins(by_code["CS-120"]["start_time"]) == 120
    assert _mins(by_code["CS-180"]["end_time"]) - _mins(by_code["CS-180"]["start_time"]) == 180
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0


def test_optimize_and_exports_end_to_end(client):
    client.post("/api/sample-data/load")
    gen = client.post("/api/timetable/generate").json()
    assert gen["status"] == "success"

    opt = client.post("/api/timetable/optimize").json()
    assert opt["status"] == "success"
    assert opt["optimization"]["penalty_after"] <= opt["optimization"]["penalty_before"]
    assert client.get("/api/timetable/conflicts").json()["total_conflicts"] == 0

    # PDF export
    pdf = client.get("/api/timetable/export/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")

    # Excel export
    xlsx = client.get("/api/timetable/export/excel")
    assert xlsx.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(xlsx.content))
    ws = wb.active
    assert "Indian Institute of Information Technology Raichur" in ws["A1"].value
    assert "Academic Session 2026" in ws["A2"].value
    assert "Asia/Kolkata" in ws["A3"].value

    # CSV export
    csv_res = client.get("/api/timetable/export/csv")
    assert csv_res.status_code == 200
    assert "Indian Institute of Information Technology Raichur" in csv_res.text
    assert "Academic Session 2026" in csv_res.text
    assert "IST" in csv_res.text
