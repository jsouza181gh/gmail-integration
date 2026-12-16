import base64
from email import message_from_bytes

import pytest

from src.gmail.send import GmailSender, clean_address


class _Call:
    def __init__(self, result: dict[str, str]) -> None:
        self.result = result

    def execute(self) -> dict[str, str]:
        return self.result


class _Messages:
    def __init__(self) -> None:
        self.bodies: list[dict[str, str]] = []

    def send(self, userId: str, body: dict[str, str]) -> _Call:
        assert userId == "me"
        self.bodies.append(body)
        return _Call({"id": "sent-1"})


class _Users:
    def __init__(self, messages: _Messages) -> None:
        self._messages = messages

    def messages(self) -> _Messages:
        return self._messages


class _Service:
    def __init__(self) -> None:
        self.box = _Messages()

    def users(self) -> _Users:
        return _Users(self.box)


def test_send_builds_a_plain_message() -> None:
    service = _Service()
    sent = GmailSender(lambda: service).send(" Ana <ANA@Exemplo.com> ", "Oi", "oi!")  # type: ignore[arg-type,return-value]
    assert sent == "sent-1"
    raw = base64.urlsafe_b64decode(service.box.bodies[0]["raw"])
    msg = message_from_bytes(raw)
    assert msg["To"] == "ana@exemplo.com" and msg["Subject"] == "Oi"
    assert msg.get_payload(decode=True).decode().strip() == "oi!"  # type: ignore[union-attr]


@pytest.mark.parametrize("raw", ["", "ana", "ana@", "a@b", "a@b.com, c@d.com", "a@b.com; c@d.com"])
def test_clean_address_refuses(raw: str) -> None:
    with pytest.raises(ValueError):
        clean_address(raw)


def test_clean_address_accepts_a_plain_address() -> None:
    assert clean_address("maria@gmail.com") == "maria@gmail.com"
