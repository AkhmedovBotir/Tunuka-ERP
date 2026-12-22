"""Windows / Linux — termal chek RAW (ESC/POS yoki Xprinter TSPL)."""

from __future__ import annotations

import ctypes
import json
import math
import platform
import re
import subprocess
import tempfile
from ctypes import wintypes
from pathlib import Path
from typing import Any


def list_printers() -> list[dict[str, str]]:
    system = platform.system()
    if system == "Windows":
        return _list_windows()
    if system == "Linux":
        return _list_linux()
    return []


def is_tspl_printer(printer_name: str) -> bool:
    """Faqat etiket (TSPL) printerlar; XP-80 / XP-58 kabi chek printerlar ESC/POS."""
    n = (printer_name or "").lower()
    # Chek (ESC/POS) modellari hech qachon TSPL emas
    escpos_keys = (
        "xp-80",
        "xp-58",
        "xp-76",
        "xp-q80",
        "xp-n160",
        "xp-k200",
        "xp-v320",
        "xp-c260",
        "xp-a160",
        "xp-s200",
        "xp-t80",
        "pos-80",
        "pos-58",
    )
    if any(k in n for k in escpos_keys):
        return False
    tspl_keys = (
        "xp-365",
        "xp-420",
        "xp-235",
        "xp-350",
        "xp-370",
        "xp-460",
        "xp-470",
        "xp-490",
        "xp-dt",
        "xp-h500",
        "xp-tt",
        "tsc ",
        "tsc-",
        "godex",
        "argox",
        "zebra",
    )
    return any(k in n for k in tspl_keys)


def _effective_width_mm(printer_name: str, width_mm: int | None) -> int | None:
    if width_mm is not None:
        return width_mm
    n = (printer_name or "").lower()
    if "xp-80" in n or "pos-80" in n or "80mm" in n:
        return 80
    return None


def print_text(printer_name: str, text: str, *, width_mm: int | None = None) -> None:
    """Eski matn API — printer tipiga qarab ESC/POS yoki TSPL."""
    name = (printer_name or "").strip()
    if not name:
        raise ValueError("Printer tanlanmagan")
    eff_w = _effective_width_mm(name, width_mm)
    if is_tspl_printer(name):
        payload = build_tspl_from_text(text, width_mm=eff_w)
    else:
        payload = build_escpos_from_text(text, width_mm=eff_w)
    _send_raw(name, payload)


def print_receipt(
    printer_name: str,
    receipt: dict[str, Any],
    *,
    width_mm: int | None = None,
) -> None:
    """Strukturali chek — ESC/POS (chek) yoki TSPL (Xprinter etiket)."""
    name = (printer_name or "").strip()
    if not name:
        raise ValueError("Printer tanlanmagan")
    eff_w = _effective_width_mm(name, width_mm)
    if is_tspl_printer(name):
        payload = build_tspl_receipt(receipt, width_mm=eff_w)
    else:
        payload = build_escpos_receipt(receipt, width_mm=eff_w)
    _send_raw(name, payload)

def _send_raw(printer_name: str, payload: bytes) -> None:
    system = platform.system()
    if system == "Windows":
        _print_windows_raw(printer_name, payload)
        return
    if system == "Linux":
        _print_linux_raw(printer_name, payload)
        return
    raise RuntimeError("Bu OS da printer chop etish qo'llab-quvvatlanmaydi")


def _cols(width_mm: int | None) -> int:
    if width_mm is None or width_mm <= 58:
        return 32
    if width_mm <= 78:
        return 42
    return 48


def _money(n: Any) -> str:
    try:
        v = int(round(float(n or 0)))
    except (TypeError, ValueError):
        v = 0
    s = f"{v:,}".replace(",", " ")
    return f"{s} som"


def _qty(n: Any, unit: str | None = None) -> str:
    try:
        v = float(n or 0)
    except (TypeError, ValueError):
        v = 0.0
    if abs(v - round(v)) < 1e-9:
        text = f"{int(round(v))}"
    else:
        text = f"{v:.2f}".rstrip("0").rstrip(".")
    return f"{text} {unit}".strip() if unit else text


