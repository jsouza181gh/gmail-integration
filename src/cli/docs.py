"""CLI: documentos indexados — busca semântica, lista e download sob demanda.

Uso:
  python -m src.cli.docs search "boleto de energia" [--k 10]
  python -m src.cli.docs list [--class fiscal|pessoal|trabalho] [--type boleto] [--limit 50]
  python -m src.cli.docs get <attachment_id> --out <arquivo>
  python -m src.cli.docs retry   (reabre anexos que as regras atuais leem e os que falharam)

O anexo nunca é guardado no servidor: `get` baixa do Gmail na hora.
"""
import argparse
import sys
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING

from dotenv import load_dotenv
from googleapiclient.discovery import Resource

if TYPE_CHECKING:
    from sqlalchemy.orm import Session, sessionmaker

    from src.jobs.store import JobStore

load_dotenv()

from src.cli.account import add_account_arg, cli_account  # noqa: E402
from src.gmail.full import fetch_attachment  # noqa: E402
from src.indexing.store import IndexStore  # noqa: E402
from src.utils.console import log  # noqa: E402


def _money(cents: int | None) -> str:
    if cents is None:
        return ""
    reais = f"{cents // 100:,}".replace(",", ".")
    return f" R$ {reais},{cents % 100:02d}"


def list_documents(store: IndexStore, doc_class: str | None, doc_type: str | None, limit: int) -> str:
    rows = store.documents(doc_class, doc_type, limit)
    if not rows:
        return "nenhum documento"
    return "\n".join(
        f"#{r.id} [{r.doc_class}/{r.doc_type}] {r.title or r.filename}"
        f"{_money(r.amount_cents)}{f' vence {r.due_on}' if r.due_on else ''}"
        for r in rows
    )


def download(
    store: IndexStore, service_factory: Callable[[], Resource], attachment_id: int, out: Path
) -> str:
    row = store.attachment(attachment_id)
    if row is None:
        raise LookupError(f"anexo {attachment_id} não existe")
    data = fetch_attachment(service_factory(), row.email_id, row.part_id)
    out.write_bytes(data)
    log(f"download do anexo #{attachment_id} ({len(data)} bytes)")
    return f"salvo em {out} ({len(data)} bytes)"


def retry(sf: "sessionmaker[Session]", jobs: "JobStore", now: datetime) -> str:
    """Reopens what the current rules read but an older run did not: attachments
    skipped as `unsupported_type` that are now candidates (senders' mime typos)
    and failed ones. They go to the backfill lane (background, backfill key)."""
    from sqlalchemy import or_, select, update

    from src.db.models import Attachment, Job
    from src.gmail.full import AttachmentRef
    from src.indexing.indexer import candidate
    from src.jobs.types import BackfillAttachmentJob, idempotency_key

    with sf.begin() as s:
        rows = s.scalars(select(Attachment).where(or_(
            Attachment.status == "failed",
            (Attachment.status == "skipped") & (Attachment.skip_reason == "unsupported_type"),
        ))).all()
        reopened: list[int] = []
        for a in rows:
            ref = AttachmentRef(part_id=a.part_id, filename=a.filename, mime_type=a.mime_type,
                                size=a.size, inline=False)
            if a.status == "skipped" and candidate(ref) is not None:
                continue
            a.status, a.skip_reason, a.error, a.analyzed_at = "pending", None, None, None
            reopened.append(a.id)
    queued = 0
    for att_id in reopened:
        payload = BackfillAttachmentJob(attachment_id=att_id)
        if jobs.enqueue(payload):
            queued += 1
            continue
        with sf.begin() as s:  # an old job of this attachment: run it again
            s.execute(update(Job).where(Job.idempotency_key == idempotency_key(payload)).values(
                status="queued", attempts=0, run_after=now, finished_at=None, last_error=None,
                locked_at=None, locked_by=None))
        queued += 1
    log(f"docs retry: {len(reopened)} anexos reabertos")
    return f"{len(reopened)} anexos reabertos, {queued} na fila do backfill"


def search(store: IndexStore, query: str, k: int) -> str:
    from src.llm.accounts import AccountLLMs
    from src.llm.config import env_account_keys
    from src.llm.types import EmbedInput

    llms = AccountLLMs(store.sf, inline_wait_s=None, env_keys=env_account_keys)
    vec = llms.app.embed([EmbedInput(text=query)], purpose="search", task="RETRIEVAL_QUERY")
    hits = store.search(vec.vectors[0], k)
    return "\n".join(f"{h.score:.3f} {h.kind:<10} {h.id:<20} {h.title[:100]}" for h in hits) or "nada"


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_search = sub.add_parser("search")
    p_search.add_argument("query")
    p_search.add_argument("--k", type=int, default=10)
    p_list = sub.add_parser("list")
    p_list.add_argument("--class", dest="doc_class")
    p_list.add_argument("--type", dest="doc_type")
    p_list.add_argument("--limit", type=int, default=50)
    p_get = sub.add_parser("get")
    p_get.add_argument("attachment_id", type=int)
    p_get.add_argument("--out", type=Path, required=True)
    p_retry = sub.add_parser("retry")
    for sp in (p_search, p_list, p_get, p_retry):
        add_account_arg(sp)
    args = parser.parse_args(argv)

    from src.db.store import Store

    db = Store()
    try:
        with cli_account(db.sf, args.account):
            store = IndexStore(db.sf)
            if args.cmd == "search":
                print(search(store, args.query, args.k))
            elif args.cmd == "list":
                print(list_documents(store, args.doc_class, args.doc_type, args.limit))
            elif args.cmd == "retry":
                from datetime import UTC

                from src.jobs.store import JobStore

                print(retry(db.sf, JobStore(db.sf), datetime.now(UTC)))
            else:
                from src.gmail.clients import GmailClients

                print(download(store, GmailClients(db.sf).getter(), args.attachment_id, args.out))
    finally:
        db.close()
    sys.exit(0)


if __name__ == "__main__":
    main()
