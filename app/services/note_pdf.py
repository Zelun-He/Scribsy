"""Print-friendly clinical records. The note and its sources remain distinct."""
from datetime import timezone
from html import escape
from io import BytesIO
from pathlib import Path
from threading import Lock

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, Frame, HRFlowable, PageTemplate, Paragraph, Spacer, Table, TableStyle,
)

_FONT_LOCK = Lock()
_FONT_DIR = Path(__file__).resolve().parents[1] / "assets" / "fonts"
_INK, _TEXT, _MUTED, _BLUE, _PALE, _LINE = map(
    colors.HexColor, ("#13213A", "#25354F", "#52647E", "#244DC8", "#EAF0FF", "#DCE4EF")
)
_PAGE_W, _PAGE_H = letter
_MARGIN = 46
_WIDTH = _PAGE_W - 2 * _MARGIN


def _register_fonts():
    with _FONT_LOCK:
        for name in ("PlexSans", "PlexSansSemibold", "PlexMono"):
            if name not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont(name, str(_FONT_DIR / f"{name}.ttf")))


def _stamp(dt):
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%b %d, %Y at %H:%M UTC")


def _safe(value):
    return escape(str(value or "")).replace("\r\n", "\n").replace("\r", "\n").replace("\n", "<br/>")


def _style(name, face, size, leading, color, **options):
    return ParagraphStyle(name, fontName=face, fontSize=size, leading=leading,
                          textColor=color, splitLongWords=True, **options)


def _brand(canvas, x, y):
    canvas.setFillColor(_BLUE)
    canvas.roundRect(x, y, 23, 23, 6, fill=1, stroke=0)
    canvas.setLineWidth(1.55)
    canvas.setStrokeColor(colors.white)
    canvas.setLineJoin(1)
    canvas.setLineCap(1)
    pulse = canvas.beginPath()
    pulse.moveTo(x + 3, y + 11)
    for dx, dy in [(7, 11), (9, 18), (14, 5), (16, 11), (20, 11)]:
        pulse.lineTo(x + dx, y + dy)
    canvas.drawPath(pulse)
    canvas.setFillColor(_INK)
    canvas.setFont("PlexSansSemibold", 18)
    canvas.drawString(x + 30, y + 5, "Scribsy")


