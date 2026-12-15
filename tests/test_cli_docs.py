from pathlib import Path

import pytest
from sqlalchemy.orm import Session, sessionmaker

from src.cli.docs import download, list_documents
from src.db.models import Attachment, Email
from src.indexing.store import IndexStore
from tests.fakes import FakeService
from tests.gmail_samples import attachment_part, b64, full_message


@pytest.fixture
def docs(session_factory: sessionmaker[Session]) -> IndexStore:
    with session_factory.begin() as s:
        s.add(Email(id="m1", attempts=0))
        s.flush()
        for part, cls, typ, status in [("1", "fiscal", "boleto", "done"), ("2", "pessoal", "cnh", "done"),
                                       ("3", None, None, "pending")]:
            s.add(Attachment(email_id="m1", part_id=part, filename=f"f{part}.pdf",
                             mime_type="application/pdf", size=10, status=status,
                             doc_class=cls, doc_type=typ, title=f"doc {part}"))
    return IndexStore(session_factory)


def test_docs_list_filters_by_class(docs: IndexStore) -> None:
    out = list_documents(docs, doc_class="fiscal", doc_type=None, limit=10)
    assert "doc 1" in out and "doc 2" not in out and "doc 3" not in out
    assert "doc 2" in list_documents(docs, doc_class=None, doc_type="cnh", limit=10)


def test_docs_get_writes_downloaded_bytes(docs: IndexStore, tmp_path: Path) -> None:
    svc = FakeService(
        messages__get=lambda **kw: full_message("m1", attachments=[
            attachment_part("1", "f1.pdf", "application/pdf", 10)]),
        messages__attachments__get=lambda **kw: {"data": b64(b"%PDF-bytes")},
    )
    target = tmp_path / "out.pdf"
    msg = download(docs, lambda: svc, 1, target)
    assert target.read_bytes() == b"%PDF-bytes" and "out.pdf" in msg


def test_docs_get_unknown_id(docs: IndexStore, tmp_path: Path) -> None:
    with pytest.raises(LookupError):
        download(docs, lambda: FakeService(), 999, tmp_path / "x")


def test_docs_retry_reopens_readable_and_failed(session_factory: sessionmaker[Session]) -> None:
    from datetime import UTC, datetime

    from sqlalchemy import select, update

    from src.cli.docs import retry
    from src.db.models import Job
    from src.jobs.store import JobStore

    with session_factory.begin() as s:
        s.add(Email(id="r1", attempts=0))
        s.flush()
        for i, (mime, name, status, reason) in enumerate([
            ("aplication/pdf", "fatura.pdf", "skipped", "unsupported_type"),  # sender's typo: read now
            ("image/jpg", "foto.jpg", "skipped", "unsupported_type"),
            ("application/vnd.ms-excel", "a.xls", "skipped", "unsupported_type"),  # still not read
            ("application/pdf", "senha.pdf", "skipped", "encrypted"),  # untouched
            ("application/pdf", "nul.pdf", "failed", None),
        ], start=1):
            s.add(Attachment(id=i, email_id="r1", part_id=str(i), filename=name, mime_type=mime,
                             size=200_000, status=status, skip_reason=reason, error="x" if status == "failed" else None))
    jobs = JobStore(session_factory)
    from src.jobs.types import BackfillAttachmentJob

    jobs.enqueue(BackfillAttachmentJob(attachment_id=5))  # the failed one ran before
    with session_factory.begin() as s:
        s.execute(update(Job).values(status="done", attempts=5))

    assert retry(session_factory, jobs, datetime.now(UTC)) == "3 anexos reabertos, 3 na fila do backfill"
    with session_factory() as s:
        state = {a.id: (a.status, a.skip_reason, a.error) for a in s.scalars(select(Attachment))}
        queued = sorted((j.attachment_id, j.kind, j.attempts) for j in s.scalars(select(Job)) if j.status == "queued")
    assert state[1] == state[2] == state[5] == ("pending", None, None)
    assert state[3] == ("skipped", "unsupported_type", None) and state[4][1] == "encrypted"
    assert queued == [(1, "backfill_attachment", 0), (2, "backfill_attachment", 0), (5, "backfill_attachment", 0)]
