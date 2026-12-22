"""users.display_name: how the user wants to be called

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-22
"""
import sqlalchemy as sa
from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as b:
        b.add_column(sa.Column("display_name", sa.String(40), nullable=True))
    # who is mid-onboarding stays on the current step; only new signups see `name`


def downgrade() -> None:
    op.execute("UPDATE users SET onboarding_step = 'totp' WHERE onboarding_step = 'name'")
    with op.batch_alter_table("users") as b:
        b.drop_column("display_name")
