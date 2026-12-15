import io

import pytest
from sqlalchemy.orm import Session, sessionmaker

from src.indexing.documents import DocumentIndexer
from src.indexing.extract import extract
from src.indexing.office import CSV, DOCX, PPTX, XLS, XLSM, XLSX, office_text
from src.indexing.store import IndexStore
from tests.test_documents import FakeLLM, analysis, job, row, setup


def docx_bytes() -> bytes:
    from docx import Document

    doc = Document()
    doc.add_paragraph("Contrato de prestação de serviços")
    table = doc.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text = "Valor"
    table.rows[0].cells[1].text = "R$ 1.200,00"
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def xlsx_bytes(rows: int = 3) -> bytes:
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Gastos"
    ws.append(["Data", "Descrição", "Valor"])
    for i in range(rows):
        ws.append(["2026-11-01", f"item {i}", 10 + i])
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def pptx_bytes() -> bytes:
    from pptx import Presentation

    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[1])
    title = slide.shapes.title
    assert title is not None
    title.text = "Resultados do trimestre"
    out = io.BytesIO()
    deck.save(out)
    return out.getvalue()


def test_docx_paragraphs_and_tables() -> None:
    text = office_text(DOCX, docx_bytes())
    assert text is not None and "Contrato de prestação" in text and "Valor | R$ 1.200,00" in text


def test_xlsx_rows_per_sheet_are_capped() -> None:
    text = office_text(XLSX, xlsx_bytes(rows=1000))
    assert text is not None
    assert text.startswith("# Gastos\nData | Descrição | Valor\n2026-11-01 | item 0 | 10")
    assert "item 298" in text and "item 299" not in text and text.endswith("…")


def test_pptx_slide_text() -> None:
    text = office_text(PPTX, pptx_bytes())
    assert text is not None and "# Slide 1" in text and "Resultados do trimestre" in text


def test_csv_semicolon_and_cp1252() -> None:
    data = "nome;valor\nJoão;10,50\n".encode("cp1252")
    assert office_text(CSV, data) == "# planilha\nnome | valor\nJoão | 10,50"


@pytest.mark.parametrize("mime", [DOCX, XLSX, PPTX])
def test_broken_or_protected_files_are_unreadable(mime: str) -> None:
    assert office_text(mime, b"\xd0\xcf\x11\xe0 not a zip") is None  # protected OOXML is an OLE file
    ex = extract(mime, "a", b"garbage")
    assert ex.unreadable and ex.text == "" and ex.part is None


def test_password_protected_ooxml_is_encrypted() -> None:
    ole = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 512
    ex = extract(XLSM, "planilha.xlsm", ole)
    assert ex.encrypted and not ex.unreadable


def test_xls_that_is_really_xlsx_or_csv() -> None:
    xlsx_text = office_text(XLS, xlsx_bytes())
    assert xlsx_text is not None and "item 0 | 10" in xlsx_text
    assert office_text(XLS, b"Handle,Total\nabc,10\n") == "# planilha\nHandle | Total\nabc | 10"


def test_xlsx_attachment_analyzed_as_text(session_factory: sessionmaker[Session]) -> None:
    svc, att_id = setup(session_factory, xlsx_bytes(), mime="application/octet-stream", name="gastos.xlsx")
    llm = FakeLLM([analysis(doc_type="outro", barcode=None, amount=None, due_on=None)])
    DocumentIndexer(IndexStore(session_factory), llm, lambda: svc, max_attempts=5).handle(job(att_id))
    r = row(session_factory, att_id)
    assert r.status == "done" and r.text is not None and "item 2 | 12" in r.text
    human = llm.prompts[0].messages[1]
    assert human.parts == () and "item 0 | 10" in human.content  # text only: no file to Gemini


def test_unreadable_attachment_is_skipped(session_factory: sessionmaker[Session]) -> None:
    svc, att_id = setup(session_factory, b"PK\x03\x04 broken", mime=DOCX, name="a.docx")
    llm = FakeLLM([])
    DocumentIndexer(IndexStore(session_factory), llm, lambda: svc, max_attempts=5).handle(job(att_id))
    r = row(session_factory, att_id)
    assert (r.status, r.skip_reason) == ("skipped", "unreadable") and llm.prompts == []
