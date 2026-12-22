"""Gmail message helpers shared by the sync and the CLI."""
import re
from collections.abc import Sequence
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

from googleapiclient.discovery import Resource
from pydantic import BaseModel

from src.llm.types import Schema

USER_ID = "me"
UNREAD = "UNREAD"
SYSTEM_HEADER = "X-Gmail-Integration"  # set on alerts this system sends itself
SUMMARY_HEADERS = ["From", "Subject", "Date", SYSTEM_HEADER]
SNIPPET_MAX_CHARS = 200
_INVISIBLE_RE = re.compile(r"[​-‏⁠﻿⠀\xa0]")


class _Header(BaseModel):
    name: str
    value: str


class _Payload(BaseModel):
    headers: list[_Header] = []


class _GmailMessage(BaseModel):
    """The slice of a `messages.get(format=metadata)` response we read."""

    id: str
    snippet: str | None = None
    labelIds: list[str] = []  # left out by Gmail when the message has none
    payload: _Payload = _Payload()


class MessageSummary(Schema):
    id: str
    sender: str
    subject: str
    date: str
    snippet: str
    received_at: datetime | None = None
    unread: bool = True
    system: bool = False  # an alert sent by this system: never ingested


def parse_date(value: str | None) -> datetime | None:
    """RFC 2822 Date header -> aware UTC datetime; None when unparseable."""
    if not value:
        return None
    try:
        parsed = parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def summary_from(
    message_id: str, snippet: str | None, headers: dict[str, str], labels: Sequence[str]
) -> MessageSummary:
    """Summary of a message from its headers and labels (any `messages.get` format)."""
    clean = _INVISIBLE_RE.sub("", snippet or "")
    return MessageSummary(
        id=message_id,
        sender=(headers.get("From") or "")[:60],
        subject=(headers.get("Subject") or "")[:100],
        date=(headers.get("Date") or "")[:25],
        snippet=" ".join(clean.split())[:SNIPPET_MAX_CHARS],
        received_at=parse_date(headers.get("Date")),
        unread=UNREAD in labels,
        system=SYSTEM_HEADER in headers,
    )


def message_summary(service: Resource, message_id: str) -> MessageSummary:
    raw = service.users().messages().get(
        userId=USER_ID,
        id=message_id,
        format="metadata",
        metadataHeaders=SUMMARY_HEADERS,
    ).execute(num_retries=5)
    message = _GmailMessage.model_validate(raw)
    headers = {h.name: h.value for h in message.payload.headers}
    return summary_from(message.id, message.snippet, headers, message.labelIds)
