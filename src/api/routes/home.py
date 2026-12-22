"""/api/home/greeting: the greeting atop Relevantes, streamed (SSE).

Events: `text` (the greeting written so far, while the model writes it) and
one final `done` with the greeting to keep (it may differ from the last
`text` when the model's answer was replaced by the plain one).
"""
import asyncio
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from src.api.deps import ApiDeps, get_deps, require_user
from src.api.display_name import gmail_name
from src.api.greeting import (
    GreetingFacts,
    period_of,
)
from src.api.relevant import board
from src.db.attention import local_day
from src.db.models import User
from src.db.scope import current_account
from src.llm.types import Schema

router = APIRouter(prefix="/api/home", dependencies=[Depends(require_user)], tags=["home"])


class GreetingOut(Schema):
    text: str


def _frame(event: str, text: str) -> str:
    return f"event: {event}\ndata: {GreetingOut(text=text).model_dump_json()}\n\n"


def _facts(deps: ApiDeps, user_id: int) -> GreetingFacts:
    now = deps.clock()
    with deps.sf() as s:
        name = s.get_one(User, user_id).display_name
        blocks = board(s, local_day(now), limit=1)
    return GreetingFacts(
        name=name or gmail_name(deps, user_id),
        relevant=blocks.deadlines.total + blocks.unseen.total,
        due_soon=blocks.deadlines.total,
        pending=len(deps.approvals.pending()),
        period=period_of(now),
        day=local_day(now),
    )


@router.get("/greeting")
async def greeting(request: Request, user_id: int = Depends(require_user)) -> StreamingResponse:
    deps = get_deps(request)
    account = current_account()
    facts = await asyncio.to_thread(_facts, deps, user_id)

    async def frames() -> AsyncIterator[str]:
        kept = deps.greeter.known(account, facts)
        if kept is not None:
            yield _frame("done", kept)
            return
        loop = asyncio.get_running_loop()
        pieces: asyncio.Queue[str | None] = asyncio.Queue()

        def on_text(text: str) -> None:
            loop.call_soon_threadsafe(pieces.put_nowait, text)

        def write() -> str:
            try:
                return deps.greeter.write(account, facts, on_text)
            finally:
                loop.call_soon_threadsafe(pieces.put_nowait, None)

        task = asyncio.ensure_future(asyncio.to_thread(write))
        while (text := await pieces.get()) is not None:
            yield _frame("text", text)
        yield _frame("done", await task)

    return StreamingResponse(
        frames(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
