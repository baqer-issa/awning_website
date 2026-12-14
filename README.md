# ShadeCraft Awnings

**CSE 5234 — Autumn 2026, Option 1**  
Local synthetic e-commerce storefront for standardized residential and commercial awnings, built with a five-service Docker Compose architecture (NGINX, React/TypeScript/Vite, two FastAPI microservices, and MySQL 8.4 InnoDB).

> **Academic & Simulation Disclaimer**: All catalog items, customer records, support contacts (`support@shadecraft.example`, `(800) 555-0142`), and payment methods (`DEMO_VISA`, `DEMO_MASTERCARD`, `DEMO_DISCOVER`) are synthetic. No real payment card details are collected or processed. The contact form is simulated and transmits no messages. Shipping ($49.99 under $1,000.00; free at $1,000.00 and above, inclusive) and tax (7.5% on merchandise subtotal, `ROUND_HALF_UP` to cents) are course simulation rules, not jurisdictional tax or freight claims.

---

## Prerequisites

- **Docker Engine** and **Docker Compose v2** (`docker compose`)
- **Python 3.10+** (used by `scripts/create-env.py` to generate local `.env` credentials without printing secrets)
- **Available local port**: `8080` (default gateway port), plus `18080`/`18081` if running isolated test stacks
- **Optional (host-side tests/builds)**: Node.js 22+ & npm (for `frontend/`), Python 3.12 virtual environments (`.venv`) for running `pytest` outside containers

---

## Quickstart

Run all commands from the repository root:

```bash
# 1. Generate a local ignored .env file with unique random DB passwords (mode 0600; secrets are not printed)
python3 scripts/create-env.py

# 2. Build images and start all five services
docker compose up -d --build

# 3. Confirm all five services report (healthy)
docker compose ps
```

> Alternative manual setup: `cp .env.example .env` and replace every `REPLACE_WITH_RANDOM_*` placeholder with a distinct locally generated password. Never commit `.env` to Git (it is listed in `.gitignore`).

### Verify the Running Application

```bash
# Gateway health (expects HTTP 200 JSON)
curl -f http://localhost:8080/health

# Live catalog through NGINX -> inventory service (expects 8 seeded awnings)
curl -f http://localhost:8080/api/products

# Unknown API route returns JSON 404 (never SPA HTML)
curl -i http://localhost:8080/api/unknown
```

Open **`http://localhost:8080`** in your browser, navigate to `/shop`, and perform a direct browser refresh on `http://localhost:8080/shop` to confirm NGINX SPA fallback works.

---

## Architecture Overview

ShadeCraft uses five Docker Compose services connected on a private default bridge network. Only `gateway` binds a host port (`127.0.0.1:${GATEWAY_PORT:-8080}:80`).

| Service | Tech Stack / Image | Internal Port | Responsibility |
| --- | --- | --- | --- |
| `gateway` | NGINX (`nginx:1.28-alpine`) | `:80` (host `:8080`) | Single browser entry point. Proxies `/api/products` & `/api/inventory` to `inventory:8000`, `/api/orders` to `orders:8000`, returns JSON `404` for unknown `/api/*` routes, and forwards all other paths to `frontend:80`. Preserves API paths and upstream status codes. |
| `frontend` | React 19, TypeScript 5.7, Vite 6 (`nginx:1.27-alpine`) | `:80` | Serves the compiled responsive SPA with `try_files $uri $uri/ /index.html` fallback and static `/health` route. Calls relative `/api/...` URLs only. |
| `inventory` | FastAPI 0.115, PyMySQL (`python:3.12-slim`) | `:8000` | Read-only catalog listing, ID lookup, case-insensitive name search (`GET /api/products`, `GET /api/products/{id}`), and batch stock checks (`POST /api/inventory/check`). |
| `orders` | FastAPI 0.115, PyMySQL (`python:3.12-slim`) | `:8000` | Request validation, duplicate product aggregation, server-side `Decimal` quoting (`POST /api/orders/quote`), bounded-timeout inventory precheck, and atomic checkout writes (`POST /api/orders`). |
| `db` | MySQL 8.4 InnoDB (`mysql:8.4`) | `:3306` | Stores all seven relational tables in a project-scoped named volume (`db_data`). Applies `database/migrations/001_schema.sql`, `database/seeds/001_products.sql`, and least-privilege grants once via `database/init.sh` on an empty volume. |

### Security & Transaction Ownership

- **Non-root least-privilege DB accounts**:
  - `inventory_app`: `SELECT` on `categories` and `products` only.
  - `orders_app`: `SELECT` on `categories` and `products`, column-scoped `UPDATE (available_quantity)` on `products`, and `SELECT, INSERT` on `customers`, `orders`, `order_items`, `shipping_info`, and `payments`.
  - No runtime service connects as MySQL `root`, and neither service has DDL/schema privileges.
