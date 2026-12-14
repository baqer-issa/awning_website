from copy import deepcopy
from decimal import Decimal
import re

import pymysql
import pytest
from fastapi.testclient import TestClient

from app.main import app


class FakeHTTPResponse:
    def __init__(self, status: int, body: bytes):
        self.status = status
        self._body = body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def getcode(self):
        return self.status

    def read(self):
        return self._body


class FakeTransactionalCursor:
    def __init__(self, connection: "FakeTransactionalConnection"):
        self._conn = connection
        self._rows: list[dict] = []
        self.lastrowid = 0
        self.rowcount = 0

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, query: str, params=None):
        params_tuple = tuple(params) if params is not None else ()
        self._conn.executed.append((query, params_tuple))
        normalized = " ".join(query.strip().split()).upper()

        if self._conn.fail_on_sql_prefix and normalized.startswith(self._conn.fail_on_sql_prefix):
            raise self._conn.fail_exception

        if normalized.startswith("SELECT "):
            self._rows = [
                deepcopy(self._conn.products[pid])
                for pid in sorted(params_tuple)
                if pid in self._conn.products
            ]
            self.rowcount = len(self._rows)
            return

        if normalized.startswith("INSERT INTO CUSTOMERS "):
            self._conn._next_customer_id += 1
            self.lastrowid = self._conn._next_customer_id
            self._conn.staged["customers"].append((self.lastrowid, params_tuple))
            self.rowcount = 1
            return

        if normalized.startswith("INSERT INTO ORDERS "):
            self._conn._next_order_id += 1
            self.lastrowid = self._conn._next_order_id
            self._conn.staged["orders"].append((self.lastrowid, params_tuple))
            self.rowcount = 1
            return

        if normalized.startswith("INSERT INTO ORDER_ITEMS "):
            self._conn.staged["order_items"].append(params_tuple)
            self.rowcount = 1
            return

        if normalized.startswith("INSERT INTO SHIPPING_INFO "):
            self._conn.staged["shipping_info"].append(params_tuple)
            self.rowcount = 1
            return

        if normalized.startswith("INSERT INTO PAYMENTS "):
            self._conn.staged["payments"].append(params_tuple)
            self.rowcount = 1
            return

        if normalized.startswith("UPDATE PRODUCTS "):
            qty_sub, product_id, qty_guard = params_tuple
            if self._conn.force_update_rowcount is not None:
                self.rowcount = self._conn.force_update_rowcount
                return
            product = self._conn.staged_products.get(product_id)
            if product is not None and product["available_quantity"] >= qty_guard:
                product["available_quantity"] -= qty_sub
                self.rowcount = 1
            else:
                self.rowcount = 0
            return

        raise AssertionError(f"Unexpected SQL in checkout test: {query}")

    def fetchall(self):
        return list(self._rows)


class FakeTransactionalConnection:
    def __init__(
        self,
        products: dict[int, dict],
        *,
        fail_on_sql_prefix: str | None = None,
        fail_exception: Exception | None = None,
        force_update_rowcount: int | None = None,
    ):
        self.products = deepcopy(products)
        self.staged_products = deepcopy(products)
        self.executed: list[tuple[str, tuple]] = []
        self.autocommit_arg: bool | None = None
        self.begins = 0
        self.commits = 0
        self.rollbacks = 0
        self.closed = False
        self._next_customer_id = 100
        self._next_order_id = 500
        self.fail_on_sql_prefix = fail_on_sql_prefix
        self.fail_exception = fail_exception
        self.force_update_rowcount = force_update_rowcount
        self.staged: dict[str, list] = {
            "customers": [],
            "orders": [],
            "order_items": [],
            "shipping_info": [],
            "payments": [],
        }
        self.committed_tables: dict[str, list] = {
            "customers": [],
            "orders": [],
            "order_items": [],
            "shipping_info": [],
            "payments": [],
        }

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self.closed = True
        return False

    def begin(self):
        self.begins += 1
        self.staged_products = deepcopy(self.products)
        self.staged = {k: [] for k in self.staged}

    def cursor(self):
        return FakeTransactionalCursor(self)

    def commit(self):
        self.commits += 1
        self.products = deepcopy(self.staged_products)
        for table, rows in self.staged.items():
            self.committed_tables[table].extend(rows)
        self.staged = {k: [] for k in self.staged}

    def rollback(self):
        self.rollbacks += 1
        self.staged_products = deepcopy(self.products)
        self.staged = {k: [] for k in self.staged}


@pytest.fixture
def checkout_payload():
    return {
        "customer": {
            "first_name": "Demo",
            "last_name": "Customer",
            "email": "demo@example.test",
            "phone": "2025550100",
        },
        "shipping": {
            "address": "123 Test Street",
            "apartment": "Apt 4B",
            "city": "Columbus",
            "state": "OH",
            "zip_code": "43210",
            "country": "US",
        },
        "items": [
            {"product_id": 5, "quantity": 1},
            {"product_id": 2, "quantity": 1},
            {"product_id": 2, "quantity": 1},
        ],
        "payment_method": "DEMO_VISA",
    }


