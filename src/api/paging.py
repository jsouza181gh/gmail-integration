"""Offset pages for the panel lists: a slice of rows plus the total that matches the filters."""
from collections.abc import Sequence
from typing import Generic, TypeVar, TypeVarTuple

from sqlalchemy import Row, Select, func, inspect
from sqlalchemy.orm import Session

from src.llm.types import Schema

PAGE_SIZE = 10
PAGE_MAX = 100

T = TypeVar("T")
Ts = TypeVarTuple("Ts")


class Page(Schema, Generic[T]):
    items: list[T]
    total: int


def count(s: Session, stmt: Select[*Ts]) -> int:
    """Rows `stmt` would return, ignoring order and limit.

    Counted on the statement itself and through an ORM attribute of its first
    entity: a bare `count(*)` (or a subquery) carries no mapper, and the tenant
    scope (`src.db.scope`) only adds its criteria to statements that touch one.
    """
    entity = stmt.column_descriptions[0]["entity"]
    if entity is None:
        raise ValueError("count() needs a statement that selects an ORM entity")
    key = inspect(entity).primary_key[0].key
    counted = stmt.with_only_columns(func.count(getattr(entity, key)), maintain_column_froms=True)
    return s.scalar(counted.order_by(None).limit(None).offset(None)) or 0


def fetch_rows(s: Session, stmt: Select[*Ts], offset: int, limit: int) -> tuple[Sequence[Row[*Ts]], int]:
    return s.execute(stmt.offset(offset).limit(limit)).all(), count(s, stmt)