def _lr(left: str, right: str, cols: int) -> str:
    """Chap va o'ng matnni bitta qatorga tekislash."""
    l = left.rstrip()
    r = right.strip()
    gap = cols - len(l) - len(r)
    if gap >= 1:
        return f"{l}{' ' * gap}{r}"
    max_l = max(1, cols - len(r) - 1)
    return f"{l[:max_l]} {r}" if len(r) < cols else _fit(f"{l} {r}", cols)


def build_escpos_receipt(receipt: dict[str, Any], *, width_mm: int | None = None) -> bytes:
    """Markaziy sarlavha + chiziqlar + jami + avtocut — XP-80 / ESC/POS chek."""
    cols = _cols(width_mm)
    sep = "-" * cols

    company = _sanitize(str(receipt.get("company") or "TUNIKA GROUP"))
    address = _sanitize(str(receipt.get("address") or "").strip())
    phone = _sanitize(str(receipt.get("phone") or "").strip())
    number = _sanitize(str(receipt.get("receipt_number") or ""))
    date = _sanitize(str(receipt.get("date") or ""))
    client = _sanitize(str(receipt.get("client_name") or ""))
    client_phone = _sanitize(str(receipt.get("client_phone") or "").strip())
    brigade = _sanitize(str(receipt.get("brigade_name") or "").strip())
    footer = _sanitize(str(receipt.get("footer") or "Xaridingiz uchun rahmat!").strip())
    items = receipt.get("items") or []
    total = receipt.get("total_amount") or 0
    advance = receipt.get("advance_amount") or 0
    paid = receipt.get("paid_amount") or 0
    debt = receipt.get("debt_amount") or 0
    other_debts_total = receipt.get("other_debts_total") or 0
    total_client_debt = receipt.get("total_client_debt") or 0
    debts = receipt.get("debts") or []
    status_label = _sanitize(str(receipt.get("status_label") or "").strip())

    out = bytearray()
    out.extend(b"\x1b\x40")  # ESC @ — init
    out.extend(b"\x1b\x32")  # ESC 2 — default line spacing
    # Sarlavha — markaz + qalin + kattaroq (2-rasmdagidek)
    out.extend(b"\x1b\x61\x01")  # center
    out.extend(b"\x1b\x45\x01")  # bold on
    out.extend(b"\x1d\x21\x11")  # double width+height
    out.extend(_enc(company.upper()[: max(16, cols // 2)]) + b"\n")
    out.extend(b"\x1d\x21\x00")  # normal size
    out.extend(b"\x1b\x45\x00")  # bold off
    if address:
        out.extend(_enc(_fit(address, cols)) + b"\n")
    if phone:
        out.extend(_enc(_fit(f"Tel: {phone}", cols)) + b"\n")
    out.extend(b"\n")
    out.extend(b"\x1b\x45\x01")
    out.extend(_enc("*** CHEK ***") + b"\n")
    out.extend(b"\x1b\x45\x00")
    out.extend(_enc(sep) + b"\n")

    # Meta — chap-o'ng tekislangan
    out.extend(b"\x1b\x61\x00")
    out.extend(_enc(_lr("Raqam:", number, cols)) + b"\n")
    if date:
        out.extend(_enc(_lr("Sana:", date, cols)) + b"\n")
    if client:
        out.extend(_enc(_lr("Mijoz:", client, cols)) + b"\n")
    if client_phone:
        out.extend(_enc(_lr("Tel:", client_phone, cols)) + b"\n")
    if brigade:
        out.extend(_enc(_lr("Brigada:", brigade, cols)) + b"\n")
    if status_label:
        out.extend(_enc(_lr("Holat:", status_label, cols)) + b"\n")
    out.extend(_enc(sep) + b"\n")

    for idx, it in enumerate(items):
        if idx > 0:
            out.extend(b"\n")
        name = _sanitize(str(it.get("name") or "Mahsulot"))
        qty = it.get("qty")
        unit = str(it.get("unit") or "")
        unit_price = it.get("unit_price")
        line_total = it.get("total")
        out.extend(b"\x1b\x45\x01")  # bold item name
        out.extend(_enc(_fit(name, cols)) + b"\n")
        out.extend(b"\x1b\x45\x00")
        detail = f"{_qty(qty, unit)} x {_money(unit_price)}"
        amount = _money(line_total)
        if len(detail) + 1 + len(amount) <= cols:
            out.extend(_enc(_lr(detail, amount, cols)) + b"\n")
        else:
            out.extend(_enc(_fit(detail, cols)) + b"\n")
            out.extend(_enc(_lr("", amount, cols)) + b"\n")

    out.extend(_enc(sep) + b"\n")
    out.extend(b"\x1b\x45\x01")
    out.extend(b"\x1d\x21\x01")  # double height for JAMI
    out.extend(_enc(_lr("JAMI:", _money(total), cols)) + b"\n")
    out.extend(b"\x1d\x21\x00")
    out.extend(b"\x1b\x45\x00")
    if advance and float(advance) > 0:
        out.extend(_enc(_lr("AVANS:", _money(advance), cols)) + b"\n")
    out.extend(_enc(_lr("TO'LANDI:", _money(paid), cols)) + b"\n")
    out.extend(_enc(_lr("QOLDIQ QARZ:", _money(debt), cols)) + b"\n")
    if debts:
        out.extend(_enc(sep) + b"\n")
        out.extend(b"\x1b\x45\x01")
        out.extend(_enc(_fit("QARZ / NASIYALAR:", cols)) + b"\n")
        out.extend(b"\x1b\x45\x00")
        for d in debts[:6]:
            d_label = _sanitize(str(d.get("label") or "Qarz"))
            d_amt = d.get("amount") or 0
            out.extend(_enc(_lr(d_label, _money(d_amt), cols)) + b"\n")
    if other_debts_total and float(other_debts_total) > 0:
        out.extend(_enc(_lr("BOSHQA NASIYA:", _money(other_debts_total), cols)) + b"\n")
    if total_client_debt and float(total_client_debt) > float(debt):
        out.extend(b"\x1b\x45\x01")
        out.extend(_enc(_lr("JAMI QARZ:", _money(total_client_debt), cols)) + b"\n")
        out.extend(b"\x1b\x45\x00")
    out.extend(_enc(sep) + b"\n")

    out.extend(b"\x1b\x61\x01")
    out.extend(b"\x1b\x45\x01")
    out.extend(_enc("[ TASDIQLANGAN CHEK ]") + b"\n")
    out.extend(b"\x1b\x45\x00")
    if footer:
        out.extend(_enc(_fit(footer, cols)) + b"\n")
    # Pichoq chizig'idan o'tkazib kesish (ESC d 4 + GS V 66 0 — XP-80 auto-cut)
    out.extend(b"\x1b\x64\x04")
    out.extend(b"\x1d\x56\x42\x00")
    return bytes(out)


def build_escpos_from_text(text: str, *, width_mm: int | None = None) -> bytes:
    cols = _cols(width_mm)
    cleaned = _sanitize(text)
    lines = [_fit(ln, cols) for ln in cleaned.splitlines()]
    compact: list[str] = []
    blank = False
    for ln in lines:
        if not ln.strip():
            if blank:
                continue
            blank = True
            compact.append("")
        else:
            blank = False
            compact.append(ln.rstrip())
    while compact and not compact[-1].strip():
        compact.pop()

    out = bytearray()
    out.extend(b"\x1b\x40")
    out.extend(b"\x1b\x32")
    out.extend(b"\x1b\x61\x00")
    for ln in compact:
        out.extend(_enc(ln) + b"\n")
    out.extend(b"\x1b\x64\x04")
    out.extend(b"\x1d\x56\x42\x00")
    return bytes(out)


# --- TSPL (Xprinter / TSC etiket) ---

_TSPL_DPI = 8  # 203 dpi ≈ 8 dots/mm
_TSPL_FONT = "2"  # built-in; ~12x20
_TSPL_FONT_W = 12
_TSPL_LINE_H = 28


def _tspl_label_width_mm(width_mm: int | None) -> int:
    if width_mm is None:
        return 72
    if width_mm <= 58:
        return 56
    if width_mm <= 78:
        return 72
    return 76


def _tspl_cols(width_mm: int | None) -> int:
    dots = _tspl_label_width_mm(width_mm) * _TSPL_DPI
    return max(16, dots // _TSPL_FONT_W)


def _tspl_quote(s: str) -> str:
    return _sanitize(s).replace('"', "'")


def _tspl_text_cmd(x: int, y: int, text: str, *, font: str = _TSPL_FONT, scale: int = 1) -> str:
    return f'TEXT {x},{y},"{font}",0,{scale},{scale},"{_tspl_quote(text)}"\r\n'


def _tspl_center_x(text: str, width_dots: int, *, font_w: int = _TSPL_FONT_W, scale: int = 1) -> int:
    w = len(text) * font_w * scale
    return max(8, (width_dots - w) // 2)


def build_tspl_receipt(receipt: dict[str, Any], *, width_mm: int | None = None) -> bytes:
    """Xprinter TSPL — bitta etiket/chek."""
    label_w = _tspl_label_width_mm(width_mm)
    width_dots = label_w * _TSPL_DPI
    cols = _tspl_cols(width_mm)
    sep = "-" * min(cols, 32)

    company = _sanitize(str(receipt.get("company") or "TUNIKA GROUP"))[:24]
    address = _sanitize(str(receipt.get("address") or "").strip())
    phone = _sanitize(str(receipt.get("phone") or "").strip())
    number = _sanitize(str(receipt.get("receipt_number") or ""))
    date = _sanitize(str(receipt.get("date") or ""))
    client = _sanitize(str(receipt.get("client_name") or ""))
    client_phone = _sanitize(str(receipt.get("client_phone") or "").strip())
    brigade = _sanitize(str(receipt.get("brigade_name") or "").strip())
    footer = _sanitize(str(receipt.get("footer") or "Xaridingiz uchun rahmat!").strip())
    items = receipt.get("items") or []
    total = receipt.get("total_amount") or 0
    advance = receipt.get("advance_amount") or 0
    paid = receipt.get("paid_amount") or 0
    debt = receipt.get("debt_amount") or 0
    other_debts_total = receipt.get("other_debts_total") or 0
    total_client_debt = receipt.get("total_client_debt") or 0
    debts = receipt.get("debts") or []
    status_label = _sanitize(str(receipt.get("status_label") or "").strip())

    lines: list[tuple[str, str, int, bool]] = []  # text, font, scale, center

    def add(text: str, *, font: str = _TSPL_FONT, scale: int = 1, center: bool = False) -> None:
        t = _fit(text, cols if scale == 1 else max(10, cols // scale))
        lines.append((t, font, scale, center))

    # Sarlavha
    add(company, font="3", center=True)
    if address:
        add(address)
    if phone:
        add(f"Tel: {phone}")
    add("*** CHEK ***", center=True)
    add(sep)
    add(f"Raqam: {number}")
    if date:
        add(f"Sana: {date}")
    if client:
        add(f"Mijoz: {client}")
    if client_phone:
        add(f"Tel: {client_phone}")
    if brigade:
        add(f"Brigada: {brigade}")
    add(sep)

    for it in items:
        name = _sanitize(str(it.get("name") or "Mahsulot"))
        add(name)
        add(f"{_qty(it.get('qty'), str(it.get('unit') or ''))} x {_money(it.get('unit_price'))}")
        add(f"= {_money(it.get('total'))}")

    add(sep)
    add(f"JAMI: {_money(total)}")
    add(f"TOLANDI: {_money(paid)}")
    add(f"QOLDIQ: {_money(debt)}")
    add(sep)
    if footer:
        add(footer, center=True)

    y = 16
    body: list[str] = []
    for text, font, scale, center in lines:
        fw = 16 if font == "3" else _TSPL_FONT_W
        x = _tspl_center_x(text, width_dots, font_w=fw, scale=scale) if center else 16
        body.append(_tspl_text_cmd(x, y, text, font=font, scale=scale))
        y += (_TSPL_LINE_H + 8) if font == "3" else _TSPL_LINE_H
    height_mm = max(40, int(math.ceil((y + 24) / _TSPL_DPI)))
    # Etiket printerlar uchun gap; continuous bo'lsa ham ishlaydi
    header = (
        f"SIZE {label_w} mm, {height_mm} mm\r\n"
        "GAP 2 mm, 0 mm\r\n"
        "DIRECTION 1\r\n"
        "REFERENCE 0,0\r\n"
        "CLS\r\n"
    )
    return (header + "".join(body) + "PRINT 1,1\r\n").encode("ascii", errors="replace")


def build_tspl_from_text(text: str, *, width_mm: int | None = None) -> bytes:
    label_w = _tspl_label_width_mm(width_mm)
    cols = _tspl_cols(width_mm)
    cleaned = _sanitize(text)
    raw_lines = [_fit(ln, cols) for ln in cleaned.splitlines()]
    compact: list[str] = []
    blank = False
    for ln in raw_lines:
        if not ln.strip():
            if blank:
                continue
            blank = True
            compact.append("")
        else:
            blank = False
            compact.append(ln.rstrip())
    while compact and not compact[-1].strip():
        compact.pop()
    if not compact:
        compact = ["(bosh)"]

    y = 16
    body: list[str] = []
    for ln in compact:
        body.append(_tspl_text_cmd(16, y, ln or " "))
        y += _TSPL_LINE_H
    height_mm = max(40, int(math.ceil((y + 24) / _TSPL_DPI)))
    header = (
        f"SIZE {label_w} mm, {height_mm} mm\r\n"
        "GAP 2 mm, 0 mm\r\n"
        "DIRECTION 1\r\n"
        "REFERENCE 0,0\r\n"
        "CLS\r\n"
    )
    return (header + "".join(body) + "PRINT 1,1\r\n").encode("ascii", errors="replace")


def _enc(s: str) -> bytes:
    return s.encode("cp437", errors="replace")


def _fit(line: str, cols: int) -> str:
    s = line.rstrip()
    if len(s) <= cols:
        return s
    return s[: cols - 1] + ">"


def _sanitize(text: str) -> str:
    t = text.replace("\u00a0", " ").replace("\u202f", " ")
    t = re.sub(r"so['\u2019\u02bb\u02bc]m", "som", t, flags=re.IGNORECASE)
    for a, b in {
        "ʻ": "'",
        "ʼ": "'",
        "'": "'",
        "‘": "'",
        "’": "'",
        "–": "-",
        "—": "-",
        "…": "...",
        "O‘": "O'",
        "o‘": "o'",
        "G‘": "G'",
        "g‘": "g'",
    }.items():
        t = t.replace(a, b)
    t = "".join(ch if ord(ch) < 128 or ch in "\n\t" else "?" for ch in t)
    # Form feed / sahifa uzish belgilari bo'lmasin
    t = t.replace("\f", "").replace("\r", "")
    return t


def _list_windows() -> list[dict[str, str]]:
    ps = (
        "Get-Printer | Select-Object Name, PortName, "
        "@{N='Status';E={$_.PrinterStatus.ToString()}} | ConvertTo-Json -Compress"
    )
    try:
        raw = subprocess.check_output(
            ["powershell", "-NoProfile", "-Command", ps],
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        ).strip()
    except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
        return []
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return []
    rows = data if isinstance(data, list) else [data]
    out: list[dict[str, str]] = []
    for row in rows:
        name = str(row.get("Name") or "").strip()
        if not name:
            continue
        out.append(
            {
                "name": name,
                "port": str(row.get("PortName") or ""),
                "status": str(row.get("Status") or ""),
            }
        )

    def sort_key(p: dict[str, str]) -> tuple[int, str]:
        port = (p.get("port") or "").upper()
        name = p["name"].lower()
        virtual = (
            "PORTPROMPT" in port
            or "SHRFAX" in port
            or "xps" in name
            or "print to pdf" in name
            or name == "fax"
        )
        return (1 if virtual else 0, p["name"].lower())

    out.sort(key=sort_key)
    return out


def _list_linux() -> list[dict[str, str]]:
    try:
        raw = subprocess.check_output(
            ["lpstat", "-a"],
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=10,
        )
    except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
        return []
    out: list[dict[str, str]] = []
    for line in raw.splitlines():
        parts = line.split()
        if not parts:
            continue
        out.append({"name": parts[0], "port": "", "status": "Normal"})
    return out


class _DOC_INFO_1(ctypes.Structure):
    _fields_ = [
        ("pDocName", wintypes.LPWSTR),
        ("pOutputFile", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR),
    ]


def _print_windows_raw(printer_name: str, data: bytes) -> None:
    """
    Bitta RAW job. StartPagePrinter ISHLATILMAYDI —
    aks holda spooler A4/sahifa qilib 2–3 list chiqarishi mumkin.
    """
    winspool = ctypes.WinDLL("winspool.drv", use_last_error=True)

    OpenPrinter = winspool.OpenPrinterW
    OpenPrinter.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.HANDLE), wintypes.LPVOID]
    OpenPrinter.restype = wintypes.BOOL

    ClosePrinter = winspool.ClosePrinter
    ClosePrinter.argtypes = [wintypes.HANDLE]
    ClosePrinter.restype = wintypes.BOOL

    StartDocPrinter = winspool.StartDocPrinterW
    StartDocPrinter.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p]
    StartDocPrinter.restype = wintypes.DWORD

    EndDocPrinter = winspool.EndDocPrinter
    EndDocPrinter.argtypes = [wintypes.HANDLE]
    EndDocPrinter.restype = wintypes.BOOL

    WritePrinter = winspool.WritePrinter
    WritePrinter.argtypes = [
        wintypes.HANDLE,
        wintypes.LPVOID,
        wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
    ]
    WritePrinter.restype = wintypes.BOOL

    handle = wintypes.HANDLE()
    if not OpenPrinter(printer_name, ctypes.byref(handle), None):
        err = ctypes.get_last_error()
        raise RuntimeError(f"Printer ochilmadi ({printer_name}), kod={err}")

    try:
        doc = _DOC_INFO_1()
        doc.pDocName = "Tunika Chek"
        doc.pOutputFile = None
        doc.pDatatype = "RAW"
        job_id = StartDocPrinter(handle, 1, ctypes.byref(doc))
        if not job_id:
            err = ctypes.get_last_error()
            raise RuntimeError(f"StartDocPrinter xato, kod={err}")
        try:
            # Muhim: StartPagePrinter YO'Q — bitta uzluksiz lenta
            buf = (ctypes.c_char * len(data)).from_buffer_copy(data)
            written = wintypes.DWORD(0)
            ok = WritePrinter(handle, buf, len(data), ctypes.byref(written))
            if not ok:
                err = ctypes.get_last_error()
                raise RuntimeError(f"WritePrinter xato, kod={err}")
            if written.value != len(data):
                raise RuntimeError(
                    f"WritePrinter to'liq yozmadi ({written.value}/{len(data)})"
                )
        finally:
            EndDocPrinter(handle)
    finally:
        ClosePrinter(handle)


def _print_linux_raw(printer_name: str, data: bytes) -> None:
    with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as fh:
        fh.write(data)
        path = Path(fh.name)
    try:
        subprocess.check_call(
            ["lp", "-d", printer_name, "-o", "raw", str(path)],
            timeout=60,
        )
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        raise RuntimeError(f"Printerga yuborib bo'lmadi: {printer_name}") from exc
    finally:
        path.unlink(missing_ok=True)
