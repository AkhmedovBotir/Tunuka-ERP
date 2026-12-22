"""stock_movements.supplier_id

Revision ID: 004_stock_movement_supplier
Revises: 003_suppliers
Create Date: 2026-12-14
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "004_stock_movement_supplier"
down_revision: Union[str, None] = "003_suppliers"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "stock_movements",
        sa.Column("supplier_id", sa.BigInteger(), nullable=True),
    )
    op.create_foreign_key(
        "fk_stock_movements_supplier_id",
        "stock_movements",
        "suppliers",
        ["supplier_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_stock_movements_supplier_id",
        "stock_movements",
        ["supplier_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_stock_movements_supplier_id", table_name="stock_movements")
    op.drop_constraint(
        "fk_stock_movements_supplier_id",
        "stock_movements",
        type_="foreignkey",
    )
    op.drop_column("stock_movements", "supplier_id")
