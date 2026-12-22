"""/api/emails/relevant and the marks on one e-mail: seen, done, snooze."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from src.api.deps import get_deps, require_user
from src.api.relevant import RelevantBoard, board
from src.db.attention import local_day, mark_seen
from src.db.models import Email
from src.db.scope import email_key
from src.llm.types import Schema

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)], tags=["mail"])
SNOOZE_MAX = timedelta(days=365)


class SnoozeIn(Schema):
    until: date


def _email(s: Session, email_id: str) -> Email:
    email = s.get(Email, email_key(email_id))
    if email is None:
        raise HTTPException(404, "e-mail não encontrado")
    return email


@router.get("/emails/relevant")
def relevant(request: Request) -> RelevantBoard:
    deps = get_deps(request)
    with deps.sf() as s:
        return board(s, local_day(deps.clock()))


@router.post("/emails/{email_id}/seen", status_code=204)
def seen(email_id: str, request: Request) -> None:
    deps = get_deps(request)
    with deps.sf.begin() as s:
        mark_seen(s, [_email(s, email_id).id], deps.clock())


@router.post("/emails/{email_id}/done", status_code=204)
def done(email_id: str, request: Request) -> None:
    deps = get_deps(request)
    with deps.sf.begin() as s:
        _email(s, email_id).done_at = deps.clock()


@router.post("/emails/{email_id}/snooze", status_code=204)
def snooze(email_id: str, body: SnoozeIn, request: Request) -> None:
    deps = get_deps(request)
    today = local_day(deps.clock())
    if not today < body.until <= today + SNOOZE_MAX:
        raise HTTPException(422, "escolha uma data entre amanhã e daqui a um ano")
    with deps.sf.begin() as s:
        _email(s, email_id).snoozed_until = body.until
