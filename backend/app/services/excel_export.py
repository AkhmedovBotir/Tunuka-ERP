"""Build .xlsx workbooks for table exports."""

from __future__ import annotations

from io import BytesIO
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter


def build_xlsx(
    headers: list[str],
    rows: list[list[Any]],
    *,
    sheet_name: str = "Ma'lumot",
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = (sheet_name or "Data")[:31]

    bold = Font(bold=True)
    ws.append(headers)
    for cell in ws[1]:
        cell.font = bold

    for row in rows:
        ws.append([_cell(v) for v in row])

    for idx in range(1, len(headers) + 1):
        letter = get_column_letter(idx)
        max_len = len(str(headers[idx - 1] or ""))
        for r in rows[:200]:
            if idx - 1 < len(r) and r[idx - 1] is not None:
                max_len = max(max_len, len(str(r[idx - 1])))
        ws.column_dimensions[letter].width = min(max(max_len + 2, 10), 40)

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _cell(value: Any) -> Any:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Ha" if value else "Yo'q"
    return value
