"""emails.seen_at / done_at / snoozed_until: what still asks for attention

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-22
"""
from datetime import UTC, datetime, timedelta

import sqlalchemy as sa
from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None

ALREADY_SEEN = timedelta(days=7)  # older mail starts as seen, or the new block would be born full


def upgrade() -> None:
    with op.batch_alter_table("emails") as b:
        b.add_column(sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column("done_at", sa.DateTime(timezone=True), nullable=True))
        b.add_column(sa.Column("snoozed_until", sa.Date(), nullable=True))
    emails = sa.table(
        "emails",
        sa.column("seen_at", sa.DateTime(timezone=True)),
        sa.column("received_at", sa.DateTime(timezone=True)),
    )
    now = datetime.now(UTC)
    op.execute(
        emails.update().where(emails.c.received_at < now - ALREADY_SEEN).values(seen_at=now)
    )


def downgrade() -> None:
    with op.batch_alter_table("emails") as b:
        b.drop_column("snoozed_until")
        b.drop_column("done_at")
        b.drop_column("seen_at")