def _stub_passing_precheck(monkeypatch):
    def fake_urlopen(request, timeout=None):
        return FakeHTTPResponse(200, b'{"available": true, "shortages": []}')

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)


def test_checkout_success_inserts_all_records_decrements_stock_and_commits_once(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    catalog = {
        2: {
            "id": 2,
            "name": "Window Canopy",
            "price": Decimal("400.00"),
            "available_quantity": 5,
        },
        5: {
            "id": 5,
            "name": "Patio Awning",
            "price": Decimal("250.50"),
            "available_quantity": 3,
        },
    }
    conn = FakeTransactionalConnection(catalog)

    def fake_connect(autocommit: bool = True):
        conn.autocommit_arg = autocommit
        return conn

    monkeypatch.setattr("app.db.connect", fake_connect)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 201
    body = response.json()
    assert re.fullmatch(r"SC-[0-9A-F]{12}", body["confirmation_number"])
    assert re.fullmatch(r"PAY-[0-9A-F]{12}", body["payment_reference"])
    # 2 * 400.00 + 1 * 250.50 = 1050.50 -> free shipping (0.00), tax 78.79, total 1129.29
    assert body["lines"] == [
        {
            "product_id": 2,
            "name": "Window Canopy",
            "quantity": 2,
            "unit_price": "400.00",
            "line_total": "800.00",
        },
        {
            "product_id": 5,
            "name": "Patio Awning",
            "quantity": 1,
            "unit_price": "250.50",
            "line_total": "250.50",
        },
    ]
    assert body["subtotal"] == "1050.50"
    assert body["shipping_cost"] == "0.00"
    assert body["tax"] == "78.79"
    assert body["total"] == "1129.29"

    # Explicit transaction on a single connection with autocommit=False
    assert conn.autocommit_arg is False
    assert conn.begins == 1
    assert conn.commits == 1
    assert conn.rollbacks == 0
    assert conn.closed is True

    # All 5 related record types inserted with exact column values
    assert conn.committed_tables["customers"] == [
        (101, ("Demo", "Customer", "demo@example.test", "2025550100"))
    ]
    assert conn.committed_tables["orders"] == [
        (
            501,
            (
                101,
                body["confirmation_number"],
                "CONFIRMED",
                Decimal("1050.50"),
                Decimal("0.00"),
                Decimal("78.79"),
                Decimal("1129.29"),
            ),
        )
    ]
    assert conn.committed_tables["order_items"] == [
        (501, 2, 2, Decimal("400.00"), Decimal("800.00")),
        (501, 5, 1, Decimal("250.50"), Decimal("250.50")),
    ]
    assert conn.committed_tables["shipping_info"] == [
        (501, "123 Test Street", "Apt 4B", "Columbus", "OH", "43210", "US")
    ]
    assert conn.committed_tables["payments"] == [
        (501, body["payment_reference"], "DEMO_VISA", Decimal("1129.29"), "SIMULATED")
    ]

    # Stock decremented exactly once per product
    assert conn.products[2]["available_quantity"] == 3
    assert conn.products[5]["available_quantity"] == 2

    # Second checkout generates unique confirmation_number and payment_reference
    response2 = TestClient(app).post("/api/orders", json=checkout_payload)
    assert response2.status_code == 201
    body2 = response2.json()
    assert body2["confirmation_number"] != body["confirmation_number"]
    assert body2["payment_reference"] != body["payment_reference"]
    assert conn.products[2]["available_quantity"] == 1
    assert conn.products[5]["available_quantity"] == 1


def test_checkout_locks_ascending_for_update_with_no_network_calls_after_db_connect(
    monkeypatch, checkout_payload
):
    events: list[str] = []
    db_connected = False

    def fake_urlopen(request, timeout=None):
        assert not db_connected, "No network calls may occur after db.connect()!"
        events.append("inventory_precheck")
        return FakeHTTPResponse(200, b'{"available": true, "shortages": []}')

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)

    catalog = {
        2: {"id": 2, "name": "A", "price": Decimal("100.00"), "available_quantity": 5},
        5: {"id": 5, "name": "B", "price": Decimal("200.00"), "available_quantity": 5},
    }
    conn = FakeTransactionalConnection(catalog)

    def fake_connect(autocommit: bool = True):
        nonlocal db_connected
        db_connected = True
        events.append("db_connect")
        conn.autocommit_arg = autocommit
        return conn

    monkeypatch.setattr("app.db.connect", fake_connect)

    response = TestClient(app).post("/api/orders", json=checkout_payload)
    assert response.status_code == 201
    assert events == ["inventory_precheck", "db_connect"]

    # First SQL must be ascending FOR UPDATE lock
    lock_sql, lock_params = conn.executed[0]
    normalized_lock = " ".join(lock_sql.strip().split()).upper()
    assert normalized_lock.startswith("SELECT ID, NAME, PRICE, AVAILABLE_QUANTITY FROM PRODUCTS")
    assert "ORDER BY ID ASC FOR UPDATE" in normalized_lock
    assert lock_params == (2, 5)

    # Guarded stock updates must run in ascending product_id order
    update_stmts = [
        (sql, params) for sql, params in conn.executed if sql.strip().upper().startswith("UPDATE ")
    ]
    assert len(update_stmts) == 2
    assert update_stmts[0][1] == (2, 2, 2)
    assert update_stmts[1][1] == (1, 5, 1)
    assert "AVAILABLE_QUANTITY >= %S" in update_stmts[0][0].upper()


