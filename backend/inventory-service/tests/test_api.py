from decimal import Decimal
from unittest.mock import MagicMock

import pymysql
import pytest
from fastapi.testclient import TestClient

from app import database
from app.main import app, repository

PRODUCT = {"id": 1, "name": "Test Patio Awning", "description": "Synthetic fixture",
           "category": "Test", "price": "100.00", "available_quantity": 2,
           "image_url": "/assets/test.png", "specifications": {"Width": "10 ft"}}


@pytest.fixture
def repo():
    mock = MagicMock()
    app.dependency_overrides[repository] = lambda: mock
    yield mock
    app.dependency_overrides.clear()


@pytest.fixture
def client(repo):
    return TestClient(app, raise_server_exceptions=False)


def test_known_product(client, repo):
    repo.get_product.return_value = PRODUCT
    response = client.get("/api/products/1")
    assert response.status_code == 200
    assert response.json() == PRODUCT
    repo.get_product.assert_called_once_with(1)


def test_unknown_product(client, repo):
    repo.get_product.return_value = None
    response = client.get("/api/products/999")
    assert response.status_code == 404
    assert response.json()["details"]["product_ids"] == [999]


def test_name_search_and_empty_results(client, repo):
    repo.list_products.return_value = [PRODUCT]
    assert client.get("/api/products?name= Patio ").json() == [PRODUCT]
    repo.list_products.assert_called_once_with("Patio")
    repo.list_products.return_value = []
    assert client.get("/api/products?name=missing").json() == []


def test_decimal_and_json_serialization():
    row = {**PRODUCT, "price": Decimal("100.00"), "specifications": '{"Width":"10 ft"}'}
    assert database.serialize_product(row) == PRODUCT


def test_health_and_database_outage(client, repo):
    assert client.get("/health").status_code == 200
    repo.health.side_effect = pymysql.OperationalError("private connection information")
    assert client.get("/health").status_code == 503
    repo.list_products.side_effect = pymysql.OperationalError("private connection information")
    response = client.get("/api/products")
    assert response.status_code == 503
    assert "private" not in response.text


def test_malformed_id_and_unknown_route(client):
    assert client.get("/api/products/nope").status_code == 422
    assert client.get("/api/missing").status_code == 404
    assert "code" in client.get("/api/missing").json()


def test_queries_are_parameterized_and_read_only(monkeypatch):
    conn = MagicMock()
    cursor = conn.cursor.return_value.__enter__.return_value
    cursor.fetchall.return_value = []
    cursor.fetchone.return_value = None
    connect = MagicMock(return_value=conn)
    monkeypatch.setenv("DB_PASSWORD", "isolated-test-placeholder")
    monkeypatch.setattr(database.pymysql, "connect", connect)
    search = "%' OR 1=1 --"
    repo = database.ProductRepository()
    assert repo.list_products(search) == []
    query, params = cursor.execute.call_args.args
    assert search not in query
    assert params == (search,)
    assert "LOCATE(LOWER(%s), LOWER(p.name))" in query
    repo.get_product(7)
    query, params = cursor.execute.call_args.args
    assert params == (7,)
    assert query.startswith("SELECT")
    assert conn.close.call_count == 2
    conn.commit.assert_not_called()


def test_inventory_check_all_available(client, repo):
    repo.get_stock_by_ids.return_value = {1: 5, 3: 2}
    response = client.post(
        "/api/inventory/check",
        json={"items": [{"product_id": 3, "quantity": 2}, {"product_id": 1, "quantity": 4}]},
    )
    assert response.status_code == 200
    assert response.json() == {"available": True, "shortages": []}
    repo.get_stock_by_ids.assert_called_once_with([1, 3])