def build_note_pdf(note, patient, provider_name: str) -> bytes:
    _register_fonts()
    finalized = note.status in ("finalized", "signed", "completed") or bool(note.signed_at)
    status = "FINALIZED NOTE" if finalized else "DRAFT / REQUIRES CLINICIAN REVIEW"
    status_color = _BLUE if finalized else colors.HexColor("#924009")
    status_fill = _PALE if finalized else colors.HexColor("#FFF1DE")
    name = " ".join(filter(None, (getattr(patient, "first_name", ""),
                                  getattr(patient, "last_name", "")))) or f"Patient #{note.patient_id}"
    date_of_birth = getattr(patient, "date_of_birth", None)
    fields = [
        ("S", "Subjective", note.soap_subjective),
        ("O", "Objective", note.soap_objective),
        ("A", "Assessment", note.soap_assessment),
        ("P", "Plan", note.soap_plan),
    ]
    structured = any((value or "").strip() for _, _, value in fields)
    source = (note.content or "").split("=== GENERATED SOAP NOTE ===", 1)[0].strip()
    transcript = (note.transcript or "").strip()

    def page(canvas, document):
        canvas.saveState()
        _brand(canvas, _MARGIN, _PAGE_H - 57)
        right = _PAGE_W - _MARGIN
        badge_width = pdfmetrics.stringWidth(status, "PlexMono", 8.5) + 23
        canvas.setFillColor(status_fill)
        canvas.roundRect(right - badge_width, _PAGE_H - 56, badge_width, 21, 5, fill=1, stroke=0)
        canvas.setFillColor(status_color)
        canvas.setFont("PlexMono", 8.5)
        canvas.drawRightString(right - 11.5, _PAGE_H - 48.5, status)
        canvas.setLineWidth(0.7)
        canvas.setStrokeColor(_LINE)
        canvas.line(_MARGIN, _PAGE_H - 73, right, _PAGE_H - 73)
        canvas.line(_MARGIN, 42, right, 42)
        canvas.setFillColor(_MUTED)
        canvas.setFont("PlexMono", 8)
        canvas.drawString(_MARGIN, 26, f"CLINICAL NOTE {note.id}   /   VISIT {note.visit_id}   /   PATIENT {note.patient_id}")
        canvas.drawRightString(right, 26, f"PAGE {document.page}")
        canvas.restoreState()

    title = _style("patient", "PlexSansSemibold", 23, 29, _INK, spaceAfter=5)
    meta = _style("meta", "PlexSans", 10, 14, _MUTED)
    caption = _style("label", "PlexMono", 8.5, 12, _MUTED)
    detail = _style("detail", "PlexSansSemibold", 10.5, 15, _INK)
    body = _style("body", "PlexSans", 11, 16, _TEXT, leftIndent=34, allowOrphans=False)
    heading = _style("heading", "PlexSansSemibold", 12, 17, _INK, keepWithNext=True)
    source_heading = _style("source heading", "PlexSansSemibold", 12, 17, _INK,
                            keepWithNext=True, spaceAfter=6)
    initial = _style("initial", "PlexMono", 11, 15, _BLUE, alignment=1)
    source_style = _style("source", "PlexSans", 10, 14.5, _TEXT, allowOrphans=False)
    buffer = BytesIO()
    doc = BaseDocTemplate(buffer, pagesize=letter, title=f"Scribsy - Clinical Note {note.id}",
                          author=provider_name, allowSplitting=1)
    frame = Frame(_MARGIN, 58, _WIDTH, _PAGE_H - 58 - 91, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates(PageTemplate(id="record", frames=[frame], onPage=page))
    def line():
        return HRFlowable(width="100%", thickness=0.65, color=_LINE)

    info = [str(note.note_type), f"Visit {note.visit_id}", f"Note {note.id}"]
    if date_of_birth:
        info.append(f"Date of birth: {date_of_birth}")
    story = [Paragraph(_safe(name), title), Paragraph(_safe("    ·    ".join(info)), meta), Spacer(1, 15)]
    # A width-constrained table keeps names and dates readable even for long provider names.
    values = [("PROVIDER", provider_name), ("CREATED", _stamp(note.created_at))]
    if note.signed_at:
        values.append(("SIGNED", _stamp(note.signed_at)))
    metadata = Table(
        [[Paragraph(key, caption) for key, _ in values],
         [Paragraph(_safe(value), detail) for _, value in values]],
        colWidths=[_WIDTH / len(values)] * len(values), splitInRow=1,
        style=TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F4F7FC")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 12),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, 0), 8),
            ("BOTTOMPADDING", (0, 0), (-1, 0), 0),
            ("TOPPADDING", (0, 1), (-1, 1), 2),
            ("BOTTOMPADDING", (0, 1), (-1, 1), 9),
        ]),
    )
    story.append(metadata)
    if structured:
        for index, (label, section, value) in enumerate(fields):
            if index:
                story.extend([Spacer(1, 12), line()])
            header = Table(
                [[Paragraph(label, initial), Paragraph(section, heading)]],
                colWidths=[22, _WIDTH - 22], rowHeights=[22],
                style=TableStyle([
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("BACKGROUND", (0, 0), (0, 0), _PALE),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("LEFTPADDING", (1, 0), (1, 0), 12),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                ]),
            )
            header.keepWithNext = True
            header.spaceBefore, header.spaceAfter = 12, 3
            story.extend([header, Paragraph(_safe(value if (value or "").strip() else "Not documented."), body)])
    else:
        clinical_text = (note.content or "").strip() or transcript
        story.extend([Spacer(1, 18), Paragraph("Clinical notes", source_heading),
                      Paragraph(_safe(clinical_text), source_style)])

    # The raw transcript is often the entire content field before the SOAP marker.
    sources = []
    if structured and source and source != transcript:
        sources.append(("Visit notes", source))
    if transcript and (structured or (note.content or "").strip() not in ("", transcript)):
        sources.append(("Visit transcript", transcript))
    for label, value in sources:
        story.extend([Spacer(1, 17), line(), Spacer(1, 11), Paragraph(label, source_heading),
                      Paragraph(_safe(value), source_style)])
    doc.build(story)
    return buffer.getvalue()
