"""What still asks for the user's attention, in three blocks, and the marks
(seen, done, snoozed) that move an e-mail out of them.

- deadlines: due within DUE_SOON or overdue for up to OVERDUE_KEPT; opening
  the e-mail does not take it out, only "done" (or time) does;
- unseen: important, without a deadline, not opened yet;
- later: due after DUE_SOON.

A snoozed e-mail leaves every block and comes back on the chosen day, even if
it was already seen: the explicit request wins. "Today" is Brasília's.
"""
from datetime import date, datetime, time, timedelta

from sqlalchemy import Select, and_, or_, select
from sqlalchemy.orm import Session

from src.api.paging import count
from src.api.queries import DUE_SOON, EmailListItem, email_items
from src.db.attention import LOCAL_TZ
from src.db.models import Email
from src.llm.types import Schema

OVERDUE_KEPT = timedelta(days=7)
UNSEEN_KEPT = timedelta(days=30)


class Section(Schema):
    items: list[EmailListItem]
    total: int


class RelevantBoard(Schema):
    deadlines: Section
    unseen: Section
    later: Section


def _section(s: Session, stmt: Select[Email], today: date, limit: int) -> Section:
    rows = list(s.scalars(stmt.order_by(Email.id).limit(limit)))
    return Section(items=email_items(s, rows, today), total=count(s, stmt))


def board(s: Session, today: date, limit: int = 100) -> RelevantBoard:
    oldest = today - OVERDUE_KEPT
    soon = today + DUE_SOON
    reminded = Email.snoozed_until.between(oldest, today)
    unseen_since = datetime.combine(today, time(), LOCAL_TZ) - UNSEEN_KEPT
    base: Select[Email] = select(Email).where(
        Email.is_relevant.is_(True),
        Email.source == "inbox",
        Email.done_at.is_(None),
        or_(Email.snoozed_until.is_(None), Email.snoozed_until <= today),
    )
    newest = Email.received_at.desc().nulls_last()
    deadlines = base.where(
        Email.deadline.is_not(None), or_(Email.deadline.between(oldest, soon), reminded)
    ).order_by(Email.deadline, newest)
    unseen = base.where(
        Email.deadline.is_(None),
        or_(and_(Email.seen_at.is_(None), Email.received_at >= unseen_since), reminded),
    ).order_by(newest)
    later = base.where(
        Email.deadline > soon,
        or_(Email.snoozed_until.is_(None), Email.snoozed_until < oldest),
    ).order_by(Email.deadline, newest)
    return RelevantBoard(
        deadlines=_section(s, deadlines, today, limit),
        unseen=_section(s, unseen, today, limit),
        later=_section(s, later, today, limit),
    )
