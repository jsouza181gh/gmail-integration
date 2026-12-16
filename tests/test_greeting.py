import json
from datetime import UTC, date, datetime

from sqlalchemy.orm import Session, sessionmaker

from src.api.greeting import (
    Greeter,
    GreetingFacts,
    faithful,
    first_name,
    period_of,
    plain_greeting,
    primary_display_name,
)
from src.llm.errors import LLMExhaustedError
from src.llm.types import OnText, Prompt, TextResult, TokenUsage
from tests.api_fakes import Api


def facts(**over: object) -> GreetingFacts:
    base = GreetingFacts(name="João", relevant=3, due_soon=1, pending=2, period="Boa tarde",
                         day=date(2026, 12, 15))
    return base.model_copy(update=over)


class FakeText:
    def __init__(self, *answers: str | Exception) -> None:
        self.answers = list(answers)
        self.prompts: list[Prompt] = []

    def generate_text(self, prompt: Prompt, on_text: OnText | None = None) -> TextResult:
        self.prompts.append(prompt)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        if on_text is not None:
            for end in range(4, len(answer), 4):
                on_text(answer[:end])
            on_text(answer)
        return TextResult(text=answer, model="m1", usage=TokenUsage())


def test_plain_greeting_says_the_facts() -> None:
    assert plain_greeting(facts()) == (
        "Boa tarde, João. 3 coisas pedem atenção, 1 com prazo próximo e "
        "2 sugestões do agente esperando você."
    )
    assert plain_greeting(facts(relevant=1, due_soon=0, pending=0, name=None)) == (
        "Boa tarde. 1 coisa pede atenção."
    )
    assert plain_greeting(facts(relevant=0, due_soon=0, pending=0)) == (
        "Boa tarde, João. Nada pede atenção agora."
    )
    assert plain_greeting(facts(relevant=0, due_soon=0, pending=1)) == (
        "Boa tarde, João. 1 sugestão do agente esperando você."
    )


def test_period_follows_brasilia_time() -> None:
    assert period_of(datetime(2026, 12, 15, 11, tzinfo=UTC)) == "Bom dia"  # 08h
    assert period_of(datetime(2026, 12, 15, 18, tzinfo=UTC)) == "Boa tarde"  # 15h
    assert period_of(datetime(2026, 12, 16, 2, tzinfo=UTC)) == "Boa noite"  # 23h


def test_first_name_prefers_gmail_display_name() -> None:
    assert first_name("João Souza", "jsouza") == "João"
    assert first_name(None, "joao") == "Joao"
    assert first_name(None, "joao@example.com") is None
    assert first_name("  ", "maria") == "Maria"


def test_faithful_needs_the_numbers_and_a_short_text() -> None:
    assert faithful("Boa tarde, João! 3 e-mails pedem atenção, 1 vence logo; 2 sugestões.", facts())
    assert not faithful("Boa tarde, João! Três e-mails pedem atenção.", facts())
    assert not faithful("x" * 300 + " 3 1 2", facts())


def test_primary_display_name_from_send_as() -> None:
    listing = {"sendAs": [{"sendAsEmail": "a@x", "displayName": "Outro"},
                          {"sendAsEmail": "b@x", "displayName": "João Souza", "isPrimary": True}]}
    assert primary_display_name(listing) == "João Souza"
    assert primary_display_name({}) is None


def test_greeter_keeps_a_good_answer_and_falls_back_on_bad_ones() -> None:
    good = "Boa tarde, João! 3 coisas pedem atenção: 1 vence logo e 2 sugestões esperam."
    llm = FakeText(good, "Boa tarde! Tudo certo.", LLMExhaustedError("503", kinds=("transient",)))
    g = Greeter(llm)
    heard: list[str] = []
    assert g.write(1, facts(), heard.append) == good
    assert heard[-1] == good and g.known(1, facts()) == good
    assert g.known(2, facts()) is None  # per account
    other = facts(pending=0)
    assert g.write(1, other, heard.append) == plain_greeting(other)  # numbers missing
    failed = facts(relevant=5)
    assert g.write(1, failed, heard.append) == plain_greeting(failed)
    assert g.known(1, failed) is None  # a failure is not kept: next visit asks again
    assert "Nome: João" in llm.prompts[0].messages[-1].content


def test_greeter_asks_the_name_once() -> None:
    g = Greeter(FakeText())
    asked: list[int] = []

    def fetch() -> str | None:
        asked.append(1)
        raise RuntimeError("sem gmail")

    assert g.name(1, fetch) is None and g.name(1, fetch) is None
    assert asked == [1]


def _events(body: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for frame in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in frame.split("\n"))
        out.append((lines["event"], json.loads(lines["data"])["text"]))
    return out


def test_greeting_route_streams_then_replays(session_factory: sessionmaker[Session]) -> None:
    answer = "Bom dia, Joao! Está tudo em dia por aqui."
    llm = FakeText(answer)
    api = Api(session_factory, text_llm=llm)
    api.login()
    r = api.client.get("/api/home/greeting")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    events = _events(r.text)
    assert events[0] == ("text", answer[:4])
    assert events[-1] == ("done", answer)
    prompt = llm.prompts[0].messages[-1].content
    assert "Período: Bom dia" in prompt and "Nome: Joao" in prompt  # 12h UTC = 09h BRT
    again = _events(api.client.get("/api/home/greeting").text)
    assert again == [("done", answer)] and len(llm.prompts) == 1


def test_greeting_route_needs_login(session_factory: sessionmaker[Session]) -> None:
    api = Api(session_factory, text_llm=FakeText())
    assert api.client.get("/api/home/greeting").status_code == 401
