"""/api/emails/relevant: the attention blocks and the marks that move e-mails out of them."""
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy.orm import Session, sessionmaker

from src.classification.seed import V1
from src.db.models import Email
from src.db.scope import email_key
from src.db.store import Store
from tests.api_fakes import Api

T0 = datetime(2026, 11, 19, 12, 0, tzinfo=UTC)  # the Api clock
TODAY = date(2026, 11, 19)


def _email(id: str, *, due: int | None = None, age: int = 1, relevant: bool = True,
           seen: bool = False, source: str = "inbox") -> Email:
    return Email(
        id=id, sender=f"{id} <{id}@example.com>", subject=f"assunto {id}", is_relevant=relevant,
        deadline=None if due is None else TODAY + timedelta(days=due),
        received_at=T0 - timedelta(days=age), attempts=0, source=source,
        seen_at=T0 if seen else None,
    )


@pytest.fixture
def api(session_factory: sessionmaker[Session]) -> Api:
    Store(session_factory).create_category_set(V1)
    with session_factory.begin() as s:
        s.add_all([
            _email("late8", due=-8), _email("late7", due=-7), _email("today", due=0),
            _email("in3", due=3), _email("in4", due=4), _email("far", due=40),
            _email("new"), _email("seen", seen=True), _email("old", age=31),
            _email("promo", due=0, relevant=False), _email("spam", due=0, source="chat"),
        ])
    a = Api(session_factory)
    a.login()
    return a


def ids(api: Api, block: str) -> list[str]:
    return [e["id"] for e in api.client.get("/api/emails/relevant").json()[block]["items"]]


def test_blocks_follow_the_windows(api: Api) -> None:
    assert ids(api, "deadlines") == ["late7", "today", "in3"]
    assert ids(api, "unseen") == ["new"]
    assert ids(api, "later") == ["in4", "far"]
    board = api.client.get("/api/emails/relevant").json()
    assert [board[b]["total"] for b in ("deadlines", "unseen", "later")] == [3, 1, 2]


def test_opening_keeps_deadlines_and_removes_unseen(api: Api) -> None:
    for i in ("today", "new"):
        assert api.client.post(f"/api/emails/{i}/seen").status_code == 204
    assert "today" in ids(api, "deadlines") and ids(api, "unseen") == []


def test_seen_keeps_the_first_time(api: Api, session_factory: sessionmaker[Session]) -> None:
    api.client.post("/api/emails/new/seen")
    api.clock.advance(minutes=5)
    api.client.post("/api/emails/new/seen")
    with session_factory() as s:
        seen = s.get_one(Email, email_key("new")).seen_at
    assert seen is not None and seen.replace(tzinfo=UTC) == T0


def test_done_leaves_every_block(api: Api) -> None:
    for i in ("today", "new", "in4"):
        assert api.client.post(f"/api/emails/{i}/done").status_code == 204
    assert ids(api, "deadlines") == ["late7", "in3"]
    assert ids(api, "unseen") == [] and ids(api, "later") == ["far"]


def test_snoozed_comes_back_on_the_day_even_if_seen(api: Api) -> None:
    for i in ("seen", "in4"):
        r = api.client.post(f"/api/emails/{i}/snooze", json={"until": "2026-11-21"})
        assert r.status_code == 204
    assert ids(api, "later") == ["far"]
    api.clock.advance(days=2)
    api.login()
    assert "seen" in ids(api, "unseen") and "in4" in ids(api, "deadlines")
    api.client.post("/api/emails/seen/seen")
    assert "seen" not in ids(api, "unseen")


def test_snoozed_deadline_hides_until_the_day_and_stays_after_opening(api: Api) -> None:
    api.client.post("/api/emails/late7/snooze", json={"until": "2026-11-20"})
    assert "late7" not in ids(api, "deadlines")
    api.clock.advance(days=1)
    api.login()
    api.client.post("/api/emails/late7/seen")
    assert "late7" in ids(api, "deadlines")


def test_old_reminder_returns_a_far_deadline_to_later(api: Api) -> None:
    api.client.post("/api/emails/far/snooze", json={"until": "2026-11-20"})
    api.clock.advance(days=9)
    api.login()
    assert "far" in ids(api, "later") and "far" not in ids(api, "deadlines")


def test_snooze_date_must_be_ahead(api: Api) -> None:
    for until in ("2026-11-19", "2027-11-21"):  # today; over a year
        r = api.client.post("/api/emails/today/snooze", json={"until": until})
        assert r.status_code == 422


def test_today_is_brasilia_after_21h(api: Api) -> None:
    api.clock.advance(hours=13)  # 01:00 UTC on the 20th is 22:00 on the 19th in Brasília
    api.login()
    assert ids(api, "deadlines") == ["late7", "today", "in3"]


def test_marks_404_for_unknown(api: Api) -> None:
    c = api.client
    assert c.post("/api/emails/nope/done").status_code == 404
    assert c.post("/api/emails/nope/seen").status_code == 404
    assert c.post("/api/emails/nope/snooze", json={"until": "2026-11-21"}).status_code == 404
