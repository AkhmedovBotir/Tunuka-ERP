from datetime import datetime, timezone

UTC = timezone.utc


def generate_receipt_number(seq: int | None = None) -> str:
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    suffix = seq if seq is not None else int(datetime.now(UTC).timestamp()) % 100000
    return f"NKL-{stamp}-{suffix:05d}"


def generate_order_number(seq: int) -> str:
    """Oddiy ketma-ket raqam: 1, 2, 3, ..."""
    return str(max(1, int(seq)))