def test_inventory_check_mixed_cart_shortages_sorted(client, repo):
    repo.get_stock_by_ids.return_value = {1: 5, 2: 1, 8: 0}
    response = client.post(
        "/api/inventory/check",
        json={
            "items": [
                {"product_id": 8, "quantity": 1},
                {"product_id": 1, "quantity": 3},
                {"product_id": 2, "quantity": 4},
            ]
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "available": False,
        "shortages": [
            {"product_id": 2, "requested": 4, "available": 1},
            {"product_id": 8, "requested": 1, "available": 0},
        ],
    }
    repo.get_stock_by_ids.assert_called_once_with([1, 2, 8])


def test_inventory_check_aggregates_duplicates(client, repo):
    repo.get_stock_by_ids.return_value = {2: 3, 5: 10}
    response = client.post(
        "/api/inventory/check",
        json={
            "items": [
                {"product_id": 2, "quantity": 2},
                {"product_id": 5, "quantity": 4},
                {"product_id": 2, "quantity": 2},
                {"product_id": 5, "quantity": 6},
            ]
        },
    )
    assert response.status_code == 200
    assert response.json() == {
        "available": False,
        "shortages": [{"product_id": 2, "requested": 4, "available": 3}],
    }
    repo.get_stock_by_ids.assert_called_once_with([2, 5])


def test_inventory_check_duplicate_max_quantity_boundary(client, repo):
    repo.get_stock_by_ids.return_value = {1: 999}
    ok_response = client.post(
        "/api/inventory/check",
        json={
            "items": [
                {"product_id": 1, "quantity": 500},
                {"product_id": 1, "quantity": 499},
            ]
        },
    )
    assert ok_response.status_code == 200
    assert ok_response.json() == {"available": True, "shortages": []}

    too_many_response = client.post(
        "/api/inventory/check",
        json={
            "items": [
                {"product_id": 1, "quantity": 500},
                {"product_id": 1, "quantity": 500},
            ]
        },
    )
    assert too_many_response.status_code == 422
    assert too_many_response.json()["code"] == "VALIDATION_ERROR"


def test_inventory_check_missing_products_404(client, repo):
    repo.get_stock_by_ids.return_value = {1: 0}
    response = client.post(
        "/api/inventory/check",
        json={
            "items": [
                {"product_id": 99, "quantity": 1},
                {"product_id": 1, "quantity": 5},
                {"product_id": 42, "quantity": 2},
            ]
        },
    )
    assert response.status_code == 404
    body = response.json()
    assert body["code"] == "PRODUCT_NOT_FOUND"
    assert body["details"]["product_ids"] == [42, 99]


@pytest.mark.parametrize(
    "payload",
    [
        {"items": []},
        {"items": [{"product_id": 1, "quantity": 1}] * 101},
        {"items": [{"product_id": 0, "quantity": 1}]},
        {"items": [{"product_id": -2, "quantity": 1}]},
        {"items": [{"product_id": 1, "quantity": 0}]},
        {"items": [{"product_id": 1, "quantity": -3}]},
        {"items": [{"product_id": 1, "quantity": 1000}]},
        {"items": [{"product_id": True, "quantity": 1}]},
        {"items": [{"product_id": 1, "quantity": True}]},
        {"items": [{"product_id": False, "quantity": 1}]},
        {"items": [{"product_id": "1", "quantity": 1}]},
        {"items": [{"product_id": 1, "quantity": "2"}]},
        {"items": [{"product_id": 1.0, "quantity": 1}]},
        {"items": [{"product_id": 1, "quantity": 1.5}]},
        {"items": [{"product_id": 1, "quantity": 1, "extra": "nope"}]},
        {"items": [{"product_id": 1, "quantity": 1}], "unknown_field": 123},
        {"items": [{"product_id": "secret-input-token", "quantity": 1}]},
    ],
)
def test_inventory_check_validation_errors(client, repo, payload):
    response = client.post("/api/inventory/check", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert "secret-input-token" not in response.text
    repo.get_stock_by_ids.assert_not_called()


def test_inventory_check_database_outage_503(client, repo):
    repo.get_stock_by_ids.side_effect = pymysql.OperationalError("sensitive sql error")
    response = client.post(
        "/api/inventory/check",
        json={"items": [{"product_id": 1, "quantity": 1}]},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "DEPENDENCY_UNAVAILABLE"
    assert "sensitive" not in response.text


def test_get_stock_by_ids_is_parameterized_batch_read_only(monkeypatch):
    conn = MagicMock()
    cursor = conn.cursor.return_value.__enter__.return_value
    cursor.fetchall.return_value = [
        {"id": 2, "available_quantity": 5},
        {"id": 8, "available_quantity": 1},
    ]
    connect = MagicMock(return_value=conn)
    monkeypatch.setenv("DB_PASSWORD", "isolated-test-placeholder")
    monkeypatch.setattr(database.pymysql, "connect", connect)

    repo = database.ProductRepository()
    result = repo.get_stock_by_ids([8, 2, 8])

    assert result == {2: 5, 8: 1}
    assert cursor.execute.call_count == 1
    query, params = cursor.execute.call_args.args
    assert query == "SELECT id, available_quantity FROM products WHERE id IN (%s, %s) ORDER BY id"
    assert params == (2, 8)
    assert "UPDATE" not in query.upper()
    assert "INSERT" not in query.upper()
    assert "DELETE" not in query.upper()
    assert conn.close.call_count == 1
    conn.commit.assert_not_called()
