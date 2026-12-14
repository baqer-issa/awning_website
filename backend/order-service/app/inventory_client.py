import http.client
import json
import os
import socket
from typing import Iterable, Any
import urllib.error
import urllib.request

DEFAULT_INVENTORY_BASE_URL = "http://inventory:8000"
DEFAULT_INVENTORY_TIMEOUT_SECONDS = 3.0


class InventoryClientError(Exception):
    """Base error raised by the inventory HTTP precheck client."""


class InsufficientStockError(InventoryClientError):
    def __init__(self, shortages: list[dict[str, int]]):
        super().__init__("Insufficient stock")
        self.shortages = shortages


class ProductNotFoundError(InventoryClientError):
    def __init__(self, product_ids: list[int]):
        super().__init__("Product not found")
        self.product_ids = sorted(product_ids)


class InventoryUnavailableError(InventoryClientError):
    """Raised when the inventory service cannot be reached or returns an invalid response."""


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _get_base_url() -> str:
    raw = os.getenv("INVENTORY_BASE_URL", DEFAULT_INVENTORY_BASE_URL).strip()
    return (raw or DEFAULT_INVENTORY_BASE_URL).rstrip("/")


def _get_timeout_seconds() -> float:
    raw = os.getenv("INVENTORY_TIMEOUT_SECONDS", "").strip()
    if not raw:
        return DEFAULT_INVENTORY_TIMEOUT_SECONDS
    try:
        value = float(raw)
    except ValueError:
        return DEFAULT_INVENTORY_TIMEOUT_SECONDS
    return value if value > 0 else DEFAULT_INVENTORY_TIMEOUT_SECONDS


def _parse_shortages(raw_shortages: Any) -> list[dict[str, int]]:
    if not isinstance(raw_shortages, list) or not raw_shortages:
        raise InventoryUnavailableError()
    sanitized: list[dict[str, int]] = []
    for entry in raw_shortages:
        if not isinstance(entry, dict):
            raise InventoryUnavailableError()
        product_id = entry.get("product_id")
        requested = entry.get("requested")
        available = entry.get("available")
        if not (
            _is_strict_int(product_id)
            and _is_strict_int(requested)
            and _is_strict_int(available)
        ):
            raise InventoryUnavailableError()
        sanitized.append(
            {
                "product_id": product_id,
                "requested": requested,
                "available": available,
            }
        )
    return sanitized


def _parse_missing_product_ids(data: Any) -> list[int]:
    if not isinstance(data, dict) or data.get("code") != "PRODUCT_NOT_FOUND":
        raise InventoryUnavailableError()
    details = data.get("details")
    if not isinstance(details, dict):
        raise InventoryUnavailableError()
    raw_ids = details.get("product_ids")
    if not isinstance(raw_ids, list) or not raw_ids or not all(_is_strict_int(pid) for pid in raw_ids):
        raise InventoryUnavailableError()
    return sorted(set(raw_ids))


def check_availability(items: Iterable[Any]) -> None:
    """Run an advisory HTTP inventory precheck with a bounded timeout."""
    url = f"{_get_base_url()}/api/inventory/check"
    timeout = _get_timeout_seconds()
    body = json.dumps(
        {
            "items": [
                {"product_id": item.product_id, "quantity": item.quantity}
                for item in items
            ]
        }
    ).encode("utf-8")

    request = urllib.request.Request(
        url=url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status_code = getattr(response, "status", response.getcode())
            raw_body = response.read()
    except urllib.error.HTTPError as exc:
        try:
            error_body = exc.read()
        except Exception as read_exc:
            raise InventoryUnavailableError() from read_exc
        finally:
            try:
                exc.close()
            except Exception:
                pass

        if exc.code == 404:
            try:
                error_data = json.loads(error_body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as parse_exc:
                raise InventoryUnavailableError() from parse_exc
            missing_ids = _parse_missing_product_ids(error_data)
            raise ProductNotFoundError(missing_ids) from exc

        raise InventoryUnavailableError() from exc
    except (
        urllib.error.URLError,
        TimeoutError,
        socket.timeout,
        http.client.HTTPException,
        OSError,
    ) as exc:
        raise InventoryUnavailableError() from exc

    if status_code != 200:
        raise InventoryUnavailableError()

    try:
        data = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise InventoryUnavailableError() from exc

    if not isinstance(data, dict) or not isinstance(data.get("available"), bool):
        raise InventoryUnavailableError()

    if data["available"]:
        return

    shortages = _parse_shortages(data.get("shortages"))
    raise InsufficientStockError(shortages)
