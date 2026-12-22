"""How the user wants to be called: cleaned, kept, suggested from Gmail."""
from collections.abc import Mapping

import pytest
from googleapiclient.discovery import Resource
from sqlalchemy.orm import Session, sessionmaker

from src.accounts.name import clean_name
from src.api.deps import ONB_COOKIE
from src.auth.crypto import issue_onboarding
from src.db.models import User
from src.gmail.clients import GmailClients
from tests.api_fakes import SETTINGS, Api
from tests.fakes import FakeService, http_error


class Clients(GmailClients):
    """Every account gets the same fake service."""

    def __init__(self, sf: sessionmaker[Session], service: FakeService) -> None:
        super().__init__(sf)
        self._service = service

    def service_for(self, account_id: int) -> Resource:
        return self._service


def send_as(name: str) -> Mapping[str, object]:
    return {"sendAs": [{"sendAsEmail": "a@example.com", "displayName": name, "isPrimary": True}]}


def test_clean_name() -> None:
    assert clean_name("  João   Souza ") == "João Souza"
    assert clean_name("Jo\x00ão\u202e") == "João"
    assert clean_name(" \n\t ") is None
    assert clean_name("a" * 40) == "a" * 40
    with pytest.raises(ValueError, match="até 40"):
        clean_name("a" * 41)


def test_account_name_shows_in_me(session_factory: sessionmaker[Session]) -> None:
    api = Api(session_factory)
    api.login()
    assert api.client.put("/api/account/name", json={"name": " João "}).status_code == 204
    assert api.client.get("/api/auth/me").json()["display_name"] == "João"
    assert api.client.get("/api/account").json()["name"] == "João"
    r = api.client.put("/api/account/name", json={"name": "a" * 41})
    assert r.status_code == 422 and r.json()["detail"] == "Use até 40 letras."
    assert api.client.put("/api/account/name", json={"name": " "}).status_code == 204
    assert api.client.get("/api/auth/me").json()["display_name"] is None


def test_account_shows_the_gmail_name_until_changed(session_factory: sessionmaker[Session]) -> None:
    service = FakeService(settings__sendAs__list=lambda **kw: send_as("Ana Lima"))
    api = Api(session_factory, clients=Clients(session_factory, service))
    api.login()
    assert api.client.get("/api/account").json()["name"] == "Ana"


def _at_name_step(sf: sessionmaker[Session], service: FakeService) -> Api:
    """A user holding only the onboarding cookie: no session before the second factor."""
    api = Api(sf, clients=Clients(sf, service))
    with sf.begin() as s:
        user = s.get_one(User, 1)
        user.username, user.onboarding_step = "ana@example.com", "name"
    api.client.cookies.set(ONB_COOKIE, issue_onboarding(1, SETTINGS, api.clock()))
    api.client.cookies.set("csrf", "x")
    api.client.headers["X-CSRF-Token"] = "x"
    return api


def test_name_step_suggests_the_gmail_name_and_saves(session_factory: sessionmaker[Session]) -> None:
    service = FakeService(settings__sendAs__list=lambda **kw: send_as("Ana Lima"))
    api = _at_name_step(session_factory, service)
    state = api.client.get("/api/onboarding/state").json()
    assert (state["step"], state["suggested_name"]) == ("name", "Ana")
    r = api.client.post("/api/onboarding/name", json={"name": "a" * 41})
    assert r.status_code == 422 and r.json()["detail"] == "Use até 40 letras."
    assert api.client.post("/api/onboarding/name", json={"name": "Aninha"}).status_code == 204
    state = api.client.get("/api/onboarding/state").json()
    assert (state["step"], state["suggested_name"]) == ("totp", None)
    with session_factory() as s:
        assert s.get_one(User, 1).display_name == "Aninha"
    assert api.client.post("/api/onboarding/name", json={"name": "x"}).status_code == 409


def test_name_step_works_without_gmail(session_factory: sessionmaker[Session]) -> None:
    def broken(**kw: object) -> object:
        raise http_error(500)

    api = _at_name_step(session_factory, FakeService(settings__sendAs__list=broken))
    assert api.client.get("/api/onboarding/state").json()["suggested_name"] is None
    assert api.client.post("/api/onboarding/name", json={"name": ""}).status_code == 204
