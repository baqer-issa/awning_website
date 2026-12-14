# A03 NGINX Gateway & SPA Fallback Verification
- Base URL: `http://127.0.0.1:18080` (`sc_accept_20261213-gateway-1`)
- `GET /health` -> 200 `application/json` `{"status":"ok"}`
- `GET /` -> 200 `text/html` (React app)
- `GET /shop` (direct refresh) -> 200 `text/html` (SPA fallback) + Chromium reload verified 8 live products rendered
- `GET /api/products` -> 200 `application/json` (8 products from inventory:8000)
- `POST /api/inventory/check` -> 200 `application/json` `{"available":true,"shortages":[]}`
- `POST /api/orders/quote` -> 200 `application/json` (exact quote from orders:8000)
- `GET /api/unknown` -> 404 `application/json` `{"code":"NOT_FOUND","message":"API route not found."}` (not HTML)
- `GET /api/orders/unknown` -> 404 `application/json` `{"code":"NOT_FOUND","message":"Request not available."}`
