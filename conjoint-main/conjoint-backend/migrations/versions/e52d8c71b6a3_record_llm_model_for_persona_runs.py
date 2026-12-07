"""record provider and model for persona runs

Revision ID: e52d8c71b6a3
Revises: c4071a9d62e1
"""
from alembic import op
import sqlalchemy as sa

revision = "e52d8c71b6a3"
down_revision = "c4071a9d62e1"
branch_labels = None
depends_on = None


def upgrade():
    # Historical runs remain NULL: the model used cannot be inferred reliably.
    with op.batch_alter_table("conjoint_respondent") as batch:
        batch.add_column(sa.Column("llm_provider", sa.String(32), nullable=True))
        batch.add_column(sa.Column("llm_model", sa.String(255), nullable=True))


def downgrade():
    with op.batch_alter_table("conjoint_respondent") as batch:
        batch.drop_column("llm_model")
        batch.drop_column("llm_provider")
