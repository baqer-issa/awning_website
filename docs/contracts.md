# ShadeCraft interface contract — revision 1

Frozen at A01. Master approves revisions before consumers change. The binding requirements in AGENTS.md apply.

## Runtime and ownership

Five Compose services only: gateway (NGINX :80, host `${GATEWAY_PORT:-8080}`), frontend (React/TypeScript/Vite built static files served on :80 with SPA `try_files $uri $uri/ /index.html`), inventory (FastAPI :8000), orders (FastAPI :8000), db (MySQL 8.4 :3306 InnoDB). Browser base URL http://localhost:8080; all browser API requests relative `/api/...`. Gateway proxy_pass MUST preserve full request path, including `/api`, and upstream status. `/api/products` and `/api/inventory` go to inventory:8000; `/api/orders` to orders:8000; other routes to frontend:80. API unknown routes must return JSON 404, never SPA HTML. Each FastAPI service exposes GET /health (200 when its DB connection works, 503 otherwise). Gateway may expose /health; frontend /health must be an explicit 200 static route. No CORS required.

Paths/owners: platform owns compose.yaml, gateway/, .env.example, scripts/; data owns database/; inventory owns backend/inventory-service/; orders owns backend/order-service/; frontend owns frontend/, docs/prototype-map.md, docs/evidence/ui/. QA owns tests/integration/, tests/e2e/, docs/evidence/qa/. Master owns root coordination/docs until explicit documentation handoff. No root dependency lock needed. Python services use requirements.txt with exact versions plus separate test requirements. Docker runs Python 3.12; local Python is 3.14, so use container checks if incompatible. Frontend owns package-lock.json.

Environment: MYSQL_DATABASE=shadecraft, MYSQL_ROOT_PASSWORD, INVENTORY_DB_PASSWORD, ORDERS_DB_PASSWORD; service env DB_HOST=db, DB_PORT=3306, DB_NAME=${MYSQL_DATABASE}, DB_USER=inventory_app or orders_app, DB_PASSWORD from respective secret. Orders INVENTORY_BASE_URL=http://inventory:8000, INVENTORY_TIMEOUT_SECONDS=3. Platform startup init invokes database/init.sh, which applies database/migrations/001_schema.sql then database/seeds/001_products.sql and grants. SQL files may use selected database (no fixed database name). No runtime root. Inventory SELECT categories/products only. Orders SELECT products/categories and SELECT/INSERT on customer/order/item/shipping/payment tables, UPDATE products.available_quantity only. No runtime schema privileges. Credentials live only in ignored .env / external test env file; example contains placeholders. No raw payment fields, no body logging. No fixed container names or external volumes; project scoped db_data volume. Tests use project sc_accept_20261213, host 18080; fresh restart verification uses separate sc_fresh_20261213 at 18081.

## SQL schema

All seven tables use InnoDB and timestamps created_at DEFAULT CURRENT_TIMESTAMP. Integer unsigned IDs AUTO_INCREMENT primary keys except order_items may use composite key (order_id,product_id). Foreign keys and indexes required. Monetary fields DECIMAL(12,2), checks nonnegative; integer quantities checks nonnegative stock / positive ordered quantity.

* categories: id, name VARCHAR(100) UNIQUE.
* products: id, category_id FK categories, sku VARCHAR(64) UNIQUE, name VARCHAR(200), description TEXT, image_url VARCHAR(500), specifications JSON object of string values, price DECIMAL(12,2), available_quantity INT.
* customers: id, first_name VARCHAR(100), last_name VARCHAR(100), email VARCHAR(254), phone VARCHAR(30).
* orders: id, customer_id FK customers, confirmation_number VARCHAR(64) UNIQUE, status VARCHAR(30) (`CONFIRMED`), subtotal, shipping_cost, tax, total DECIMAL(12,2), created_at.
* order_items: order_id FK orders, product_id FK products, quantity INT > 0, unit_price, line_total DECIMAL(12,2); UNIQUE(order_id,product_id).
* shipping_info: id, order_id UNIQUE FK orders, address VARCHAR(200), apartment VARCHAR(100) default '', city VARCHAR(100), state VARCHAR(100), zip_code VARCHAR(20), country VARCHAR(2).
* payments: id, order_id UNIQUE FK orders, payment_reference VARCHAR(64) UNIQUE, method VARCHAR(30), amount DECIMAL(12,2), status VARCHAR(30) (`SIMULATED`).

