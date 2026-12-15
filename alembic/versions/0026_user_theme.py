"""users.theme_mode / theme_accent: per-account panel look

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-15
"""
import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("theme_mode", sa.String(8), nullable=False, server_default="dark"))
        batch.add_column(sa.Column("theme_accent", sa.String(7), nullable=False,
                                   server_default="#ff6b35"))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("theme_accent")
        batch.drop_column("theme_mode")
