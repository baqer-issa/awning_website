from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from decimal import Decimal
import re
import threading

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


class LockingFakeDatabase:
    """Thread-safe in-memory DB simulating InnoDB row-level FOR UPDATE locks."""

    def __init__(self, products: dict[int, dict]):
        self._meta_lock = threading.Lock()
        self._row_locks: dict[int, threading.Lock] = {
            pid: threading.Lock() for pid in products
        }
        self.products: dict[int, dict] = deepcopy(products)
        self.tables: dict[str, list] = {
            "customers": [],
            "orders": [],
            "order_items": [],
            "shipping_info": [],
            "payments": [],
        }
        self._next_customer_id = 0
        self._next_order_id = 0
        self.connections: list["LockingFakeConnection"] = []

    def row_lock(self, product_id: int) -> threading.Lock:
        with self._meta_lock:
            if product_id not in self._row_locks:
                self._row_locks[product_id] = threading.Lock()
            return self._row_locks[product_id]

    def next_customer_id(self) -> int:
        with self._meta_lock:
            self._next_customer_id += 1
            return self._next_customer_id

    def next_order_id(self) -> int:
        with self._meta_lock:
            self._next_order_id += 1
            return self._next_order_id

    def connect(
        self,
        *,
        autocommit: bool = True,
        lock_barrier: threading.Barrier | None = None,
        fail_on_sql_prefix: str | None = None,
        fail_exception: Exception | None = None,
        rollback_exception: Exception | None = None,
    ) -> "LockingFakeConnection":
        conn = LockingFakeConnection(
            self,
            autocommit=autocommit,
            lock_barrier=lock_barrier,
            fail_on_sql_prefix=fail_on_sql_prefix,
            fail_exception=fail_exception,
            rollback_exception=rollback_exception,
        )
        with self._meta_lock:
            self.connections.append(conn)
        return conn


class LockingFakeCursor:
    def __init__(self, connection: "LockingFakeConnection"):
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

        if normalized.startswith("SELECT ") and "FOR UPDATE" in normalized:
            if self._conn.lock_barrier is not None:
                self._conn.lock_barrier.wait(timeout=5)
            # Acquire row locks in ascending product_id order (matching InnoDB + ORDER BY id ASC).
            for pid in sorted(params_tuple):
                lock = self._conn.db.row_lock(pid)
                if lock not in self._conn.held_locks:
                    lock.acquire()
                    self._conn.held_locks.append(lock)
            with self._conn.db._meta_lock:
                self._rows = [
                    deepcopy(self._conn.db.products[pid])
                    for pid in sorted(params_tuple)
                    if pid in self._conn.db.products
                ]
                for row in self._rows:
                    self._conn.staged_stock[int(row["id"])] = int(row["available_quantity"])
            self.rowcount = len(self._rows)
            return

        if normalized.startswith("INSERT INTO CUSTOMERS "):
            self.lastrowid = self._conn.db.next_customer_id()
            self._conn.staged["customers"].append((self.lastrowid, params_tuple))
            self.rowcount = 1
            return

        if normalized.startswith("INSERT INTO ORDERS "):
            self.lastrowid = self._conn.db.next_order_id()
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
            current = self._conn.staged_stock.get(product_id)
            if current is not None and current >= qty_guard:
                self._conn.staged_stock[product_id] = current - qty_sub
                self.rowcount = 1
            else:
                self.rowcount = 0
            return

        raise AssertionError(f"Unexpected SQL in C05 test: {query}")

    def fetchall(self):
        return list(self._rows)


class LockingFakeConnection:
    def __init__(
        self,
        db: LockingFakeDatabase,
        *,
        autocommit: bool = True,
        lock_barrier: threading.Barrier | None = None,
        fail_on_sql_prefix: str | None = None,
        fail_exception: Exception | None = None,
        rollback_exception: Exception | None = None,
    ):
        self.db = db
        self.autocommit = autocommit
        self.lock_barrier = lock_barrier
        self.fail_on_sql_prefix = fail_on_sql_prefix
        self.fail_exception = fail_exception
        self.rollback_exception = rollback_exception
        self.executed: list[tuple[str, tuple]] = []
        self.held_locks: list[threading.Lock] = []
        self.staged_stock: dict[int, int] = {}
        self.staged: dict[str, list] = {
            "customers": [],
            "orders": [],
            "order_items": [],
            "shipping_info": [],
            "payments": [],
        }
        self.begins = 0
        self.commits = 0
        self.rollbacks = 0
        self.closed = False

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self._release_locks()
        self.closed = True
        return False

    def _release_locks(self):
        while self.held_locks:
            lock = self.held_locks.pop()
            lock.release()

    def begin(self):
        self.begins += 1
        self.staged_stock = {}
        self.staged = {k: [] for k in self.staged}

    def cursor(self):
        return LockingFakeCursor(self)

    def commit(self):
        self.commits += 1
        with self.db._meta_lock:
            for pid, qty in self.staged_stock.items():
                self.db.products[pid]["available_quantity"] = qty
            for table, rows in self.staged.items():
                self.db.tables[table].extend(rows)
        self.staged_stock = {}
        self.staged = {k: [] for k in self.staged}
        self._release_locks()

    def rollback(self):
        self.rollbacks += 1
        self.staged_stock = {}
        self.staged = {k: [] for k in self.staged}
        self._release_locks()
        if self.rollback_exception is not None:
            raise self.rollback_exception