Catalog records exist only in SQL seeds and isolated fixtures. Image URLs refer to frontend public assets (frontend/data coordinate filenames). At least five products, preferably eight consistent with prototype and a final-unit product. Fresh DB has no orders. Init on empty data directory only; restart cannot reseed.

## JSON API

All money is JSON decimal strings with exactly two fractional digits. IDs/quantities JSON integers, not booleans, strings or fractional numbers. Unknown fields rejected on inputs. Cart persisted in localStorage as array of `{product_id,quantity}` only. Customer/shipping/payment live in memory only. Aggregate duplicates before checking the maximum normalized quantity (max 999 per product, max 100 input lines). Missing products 404. Strip surrounding strings and reject empty required fields. Validate email syntax; phone required, 7–30 characters; country two-letter uppercase, state nonempty, postal code 2–20 chars. No assumption of US-only ZIPs unless frontend country fixed to US and documented.

GET /api/products?name=patio returns 200 array; case-insensitive partial name; empty results []. Product example:
```json
{"id":1,"name":"Retractable Patio Awning","description":"Synthetic catalog description","category":"Residential","price":"899.99","available_quantity":8,"image_url":"/assets/product-1.png","specifications":{"Width":"12 ft"}}
```
GET /api/products/1 returns product, 404 if absent.

POST /api/inventory/check request and 200 response (shortages do not change status):
```json
{"items":[{"product_id":1,"quantity":2}]}
```
```json
{"available":false,"shortages":[{"product_id":1,"requested":2,"available":1}]}
```
Available response `{"available":true,"shortages":[]}`. Unknown product 404, invalid input 422. No writes.

POST /api/orders/quote accepts same items request. Response 200:
```json
{"lines":[{"product_id":1,"name":"Retractable Patio Awning","quantity":1,"unit_price":"899.99","line_total":"899.99"}],"subtotal":"899.99","shipping_cost":"49.99","tax":"67.50","total":"1017.48"}
```
Quote reads DB prices, no writes, no stock reservation. Python Decimal, ROUND_HALF_UP tax at aggregate subtotal * 0.075. Free shipping iff subtotal >=1000.00; otherwise 49.99. $100 subtotal => $157.49; $1000 => $1075.00. No client prices/totals accepted.

POST /api/orders request:
```json
{"customer":{"first_name":"Demo","last_name":"Customer","email":"demo@example.test","phone":"2025550100"},"shipping":{"address":"123 Test Street","apartment":"","city":"Columbus","state":"OH","zip_code":"43210","country":"US"},"items":[{"product_id":1,"quantity":1}],"payment_method":"DEMO_VISA"}
```
Allowlisted payment methods DEMO_VISA, DEMO_MASTERCARD, DEMO_DISCOVER. Response 201: quote fields plus opaque server `confirmation_number` and `payment_reference`. No success before commit. Status 409 for shortage, 503 dependency outage. Bounded inventory HTTP precheck before one explicit DB transaction. Lock product IDs ascending SELECT ... FOR UPDATE on one connection; recalculate locked prices; insert all five related record types; guarded stock updates with rowcount=1; commit once; rollback every precommit failure. No network calls while locked. UUID-based refs. A test-only injected Python callback or monkeypatch after first insert can prove rollback; NEVER a public failure header/endpoint/env switch. Shared DB coupling is intentional for atomicity.

Error envelope at top level, no nested error/detail:
```json
{"code":"INSUFFICIENT_STOCK","message":"Some items are no longer available.","details":{"shortages":[{"product_id":1,"requested":2,"available":1}]}}
```
Codes: VALIDATION_ERROR (422; optional details.fields list of {field,message}), PRODUCT_NOT_FOUND (404; details.product_ids array), INSUFFICIENT_STOCK (409; details.shortages), DEPENDENCY_UNAVAILABLE (503), INTERNAL_ERROR (500). No stack traces, SQL errors or sensitive inputs returned. Frontend tolerates safe message plus optional details; preserves cart on all failure responses/timeouts, never automatically resubmits an uncertain order. A successful order clears cart and refreshes catalog.

Prototype catalog/asset inventory: docs/evidence/A01/prototype-findings.json. Seed its eight names/prices with IDs 1–8 and /assets/product-{id}.png. Set product 8 stock to 1 for demonstrable low stock (documented departure from prototype stock 4); remaining seed quantities match references. Frontend copies those provided product assets without modifying Prototype/.
