"""Incremental sync: Gmail history -> emails table -> agent + index jobs per new email."""
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from googleapiclient.discovery import Resource
from googleapiclient.errors import HttpError
from pydantic import BaseModel

from src.db.store import Store
from src.gmail.messages import UNREAD, MessageSummary, message_summary
from src.jobs.store import JobStore
from src.jobs.types import IndexEmailJob, ProcessEmailJob
from src.llm.types import Schema
from src.utils.console import log

USER_ID = "me"
WEBHOOK_QUERY = "webhook:inbox"
FALLBACK_DAYS = 7
UNREAD_DAYS = 30  # how far back Relevantes shows mail not seen yet


class HistoryExpired(Exception):
    """startHistoryId is too old; Gmail no longer has the history."""


class HistoryDelta(Schema):
    added: list[str]
    read: list[str]  # lost the UNREAD label
    latest: str  # newest historyId seen


class SyncResult(Schema):
    ingested: int
    enqueued: int


# --- slices of Gmail API responses we read ---------------------------------

class _MessageRef(BaseModel):
    id: str


class _Added(BaseModel):
    message: _MessageRef


class _LabelsRemoved(BaseModel):
    message: _MessageRef
    labelIds: list[str] = []


class _HistoryRecord(BaseModel):
    messagesAdded: list[_Added] = []
    labelsRemoved: list[_LabelsRemoved] = []


class _HistoryPage(BaseModel):
    history: list[_HistoryRecord] = []
    historyId: str | None = None
    nextPageToken: str | None = None


class _ListPage(BaseModel):
    messages: list[_MessageRef] = []
    nextPageToken: str | None = None


class _Profile(BaseModel):
    historyId: str


def list_history(service: Resource, start_history_id: str) -> HistoryDelta:
    """INBOX messages added and messages read since start_history_id."""
    added: dict[str, None] = {}  # ordered, without repeats
    read: dict[str, None] = {}
    latest, page_token = start_history_id, None
    while True:
        params: dict[str, str | list[str]] = {
            "userId": USER_ID,
            "startHistoryId": start_history_id,
            "historyTypes": ["messageAdded", "labelRemoved"],
            "labelId": "INBOX",
        }
        if page_token:
            params["pageToken"] = page_token
        try:
            raw = service.users().history().list(**params).execute(num_retries=5)
        except HttpError as e:
            if e.resp.status == 404:
                raise HistoryExpired(str(e)) from e
            raise
        page = _HistoryPage.model_validate(raw)
        for record in page.history:
            added.update((a.message.id, None) for a in record.messagesAdded)
            read.update((r.message.id, None) for r in record.labelsRemoved if UNREAD in r.labelIds)
        latest = page.historyId or latest
        page_token = page.nextPageToken
        if not page_token:
            return HistoryDelta(added=list(added), read=list(read), latest=latest)


def _list_ids(service: Resource, q: str) -> list[str]:
    ids: list[str] = []
    page_token: str | None = None
    while True:
        params = {"userId": USER_ID, "q": q}
        if page_token:
            params["pageToken"] = page_token
        page = _ListPage.model_validate(
            service.users().messages().list(**params).execute(num_retries=5)
        )
        ids.extend(m.id for m in page.messages)
        page_token = page.nextPageToken
        if not page_token:
            return ids


def recent_as_delta(store: Store, service: Resource) -> HistoryDelta:
    """Fallback when the history cursor expired: recent INBOX ids, the known
    unseen mail that is no longer unread in Gmail, and the current historyId."""
    added = _list_ids(service, f"in:inbox newer_than:{FALLBACK_DAYS}d")
    unread = set(_list_ids(service, f"in:inbox is:unread newer_than:{UNREAD_DAYS}d"))
    unseen = store.unseen_ids(datetime.now(UTC) - timedelta(days=UNREAD_DAYS - 1))
    profile = _Profile.model_validate(
        service.users().getProfile(userId=USER_ID).execute(num_retries=5)
    )
    read = [i for i in unseen if i not in unread]
    return HistoryDelta(added=added, read=read, latest=profile.historyId)


def _summary_or_none(service: Resource, message_id: str) -> MessageSummary | None:
    try:
        return message_summary(service, message_id)
    except HttpError as e:
        if e.resp.status == 404:  # deleted between history and fetch
            log(f"mensagem {message_id} não existe mais; ignorando")
            return None
        raise


def sync_inbox(store: Store, service: Resource, jobs: JobStore) -> SyncResult:
    """Ingest new INBOX mail, advance the cursor, enqueue `process_email` jobs.

    The cursor moves right after ingest: from then on the emails are durable.
    Enqueueing is idempotent per email, so a repeated push never duplicates work.
    """
    state = store.get_watch_state()
    if state is None:
        raise RuntimeError("estado do watch ausente; ensure_watch ainda não rodou")

    try:
        delta = list_history(service, state.history_id)
    except HistoryExpired:
        log("historyId expirado; fallback para os últimos dias da INBOX")
        delta = recent_as_delta(store, service)

    run_id = store.get_or_create_run(WEBHOOK_QUERY).id
    known = store.known_ids(delta.added)
    summaries = [_summary_or_none(service, i) for i in delta.added if i not in known]
    # Alerts this system mails to itself must never feed the agent (no loops).
    new_emails = [s for s in summaries if s and not s.system]
    store.ingest(run_id, [e.id for e in new_emails] + list(known), new_emails)
    store.mark_seen(delta.read)
    store.set_history_id(delta.latest)

    enqueued = sum(jobs.enqueue(ProcessEmailJob(email_id=e.id)) for e in new_emails)
    for e in new_emails:  # body, attachments and vector for search/RAG
        jobs.enqueue(IndexEmailJob(email_id=e.id))
    return SyncResult(ingested=len(new_emails), enqueued=enqueued)


class SyncCoordinator:
    """Runs run_fn one at a time; triggers that arrive meanwhile coalesce
    into a single extra run."""

    def __init__(self, run_fn: Callable[[], None]) -> None:
        self.run_fn = run_fn
        self._guard = threading.Lock()
        self._running = False
        self._dirty = False

    def trigger(self) -> None:
        with self._guard:
            self._dirty = True
            if self._running:
                return
            self._running = True
        while True:
            with self._guard:
                if not self._dirty:
                    self._running = False
                    return
                self._dirty = False
            try:
                self.run_fn()
            except Exception as exc:  # noqa: BLE001
                log(f"sync falhou: {type(exc).__name__}: {exc}")


class SyncCoordinators:
    """One `SyncCoordinator` per account: pushes for the same account coalesce,
    different accounts sync independently."""

    def __init__(self, run_for: Callable[[int], None]) -> None:
        self._run_for = run_for
        self._guard = threading.Lock()
        self._by_account: dict[int, SyncCoordinator] = {}

    def _coordinator(self, account_id: int) -> SyncCoordinator:
        with self._guard:
            found = self._by_account.get(account_id)
            if found is None:
                found = SyncCoordinator(lambda: self._run_for(account_id))
                self._by_account[account_id] = found
            return found

    def trigger(self, account_id: int) -> None:
        self._coordinator(account_id).trigger()