def _build_payload(product_id: int = 8, email: str = "demo@example.test") -> dict:
    return {
        "customer": {
            "first_name": "Demo",
            "last_name": "Customer",
            "email": email,
            "phone": "2025550100",
        },
        "shipping": {
            "address": "123 Test Street",
            "apartment": "",
            "city": "Columbus",
            "state": "OH",
            "zip_code": "43210",
            "country": "US",
        },
        "items": [{"product_id": product_id, "quantity": 1}],
        "payment_method": "DEMO_VISA",
    }


def _stub_passing_precheck(monkeypatch):
    def fake_urlopen(request, timeout=None):
        return FakeHTTPResponse(200, b'{"available": true, "shortages": []}')

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)


def test_simultaneous_checkout_for_final_unit_produces_exact_one_sale_and_one_409(monkeypatch):
    _stub_passing_precheck(monkeypatch)
    fake_db = LockingFakeDatabase(
        {
            8: {
                "id": 8,
                "name": "Commercial Storefront Awning",
                "price": Decimal("1499.99"),
                "available_quantity": 1,
            }
        }
    )
    barrier = threading.Barrier(2)

    monkeypatch.setattr(
        "app.db.connect",
        lambda autocommit=True: fake_db.connect(autocommit=autocommit, lock_barrier=barrier),
    )

    def place_order(email: str):
        with TestClient(app) as client:
            return client.post("/api/orders", json=_build_payload(product_id=8, email=email))

    with ThreadPoolExecutor(max_workers=2) as pool:
        future_a = pool.submit(place_order, "buyer1@example.test")
        future_b = pool.submit(place_order, "buyer2@example.test")
        responses = [future_a.result(timeout=10), future_b.result(timeout=10)]

    statuses = {resp.status_code for resp in responses}
    assert statuses == {201, 409}

    winner = next(resp for resp in responses if resp.status_code == 201)
    loser = next(resp for resp in responses if resp.status_code == 409)

    winner_body = winner.json()
    assert re.fullmatch(r"SC-[0-9A-F]{12}", winner_body["confirmation_number"])
    assert re.fullmatch(r"PAY-[0-9A-F]{12}", winner_body["payment_reference"])
    assert winner_body["subtotal"] == "1499.99"
    assert winner_body["shipping_cost"] == "0.00"
    assert winner_body["tax"] == "112.50"
    assert winner_body["total"] == "1612.49"

    assert loser.json() == {
        "code": "INSUFFICIENT_STOCK",
        "message": "Some items are no longer available.",
        "details": {
            "shortages": [{"product_id": 8, "requested": 1, "available": 0}],
        },
    }

    # Final stock is 0 and exactly 1 row exists in each of the 5 order-related tables.
    assert fake_db.products[8]["available_quantity"] == 0
    assert len(fake_db.tables["customers"]) == 1
    assert len(fake_db.tables["orders"]) == 1
    assert len(fake_db.tables["order_items"]) == 1
    assert len(fake_db.tables["shipping_info"]) == 1
    assert len(fake_db.tables["payments"]) == 1

    # Exactly one connection committed and one rolled back cleanly.
    assert len(fake_db.connections) == 2
    assert sorted(c.commits for c in fake_db.connections) == [0, 1]
    assert sorted(c.rollbacks for c in fake_db.connections) == [0, 1]
    assert all(c.closed for c in fake_db.connections)


