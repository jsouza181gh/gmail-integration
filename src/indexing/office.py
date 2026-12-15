"""Text of Office and plain-text attachments, read on the server.

Gemini does not take these files, so their text goes to the analysis prompt
the way a PDF with a text layer does. Spreadsheets keep a few hundred rows
per sheet (the prompt caps the text anyway). None = the file could not be
read (broken, password-protected, not what its name says).
"""
import csv
import io
import warnings
import zipfile
from collections.abc import Callable, Iterable, Iterator

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
XLSM = "application/vnd.ms-excel.sheet.macroenabled.12"
XLS = "application/vnd.ms-excel"
PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
CSV = "text/csv"
TEXT = "text/plain"
CALENDAR = "text/calendar"

OFFICE_TYPES = (DOCX, XLSX, XLSM, XLS, PPTX, CSV, TEXT, CALENDAR)
OFFICE_ALIASES = {
    "text/comma-separated-values": CSV,
    "application/csv": CSV,
    "application/txt": TEXT,
    "application/ics": CALENDAR,
}
OFFICE_EXTENSIONS = {
    ".docx": DOCX,
    ".xlsx": XLSX,
    ".xlsm": XLSM,
    ".xls": XLS,
    ".pptx": PPTX,
    ".csv": CSV,
    ".txt": TEXT,
    ".ics": CALENDAR,
}

ROWS_PER_SHEET = 300
CHARS_BUDGET = 40_000  # stop reading well past what the prompt keeps


def _decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def _cell(value: object) -> str:
    return "" if value is None else str(value).strip()


def _rows_text(title: str, rows: Iterable[Iterable[object]]) -> Iterator[str]:
    yield f"# {title}"
    for i, row in enumerate(rows):
        if i >= ROWS_PER_SHEET:
            yield "…"
            return
        cells = [_cell(v) for v in row]
        if any(cells):
            yield " | ".join(cells).rstrip(" |")


def _budget(lines: Iterable[str]) -> str:
    out: list[str] = []
    size = 0
    for line in lines:
        out.append(line)
        size += len(line) + 1
        if size > CHARS_BUDGET:
            break
    return "\n".join(out)


def _docx(data: bytes) -> str:
    from docx import Document

    doc = Document(io.BytesIO(data))

    def lines() -> Iterator[str]:
        for p in doc.paragraphs:
            yield p.text
        for table in doc.tables:
            for row in table.rows:
                yield " | ".join(c.text.strip() for c in row.cells)

    return _budget(lines())


def _xlsx(data: bytes) -> str:
    from openpyxl import load_workbook

    # "extension not supported" etc. while loading and reading rows: noise in the worker log
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        try:
            def lines() -> Iterator[str]:
                for ws in wb.worksheets:
                    yield from _rows_text(str(ws.title), ws.iter_rows(values_only=True))

            return _budget(lines())
        finally:
            wb.close()


def _xls(data: bytes) -> str:
    import xlrd

    book = xlrd.open_workbook(file_contents=data, on_demand=True)
    try:
        def lines() -> Iterator[str]:
            for i in range(book.nsheets):
                sh = book.sheet_by_index(i)
                rows = (sh.row_values(r) for r in range(min(sh.nrows, ROWS_PER_SHEET + 1)))
                yield from _rows_text(str(sh.name), rows)

        return _budget(lines())
    finally:
        book.release_resources()


def _pptx(data: bytes) -> str:
    from pptx import Presentation

    deck = Presentation(io.BytesIO(data))

    def lines() -> Iterator[str]:
        for n, slide in enumerate(deck.slides, start=1):
            yield f"# Slide {n}"
            for shape in slide.shapes:
                if shape.has_text_frame:
                    yield shape.text_frame.text

    return _budget(lines())


def _csv(data: bytes) -> str:
    text = _decode(data)
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
        rows: Iterable[list[str]] = csv.reader(io.StringIO(text), dialect)
    except csv.Error:
        rows = csv.reader(io.StringIO(text))
    return _budget(_rows_text("planilha", rows))


_ZIP = b"PK\x03\x04"
_OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_OOXML = (DOCX, XLSX, XLSM, PPTX)


def is_protected(mime_type: str, data: bytes) -> bool:
    """A password-protected docx/xlsx/pptx is an OLE container, not a zip."""
    return mime_type in _OOXML and data.startswith(_OLE)


def _reader_for(mime_type: str, data: bytes) -> Callable[[bytes], str] | None:
    readers: dict[str, Callable[[bytes], str]] = {
        DOCX: _docx, XLSX: _xlsx, XLSM: _xlsx, XLS: _xls, PPTX: _pptx, CSV: _csv,
    }
    if mime_type == XLS:  # what an .xls really is: senders rename xlsx and csv files
        if data.startswith(_ZIP):
            return _xlsx
        if not data.startswith(_OLE):
            return _csv
    return readers.get(mime_type)


def office_text(mime_type: str, data: bytes) -> str | None:
    """Text of one of OFFICE_TYPES; None when the file can't be read."""
    try:
        reader = _reader_for(mime_type, data)
        text = reader(data) if reader is not None else _decode(data)
    # broken, password-protected (an encrypted xlsx is not a zip) or mislabeled files
    except (zipfile.BadZipFile, KeyError, ValueError, TypeError, OSError, IndexError,
            AttributeError, AssertionError, EOFError, csv.Error):
        return None
    except Exception as exc:  # the readers raise their own error types (xlrd, lxml)
        if type(exc).__module__.split(".")[0] in ("xlrd", "lxml", "docx", "pptx", "openpyxl"):
            return None
        raise
    return text if text.strip() else None
