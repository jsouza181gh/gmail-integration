"""/api/documents: indexed attachments; downloads fetched from Gmail on demand.

A download needs the session *and* a 60-second token bound to that one
attachment (issued by POST .../link), so a leaked URL is useless shortly
after and never opens another document. Every download is a security event.
"""
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session

from src.api import paging, queries
from src.api.deps import get_deps, optional_user, request_ip, require_user
from src.auth.crypto import issue_download, read_download
from src.db.models import Attachment, Email
from src.gmail.full import fetch_attachment
from src.llm.types import Schema

router = APIRouter(prefix="/api/documents", dependencies=[Depends(require_user)], tags=["documents"])


class DocCounts(Schema):
    """Documents per class for the filter chips; follows the search, not the class filter."""
    all: int
    fiscal: int
    pessoal: int
    trabalho: int


class DocumentPage(Schema):
    items: list[queries.DocumentOut]
    total: int
    counts: DocCounts


class LinkOut(Schema):
    url: str
    expires_in: int


@router.get("")
def list_documents(
    request: Request,
    doc_class: str | None = Query(None, alias="class"),
    doc_type: str | None = Query(None, alias="type"),
    q: str | None = None,
    status: str = "done",
    skip_reason: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(paging.PAGE_SIZE, ge=1, le=paging.PAGE_MAX),
) -> DocumentPage:
    base = select(Attachment, Email).join(Email, Email.id == Attachment.email_id).where(
        Attachment.status == status
    )
    if doc_type:
        base = base.where(Attachment.doc_type == doc_type)
    if skip_reason:
        base = base.where(Attachment.skip_reason == skip_reason)
    if q:
        like = f"%{q.strip()[:100]}%"
        base = base.where(or_(Attachment.title.ilike(like), Attachment.issuer.ilike(like),
                              Attachment.filename.ilike(like)))
    stmt = base.where(Attachment.doc_class == doc_class) if doc_class else base
    with get_deps(request).sf() as s:
        rows, total = paging.fetch_rows(s, stmt.order_by(Attachment.id.desc()), offset, limit)
        per_class = _class_counts(s, base)
        return DocumentPage(
            items=[queries.document_out(a, e) for a, e in rows],
            total=total,
            counts=DocCounts(all=paging.count(s, base), fiscal=per_class.get("fiscal", 0),
                             pessoal=per_class.get("pessoal", 0), trabalho=per_class.get("trabalho", 0)),
        )


def _class_counts(s: Session, base: Select[Attachment, Email]) -> dict[str, int]:
    grouped = base.with_only_columns(Attachment.doc_class, func.count(), maintain_column_froms=True)
    return {c: n for c, n in s.execute(grouped.group_by(Attachment.doc_class)) if c}


@router.post("/{attachment_id}/link")
def link(attachment_id: int, request: Request) -> LinkOut:
    deps = get_deps(request)
    if deps.index_store.attachment(attachment_id) is None:
        raise HTTPException(404, "documento não encontrado")
    token = issue_download(attachment_id, deps.settings, deps.clock())
    return LinkOut(
        url=f"/api/documents/{attachment_id}/download?t={token}",
        expires_in=deps.settings.download_ttl_s,
    )


@router.get("/{attachment_id}/download")
def download(attachment_id: int, request: Request, t: str = "") -> Response:
    deps = get_deps(request)
    if not read_download(t, attachment_id, deps.settings, deps.clock()):
        raise HTTPException(403, "link inválido ou expirado")
    row = deps.index_store.attachment(attachment_id)
    if row is None:
        raise HTTPException(404, "documento não encontrado")
    try:
        data = fetch_attachment(deps.gmail(), row.email_id, row.part_id)
    except LookupError as exc:
        raise HTTPException(410, "o e-mail ou o anexo não existe mais no Gmail") from exc
    deps.log.record("download", request_ip(request), f"anexo #{row.id} {row.filename[:200]}",
                    optional_user(request))
    return Response(
        content=data,
        media_type=row.mime_type,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(row.filename)}"},
    )
