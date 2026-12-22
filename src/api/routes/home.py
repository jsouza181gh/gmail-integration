"""/api/home/greeting: the user's name and the line about what is pending.

One piece, no streaming: the panel greets at once on its own and types this
line when it arrives.
"""
from collections.abc import Sequence
from datetime import date

from fastapi import APIRouter, Depends, Request
from sqlalchemy import update

from src.api.deps import ApiDeps, get_deps, require_user
from src.api.display_name import gmail_name, login_name
from src.api.greeting import ITEMS_MAX, GreetingFacts, GreetingItem, due_text, sender_name
from src.api.queries import EmailListItem
from src.api.relevant import board
from src.db.attention import local_day
from src.db.models import User
from src.db.scope import current_account
from src.llm.types import Schema

router = APIRouter(prefix="/api/home", dependencies=[Depends(require_user)], tags=["home"])


class GreetingOut(Schema):
    text: str
    name: str | None


def _name(deps: ApiDeps, user_id: int) -> str | None:
    """The chosen name; else the one on Gmail, kept so the next visit greets at once."""
    with deps.sf() as s:
        user = s.get_one(User, user_id)
        chosen, username = user.display_name, user.username
    if chosen is not None:
        return chosen
    found = gmail_name(deps, user_id)
    if found is None:
        return login_name(username)
    with deps.sf.begin() as s:  # unless the user chose one meanwhile
        s.execute(
            update(User).where(User.id == user_id, User.display_name.is_(None))
            .values(display_name=found)
        )
    return found


def _items(rows: Sequence[EmailListItem], today: date) -> tuple[GreetingItem, ...]:
    return tuple(
        GreetingItem(
            sender=sender_name(e.sender),
            subject=e.subject or "sem assunto",
            due=None if e.deadline is None else due_text(e.deadline, today),
        )
        for e in rows
    )


def _facts(deps: ApiDeps) -> GreetingFacts:
    today = local_day(deps.clock())
    with deps.sf() as s:
        blocks = board(s, today, limit=ITEMS_MAX)
    upcoming = blocks.later.items[0].deadline if blocks.later.items else None
    return GreetingFacts(
        deadlines=_items(blocks.deadlines.items, today),
        unseen=_items(blocks.unseen.items, today),
        deadlines_total=blocks.deadlines.total,
        unseen_total=blocks.unseen.total,
        next_due=None if upcoming is None else f"{upcoming:%d/%m}",
        pending=len(deps.approvals.pending()),
        day=today,
    )


@router.get("/greeting")
def greeting(request: Request, user_id: int = Depends(require_user)) -> GreetingOut:
    deps = get_deps(request)
    return GreetingOut(
        text=deps.greeter.write(current_account(), _facts(deps)), name=_name(deps, user_id)
    )
