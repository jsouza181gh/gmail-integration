"""The greeting atop Relevantes: one or two short sentences by the LLM,
streamed, from facts the code counts (the user's name, how many relevant
e-mails, how many due soon, how many suggestions wait for approval).

The numbers are the code's: an answer that drops or changes one is replaced
by the plain sentence built here, as is any failure. A greeting is kept per
(account, facts) for the day, so reloading the page asks the model nothing.
"""
import threading
from collections.abc import Callable
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel

from src.llm.types import ChatMessage, OnText, Prompt, Schema, TextGenerator
from src.utils.console import log

LOCAL_TZ = ZoneInfo("America/Sao_Paulo")
GREETING_MAX = 280
CACHE_MAX = 512

Period = Literal["Bom dia", "Boa tarde", "Boa noite"]


class GreetingFacts(Schema):
    name: str | None
    relevant: int
    due_soon: int
    pending: int
    period: Period
    day: date


def period_of(now: datetime) -> Period:
    hour = now.astimezone(LOCAL_TZ).hour
    if 5 <= hour < 12:
        return "Bom dia"
    return "Boa tarde" if 12 <= hour < 18 else "Boa noite"


def first_name(display: str | None, username: str) -> str | None:
    """The Gmail display name's first word, else the login name when it reads
    like a name (not an e-mail address)."""
    for raw in (display, username):
        word = (raw or "").strip().split(" ")[0]
        if word and "@" not in word:
            return word[:1].upper() + word[1:]
    return None


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def plain_greeting(f: GreetingFacts) -> str:
    """The same facts without the model (fallback)."""
    head = f"{f.period}, {f.name}." if f.name else f"{f.period}."
    items: list[str] = []
    if f.relevant:
        verb = "pede" if f.relevant == 1 else "pedem"
        items.append(f"{_plural(f.relevant, 'coisa', 'coisas')} {verb} atenção")
    if f.due_soon:
        items.append(f"{f.due_soon} com prazo próximo")
    if f.pending:
        items.append(f"{_plural(f.pending, 'sugestão', 'sugestões')} do agente esperando você")
    if not items:
        return f"{head} Nada pede atenção agora."
    body = items[0] if len(items) == 1 else f"{', '.join(items[:-1])} e {items[-1]}"
    return f"{head} {body}."


SYSTEM = (
    "Você é o Crivo, assistente de e-mail. Escreva a saudação do topo da tela inicial do"
    " painel, em português do Brasil: no máximo 2 frases curtas e 25 palavras no total,"
    " tom caloroso e direto, sem emoji, sem markdown, sem aspas.\n"
    "Comece com a saudação do período e o nome (quando houver). Em seguida diga o que"
    " pede atenção usando EXATAMENTE os números dados, escritos em algarismos, sem"
    " inventar nada além deles. Números zero: não mencione, ou diga que está tudo em dia"
    " se tudo for zero. Não dê ordens nem conselhos longos."
)


def greeting_prompt(f: GreetingFacts) -> Prompt:
    facts = (
        f"Período: {f.period}\n"
        f"Nome: {f.name or '(sem nome)'}\n"
        f"E-mails relevantes pedindo atenção: {f.relevant}\n"
        f"Desses, com prazo próximo: {f.due_soon}\n"
        f"Sugestões do agente esperando aprovação: {f.pending}"
    )
    return Prompt(
        purpose="greeting",
        messages=(
            ChatMessage(role="system", content=SYSTEM),
            ChatMessage(role="human", content=facts),
        ),
        attempts=3,
    )


def faithful(text: str, f: GreetingFacts) -> bool:
    """Short, and every nonzero number the user should see is in it."""
    if not text or len(text) > GREETING_MAX:
        return False
    return all(str(n) in text for n in (f.relevant, f.due_soon, f.pending) if n)


class _SendAs(BaseModel):
    displayName: str | None = None
    isPrimary: bool | None = None


class _SendAsList(BaseModel):
    sendAs: list[_SendAs] = []


def primary_display_name(listing: object) -> str | None:
    """`users.settings.sendAs.list` -> the primary address's display name."""
    for entry in _SendAsList.model_validate(listing).sendAs:
        if entry.isPrimary and entry.displayName:
            return entry.displayName.strip() or None
    return None


class Greeter:
    def __init__(self, llm: TextGenerator) -> None:
        self._llm = llm
        self._lock = threading.Lock()
        self._texts: dict[tuple[int, GreetingFacts], str] = {}
        self._names: dict[int, str | None] = {}

    def name(self, account_id: int, fetch: Callable[[], str | None]) -> str | None:
        """The account's display name, asked once per process (None stays None)."""
        with self._lock:
            if account_id in self._names:
                return self._names[account_id]
        try:
            found = fetch()
        except Exception as exc:  # noqa: BLE001 - no name is fine; the greeting goes on
            log(f"saudação: sem nome de exibição ({type(exc).__name__}: {exc})"[:200])
            found = None
        with self._lock:
            self._names[account_id] = found
        return found

    def known(self, account_id: int, facts: GreetingFacts) -> str | None:
        with self._lock:
            return self._texts.get((account_id, facts))

    def write(self, account_id: int, facts: GreetingFacts, on_text: OnText) -> str:
        """Stream a new greeting into `on_text`; the return is the one to keep
        (the plain sentence when the model failed or bent the numbers)."""
        try:
            text = " ".join(self._llm.generate_text(greeting_prompt(facts), on_text).text.split())
        except Exception as exc:  # noqa: BLE001 - the plain greeting stands in
            log(f"saudação: modelo falhou ({type(exc).__name__}: {exc})"[:200])
            return plain_greeting(facts)  # not kept: the next visit asks again
        if not faithful(text, facts):
            log(f"saudação descartada (números/tamanho): {text[:120]!r}")
            text = plain_greeting(facts)
        with self._lock:
            if len(self._texts) >= CACHE_MAX:
                self._texts.clear()
            self._texts[(account_id, facts)] = text
        return text
