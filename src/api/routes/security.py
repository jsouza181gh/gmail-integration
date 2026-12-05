"""/api/security and /api/notifications: read-only views (unlocks are CLI-only).

Events are the logged-in user's own, admin included. IP blocks are platform-wide,
so only the admin sees them (members get an empty answer); the admin's extra
operational view of platform events lives in /api/admin/security/events.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from src.api import paging
from src.api.deps import get_deps, require_user
from src.db.models import Notification, SecurityEvent, User
from src.llm.types import Schema

router = APIRouter(prefix="/api", dependencies=[Depends(require_user)], tags=["security"])


class EventOut(Schema):
    id: int
    kind: str
    ip: str | None
    detail: str
    created_at: datetime


class BlockOut(Schema):
    ip: str
    reason: str
    since: datetime


class BlocksOut(Schema):
    global_lock: bool
    ips: list[BlockOut]


class NotificationOut(Schema):
    id: int
    kind: str
    subject: str
    status: str
    error: str | None
    created_at: datetime
    sent_at: datetime | None


@router.get("/security/events")
def events(
    request: Request,
    kind: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(paging.PAGE_SIZE, ge=1, le=paging.PAGE_MAX),
    user_id: int = Depends(require_user),
) -> paging.Page[EventOut]:
    stmt = select(SecurityEvent).where(SecurityEvent.user_id == user_id)
    if kind:
        stmt = stmt.where(SecurityEvent.kind == kind)
    with get_deps(request).sf() as s:
        return event_page(s, stmt, offset, limit)


def event_page(s: Session, stmt: Select[SecurityEvent], offset: int, limit: int) -> paging.Page[EventOut]:
    rows, total = paging.fetch_rows(s, stmt.order_by(SecurityEvent.id.desc()), offset, limit)
    return paging.Page[EventOut](
        items=[EventOut(id=e.id, kind=e.kind, ip=e.ip, detail=e.detail, created_at=e.created_at)
               for (e,) in rows],
        total=total,
    )


@router.get("/security/blocks")
def blocks(request: Request, user_id: int = Depends(require_user)) -> BlocksOut:
    deps = get_deps(request)
    with deps.sf() as s:
        user = s.get(User, user_id)
        if user is None or user.role != "admin":
            return BlocksOut(global_lock=False, ips=[])
    auth = deps.auth
    return BlocksOut(
        global_lock=bool(auth.locked_users()),  # "some user is locked out"
        ips=[BlockOut(ip=ip, reason=reason, since=since) for ip, reason, since in auth.blocks()],
    )


@router.get("/notifications")
def notifications(request: Request, limit: int = Query(100, ge=1, le=500)) -> list[NotificationOut]:
    with get_deps(request).sf() as s:
        return [
            NotificationOut(id=n.id, kind=n.kind, subject=n.subject, status=n.status,
                            error=n.error, created_at=n.created_at, sent_at=n.sent_at)
            for n in s.scalars(select(Notification).order_by(Notification.id.desc()).limit(limit))
        ]
