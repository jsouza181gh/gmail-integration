"""Attachment bytes -> text we can read, or the file itself for the model.

PDFs with a text layer are read locally (pypdf, cheap); scanned, encrypted
or broken PDFs and images go to Gemini as files (OCR there); Office and
plain-text files are read here too (office.py): Gemini does not take them.
"""
import io
from typing import Literal

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from src.indexing.office import OFFICE_TYPES, is_protected, office_text
from src.llm.types import BinaryPart, Schema

PDF_MAX_PAGES = 15
TEXT_MAX_CHARS = 12_000
MIN_TEXT_CHARS = 200  # less than this in a PDF: treat as scanned

ExtractMode = Literal["text", "binary"]


class Extracted(Schema):
    mode: ExtractMode
    text: str
    part: BinaryPart | None
    encrypted: bool = False  # password-protected PDF (bank statements): unreadable
    unreadable: bool = False  # an Office/text file we could not read (broken, protected)


class _Encrypted(Exception):
    pass


def _pdf_text(data: bytes) -> str | None:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise _Encrypted
        pages = reader.pages[:PDF_MAX_PAGES]
        return "\n".join(p.extract_text() or "" for p in pages)
    except (PyPdfError, ValueError, KeyError, TypeError, OSError):
        return None


def _squeeze(text: str) -> str:
    lines = (" ".join(line.replace("\x00", "").split()) for line in text.splitlines())
    return "\n".join(line for line in lines if line)[:TEXT_MAX_CHARS]


def extract(mime_type: str, filename: str, data: bytes) -> Extracted:
    if mime_type == "application/pdf":
        try:
            text = _pdf_text(data)
        except _Encrypted:
            return Extracted(mode="binary", text="", part=None, encrypted=True)
        if text is not None and len("".join(text.split())) >= MIN_TEXT_CHARS:
            return Extracted(mode="text", text=_squeeze(text), part=None)
        return Extracted(mode="binary", text="", part=BinaryPart(mime_type=mime_type, data=data))
    if mime_type in ("application/xml", "text/xml"):
        return Extracted(mode="text", text=_squeeze(data.decode("utf-8", "replace")), part=None)
    if mime_type in OFFICE_TYPES:  # read here: Gemini does not take these files
        if is_protected(mime_type, data):
            return Extracted(mode="binary", text="", part=None, encrypted=True)
        office = office_text(mime_type, data)
        if office is None:
            return Extracted(mode="text", text="", part=None, unreadable=True)
        return Extracted(mode="text", text=_squeeze(office), part=None)
    return Extracted(mode="binary", text="", part=BinaryPart(mime_type=mime_type, data=data))
