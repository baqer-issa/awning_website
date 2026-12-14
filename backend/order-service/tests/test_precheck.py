import io
import json
import socket
import urllib.error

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


def make_http_error(url: str, code: int, body: bytes) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url=url,
        code=code,
        msg="error",
        hdrs={},
        fp=io.BytesIO(body),
    )


@pytest.fixture
def valid_checkout_payload():
    return {
        "customer": {
            "first_name": "Demo",
            "last_name": "Customer",
            "email": "demo@example.test",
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
        "items": [{"product_id": 1, "quantity": 2}],
        "payment_method": "DEMO_VISA",
    }


def _forbid_db_connect(monkeypatch):
    def fail_if_called():
        raise AssertionError("db.connect must not be called when inventory precheck fails")

    monkeypatch.setattr("app.db.connect", fail_if_called)


def test_precheck_shortage_returns_409_and_never_opens_db(monkeypatch, valid_checkout_payload):
    _forbid_db_connect(monkeypatch)

    def fake_urlopen(request, timeout=None):
        body = json.dumps(
            {
                "available": False,
                "shortages": [
                    {"product_id": 1, "requested": 2, "available": 1, "extra_internal": "secret"}
                ],
            }
        ).encode("utf-8")
        return FakeHTTPResponse(200, body)

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)

    response = TestClient(app).post("/api/orders", json=valid_checkout_payload)

    assert response.status_code == 409
    assert response.json() == {
        "code": "INSUFFICIENT_STOCK",
        "message": "Some items are no longer available.",
        "details": {
            "shortages": [{"product_id": 1, "requested": 2, "available": 1}],
        },
    }
    assert "secret" not in response.text


def test_precheck_missing_product_returns_404_sorted_and_never_opens_db(
    monkeypatch, valid_checkout_payload
):
    _forbid_db_connect(monkeypatch)
    valid_checkout_payload["items"] = [
        {"product_id": 99, "quantity": 1},
        {"product_id": 5, "quantity": 2},
    ]

    def fake_urlopen(request, timeout=None):
        body = json.dumps(
            {
                "code": "PRODUCT_NOT_FOUND",
                "message": "One or more requested products were not found.",
                "details": {"product_ids": [99, 5]},
            }
        ).encode("utf-8")
        raise make_http_error(request.full_url, 404, body)

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)

    response = TestClient(app).post("/api/orders", json=valid_checkout_payload)

    assert response.status_code == 404
    assert response.json() == {
        "code": "PRODUCT_NOT_FOUND",
        "message": "A requested product was not found.",
        "details": {"product_ids": [5, 99]},
    }


@pytest.mark.parametrize(
    "failure_mode",
    [
        "timeout_error",
        "socket_timeout",
        "connection_refused",
        "http_503",
        "http_500",
        "http_404_non_product",
        "malformed_json",
        "unexpected_payload_shape",
        "non_200_status",
    ],
)
def test_precheck_dependency_failures_return_503_without_leaks_or_db_access(
    monkeypatch, valid_checkout_payload, failure_mode
):
    _forbid_db_connect(monkeypatch)
    internal_url = "http://internal-secret-inventory.local:8999"
    monkeypatch.setenv("INVENTORY_BASE_URL", internal_url)

    def fake_urlopen(request, timeout=None):
        if failure_mode == "timeout_error":
            raise TimeoutError(f"timed out calling {internal_url}")
        if failure_mode == "socket_timeout":
            raise socket.timeout(f"socket timeout at {internal_url}")
        if failure_mode == "connection_refused":
            raise urllib.error.URLError(ConnectionRefusedError(f"Connection refused: {internal_url}"))
        if failure_mode == "http_503":
            raise make_http_error(
                request.full_url,
                503,
                b'{"code":"DEPENDENCY_UNAVAILABLE","message":"raw upstream db error"}',
            )
        if failure_mode == "http_500":
            raise make_http_error(request.full_url, 500, b"Traceback: secret internal stack")
        if failure_mode == "http_404_non_product":
            raise make_http_error(
                request.full_url,
                404,
                b'{"code":"NOT_FOUND","message":"Route not found."}',
            )
        if failure_mode == "malformed_json":
            return FakeHTTPResponse(200, b"<html>not json</html>")
        if failure_mode == "unexpected_payload_shape":
            return FakeHTTPResponse(200, b'{"available":"yes","shortages":[]}')
        if failure_mode == "non_200_status":
            return FakeHTTPResponse(204, b"")
        raise AssertionError(f"Unhandled mode: {failure_mode}")

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)

    response = TestClient(app).post("/api/orders", json=valid_checkout_payload)

    assert response.status_code == 503
    assert response.json() == {
        "code": "DEPENDENCY_UNAVAILABLE",
        "message": "Inventory service is temporarily unavailable.",
    }
    assert internal_url not in response.text
    assert "Traceback" not in response.text
    assert "raw upstream" not in response.text


def test_precheck_passes_bounded_timeout_and_normalized_items(monkeypatch, valid_checkout_payload):
    captured = {}

    monkeypatch.setenv("INVENTORY_BASE_URL", "http://inventory.internal:8000/")
    monkeypatch.setenv("INVENTORY_TIMEOUT_SECONDS", "1.75")

    valid_checkout_payload["items"] = [
        {"product_id": 5, "quantity": 1},
        {"product_id": 2, "quantity": 3},
        {"product_id": 2, "quantity": 4},
        {"product_id": 5, "quantity": 2},
    ]

    def fake_urlopen(request, timeout=None):
        captured["url"] = request.full_url
        captured["method"] = request.get_method()
        captured["timeout"] = timeout
        captured["body"] = json.loads(request.data.decode("utf-8"))
        return FakeHTTPResponse(200, b'{"available": true, "shortages": []}')

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)

    executed_checkout = {}

    def fake_execute_checkout(payload):
        executed_checkout["items"] = [item.model_dump() for item in payload.items]
        return {"status": "precheck_passed"}

    monkeypatch.setattr("app.main._execute_checkout", fake_execute_checkout)

    response = TestClient(app).post("/api/orders", json=valid_checkout_payload)

    assert response.status_code == 200
    assert response.json() == {"status": "precheck_passed"}
    assert captured["url"] == "http://inventory.internal:8000/api/inventory/check"
    assert captured["method"] == "POST"
    assert captured["timeout"] == pytest.approx(1.75)
    assert captured["body"] == {
        "items": [
            {"product_id": 2, "quantity": 7},
            {"product_id": 5, "quantity": 3},
        ]
    }
    assert executed_checkout["items"] == [
        {"product_id": 2, "quantity": 7},
        {"product_id": 5, "quantity": 3},
    ]


def test_precheck_default_timeout_and_base_url(monkeypatch, valid_checkout_payload):
    captured = {}
    monkeypatch.delenv("INVENTORY_BASE_URL", raising=False)
    monkeypatch.delenv("INVENTORY_TIMEOUT_SECONDS", raising=False)

    def fake_urlopen(request, timeout=None):
        captured["url"] = request.full_url
        captured["timeout"] = timeout
        return FakeHTTPResponse(200, b'{"available": true, "shortages": []}')

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    monkeypatch.setattr("app.main._execute_checkout", lambda payload: {"status": "precheck_passed"})

    response = TestClient(app).post("/api/orders", json=valid_checkout_payload)

    assert response.status_code == 200
    assert response.json() == {"status": "precheck_passed"}
    assert captured["url"] == "http://inventory:8000/api/inventory/check"
    assert captured["timeout"] == pytest.approx(3.0)
