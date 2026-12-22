import pytest

from src.gmail.full import fetch_attachment, fetch_full, fetch_view, parse_full
from tests.fakes import FakeService, http_error
from tests.gmail_samples import attachment_part, b64, full_message


def test_parse_full_body_and_attachments() -> None:
    raw = full_message("m1", body="Olá, segue o boleto", attachments=[
        attachment_part("1", "boleto.pdf", "application/pdf", 50_000),
        attachment_part("2", "logo.png", "image/png", 4_000, inline_cid=True),
    ])
    full = parse_full(raw)
    assert full.summary.id == "m1" and full.summary.subject == "assunto m1"
    assert full.summary.received_at is not None and not full.summary.system
    assert full.body == "Olá, segue o boleto"
    assert [(a.part_id, a.filename, a.mime_type, a.size, a.inline) for a in full.attachments] == [
        ("1", "boleto.pdf", "application/pdf", 50_000, False),
        ("2", "logo.png", "image/png", 4_000, True),
    ]


def test_parse_full_flags_system_mail() -> None:
    assert parse_full(full_message("m1", system=True)).summary.system


def test_fetch_full_gone_is_none() -> None:
    def get(**kw: object) -> object:
        raise http_error(404)

    assert fetch_full(FakeService(messages__get=get), "m1") is None


def test_fetch_attachment_resolves_part_id() -> None:
    gets = iter(range(100))

    def get(**kw: object) -> object:
        # Gmail hands out a different attachmentId on every read
        return full_message("m1", attachments=[
            attachment_part("1", "a.pdf", "application/pdf", 10, att_id=f"v{next(gets)}"),
        ])

    def att(**kw: object) -> object:
        assert kw["id"] == "v0-1" and kw["messageId"] == "m1"
        return {"data": b64(b"%PDF-1.4 bytes"), "size": 14}

    svc = FakeService(messages__get=get, messages__attachments__get=att)
    assert fetch_attachment(svc, "m1", "1") == b"%PDF-1.4 bytes"


def test_fetch_attachment_missing_part_raises() -> None:
    svc = FakeService(messages__get=lambda **kw: full_message("m1"))
    with pytest.raises(LookupError):
        fetch_attachment(svc, "m1", "9")


def _html_message(mid: str, html: str, parts: list[dict[str, object]]) -> dict[str, object]:
    raw = full_message(mid)
    payload = raw["payload"]
    assert isinstance(payload, dict)
    payload["parts"] = [
        {"partId": "0", "mimeType": "text/html", "filename": "", "headers": [],
         "body": {"data": b64(html), "size": len(html)}},
        *parts,
    ]
    return raw


def test_fetch_view_embeds_cid_images() -> None:
    raw = _html_message("m1", '<p>Oi</p><img src="cid:img1">', [
        attachment_part("1", "logo.png", "image/png", 3, inline_cid=True),
    ])
    svc = FakeService(messages__get=lambda **kw: raw,
                      messages__attachments__get=lambda **kw: {"data": b64(b"PNG")})
    view = fetch_view(svc, "m1")
    assert view.html == '<p>Oi</p><img src="data:image/png;base64,UE5H">' and view.text is None


def test_fetch_view_plain_only_gives_text() -> None:
    svc = FakeService(messages__get=lambda **kw: full_message("m1", body="só texto"))
    view = fetch_view(svc, "m1")
    assert view.html is None and view.text == "só texto"


def test_fetch_view_gone_raises() -> None:
    def get(**kw: object) -> object:
        raise http_error(404)

    with pytest.raises(LookupError):
        fetch_view(FakeService(messages__get=get), "m1")


def test_parse_full_reads_the_unread_label() -> None:
    assert parse_full({**full_message("m1"), "labelIds": ["UNREAD"]}).summary.unread
    assert not parse_full({**full_message("m1"), "labelIds": ["INBOX"]}).summary.unread