def test_injected_failure_after_first_write_rolls_back_all_tables_and_preserves_stock(monkeypatch):
    _stub_passing_precheck(monkeypatch)
    fake_db = LockingFakeDatabase(
        {
            8: {
                "id": 8,
                "name": "Commercial Storefront Awning",
                "price": Decimal("1499.99"),
                "available_quantity": 1,
            }
        }
    )
    monkeypatch.setattr(
        "app.db.connect",
        lambda autocommit=True: fake_db.connect(autocommit=autocommit),
    )

    def fail_after_customer_insert():
        raise RuntimeError("injected rollback failure after customer insert")

    monkeypatch.setattr("app.main._after_first_write_hook", fail_after_customer_insert)

    response = TestClient(app).post("/api/orders", json=_build_payload(product_id=8))

    assert response.status_code == 500
    assert response.json() == {
        "code": "INTERNAL_ERROR",
        "message": "The request could not be completed.",
    }
    assert "injected" not in response.text
    assert "customer" not in response.text

    assert len(fake_db.connections) == 1
    conn = fake_db.connections[0]
    assert any(sql.strip().upper().startswith("INSERT INTO CUSTOMERS ") for sql, _ in conn.executed)
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert conn.closed is True

    # Zero committed rows across all 5 tables and unchanged product stock.
    assert all(len(rows) == 0 for rows in fake_db.tables.values())
    assert fake_db.products[8]["available_quantity"] == 1


@pytest.mark.parametrize(
    ("error_code", "error_message", "sql_prefix"),
    [
        (
            1213,
            "Deadlock found when trying to get lock; try restarting transaction",
            "SELECT ",
        ),
        (
            1213,
            "Deadlock found when trying to get lock; try restarting transaction",
            "INSERT INTO ORDERS ",
        ),
        (
            1205,
            "Lock wait timeout exceeded; try restarting transaction",
            "SELECT ",
        ),
        (
            1205,
            "Lock wait timeout exceeded; try restarting transaction",
            "UPDATE PRODUCTS ",
        ),
    ],
)
def test_mysql_deadlock_and_lock_wait_timeout_roll_back_and_return_safe_503(
    monkeypatch, error_code: int, error_message: str, sql_prefix: str
):
    _stub_passing_precheck(monkeypatch)
    fake_db = LockingFakeDatabase(
        {
            8: {
                "id": 8,
                "name": "Commercial Storefront Awning",
                "price": Decimal("1499.99"),
                "available_quantity": 1,
            }
        }
    )
    exc = pymysql.err.OperationalError(error_code, error_message)
    monkeypatch.setattr(
        "app.db.connect",
        lambda autocommit=True: fake_db.connect(
            autocommit=autocommit,
            fail_on_sql_prefix=sql_prefix,
            fail_exception=exc,
        ),
    )

    response = TestClient(app).post("/api/orders", json=_build_payload(product_id=8))

    assert response.status_code == 503
    assert response.json() == {
        "code": "DEPENDENCY_UNAVAILABLE",
        "message": "Order service is temporarily unavailable.",
    }
    assert str(error_code) not in response.text
    assert "Deadlock" not in response.text
    assert "Lock wait timeout" not in response.text
    assert "transaction" not in response.text

    assert len(fake_db.connections) == 1
    conn = fake_db.connections[0]
    assert conn.begins == 1
    assert conn.rollbacks == 1
    assert conn.commits == 0
    assert conn.closed is True

    assert all(len(rows) == 0 for rows in fake_db.tables.values())
    assert fake_db.products[8]["available_quantity"] == 1


def test_deadlock_with_secondary_rollback_error_still_returns_safe_503(monkeypatch):
    _stub_passing_precheck(monkeypatch)
    fake_db = LockingFakeDatabase(
        {
            8: {
                "id": 8,
                "name": "Commercial Storefront Awning",
                "price": Decimal("1499.99"),
                "available_quantity": 1,
            }
        }
    )
    monkeypatch.setattr(
        "app.db.connect",
        lambda autocommit=True: fake_db.connect(
            autocommit=autocommit,
            fail_on_sql_prefix="INSERT INTO ORDERS ",
            fail_exception=pymysql.err.OperationalError(1213, "Deadlock found"),
            rollback_exception=pymysql.err.OperationalError(2006, "MySQL server has gone away"),
        ),
    )

    response = TestClient(app).post("/api/orders", json=_build_payload(product_id=8))

    assert response.status_code == 503
    assert response.json() == {
        "code": "DEPENDENCY_UNAVAILABLE",
        "message": "Order service is temporarily unavailable.",
    }
    assert "2006" not in response.text
    assert "1213" not in response.text
    assert all(len(rows) == 0 for rows in fake_db.tables.values())
    assert fake_db.products[8]["available_quantity"] == 1
