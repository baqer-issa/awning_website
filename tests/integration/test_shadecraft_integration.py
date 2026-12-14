"""Independent HTTP integration test suite for ShadeCraft Awnings (E01).

Targets the NGINX gateway (BASE_URL, default http://127.0.0.1:18080) using only
the Python standard library + pytest so it runs cleanly with:
    BASE_URL=http://127.0.0.1:18080 backend/order-service/.venv/bin/pytest -v tests/integration/

Tests are ordered so read-only / validation checks execute before mutating
checkout and final-unit contention tests.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal, ROUND_HALF_UP
import json
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request

import pytest

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:18080").rstrip("/")
CONTENTION_PRODUCT_ID = int(os.environ.get("CONTENTION_PRODUCT_ID", "8"))
HTTP_TIMEOUT = float(os.environ.get("INTEGRATION_HTTP_TIMEOUT", "15"))

MONEY_RE = re.compile(r"^\d+\.\d{2}$")
TAX_RATE = Decimal("0.075")
FREE_SHIPPING_THRESHOLD = Decimal("1000.00")
STANDARD_SHIPPING = Decimal("49.99")
ZERO_SHIPPING = Decimal("0.00")


def _request(
    method: str,
    path: str,
    payload: dict | None = None,
    timeout: float = HTTP_TIMEOUT,
) -> tuple[int, dict[str, str], str]:
    """Perform an HTTP request via urllib.request and return (status, headers, body_text)."""
    url = f"{BASE_URL}{path}"
    data = None
    headers = {"Accept": "application/json, text/html;q=0.9"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            body = resp.read().decode("utf-8")
            return status, resp_headers, body
    except urllib.error.HTTPError as exc:
        status = exc.code
        resp_headers = {k.lower(): v for k, v in exc.headers.items()}
        body = exc.read().decode("utf-8")
        return status, resp_headers, body


def _request_json(
    method: str,
    path: str,
    payload: dict | None = None,
    timeout: float = HTTP_TIMEOUT,
) -> tuple[int, dict[str, str], dict | list]:
    status, headers, body = _request(method, path, payload=payload, timeout=timeout)
    content_type = headers.get("content-type", "")
    assert "application/json" in content_type, (
        f"Expected JSON content-type for {method} {path}, got {content_type!r} (status={status})"
    )
    return status, headers, json.loads(body)


def _is_strict_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _compute_expected_totals(
    lines_spec: list[tuple[int, int, str]],
) -> dict[str, str]:
    """Compute expected subtotal, shipping_cost, tax, total per docs/contracts.md."""
    subtotal = Decimal("0.00")
    for _pid, qty, price_str in lines_spec:
        subtotal += Decimal(price_str) * qty
    subtotal = subtotal.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    shipping = (
        ZERO_SHIPPING if subtotal >= FREE_SHIPPING_THRESHOLD else STANDARD_SHIPPING
    )
    tax = (subtotal * TAX_RATE).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    total = (subtotal + shipping + tax).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "subtotal": f"{subtotal:.2f}",
        "shipping_cost": f"{shipping:.2f}",
        "tax": f"{tax:.2f}",
        "total": f"{total:.2f}",
    }


def _valid_order_payload(
    items: list[dict],
    *,
    first_name: str = "Demo",
    last_name: str = "Customer",
    email: str = "demo@example.test",
    phone: str = "2025550100",
    payment_method: str = "DEMO_VISA",
) -> dict:
    return {
        "customer": {
            "first_name": first_name,
            "last_name": last_name,
            "email": email,
            "phone": phone,
        },
        "shipping": {
            "address": "123 Test Street",
            "apartment": "Suite 4B",
            "city": "Columbus",
            "state": "OH",
            "zip_code": "43210",
            "country": "US",
        },
        "items": items,
        "payment_method": payment_method,
    }


def _snapshot_stock() -> dict[int, int]:
    status, _, products = _request_json("GET", "/api/products")
    assert status == 200
    assert isinstance(products, list)
    return {int(p["id"]): int(p["available_quantity"]) for p in products}


# ---------------------------------------------------------------------------
# 1. Health & gateway routing
# ---------------------------------------------------------------------------


def test_01_gateway_health_returns_200_json():
    status, _, data = _request_json("GET", "/health")
    assert status == 200
    assert data == {"status": "ok"}


@pytest.mark.parametrize("route", ["/", "/shop"])
def test_02_spa_routes_return_200_html(route: str):
    status, headers, body = _request("GET", route)
    assert status == 200
    assert "text/html" in headers.get("content-type", "")
    lowered = body.lower()
    assert "<!doctype html" in lowered or "<html" in lowered


@pytest.mark.parametrize("route", ["/api/unknown", "/api/orders/unknown"])
def test_03_unknown_api_routes_return_404_json_never_html(route: str):
    status, headers, body = _request("GET", route)
    assert status == 404
    assert "application/json" in headers.get("content-type", "")
    assert "<html" not in body.lower()
    data = json.loads(body)
    assert data["code"] == "NOT_FOUND"
    assert isinstance(data["message"], str) and data["message"]


# ---------------------------------------------------------------------------
# 2. Inventory retrieval, lookup, partial ?name= search, 404
# ---------------------------------------------------------------------------


def test_04_list_products_returns_seeded_catalog_with_valid_schema():
    status, _, products = _request_json("GET", "/api/products")
    assert status == 200
    assert isinstance(products, list)
    assert len(products) >= 5
    assert len(products) == 8

    seen_ids = set()
    for product in products:
        assert _is_strict_int(product["id"]) and product["id"] > 0
        seen_ids.add(product["id"])
        assert isinstance(product["name"], str) and product["name"]
        assert isinstance(product["description"], str) and product["description"]
        assert isinstance(product["category"], str) and product["category"]
        assert isinstance(product["price"], str) and MONEY_RE.match(product["price"])
        assert _is_strict_int(product["available_quantity"])
        assert product["available_quantity"] >= 0
        assert isinstance(product["image_url"], str) and product["image_url"].startswith("/assets/")
        assert isinstance(product["specifications"], dict)
        for k, v in product["specifications"].items():
            assert isinstance(k, str) and isinstance(v, str)
    assert len(seen_ids) == len(products)


def test_05_get_product_by_id_and_missing_id_404():
    status, _, product = _request_json("GET", "/api/products/1")
    assert status == 200
    assert product["id"] == 1
    assert isinstance(product["price"], str) and MONEY_RE.match(product["price"])
    assert _is_strict_int(product["available_quantity"])

    status_404, _, err = _request_json("GET", "/api/products/99999")
    assert status_404 == 404
    assert err["code"] == "PRODUCT_NOT_FOUND"
    assert 99999 in err["details"]["product_ids"]


def test_06_search_products_by_partial_name_case_insensitive():
    status_lower, _, results_lower = _request_json(
        "GET", f"/api/products?name={urllib.parse.quote('patio')}"
    )
    assert status_lower == 200
    assert isinstance(results_lower, list)
    assert len(results_lower) >= 1
    for item in results_lower:
        assert "patio" in item["name"].lower()

    status_upper, _, results_upper = _request_json(
        "GET", f"/api/products?name={urllib.parse.quote('PATIO')}"
    )
    assert status_upper == 200
    assert [p["id"] for p in results_upper] == [p["id"] for p in results_lower]

    status_empty, _, results_empty = _request_json(
        "GET", f"/api/products?name={urllib.parse.quote('zzz_nonexistent')}"
    )
    assert status_empty == 200
    assert results_empty == []


# ---------------------------------------------------------------------------
# 3. Batch stock check & duplicate aggregation (POST /api/inventory/check)
# ---------------------------------------------------------------------------


def test_07_inventory_check_available_mixed_duplicate_and_no_writes():
    stock_before = _snapshot_stock()
    assert stock_before[1] >= 1
    assert stock_before[3] >= 2

    # Available cart
    status, _, data = _request_json(
        "POST",
        "/api/inventory/check",
        {"items": [{"product_id": 1, "quantity": 1}, {"product_id": 3, "quantity": 2}]},
    )
    assert status == 200
    assert data == {"available": True, "shortages": []}

    # Mixed cart with duplicate product_id summing above available stock
    avail_1 = stock_before[1]
    status, _, data = _request_json(
        "POST",
        "/api/inventory/check",
        {
            "items": [
                {"product_id": 1, "quantity": avail_1},
                {"product_id": 1, "quantity": 1},
                {"product_id": 3, "quantity": 1},
            ]
        },
    )
    assert status == 200
    assert data["available"] is False
    assert data["shortages"] == [
        {"product_id": 1, "requested": avail_1 + 1, "available": avail_1}
    ]

    # Unknown product -> 404 PRODUCT_NOT_FOUND
    status, _, err = _request_json(
        "POST",
        "/api/inventory/check",
        {"items": [{"product_id": 99999, "quantity": 1}]},
    )
    assert status == 404
    assert err["code"] == "PRODUCT_NOT_FOUND"
    assert 99999 in err["details"]["product_ids"]

    # Stock must be completely unchanged after checks
    assert _snapshot_stock() == stock_before


@pytest.mark.parametrize(
    "bad_payload",
    [
        {"items": [{"product_id": 1, "quantity": 1.5}]},
        {"items": [{"product_id": 1, "quantity": True}]},
        {"items": [{"product_id": 1, "quantity": 0}]},
        {"items": [{"product_id": 1, "quantity": -1}]},
        {"items": [{"product_id": 1, "quantity": 1, "extra": "nope"}]},
        {"items": []},
        {"items": [{"product_id": 1, "quantity": 500}, {"product_id": 1, "quantity": 500}]},
    ],
)
def test_08_inventory_check_rejects_invalid_payloads_with_422(bad_payload: dict):
    status, _, err = _request_json("POST", "/api/inventory/check", bad_payload)
    assert status == 422
    assert err["code"] == "VALIDATION_ERROR"


# ---------------------------------------------------------------------------
# 4. Server-side quoting (POST /api/orders/quote)
# ---------------------------------------------------------------------------


def test_09_quote_below_and_above_shipping_threshold_and_duplicate_aggregation():
    stock_before = _snapshot_stock()

    _, _, p2 = _request_json("GET", "/api/products/2")
    _, _, p3 = _request_json("GET", "/api/products/3")

    # Below $1,000 subtotal (product 3: $249.99) -> shipping 49.99
    assert Decimal(p3["price"]) < FREE_SHIPPING_THRESHOLD
    status, _, quote_low = _request_json(
        "POST", "/api/orders/quote", {"items": [{"product_id": 3, "quantity": 1}]}
    )
    assert status == 200
    expected_low = _compute_expected_totals([(3, 1, p3["price"])])
    assert quote_low["shipping_cost"] == "49.99"
    assert quote_low["subtotal"] == expected_low["subtotal"]
    assert quote_low["tax"] == expected_low["tax"]
    assert quote_low["total"] == expected_low["total"]
    assert quote_low["lines"] == [
        {
            "product_id": 3,
            "name": p3["name"],
            "quantity": 1,
            "unit_price": p3["price"],
            "line_total": p3["price"],
        }
    ]

    # At/above $1,000 subtotal (product 2: $1499.99) -> shipping 0.00
    assert Decimal(p2["price"]) >= FREE_SHIPPING_THRESHOLD
    status, _, quote_high = _request_json(
        "POST", "/api/orders/quote", {"items": [{"product_id": 2, "quantity": 1}]}
    )
    assert status == 200
    expected_high = _compute_expected_totals([(2, 1, p2["price"])])
    assert quote_high["shipping_cost"] == "0.00"
    assert quote_high["subtotal"] == expected_high["subtotal"]
    assert quote_high["tax"] == expected_high["tax"]
    assert quote_high["total"] == expected_high["total"]

    # Duplicate product_id aggregation
    status, _, quote_dup = _request_json(
        "POST",
        "/api/orders/quote",
        {"items": [{"product_id": 3, "quantity": 1}, {"product_id": 3, "quantity": 2}]},
    )
    assert status == 200
    expected_dup = _compute_expected_totals([(3, 3, p3["price"])])
    assert len(quote_dup["lines"]) == 1
    assert quote_dup["lines"][0]["product_id"] == 3
    assert quote_dup["lines"][0]["quantity"] == 3
    assert quote_dup["subtotal"] == expected_dup["subtotal"]
    assert quote_dup["shipping_cost"] == expected_dup["shipping_cost"]
    assert quote_dup["tax"] == expected_dup["tax"]
    assert quote_dup["total"] == expected_dup["total"]

    # Quoting must not modify stock
    assert _snapshot_stock() == stock_before


def test_10_quote_rejects_extra_fields_and_missing_products():
    # Client-supplied unit_price rejected with 422
    status, _, err = _request_json(
        "POST",
        "/api/orders/quote",
        {"items": [{"product_id": 3, "quantity": 1, "unit_price": "0.01"}]},
    )
    assert status == 422
    assert err["code"] == "VALIDATION_ERROR"

    # Client-supplied total rejected with 422
    status, _, err = _request_json(
        "POST",
        "/api/orders/quote",
        {"items": [{"product_id": 3, "quantity": 1}], "total": "0.01"},
    )
    assert status == 422
    assert err["code"] == "VALIDATION_ERROR"

    # Missing product -> 404
    status, _, err = _request_json(
        "POST", "/api/orders/quote", {"items": [{"product_id": 99999, "quantity": 1}]}
    )
    assert status == 404
    assert err["code"] == "PRODUCT_NOT_FOUND"
    assert 99999 in err["details"]["product_ids"]


# ---------------------------------------------------------------------------
# 5. Validation on POST /api/orders
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "mutator",
    [
        lambda p: p.__setitem__("items", []),
        lambda p: p["customer"].__setitem__("email", "not-an-email"),
        lambda p: p["customer"].__setitem__("phone", "12345"),
        lambda p: p["shipping"].__setitem__("country", "USA"),
        lambda p: p["shipping"].__setitem__("country", "us"),
        lambda p: p.__setitem__("payment_method", "REAL_VISA"),
        lambda p: p.__setitem__("total", "1.00"),
        lambda p: p["items"][0].__setitem__("unit_price", "0.01"),
        lambda p: p.__setitem__(
            "items",
            [{"product_id": 3, "quantity": 500}, {"product_id": 3, "quantity": 500}],
        ),
    ],
)
def test_11_orders_validation_rejects_malformed_requests_with_422(mutator):
    payload = _valid_order_payload([{"product_id": 3, "quantity": 1}])
    mutator(payload)
    status, _, err = _request_json("POST", "/api/orders", payload)
    assert status == 422
    assert err["code"] == "VALIDATION_ERROR"
    assert "Traceback" not in json.dumps(err)


# ---------------------------------------------------------------------------
# 6. Successful checkout (POST /api/orders)
# ---------------------------------------------------------------------------


def test_12_successful_checkout_returns_201_and_decrements_stock_once():
    status, _, before = _request_json("GET", "/api/products/3")
    assert status == 200
    before_qty = before["available_quantity"]
    assert before_qty >= 2, f"Expected product 3 stock >= 2, found {before_qty}"

    payload = _valid_order_payload(
        [{"product_id": 3, "quantity": 1}],
        first_name="Alice",
        last_name="Buyer",
        email="alice.buyer@example.test",
        payment_method="DEMO_VISA",
    )
    status, _, order = _request_json("POST", "/api/orders", payload)
    assert status == 201

    assert isinstance(order["confirmation_number"], str)
    assert len(order["confirmation_number"]) >= 8
    assert isinstance(order["payment_reference"], str)
    assert len(order["payment_reference"]) >= 8
    assert order["confirmation_number"] != order["payment_reference"]

    expected = _compute_expected_totals([(3, 1, before["price"])])
    assert order["subtotal"] == expected["subtotal"]
    assert order["shipping_cost"] == expected["shipping_cost"]
    assert order["tax"] == expected["tax"]
    assert order["total"] == expected["total"]
    assert len(order["lines"]) == 1
    assert order["lines"][0]["product_id"] == 3
    assert order["lines"][0]["quantity"] == 1
    assert order["lines"][0]["unit_price"] == before["price"]
    assert order["lines"][0]["line_total"] == before["price"]

    status_after, _, after = _request_json("GET", "/api/products/3")
    assert status_after == 200
    assert after["available_quantity"] == before_qty - 1


# ---------------------------------------------------------------------------
# 7. Insufficient stock rejection (POST /api/orders)
# ---------------------------------------------------------------------------


def test_13_insufficient_stock_returns_409_and_leaves_stock_unchanged():
    status, _, before = _request_json("GET", "/api/products/1")
    assert status == 200
    before_qty = before["available_quantity"]
    excess_qty = before_qty + 5

    payload = _valid_order_payload(
        [{"product_id": 1, "quantity": excess_qty}],
        first_name="Bob",
        last_name="Overorder",
        email="bob.overorder@example.test",
        payment_method="DEMO_MASTERCARD",
    )
    status, _, err = _request_json("POST", "/api/orders", payload)
    assert status == 409
    assert err["code"] == "INSUFFICIENT_STOCK"
    assert err["details"]["shortages"] == [
        {"product_id": 1, "requested": excess_qty, "available": before_qty}
    ]

    # Duplicate lines summing above stock also produce 409
    dup_payload = _valid_order_payload(
        [
            {"product_id": 1, "quantity": before_qty},
            {"product_id": 1, "quantity": 1},
        ],
        first_name="Bob",
        last_name="Duplicate",
        email="bob.dup@example.test",
        payment_method="DEMO_DISCOVER",
    )
    status_dup, _, err_dup = _request_json("POST", "/api/orders", dup_payload)
    assert status_dup == 409
    assert err_dup["code"] == "INSUFFICIENT_STOCK"
    assert err_dup["details"]["shortages"] == [
        {"product_id": 1, "requested": before_qty + 1, "available": before_qty}
    ]

    status_after, _, after = _request_json("GET", "/api/products/1")
    assert status_after == 200
    assert after["available_quantity"] == before_qty


# ---------------------------------------------------------------------------
# 8. Concurrent checkout contention (POST /api/orders through NGINX gateway)
# ---------------------------------------------------------------------------


def test_14_concurrent_final_unit_checkout_produces_exactly_one_sale():
    status, _, product = _request_json("GET", f"/api/products/{CONTENTION_PRODUCT_ID}")
    assert status == 200
    assert product["available_quantity"] == 1, (
        f"Contention test requires product {CONTENTION_PRODUCT_ID} to have available_quantity == 1 "
        f"(found {product['available_quantity']}). Run against a freshly seeded isolated stack."
    )

    barrier = threading.Barrier(2)

    def _fire_order(label: str, method: str) -> tuple[int, dict]:
        payload = _valid_order_payload(
            [{"product_id": CONTENTION_PRODUCT_ID, "quantity": 1}],
            first_name=f"Racer{label}",
            last_name="Contention",
            email=f"racer.{label.lower()}@example.test",
            payment_method=method,
        )
        barrier.wait(timeout=10)
        resp_status, _, resp_body = _request_json("POST", "/api/orders", payload)
        return resp_status, resp_body

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(_fire_order, "A", "DEMO_VISA")
        fut_b = pool.submit(_fire_order, "B", "DEMO_MASTERCARD")
        results = [fut_a.result(), fut_b.result()]

    statuses = sorted(status_code for status_code, _ in results)
    assert statuses == [201, 409], f"Expected [201, 409], got {results}"

    winner_body = next(body for code, body in results if code == 201)
    loser_body = next(body for code, body in results if code == 409)

    assert isinstance(winner_body["confirmation_number"], str)
    assert len(winner_body["confirmation_number"]) >= 8
    assert isinstance(winner_body["payment_reference"], str)
    assert len(winner_body["payment_reference"]) >= 8

    expected = _compute_expected_totals([(CONTENTION_PRODUCT_ID, 1, product["price"])])
    assert winner_body["subtotal"] == expected["subtotal"]
    assert winner_body["shipping_cost"] == expected["shipping_cost"]
    assert winner_body["tax"] == expected["tax"]
    assert winner_body["total"] == expected["total"]

    assert loser_body["code"] == "INSUFFICIENT_STOCK"
    shortages = loser_body["details"]["shortages"]
    assert len(shortages) == 1
    assert shortages[0]["product_id"] == CONTENTION_PRODUCT_ID
    assert shortages[0]["requested"] == 1
    assert shortages[0]["available"] == 0

    status_after, _, after = _request_json("GET", f"/api/products/{CONTENTION_PRODUCT_ID}")
    assert status_after == 200
    assert after["available_quantity"] == 0
