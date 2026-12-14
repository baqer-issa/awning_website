from decimal import Decimal

import pymysql
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import Cart
from app.pricing import calculate_pricing, calculate_totals, format_money


class FakeCursor:
    def __init__(self, catalog: dict[int, dict], executed: list[tuple[str, tuple]]):
        self._catalog = catalog
        self._executed = executed
        self._rows: list[dict] = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, query: str, params=None):
        params_tuple = tuple(params) if params is not None else ()
        self._executed.append((query, params_tuple))
        self._rows = [self._catalog[pid] for pid in params_tuple if pid in self._catalog]

    def fetchall(self):
        return list(self._rows)


class FakeConnection:
    def __init__(self, catalog: dict[int, dict], executed: list[tuple[str, tuple]]):
        self._catalog = catalog
        self._executed = executed
        self.commits = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def cursor(self):
        return FakeCursor(self._catalog, self._executed)

    def commit(self):
        self.commits += 1


@pytest.mark.parametrize(
    "subtotal,expected_shipping,expected_tax,expected_total",
    [
        # Required contract examples
        ("100.00", "49.99", "7.50", "157.49"),
        ("1000.00", "0.00", "75.00", "1075.00"),
        ("899.99", "49.99", "67.50", "1017.48"),
        # Shipping threshold boundary (inclusive at $1000.00)
        ("999.99", "49.99", "75.00", "1124.98"),
        # Rounding edge cases on 7.5% tax (ROUND_HALF_UP)
        ("0.06", "49.99", "0.00", "50.05"),   # 0.00450 -> 0.00
        ("0.07", "49.99", "0.01", "50.07"),   # 0.00525 -> 0.01
        ("0.20", "49.99", "0.02", "50.21"),   # 0.01500 -> 0.02
        ("0.60", "49.99", "0.05", "50.64"),   # 0.04500 -> 0.05 (proves ROUND_HALF_UP over ROUND_HALF_EVEN)
        ("1.33", "49.99", "0.10", "51.42"),   # 0.09975 -> 0.10
    ],
)
def test_calculate_totals_contract_and_rounding(
    subtotal, expected_shipping, expected_tax, expected_total
):
    sub, shipping, tax, total = calculate_totals(Decimal(subtotal))
    assert format_money(sub) == subtotal
    assert format_money(shipping) == expected_shipping
    assert format_money(tax) == expected_tax
    assert format_money(total) == expected_total


def test_calculate_pricing_two_products_decimal_strings():
    cart = Cart(items=[{"product_id": 2, "quantity": 1}, {"product_id": 1, "quantity": 2}])
    products = {
        1: {"id": 1, "name": "Retractable Patio Awning", "price": Decimal("400.00")},
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("250.50")},
    }
    summary = calculate_pricing(cart.items, products)
    # 2 * 400.00 + 1 * 250.50 = 1050.50 (>= 1000 -> free shipping)
    # tax = 1050.50 * 0.075 = 78.7875 -> 78.79
    # total = 1050.50 + 0.00 + 78.79 = 1129.29
    assert summary.to_dict() == {
        "lines": [
            {
                "product_id": 1,
                "name": "Retractable Patio Awning",
                "quantity": 2,
                "unit_price": "400.00",
                "line_total": "800.00",
            },
            {
                "product_id": 2,
                "name": "Window Canopy",
                "quantity": 1,
                "unit_price": "250.50",
                "line_total": "250.50",
            },
        ],
        "subtotal": "1050.50",
        "shipping_cost": "0.00",
        "tax": "78.79",
        "total": "1129.29",
    }


