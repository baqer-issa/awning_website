from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import app
from app.models import Cart, Checkout


@pytest.fixture
def payload():
    return {"customer": {"first_name": "Demo", "last_name": "Customer", "email": "demo@example.test", "phone": "2025550100"},
            "shipping": {"address": "123 Test Street", "city": "Columbus", "state": "OH", "zip_code": "43210", "country": "US"},
            "items": [{"product_id": 1, "quantity": 1}], "payment_method": "DEMO_VISA"}


@pytest.mark.parametrize("quantity", [0, -1, 1.5, True, "2", 1000])
def test_invalid_quantities(quantity):
    with pytest.raises(ValidationError):
        Cart(items=[{"product_id": 1, "quantity": quantity}])


@pytest.mark.parametrize("items", [[], [{"product_id": True, "quantity": 1}], [{"product_id": 0, "quantity": 1}], [{"product_id": 1, "quantity": 1, "price": "0.01"}], [{"product_id": 1, "quantity": 600}, {"product_id": 1, "quantity": 400}], [{"product_id": 1, "quantity": 1}] * 101])
def test_invalid_carts(items):
    with pytest.raises(ValidationError):
        Cart(items=items)


def test_duplicates_normalized_and_sorted():
    model = Cart(items=[{"product_id": 2, "quantity": 1}, {"product_id": 1, "quantity": 500}, {"product_id": 1, "quantity": 499}])
    assert [i.model_dump() for i in model.items] == [{"product_id": 1, "quantity": 999}, {"product_id": 2, "quantity": 1}]


@pytest.mark.parametrize("section,field,value", [("customer", "email", "not-an-email"), ("customer", "first_name", "  "), ("customer", "phone", "123"), ("shipping", "address", " "), ("shipping", "city", ""), ("shipping", "state", " "), ("shipping", "zip_code", "1"), ("shipping", "country", "us"), ("shipping", "country", "USA")])
def test_invalid_customer_and_address(payload, section, field, value):
    payload[section][field] = value
    response = TestClient(app).post("/api/orders", json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert "input" not in str(response.json())


def test_unknown_payment_and_extra_fields(payload):
    client = TestClient(app)
    payload["payment_method"] = "REAL_VISA"
    assert client.post("/api/orders", json=payload).status_code == 422
    payload["payment_method"] = "DEMO_VISA"
    payload["total"] = "1.00"
    assert client.post("/api/orders", json=payload).status_code == 422


def test_whitespace_and_all_payment_methods(payload):
    payload["customer"]["first_name"] = " Demo "
    for method in ["DEMO_VISA", "DEMO_MASTERCARD", "DEMO_DISCOVER"]:
        payload["payment_method"] = method
        parsed = Checkout.model_validate(payload)
        assert parsed.customer.first_name == "Demo"
        assert parsed.shipping.apartment == ""


def test_invalid_quote_and_unknown_route():
    client = TestClient(app)
    assert client.post("/api/orders/quote", json={"items": []}).status_code == 422
    response = client.get("/api/orders/missing")
    assert response.status_code == 404
    assert response.headers["content-type"] == "application/json"


def test_health_database_outage_is_safe(monkeypatch):
    def unavailable():
        raise RuntimeError("secret connection details")
    monkeypatch.setattr("app.db.connect", unavailable)
    response = TestClient(app).get("/health")
    assert response.status_code == 503
    assert "secret" not in response.text
