"""Sends a new e-mail from the connected Gmail account.

Only ever called when the user confirms a chat `send` card: the model
proposes, the click sends. `gmail.modify` already covers `messages.send`.
"""
import base64
from collections.abc import Callable
from email.message import EmailMessage
from email.utils import parseaddr

from googleapiclient.discovery import Resource

USER_ID = "me"
SUBJECT_MAX = 255
BODY_MAX = 20_000


def clean_address(raw: str) -> str:
    """The one plain address in `raw`, lower-cased; ValueError if there is not exactly one."""
    text = raw.strip()
    if not text or "," in text or ";" in text:
        raise ValueError("informe um único destinatário")
    address = parseaddr(text)[1].strip().lower()
    local, _, domain = address.partition("@")
    if not local or "." not in domain or any(c.isspace() for c in address):
        raise ValueError(f"endereço inválido: {raw!r}")
    return address


class GmailSender:
    def __init__(self, service_factory: Callable[[], Resource]) -> None:
        self._service = service_factory

    def send(self, to: str, subject: str, body: str) -> str:
        """Sends the e-mail; the Gmail id of the sent message."""
        msg = EmailMessage()
        msg["To"] = clean_address(to)
        msg["Subject"] = subject.strip()[:SUBJECT_MAX]
        msg.set_content(body[:BODY_MAX])
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
        # no retries: a retried send can go out twice
        sent = self._service().users().messages().send(
            userId=USER_ID, body={"raw": raw}
        ).execute()
        sent_id = sent.get("id") if isinstance(sent, dict) else None
        if not isinstance(sent_id, str):
            raise RuntimeError("o Gmail não devolveu o id do e-mail enviado")
        return sent_id