- **Intentional shared-database coupling**: `inventory` and `orders` share the MySQL 8.4 schema so `orders` can execute a single ACID InnoDB transaction (`SELECT ... FOR UPDATE` in ascending `product_id` order, server-side price recalculation, five-table inserts, and guarded stock decrements with `rowcount == 1`) without distributed two-phase commit complexity.

---

## Running Tests

### 1. Database Initialization Unit Tests

```bash
python3 -m unittest discover -s database/tests -p 'test_*.py' -v
```

### 2. Backend Microservice Unit Tests

```bash
# Inventory service unit tests (31 tests)
backend/inventory-service/.venv/bin/pytest -v backend/inventory-service/tests

# Order service unit tests (67 tests: validation, pricing/quote, precheck, atomic checkout, rollback & contention)
backend/order-service/.venv/bin/pytest -v backend/order-service/tests
```

*(If `.venv` is not yet created locally, create it with Python 3.12 and install `requirements-test.txt` in each service directory, or run `pytest` inside the corresponding container image.)*

### 3. Live End-to-End Integration Suite (via NGINX Gateway)

Start an isolated Compose project (for example, `sc_accept_20261213` on port `18080`) with a freshly seeded database, then run:

```bash
BASE_URL=http://127.0.0.1:18080 backend/order-service/.venv/bin/pytest -v tests/integration/
```

See [`tests/integration/README.md`](tests/integration/README.md) for environment variables (`BASE_URL`, `CONTENTION_PRODUCT_ID`, `INTEGRATION_HTTP_TIMEOUT`).

### 4. Frontend TypeScript & Production Build Check

```bash
cd frontend && npm ci && npm run build
```

---

## Database Inspection Commands

Inspect tables, seeded products, stock counts, and recorded orders without exposing passwords in shell history:

```bash
# Show tables, stock counts, and entity row counts
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SHOW TABLES;
  SELECT id, sku, name, price, available_quantity FROM products ORDER BY id;
  SELECT '\''customers'\'' AS entity, COUNT(*) AS row_count FROM customers
  UNION ALL SELECT '\''orders'\'', COUNT(*) FROM orders
  UNION ALL SELECT '\''order_items'\'', COUNT(*) FROM order_items
  UNION ALL SELECT '\''shipping_info'\'', COUNT(*) FROM shipping_info
  UNION ALL SELECT '\''payments'\'', COUNT(*) FROM payments;
"'

# Inspect joined order details after a purchase
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SELECT o.confirmation_number, o.status, o.subtotal, o.shipping_cost, o.tax, o.total,
         c.email, p.method, p.payment_reference, oi.product_id, oi.quantity, oi.unit_price
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN payments p ON p.order_id = o.id
  JOIN order_items oi ON oi.order_id = o.id
  ORDER BY o.id DESC;
"'
```

---

## Stopping & Persistence Warning

```bash
# Safe stop: stops and removes containers while PRESERVING the db_data volume
docker compose down

# Restart later: existing orders and decremented stock survive without reseeding
docker compose up -d
```

> **WARNING — Data Preservation**: **Never run `docker compose down -v`** on the primary project unless you intentionally want to wipe the `db_data` MySQL volume and re-initialize from scratch. For disposable tests, always use a separate Compose project name (`-p <project_name>`) and separate `--env-file`.

---

## Key Project Files & Documentation

- [`compose.yaml`](compose.yaml), [`.env.example`](.env.example), [`scripts/create-env.py`](scripts/create-env.py) — Orchestration and secret generation
- [`gateway/nginx.conf`](gateway/nginx.conf) — Reverse proxy and API routing rules
- [`database/migrations/001_schema.sql`](database/migrations/001_schema.sql), [`database/seeds/001_products.sql`](database/seeds/001_products.sql), [`database/init.sh`](database/init.sh) — Schema, synthetic catalog seed, and least-privilege grants
- [`docs/contracts.md`](docs/contracts.md) — Frozen API, schema, and runtime interface contract (revision 1)
- [`docs/report.md`](docs/report.md) — Academic report draft (CSE 5234 Option 1)
- [`docs/sources.md`](docs/sources.md) — Frameworks, base images, design assets, and AI provenance citations
- [`docs/prompt-log.md`](docs/prompt-log.md) — Chronological prompt and tool log
- [`docs/prototype-map.md`](docs/prototype-map.md) — Complete 678-layer Figma PNG inventory and route mapping
- [`docs/evidence/`](docs/evidence/) — Verified test outputs, database snapshots, and responsive browser screenshots