def test_quote_endpoint_two_products_with_duplicate_aggregation_and_read_only_sql(monkeypatch):
    catalog = {
        1: {"id": 1, "name": "Retractable Patio Awning", "price": Decimal("450.00")},
        3: {"id": 3, "name": "Compact Entry Canopy", "price": Decimal("99.99")},
    }
    executed: list[tuple[str, tuple]] = []
    connection = FakeConnection(catalog, executed)
    monkeypatch.setattr("app.db.connect", lambda: connection)

    response = TestClient(app).post(
        "/api/orders/quote",
        json={
            "items": [
                {"product_id": 3, "quantity": 1},
                {"product_id": 1, "quantity": 1},
                {"product_id": 1, "quantity": 1},
            ]
        },
    )

    assert response.status_code == 200
    # 2 * 450.00 + 1 * 99.99 = 999.99 (< 1000.00 -> shipping 49.99)
    # tax = 999.99 * 0.075 = 74.99925 -> 75.00
    # total = 999.99 + 49.99 + 75.00 = 1124.98
    assert response.json() == {
        "lines": [
            {
                "product_id": 1,
                "name": "Retractable Patio Awning",
                "quantity": 2,
                "unit_price": "450.00",
                "line_total": "900.00",
            },
            {
                "product_id": 3,
                "name": "Compact Entry Canopy",
                "quantity": 1,
                "unit_price": "99.99",
                "line_total": "99.99",
            },
        ],
        "subtotal": "999.99",
        "shipping_cost": "49.99",
        "tax": "75.00",
        "total": "1124.98",
    }

    # Verify read-only parameterized SELECT and no writes/commits
    assert len(executed) == 1
    sql, params = executed[0]
    normalized_sql = sql.strip().upper()
    assert normalized_sql.startswith("SELECT ")
    assert "FOR UPDATE" not in normalized_sql
    for forbidden in ("INSERT", "UPDATE", "DELETE", "DROP", "ALTER"):
        assert forbidden not in normalized_sql
    assert params == (1, 3)
    assert connection.commits == 0


def test_quote_endpoint_contract_examples(monkeypatch):
    catalog = {
        10: {"id": 10, "name": "Standard Awning", "price": Decimal("100.00")},
        20: {"id": 20, "name": "Deluxe Awning", "price": Decimal("1000.00")},
    }
    executed: list[tuple[str, tuple]] = []
    monkeypatch.setattr("app.db.connect", lambda: FakeConnection(catalog, executed))
    client = TestClient(app)

    r_100 = client.post("/api/orders/quote", json={"items": [{"product_id": 10, "quantity": 1}]})
    assert r_100.status_code == 200
    body_100 = r_100.json()
    assert body_100["subtotal"] == "100.00"
    assert body_100["shipping_cost"] == "49.99"
    assert body_100["tax"] == "7.50"
    assert body_100["total"] == "157.49"

    r_1000 = client.post("/api/orders/quote", json={"items": [{"product_id": 20, "quantity": 1}]})
    assert r_1000.status_code == 200
    body_1000 = r_1000.json()
    assert body_1000["subtotal"] == "1000.00"
    assert body_1000["shipping_cost"] == "0.00"
    assert body_1000["tax"] == "75.00"
    assert body_1000["total"] == "1075.00"


def test_quote_missing_products_returns_404_sorted(monkeypatch):
    catalog = {
        2: {"id": 2, "name": "Existing Awning", "price": Decimal("200.00")},
    }
    executed: list[tuple[str, tuple]] = []
    monkeypatch.setattr("app.db.connect", lambda: FakeConnection(catalog, executed))

    response = TestClient(app).post(
        "/api/orders/quote",
        json={
            "items": [
                {"product_id": 99, "quantity": 1},
                {"product_id": 2, "quantity": 1},
                {"product_id": 5, "quantity": 2},
            ]
        },
    )

    assert response.status_code == 404
    assert response.json() == {
        "code": "PRODUCT_NOT_FOUND",
        "message": "A requested product was not found.",
        "details": {"product_ids": [5, 99]},
    }


def test_quote_db_outage_returns_503_without_leaking_details(monkeypatch):
    def fail_connect():
        raise pymysql.OperationalError(2003, "Can't connect to MySQL server on 'db' (secret_password)")

    monkeypatch.setattr("app.db.connect", fail_connect)

    response = TestClient(app).post(
        "/api/orders/quote",
        json={"items": [{"product_id": 1, "quantity": 1}]},
    )

    assert response.status_code == 503
    assert response.json() == {
        "code": "DEPENDENCY_UNAVAILABLE",
        "message": "Order service is temporarily unavailable.",
    }
    assert "secret_password" not in response.text
    assert "MySQL" not in response.text
    assert "2003" not in response.text