def test_checkout_stock_race_between_precheck_and_lock_rolls_back_and_returns_409(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    catalog = {
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("400.00"), "available_quantity": 1},
        5: {"id": 5, "name": "Patio Awning", "price": Decimal("250.50"), "available_quantity": 0},
    }
    conn = FakeTransactionalConnection(catalog)
    monkeypatch.setattr("app.db.connect", lambda autocommit=True: conn)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 409
    assert response.json() == {
        "code": "INSUFFICIENT_STOCK",
        "message": "Some items are no longer available.",
        "details": {
            "shortages": [
                {"product_id": 2, "requested": 2, "available": 1},
                {"product_id": 5, "requested": 1, "available": 0},
            ]
        },
    }
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert len(conn.executed) == 1  # Only the FOR UPDATE lock query ran
    assert all(len(rows) == 0 for rows in conn.committed_tables.values())


def test_checkout_missing_product_at_lock_time_rolls_back_and_returns_404(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    # Only product 2 exists when locked; product 5 vanished after precheck
    catalog = {
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("400.00"), "available_quantity": 5},
    }
    conn = FakeTransactionalConnection(catalog)
    monkeypatch.setattr("app.db.connect", lambda autocommit=True: conn)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 404
    assert response.json() == {
        "code": "PRODUCT_NOT_FOUND",
        "message": "A requested product was not found.",
        "details": {"product_ids": [5]},
    }
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert len(conn.executed) == 1
    assert all(len(rows) == 0 for rows in conn.committed_tables.values())


def test_checkout_guarded_update_rowcount_mismatch_rolls_back_and_returns_409(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    catalog = {
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("400.00"), "available_quantity": 5},
        5: {"id": 5, "name": "Patio Awning", "price": Decimal("250.50"), "available_quantity": 3},
    }
    conn = FakeTransactionalConnection(catalog, force_update_rowcount=0)
    monkeypatch.setattr("app.db.connect", lambda autocommit=True: conn)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 409
    body = response.json()
    assert body["code"] == "INSUFFICIENT_STOCK"
    assert body["message"] == "Some items are no longer available."
    assert body["details"]["shortages"] == [{"product_id": 2, "requested": 2, "available": 0}]
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert all(len(rows) == 0 for rows in conn.committed_tables.values())
    assert conn.products[2]["available_quantity"] == 5
    assert conn.products[5]["available_quantity"] == 3


def test_checkout_db_error_mid_transaction_rolls_back_and_returns_safe_503(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    catalog = {
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("400.00"), "available_quantity": 5},
        5: {"id": 5, "name": "Patio Awning", "price": Decimal("250.50"), "available_quantity": 3},
    }
    secret_exc = pymysql.OperationalError(
        1213, "Deadlock found for orders_app@secret_host password=supersecret"
    )
    conn = FakeTransactionalConnection(
        catalog,
        fail_on_sql_prefix="INSERT INTO ORDERS ",
        fail_exception=secret_exc,
    )
    monkeypatch.setattr("app.db.connect", lambda autocommit=True: conn)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 503
    assert response.json() == {
        "code": "DEPENDENCY_UNAVAILABLE",
        "message": "Order service is temporarily unavailable.",
    }
    assert "supersecret" not in response.text
    assert "Deadlock" not in response.text
    assert "orders_app" not in response.text
    assert "1213" not in response.text
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert all(len(rows) == 0 for rows in conn.committed_tables.values())
    assert conn.products[2]["available_quantity"] == 5
    assert conn.products[5]["available_quantity"] == 3


def test_checkout_unexpected_error_in_after_first_write_hook_rolls_back_and_returns_safe_500(
    monkeypatch, checkout_payload
):
    _stub_passing_precheck(monkeypatch)
    catalog = {
        2: {"id": 2, "name": "Window Canopy", "price": Decimal("400.00"), "available_quantity": 5},
        5: {"id": 5, "name": "Patio Awning", "price": Decimal("250.50"), "available_quantity": 3},
    }
    conn = FakeTransactionalConnection(catalog)
    monkeypatch.setattr("app.db.connect", lambda autocommit=True: conn)

    def inject_failure():
        raise RuntimeError("injected secret rollback trigger")

    monkeypatch.setattr("app.main._after_first_write_hook", inject_failure)

    response = TestClient(app).post("/api/orders", json=checkout_payload)

    assert response.status_code == 500
    assert response.json() == {
        "code": "INTERNAL_ERROR",
        "message": "The request could not be completed.",
    }
    assert "injected" not in response.text
    assert "secret" not in response.text
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert all(len(rows) == 0 for rows in conn.committed_tables.values())
    assert conn.products[2]["available_quantity"] == 5
    assert conn.products[5]["available_quantity"] == 3
