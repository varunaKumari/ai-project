"""
Export service for Examination Timetable (PDF, Excel .xlsx, CSV).
Includes Indian Institute of Information Technology Raichur branding,
Academic Session 2026, Asia/Kolkata (IST) timestamps, and DD-MM-YYYY dates.
"""

import csv
import io
from typing import List, Optional

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config import (
    ACADEMIC_PROJECT,
    ACADEMIC_SESSION,
    PROJECT_NAME,
    REGION,
    TIMEZONE_NAME,
    UNIVERSITY_NAME,
    UNIVERSITY_SHORT_NAME,
    format_date_ddmmyyyy,
    ist_now,
)
from app.models.models import Timetable


def _filter_and_sort_rows(
    rows: List[Timetable],
    exam_date: Optional[str] = None,
    subject_code: Optional[str] = None,
    room_number: Optional[str] = None,
    search: Optional[str] = None,
) -> List[Timetable]:
    filtered = []
    q = (search or "").strip().lower()
    for r in rows:
        if exam_date and exam_date != "All" and r.exam_date != exam_date:
            continue
        if subject_code and subject_code != "All" and (not r.subject or r.subject.subject_code != subject_code):
            continue
        if room_number and room_number != "All" and (not r.classroom or r.classroom.room_number != room_number):
            continue
        if q:
            hay = " ".join(filter(None, [
                r.subject.subject_code if r.subject else "",
                r.subject.subject_name if r.subject else "",
                r.subject.department if r.subject else "",
                r.subject.instructor if r.subject else "",
                r.classroom.room_number if r.classroom else "",
                r.classroom.building if r.classroom else "",
                r.exam_date,
            ])).lower()
            if q not in hay:
                continue
        filtered.append(r)

    filtered.sort(key=lambda r: (
        r.exam_date,
        r.start_time,
        r.subject.subject_code if r.subject else "",
    ))
    return filtered


def _row_dict(r: Timetable) -> dict:
    return {
        "exam_date":    format_date_ddmmyyyy(r.exam_date),
        "time_ist":     f"{r.start_time} - {r.end_time} IST",
        "subject_code": r.subject.subject_code if r.subject else "—",
        "subject_name": r.subject.subject_name if r.subject else "—",
        "department":   r.subject.department if r.subject else "—",
        "semester":     f"Sem {r.subject.semester}" if r.subject else "—",
        "classroom":    (
            f"{r.classroom.room_number} ({r.classroom.building})"
            if r.classroom else f"Room #{r.classroom_id}"
        ),
        "students":     r.subject.enrolled_students if r.subject else 0,
        "status":       (r.status or "scheduled").capitalize(),
    }


def export_timetable_csv(
    rows: List[Timetable],
    exam_date: Optional[str] = None,
    subject_code: Optional[str] = None,
    room_number: Optional[str] = None,
    search: Optional[str] = None,
) -> bytes:
    selected = _filter_and_sort_rows(rows, exam_date, subject_code, room_number, search)
    generated_at = ist_now().strftime("%d-%m-%Y %H:%M IST")

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([UNIVERSITY_NAME, f"Short Name: {UNIVERSITY_SHORT_NAME}"])
    writer.writerow([PROJECT_NAME, f"Academic Session {ACADEMIC_SESSION}"])
    writer.writerow([f"Region: {REGION}", f"Timezone: {TIMEZONE_NAME} (IST)", f"Generated: {generated_at}"])
    writer.writerow([])
    writer.writerow([
        "Exam Date (DD-MM-YYYY)",
        "Time (IST)",
        "Subject Code",
        "Subject Name",
        "Department",
        "Semester",
        "Classroom",
        "Student Count",
        "Status",
    ])
    for r in selected:
        d = _row_dict(r)
        writer.writerow([
            d["exam_date"],
            d["time_ist"],
            d["subject_code"],
            d["subject_name"],
            d["department"],
            d["semester"],
            d["classroom"],
            d["students"],
            d["status"],
        ])
    return buf.getvalue().encode("utf-8-sig")


