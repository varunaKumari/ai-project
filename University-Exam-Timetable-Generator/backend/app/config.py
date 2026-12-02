"""
Centralized University & Application Configuration.
"""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

UNIVERSITY_NAME = "Indian Institute of Information Technology Raichur"
UNIVERSITY_SHORT_NAME = "IIIT Raichur"
REGION = "Kolkata, India"
TIMEZONE_NAME = "Asia/Kolkata"
ACADEMIC_SESSION = "2026"
PROJECT_NAME = "AI-Based University Exam Timetable Generator"
ACADEMIC_PROJECT = "Artificial Intelligence Course Project"

try:
    IST = ZoneInfo(TIMEZONE_NAME)
except Exception:
    IST = timezone(timedelta(hours=5, minutes=30), name="IST")


def ist_now() -> datetime:
    """Return timezone-aware current datetime in Asia/Kolkata (IST, UTC+05:30)."""
    return datetime.now(IST)


def format_date_ddmmyyyy(iso_date: str) -> str:
    """Convert 'YYYY-MM-DD' -> 'DD-MM-YYYY'."""
    if not iso_date or len(iso_date) < 10:
        return iso_date or ""
    parts = iso_date[:10].split("-")
    if len(parts) == 3 and len(parts[0]) == 4:
        return f"{parts[2]}-{parts[1]}-{parts[0]}"
    return iso_date
