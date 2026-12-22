"""The marks that say an e-mail no longer asks for attention, and which day
"today" is for them (Brasília's)."""
from collections.abc import Sequence
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import update
from sqlalchemy.orm import Session

from src.db.models import Email

LOCAL_TZ = ZoneInfo("America/Sao_Paulo")


def local_day(now: datetime) -> date:
    return now.astimezone(LOCAL_TZ).date()


def mark_seen(s: Session, ids: Sequence[str], now: datetime) -> None:
    """Keep the first time each e-mail was seen. Seeing an e-mail without a
    deadline also answers a reminder that already came back."""
    if not ids:
        return
    s.execute(update(Email).where(Email.id.in_(ids), Email.seen_at.is_(None)).values(seen_at=now))
    s.execute(
        update(Email)
        .where(Email.id.in_(ids), Email.deadline.is_(None), Email.snoozed_until <= local_day(now))
        .values(snoozed_until=None)
    )