def export_timetable_excel(
    rows: List[Timetable],
    exam_date: Optional[str] = None,
    subject_code: Optional[str] = None,
    room_number: Optional[str] = None,
    search: Optional[str] = None,
) -> bytes:
    selected = _filter_and_sort_rows(rows, exam_date, subject_code, room_number, search)
    generated_at = ist_now().strftime("%d-%m-%Y %H:%M IST")

    wb = Workbook()
    ws = wb.active
    ws.title = "Exam Timetable 2026"

    navy_fill   = PatternFill("solid", fgColor="1E293B")
    indigo_fill = PatternFill("solid", fgColor="4F46E5")
    zebra_fill  = PatternFill("solid", fgColor="F8FAFC")
    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    # University Identity Header Block
    ws.merge_cells("A1:I1")
    ws["A1"] = f"{UNIVERSITY_NAME} ({UNIVERSITY_SHORT_NAME})"
    ws["A1"].font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    ws["A1"].fill = navy_fill
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells("A2:I2")
    ws["A2"] = f"{PROJECT_NAME} — Examination Timetable | Academic Session {ACADEMIC_SESSION}"
    ws["A2"].font = Font(name="Calibri", size=11, bold=True, color="1E293B")
    ws["A2"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[2].height = 22

    ws.merge_cells("A3:I3")
    ws["A3"] = f"Region: {REGION}  |  Timezone: {TIMEZONE_NAME} (IST, UTC+05:30)  |  Generated: {generated_at}"
    ws["A3"].font = Font(name="Calibri", size=9, italic=True, color="475569")
    ws["A3"].alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[3].height = 18

    headers = [
        "Exam Date (DD-MM-YYYY)",
        "Time (IST)",
        "Subject Code",
        "Subject Name",
        "Department",
        "Semester",
        "Classroom",
        "Student Count",
        "Status",
    ]
    header_row = 5
    ws.row_dimensions[header_row].height = 24
    for col_idx, title in enumerate(headers, start=1):
        cell = ws.cell(row=header_row, column=col_idx, value=title)
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.fill = indigo_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = thin_border

    total_students = 0
    for idx, r in enumerate(selected, start=1):
        row_num = header_row + idx
        d = _row_dict(r)
        total_students += d["students"]
        vals = [
            d["exam_date"],
            d["time_ist"],
            d["subject_code"],
            d["subject_name"],
            d["department"],
            d["semester"],
            d["classroom"],
            d["students"],
            d["status"],
        ]
        ws.row_dimensions[row_num].height = 20
        for col_idx, val in enumerate(vals, start=1):
            cell = ws.cell(row=row_num, column=col_idx, value=val)
            cell.font = Font(name="Calibri", size=10, color="0F172A")
            cell.border = thin_border
            if idx % 2 == 0:
                cell.fill = zebra_fill
            cell.alignment = Alignment(
                horizontal="center" if col_idx in (1, 2, 3, 6, 8, 9) else "left",
                vertical="center",
            )

    summary_row = header_row + len(selected) + 1
    ws.cell(row=summary_row, column=1, value=f"Total Examinations: {len(selected)}").font = Font(bold=True)
    ws.cell(row=summary_row, column=8, value=total_students).font = Font(bold=True)
    ws.cell(row=summary_row, column=8).alignment = Alignment(horizontal="center")

    col_widths = [22, 20, 14, 34, 24, 12, 26, 15, 14]
    for i, w in enumerate(col_widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def export_timetable_pdf(
    rows: List[Timetable],
    exam_date: Optional[str] = None,
    subject_code: Optional[str] = None,
    room_number: Optional[str] = None,
    search: Optional[str] = None,
) -> bytes:
    selected = _filter_and_sort_rows(rows, exam_date, subject_code, room_number, search)
    generated_at = ist_now().strftime("%d-%m-%Y %H:%M IST")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"Examination Timetable - {UNIVERSITY_SHORT_NAME} ({ACADEMIC_SESSION})",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "UniTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=15,
        textColor=colors.HexColor("#1E293B"),
        alignment=1,
        spaceAfter=3,
    )
    subtitle_style = ParagraphStyle(
        "UniSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=10,
        textColor=colors.HexColor("#4F46E5"),
        alignment=1,
        spaceAfter=3,
    )
    meta_style = ParagraphStyle(
        "UniMeta",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        textColor=colors.HexColor("#475569"),
        alignment=1,
        spaceAfter=10,
    )
    cell_style = ParagraphStyle(
        "Cell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8,
        leading=10,
        textColor=colors.HexColor("#0F172A"),
    )

    story = [
        Paragraph(f"{UNIVERSITY_NAME} ({UNIVERSITY_SHORT_NAME})", title_style),
        Paragraph(f"Examination Timetable — Academic Session {ACADEMIC_SESSION}", subtitle_style),
        Paragraph(
            f"{ACADEMIC_PROJECT} | Region: {REGION} | Timezone: {TIMEZONE_NAME} (IST, UTC+05:30) | Generated: {generated_at}",
            meta_style,
        ),
    ]

    table_data = [[
        "Exam Date\n(DD-MM-YYYY)",
        "Time (IST)",
        "Subject Code",
        "Subject Name",
        "Department / Sem",
        "Classroom",
        "Students",
        "Status",
    ]]

    for r in selected:
        d = _row_dict(r)
        table_data.append([
            d["exam_date"],
            d["time_ist"],
            d["subject_code"],
            Paragraph(d["subject_name"], cell_style),
            Paragraph(f"{d['department']} ({d['semester']})", cell_style),
            Paragraph(d["classroom"], cell_style),
            str(d["students"]),
            d["status"],
        ])

    col_widths = [25 * mm, 32 * mm, 24 * mm, 55 * mm, 50 * mm, 44 * mm, 19 * mm, 20 * mm]
    table = Table(table_data, colWidths=col_widths, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND",    (0, 0), (-1, 0), colors.HexColor("#1E293B")),
        ("TEXTCOLOR",     (0, 0), (-1, 0), colors.white),
        ("FONTNAME",      (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE",      (0, 0), (-1, 0), 8.5),
        ("ALIGN",         (0, 0), (-1, 0), "CENTER"),
        ("VALIGN",        (0, 0), (-1, -1), "MIDDLE"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("FONTNAME",      (0, 1), (-1, -1), "Helvetica"),
        ("FONTSIZE",      (0, 1), (-1, -1), 8),
        ("ALIGN",         (0, 1), (2, -1), "CENTER"),
        ("ALIGN",         (6, 1), (7, -1), "CENTER"),
        ("GRID",          (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("TOPPADDING",    (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(table)
    story.append(Spacer(1, 8))
    story.append(Paragraph(
        f"Total Scheduled Examinations: {len(selected)}  |  {UNIVERSITY_NAME}  |  Academic Session {ACADEMIC_SESSION}",
        meta_style,
    ))

    doc.build(story)
    return buf.getvalue()
