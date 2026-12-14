# C02 Master Verification
- Unit tests: `cd backend/order-service && .venv/bin/pytest -q` -> exit 0, 40 passed in 0.30s.
- Live MySQL check (`sc_accept_20261213-orders-1`):
  - `GET /health` -> 200 `{"status":"ok"}`
  - `POST /api/orders/quote` (products 1 & 2): 200 `subtotal: "2399.98"`, `shipping_cost: "0.00"`, `tax: "180.00"`, `total: "2579.98"`
  - `POST /api/orders/quote` (product 999): 404 `PRODUCT_NOT_FOUND` with `details.product_ids: [999]`.
