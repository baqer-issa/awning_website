# ShadeCraft Integration Test Suite (E01)

Independent black-box HTTP integration suite targeting the NGINX gateway (`BASE_URL`, default `http://127.0.0.1:18080`). Uses only the Python standard library (`urllib.request`, `concurrent.futures`, `threading`, `json`, `decimal`, `os`, `re`) and `pytest`.

## Prerequisites

- An isolated Docker Compose stack running with a freshly seeded MySQL database (e.g., project `sc_accept_20261213`, gateway exposed on `127.0.0.1:18080`), where product `8` (`CONTENTION_PRODUCT_ID`) starts with `available_quantity = 1` and product `3` starts with `available_quantity >= 2`.
- Python environment with `pytest` installed (such as `backend/order-service/.venv/bin/pytest`).

## Running the suite

```bash
BASE_URL=http://127.0.0.1:18080 backend/order-service/.venv/bin/pytest -v tests/integration/
```

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `BASE_URL` | `http://127.0.0.1:18080` | NGINX gateway origin (no trailing slash). |
| `CONTENTION_PRODUCT_ID` | `8` | Product ID with `available_quantity == 1` used for the 2-way concurrent checkout contention test. |
| `INTEGRATION_HTTP_TIMEOUT` | `15` | Per-request HTTP timeout in seconds. |

## Coverage

1. **Gateway health & SPA routing**: `GET /health` (200 JSON), `GET /` and `GET /shop` (200 HTML), `GET /api/unknown` and `GET /api/orders/unknown` (404 JSON, never HTML).
2. **Catalog listing, lookup & search**: `GET /api/products`, `GET /api/products/1`, `GET /api/products/99999` (404 `PRODUCT_NOT_FOUND`), `GET /api/products?name=patio` (case-insensitive partial match), `GET /api/products?name=zzz_nonexistent` (`[]`).
3. **Batch stock check & duplicate aggregation**: `POST /api/inventory/check` available cart, mixed cart with duplicate `product_id` exceeding stock, missing product (404), malformed payloads (422), and verification that stock is unchanged.
4. **Server-side quoting**: `POST /api/orders/quote` below and at/above `$1,000.00` shipping threshold, `ROUND_HALF_UP` 7.5% tax, duplicate aggregation, extra/client-price rejection (422), missing product (404), and zero stock modification.
5. **Order validation**: `POST /api/orders` rejects empty items, bad email, short phone, invalid country, unknown `payment_method`, extra fields (`total`, `unit_price`), and duplicate quantity > 999 with 422 `VALIDATION_ERROR`.
6. **Successful checkout**: `POST /api/orders` returns 201 with opaque `confirmation_number` and `payment_reference`, exact `Decimal` totals, and decrements stock by 1.
7. **Insufficient stock rejection**: `POST /api/orders` exceeding stock (single line and duplicate lines) returns 409 `INSUFFICIENT_STOCK` with `details.shortages` and leaves stock unchanged.
8. **Concurrent final-unit contention**: Two simultaneous `POST /api/orders` requests synchronized via `threading.Barrier(2)` for the final unit of `CONTENTION_PRODUCT_ID` produce sorted status codes `[201, 409]` and final `available_quantity == 0`.

## Master DB evidence capture

Before and after running the suite (and between quoting, checkout, rejection, and contention phases if desired), capture MySQL row counts (`customers`, `orders`, `order_items`, `shipping_info`, `payments`) and `products` stock via `docker compose ... exec -T db mysql ...` and save outputs under `docs/evidence/qa/` and `docs/evidence/E01/`.
