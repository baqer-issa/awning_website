# ShadeCraft Awnings — Technical Architecture & Implementation Report

**Course**: CSE 5234 — Enterprise Distributed Computing (Autumn 2026)  
**Project Option**: Option 1 — Standardized E-Commerce Storefront with Atomic Order Processing  
**Student**: Baqer Almaarfawi  
**Status**: Draft prepared from verified implementation evidence (`docs/evidence/`). Student-owned reflection, review, and submission sections are explicitly marked `[STUDENT ACTION REQUIRED — DO NOT FABRICATE]`.

---

## 1. Executive Summary & Business Context

ShadeCraft Awnings is a local, containerized e-commerce storefront for standardized residential and commercial awnings. The system demonstrates a complete, verifiable customer journey—from browsing and searching live catalog inventory to multi-step checkout—backed by strict server-side pricing, ACID transaction guarantees, and concurrency control.

The primary engineering objective is to prove two observable outcomes with database-level evidence:
1. **Demonstrable Purchase**: A valid checkout atomically creates customer, order, line-item, shipping, and simulated payment records, decrements inventory stock exactly once, and returns an opaque confirmation number only after database commit.
2. **Demonstrable Rejection & Rollback**: An oversubscribed or stale cart (including two simultaneous buyers racing for the final unit) produces an HTTP `409 INSUFFICIENT_STOCK` conflict with zero partial database writes, while an injected mid-transaction failure rolls back all writes completely.

All catalog items, customer personas, support contact information, and payment methods are synthetic. No real payment credentials or personal customer data are collected.

---

## 2. Assumptions, Constraints & Scope Boundaries

| Domain | Binding Rule / Assumption |
| --- | --- |
| **Pricing & Shipping Simulation** | Free shipping when merchandise subtotal is `>= $1,000.00` (inclusive); otherwise flat `$49.99`. Tax is `7.5%` on merchandise subtotal, rounded `ROUND_HALF_UP` to two decimal places using Python `Decimal`. Reference checks: `$100.00` subtotal → `$157.49` total; `$1,000.00` subtotal → `$1,075.00` total. These are course simulation rules, not jurisdictional tax or freight rates. |
| **Simulated Payments** | Allowlisted mock payment methods only: `DEMO_VISA`, `DEMO_MASTERCARD`, `DEMO_DISCOVER`. No raw card numbers, CVVs, or expiration dates are collected or stored. |
| **Guest Checkout & Storage** | No user authentication. Browser `localStorage` stores **only** `[{product_id, quantity}]`. Customer, shipping, and payment selections live strictly in React component memory. |
| **Low-Stock Seed Departure** | Product 8 (`Pergola Retractable Canopy`, `$1,899.99`) is deliberately seeded with `available_quantity = 1` (vs. `4` in raw prototype text) so the final-unit purchase and two-tab `409` rejection are deterministically reproducible. |
| **Simulated Contact Form** | The `/contact` form validates inputs client-side and renders an accessible `[role="status"]` message explicitly stating that no message was transmitted. |
| **Baseline Preservation** | The starting repository contained an empty `.git` directory (`git status` exited `128`). Baseline integrity was preserved via a SHA-256 manifest in `docs/evidence/A01/initial-tree.json`. |

---

## 3. System Architecture & Microservices Design

### 3.1 Five-Service Container Topology

All five services run on a private Docker Compose network (`compose.yaml`). Only the `gateway` container binds a host loopback port (`127.0.0.1:${GATEWAY_PORT:-8080}:80`).

```mermaid
flowchart LR
    Browser["Browser (http://localhost:8080)"] --> Gateway["gateway\nNGINX 1.28-alpine\n:80 (host :8080)"]
    Gateway -- "/ (SPA)" --> Frontend["frontend\nReact 19 / Vite 6\nNGINX 1.27-alpine :80"]
    Gateway -- "/api/products\n/api/inventory" --> Inventory["inventory\nFastAPI 0.115\npython:3.12-slim :8000"]
    Gateway -- "/api/orders" --> Orders["orders\nFastAPI 0.115\npython:3.12-slim :8000"]
    Orders -- "HTTP precheck\n(3s timeout)" --> Inventory
    Inventory -- "inventory_app\n(SELECT only)" --> DB[("db\nMySQL 8.4 InnoDB :3306\nvolume: db_data")]
    Orders -- "orders_app\n(ACID tx + FOR UPDATE)" --> DB
```

### 3.2 Service Responsibilities & Internal Ports

| Service | Container Image | Internal Port | Health Endpoint | Core Responsibility |
| --- | --- | --- | --- | --- |
| `gateway` | `nginx:1.28-alpine` | `:80` | `GET /health` | Single browser entry point; path-preserving reverse proxy; JSON `404` for unknown `/api/*` paths; no CORS required. |
| `frontend` | `node:22-alpine` (build) → `nginx:1.27-alpine` | `:80` | `GET /health` | Static React 19 SPA with `try_files $uri $uri/ /index.html` fallback; relative `/api/...` calls only. |
| `inventory` | `python:3.12-slim` (non-root `appuser`) | `:8000` | `GET /health` | Read-only catalog listing, product lookup, case-insensitive name search, and batch availability checks. |
| `orders` | `python:3.12-slim` (non-root `app`) | `:8000` | `GET /health` | Strict Pydantic validation, duplicate aggregation, server-side quoting, bounded inventory precheck, and atomic checkout writes. |
| `db` | `mysql:8.4` | `:3306` | `mysql ... SELECT 1 FROM products LIMIT 1` | Persistent InnoDB storage (`db_data` named volume); one-time schema/seed/grant initialization via `database/init.sh`. |

### 3.3 REST API Contract Summary

Full JSON schemas and examples are frozen in [`docs/contracts.md`](contracts.md) (revision 1).

| Route | Upstream | Behavior & Status Codes |
| --- | --- | --- |
| `GET /api/products` | `inventory:8000` | Returns array of products with `price` as two-decimal string and `specifications` object. Optional `?name=` case-insensitive partial search. `200`. |
| `GET /api/products/{id}` | `inventory:8000` | Returns single product (`200`) or `PRODUCT_NOT_FOUND` (`404`). |
| `POST /api/inventory/check` | `inventory:8000` | Aggregates duplicate `product_id` lines, checks stock read-only, returns `{available, shortages}` (`200`), missing product (`404`), or `VALIDATION_ERROR` (`422`). |
| `POST /api/orders/quote` | `orders:8000` | Reads live DB prices, computes `Decimal` line totals, subtotal, shipping, tax, and total without DB writes (`200`), missing product (`404`), or invalid input (`422`). Rejects client-supplied prices/totals. |
| `POST /api/orders` | `orders:8000` | Validates payload, runs bounded inventory precheck, executes locked InnoDB transaction, returns `201` with `confirmation_number` and `payment_reference`. Conflicts return `409 INSUFFICIENT_STOCK`; dependency outages return `503 DEPENDENCY_UNAVAILABLE`. |

All error responses use a uniform top-level JSON envelope: `{"code": "...", "message": "...", "details": {...}}` with no stack traces, SQL errors, or sensitive inputs leaked.

### 3.4 AWS Cloud Architecture Mapping

For production cloud deployment under CSE 5234 architectural principles, each local Compose service maps directly to a managed AWS service:

| Local Compose Service | Managed AWS Target | Persistence, Networking & Ownership Notes |
| --- | --- | --- |
| `frontend` (React/Vite static SPA) | **AWS Amplify** (Hosting / CloudFront CDN) | Serves compiled static assets globally with SPA rewrite rules (`200 /index.html`); no server state. |
| `gateway` (NGINX reverse proxy) | **Amazon API Gateway** (HTTP/REST API) | Single public API entry point; routes `/api/products` and `/api/inventory` to the Inventory target group and `/api/orders` to the Orders target group via VPC Link; enforces payload size limits and uniform JSON error responses. |
| `inventory` & `orders` (FastAPI containers) | **Amazon ECS on AWS Fargate** | Stateless containerized tasks running in **private VPC subnets** with non-root container users, task-level IAM roles, and independent horizontal scaling. |
| `db` (MySQL 8.4 InnoDB + `db_data`) | **Amazon RDS for MySQL (8.4, Multi-AZ)** | Deployed in isolated **private DB subnets** reachable only from ECS security groups on port `3306`. Automated backups and Multi-AZ replication replace the local `db_data` Docker volume. |

- **Networking**: Only Amplify and API Gateway are internet-facing. ECS Fargate tasks and RDS reside in private subnets with strict security group rules (API Gateway VPC Link → ECS `:8000`; ECS → RDS `:3306`; `orders` → `inventory` via AWS Cloud Map internal service discovery).
- **Transaction Ownership**: `orders` retains sole write ownership of checkout tables and `products.available_quantity` in RDS, preserving single-database ACID atomicity without introducing distributed saga complexity.

### 3.5 Key Technology Tradeoffs

1. **Shared MySQL Database vs. Database-per-Service Saga**: Sharing one InnoDB schema intentionally couples `inventory` and `orders`, trading strict storage isolation for strong ACID consistency (`SELECT ... FOR UPDATE`) across five order tables and product stock without two-phase commit or eventual-consistency compensation logic.
2. **FastAPI + PyMySQL vs. Heavy ORM**: Explicit parameterized SQL via `PyMySQL` gives direct control over transaction boundaries, `SELECT ... FOR UPDATE` row locking order, and `cursor.rowcount == 1` guarded update checks.
3. **NGINX Single-Origin Gateway vs. Multi-Origin CORS**: Routing static SPA files and both APIs through `gateway:80` eliminates browser CORS complexity, mirrors API Gateway path routing, and ensures unknown `/api/*` requests never fall through to SPA HTML.

---

## 4. Database Schema & Least-Privilege Security

The database layer is separated into a versioned DDL migration (`database/migrations/001_schema.sql`), a synthetic catalog seed (`database/seeds/001_products.sql`), and an entrypoint-sourced bootstrap script (`database/init.sh`). The official `mysql:8.4` image executes `init.sh` **only** when `/var/lib/mysql` is empty, guaranteeing that container restarts preserve order and stock mutations without reseeding.

### 4.1 Relational Schema (7 InnoDB Tables)

| Table | Key Columns & Constraints |
| --- | --- |
| `categories` | `id` (PK), `name VARCHAR(100) UNIQUE`, `created_at` |
| `products` | `id` (PK), `category_id` (FK → `categories`), `sku UNIQUE`, `name` (indexed), `description`, `image_url`, `specifications JSON` (`CHECK JSON_TYPE = 'OBJECT'`), `price DECIMAL(12,2) CHECK (>= 0)`, `available_quantity INT CHECK (>= 0)` |
| `customers` | `id` (PK), `first_name`, `last_name`, `email` (indexed), `phone VARCHAR(30)`, `created_at` |
| `orders` | `id` (PK), `customer_id` (FK → `customers`), `confirmation_number UNIQUE`, `status CHECK (= 'CONFIRMED')`, `subtotal`, `shipping_cost`, `tax`, `total DECIMAL(12,2)` (`CHECK total = subtotal + shipping_cost + tax`), `created_at` (indexed) |
| `order_items` | Composite PK `(order_id, product_id)`, FKs to `orders` and `products`, `quantity INT CHECK (> 0)`, `unit_price`, `line_total DECIMAL(12,2)` (`CHECK line_total = unit_price * quantity`) |
| `shipping_info` | `id` (PK), `order_id UNIQUE` (FK → `orders`), `address`, `apartment`, `city`, `state`, `zip_code VARCHAR(20)`, `country VARCHAR(2)` |
| `payments` | `id` (PK), `order_id UNIQUE` (FK → `orders`), `payment_reference UNIQUE`, `method CHECK IN ('DEMO_VISA','DEMO_MASTERCARD','DEMO_DISCOVER')`, `amount DECIMAL(12,2) CHECK (>= 0)`, `status CHECK (= 'SIMULATED')` |

### 4.2 Seeded Catalog & Fresh State

`database/seeds/001_products.sql` seeds 2 categories (`Residential`, `Commercial`), 8 standardized awnings (`SC-001` through `SC-008`, with Product 8 `Pergola Retractable Canopy` at `available_quantity = 1`), and **zero** sample customers, orders, line items, shipping rows, or payments (verified in `docs/evidence/A04/master-db-inspection.txt`).

### 4.3 Least-Privilege Runtime Grants

| MySQL User | Granted Privileges (Scoped to `${MYSQL_DATABASE}`) | Explicit Restrictions |
| --- | --- | --- |
| `inventory_app@%` | `SELECT` on `categories`, `products` | No `INSERT`, `UPDATE`, `DELETE`, or DDL privileges. |
| `orders_app@%` | `SELECT` on `categories`, `products`; `UPDATE (available_quantity)` on `products`; `SELECT, INSERT` on `customers`, `orders`, `order_items`, `shipping_info`, `payments` | Cannot alter prices, SKUs, or schema; no `DELETE` or `DROP` privileges. |

---

## 5. Atomic ACID Checkout Procedure & Concurrency Control

The `POST /api/orders` handler in `backend/order-service/app/main.py` enforces a five-step checkout protocol:

1. **Strict Validation & Normalization**: Pydantic v2 models (`extra="forbid"`) reject unknown fields (including client-supplied prices/totals), empty carts, non-positive/fractional/boolean quantities, invalid emails/phones/countries, and non-allowlisted payment methods. Duplicate `product_id` lines are aggregated before enforcing the maximum per-product quantity (`999`), preventing duplicate lines from bypassing stock limits.
2. **Bounded Advisory Inventory Precheck**: Before opening a database connection, `orders` calls `POST http://inventory:8000/api/inventory/check` with a bounded timeout (`INVENTORY_TIMEOUT_SECONDS=3`). Shortages return `409 INSUFFICIENT_STOCK` and outages/timeouts return `503 DEPENDENCY_UNAVAILABLE` with zero DB writes.
3. **Single InnoDB Transaction & Ascending Lock Order**: On one database connection (`autocommit=False`), `orders` locks all requested product rows in **ascending `product_id` order** via `SELECT id, name, price, available_quantity FROM products WHERE id IN (...) ORDER BY id ASC FOR UPDATE`. Deterministic lock ordering prevents circular deadlocks. Zero network calls occur while locks are held.
4. **Locked Recalculation, Five-Table Inserts & Guarded Updates**: The service re-verifies every product exists and fits locked stock, recalculates totals from locked `DECIMAL` prices, inserts rows into `customers`, `orders`, `order_items`, `shipping_info`, and `payments` (with server-generated opaque UUID-based `SC-...` and `PAY-...` references), and executes a guarded stock decrement (`UPDATE products SET available_quantity = available_quantity - %s WHERE id = %s AND available_quantity >= %s`) verifying `cursor.rowcount == 1` for every product.
5. **Single Commit or Full Rollback**: Only after all inserts and guarded updates succeed does the transaction commit and return `201`. Any exception before commit triggers an immediate `ROLLBACK` and returns a sanitized error envelope.

### 5.1 Rollback & Contention Verification (Real MySQL 8.4)

Verified directly against MySQL 8.4 (`docs/evidence/C05/real-mysql-verification.json`):
- **Mid-Transaction Rollback**: A test-only injected hook raised an exception after the first write. Response was `500 INTERNAL_ERROR` (`"The request could not be completed."`), row counts across `customers`, `orders`, `order_items`, `shipping_info`, and `payments` remained `0 → 0`, and Product 8 stock remained `1 → 1`.
- **Concurrent Final-Unit Contention**: Two synchronized threads raced to purchase the final unit of Product 8 (`available_quantity = 1`). Observed HTTP statuses sorted: `[201, 409]`. Exactly one order (`SC-9D4FCD22A781`, total `$2,042.49`) was committed across all five tables (`0 → 1`), the second buyer received `409 INSUFFICIENT_STOCK` (`requested: 1, available: 0`), and final Product 8 stock was `0`.

---

## 6. Frontend Design & Prototype Fidelity

### 6.1 Prototype Inventory & Token Extraction

All **678 Figma-exported PNG layers** across 20 folders under `Prototype/` were opened, inventoried, and mapped 1-to-1 in [`docs/prototype-map.md`](prototype-map.md) (exact `678/678` set equality verified in A01). Supplied product and lifestyle imagery was copied into `frontend/public/assets/` without modifying `Prototype/`.

- **Extracted Palette** (`frontend/src/styles.css`): Deep architectural green (`#183d32`), warm cream background (`#f8f6f1`), sand surface (`#e8dfd0`), charcoal body text (`#242923`), muted secondary text (`#68716a`), hairline border (`#d8dcd3`), and terracotta accent (`#8c472b`).
- **Typography**: Clean sans-serif stack (`Arial, Helvetica, sans-serif`) adopted as a documented fallback because raw PNG layer exports did not include font metadata.

### 6.2 Documented Departures & Assumptions

1. **Inferred Layout Composition**: Because `Prototype/` supplied individual layer PNGs without full-page composite screenshots or x/y coordinates, page grids and section spacing were reconstructed from layer dimensions and visual hierarchy.
2. **WCAG AA Contrast Adjustment**: The `.eyebrow` terracotta color was darkened slightly (`#a65c3d` → `#8c472b`) to satisfy WCAG AA `>= 4.5:1` contrast against both `#f8f6f1` and `#e8dfd0`.
3. **Simulated Checkout & Contact Controls**: Raw payment card fields were replaced with allowlisted mock payment radio buttons (`DEMO_VISA`, `DEMO_MASTERCARD`, `DEMO_DISCOVER`). The `/contact` form displays an explicit `[role="status"]` banner stating no message was sent.

### 6.3 Responsive & Visual Verification

Playwright Chromium audits (`docs/evidence/E02/results.json`, `docs/evidence/E02/two-tab-and-visual-audit.md`) tested Desktop (`1440×900`) and Mobile (`390×844`) viewports across `/`, `/shop`, `/products/8`, `/about`, `/contact`, `/cart`, and `/checkout`:
- **Zero horizontal overflow** (`scrollWidth <= innerWidth`) across all 10 desktop/mobile captures.
- **Zero broken images** (`brokenImgs: 0`) across all routes.
- **Zero JavaScript console or page errors** (`errors: []`).
- **Two-Tab Browser Demo**: Tab 1 purchased the final unit of Product 8 (`201`, Confirmation `SC-94FFD42D7DBA`, cart cleared); Tab 2 submitted its stale cart and received `409 INSUFFICIENT_STOCK`, preserving `localStorage` cart `[{"product_id":8,"quantity":1}]` and displaying an accessible recovery alert identifying `"Pergola Retractable Canopy"` with `0` available.

---

## 7. Development Process, Verification & Review Findings

### 7.1 Multi-Agent Development Process

Development followed the 24-feature checklist in `AGENTS.md` with frozen contracts (`docs/contracts.md` rev. 1), strict single-writer path ownership, and independent master verification before any feature was accepted on the persistent board (`tools/loop.py` / `docs/orchestration.json`). Initial bootstrap and foundational features (A01, A04, B01) were executed via OpenAI Codex; following a session usage limit, execution was cleanly handed off to Google Antigravity Master Orchestrator for C01–E05 after reconciling live Docker state and repository diffs.

### 7.2 Actual Verified Test Results

All results below reflect real commands executed against the repository and isolated Docker stacks (`sc_accept_20261213` on `:18080`, `sc_fresh_20261213` on `:18081`):

| Scope / Feature | Exact Command Executed | Exit Code | Observed Result | Evidence Path |
| --- | --- | --- | --- | --- |
| **A01** Baseline & PNG Map | `python3 -B tools/test_loop.py` + 678-PNG set equality check | `0` | 2 scheduler tests passed; `678/678` PNGs mapped | `docs/evidence/A01/prototype-inventory.json`, `docs/prototype-map.md` |
| **A02** Combined 5-Service Boot | `docker compose -p sc_accept_20261213 --env-file /tmp/shadecraft-qa.env up -d --build && docker compose ... ps` | `0` | All 5 services (`db`, `inventory`, `orders`, `frontend`, `gateway`) Up `(healthy)` | `docs/evidence/A02/master-boot-verification.md` |
| **A03** NGINX Gateway & SPA | HTTP checks + Chromium direct refresh on `http://127.0.0.1:18080` | `0` | `/health` 200, `/shop` direct refresh 200 HTML, `/api/products` 200 JSON, `/api/unknown` 404 JSON | `docs/evidence/A03/master-verification.md` |
| **A04** Database Init & Persistence | `python3 -m unittest discover -s database/tests` + live MySQL 8.4.13 inspection & restart | `0` | 3 offline tests OK; 7 InnoDB tables, 8 products, 0 orders; stock mutation survived restart without reseeding | `docs/evidence/A04/offline-checks.txt`, `master-db-inspection.txt`, `restart-after.txt` |
| **B01–B02** Inventory Service | `backend/inventory-service/.venv/bin/pytest -v` | `0` | **31 passed** in 0.54s (listing, lookup, search, batch check, duplicate aggregation, 404/422/503) | `docs/evidence/B02/pytest.txt`, `master-verification.md` |
| **C01–C05** Order Service | `backend/order-service/.venv/bin/pytest -v` + real MySQL C05 script | `0` | **67 passed** in 0.59s; real MySQL rollback (`0→0`, stock `1→1`) & 2-thread contention (`[201, 409]`, stock `0`) passed | `docs/evidence/C05/pytest.txt`, `real-mysql-verification.json` |
| **B03–B05, D01–D05** Frontend Build & Flows | `cd frontend && npm run build` + live Playwright checks | `0` | TypeScript + Vite build clean; live DB price update refresh, cart localStorage `{product_id,quantity}` & reconciliation, checkout validation, quote refresh, 201 confirmation, 409/503 recovery, About/Contact verified | `docs/evidence/B04/master-verification.md`, `D01`–`D05`, `B05`, `docs/evidence/ui/*.png` |
| **E01** Independent Integration Suite | `BASE_URL=http://127.0.0.1:18080 backend/order-service/.venv/bin/pytest -v tests/integration/` | `0` | **30 passed** in 0.23s through NGINX gateway against real MySQL | `docs/evidence/E01/integration-pytest.txt` |
| **E02** Two-Tab Demo & Visual Audit | Live Playwright audit on `http://127.0.0.1:18080` (1440px & 390px) | `0` | 0 overflow, 0 broken images, 0 JS errors; Tab 1 `201` (`SC-94FFD42D7DBA`), Tab 2 `409` cart preserved | `docs/evidence/E02/two-tab-and-visual-audit.md`, `results.json`, `docs/evidence/ui/E02-*.png` |
| **E03** Fresh Stack & Restart Persistence | Fresh isolated project `sc_fresh_20261213` on `:18081`, purchase Product 8, restart stack | `0` | All 5 services healthy; order `SC-A15FB6C977D9` (`$2,042.49`) and Product 8 stock `0` survived restart | `docs/evidence/E03/fresh-boot-and-restart.txt` |

### 7.3 Review Findings, Corrections & Retests

1. **MySQL Init Mount Alignment (A02/A04)**: Early platform wiring mounted `migrations/` and `seeds/` separately, whereas `database/init.sh` required sourcing by the official MySQL entrypoint from `/docker-entrypoint-initdb.d`. Master coordinated Platform and Data to unify on `./database:/docker-entrypoint-initdb.d:ro` with non-executable `init.sh` (`0644`); retested on fresh MySQL 8.4 and passed.
2. **Database Identifier Regex Mismatch (A02)**: Master review caught that `scripts/create-env.py` initially permitted leading digits/underscores or >64 characters in `MYSQL_DATABASE`, which `database/init.sh` rejected. Aligned `create-env.py` to `[A-Za-z][A-Za-z0-9_]{0,63}` and retested.
3. **TestClient Sandbox Hang (B01/C01)**: Running `pytest` inside a restricted sandbox caused Starlette `TestClient` hangs; running in the standard escalated environment completed cleanly (`31 passed` in 0.54s; `67 passed` in 0.59s).
4. **Eyebrow Text Contrast (E02)**: Darkened `.eyebrow` terracotta from `#a65c3d` to `#8c472b` to meet WCAG AA `>= 4.5:1` contrast on cream and sand backgrounds, then rebuilt and re-verified screenshots.

---

## 8. AI Usage Disclosure & Provenance

AI coding agents were used under structured multi-role orchestration to implement, test, and document the codebase:
- **OpenAI Codex**: Repository baseline discovery, contract freezing (`docs/contracts.md`), initial platform/database/inventory implementation (A01, A04, B01).
- **Google Antigravity (Master & Leaf Specialist Agents)**: Continuation after handoff for Order Service (C01–C05), Inventory batch checks (B02), React Frontend (B03–B05, D01–D05), Independent QA Integration & Visual Audits (E01–E03), and Documentation (E04–E05).
- **Chronological Log**: Every build-phase prompt, delegation, review finding, and tool execution is recorded in [`docs/prompt-log.md`](prompt-log.md), with verbatim task prompts archived under `docs/prompts/`.
- **Unrecovered Prior Prompts**: Historical Figma AI and ChatGPT prompts used to generate the initial `Prototype/` assets before this build were not present in the workspace and were **not** reconstructed from memory.

---

## 9. Known Limitations & Remaining Student Actions

### 9.1 Technical & Evidence Notes
- `docs/evidence/E01/db-before-after.txt` contains only section headers (`=== DB BEFORE E01 ===` / `=== DB AFTER E01 ===`) without captured MySQL table output; however, full before/after database evidence for fresh schema, rollback, contention, and restart persistence is captured in `docs/evidence/A04/master-db-inspection.txt`, `docs/evidence/C05/real-mysql-verification.json`, and `docs/evidence/E03/fresh-boot-and-restart.txt`.
- Because `.git` was empty at baseline, version control history is not yet initialized or pushed to a remote repository.

### 9.2 Student-Owned Actions Required Before Final Submission

> **`[STUDENT ACTION REQUIRED — DO NOT FABRICATE]`**
>
> 1. **Personal Reflection & Lessons Learned**: Add Baqer Almaarfawi's own reflection on architecture tradeoffs, concurrency testing, and AI-assisted development workflow.
> 2. **Individual Code & Report Review**: Review all generated code, documentation, and evidence files to confirm accuracy and personal authorship accountability.
> 3. **Recover Prior Figma AI / ChatGPT Prompt Transcripts**: Export and append the original pre-build Figma AI and ChatGPT conversations to `docs/prompt-log.md` (do not reconstruct from memory).
> 4. **Record 5–8 Minute Demo Video**: Follow the demo outline in `docs/demo.md` (E05) to record the live storefront, two-tab purchase/rejection race, and MySQL before/after verification.
> 5. **GitHub Repository & Coursework Submission**: Initialize/push the repository (ensuring `.env` remains untracked), verify grader access to the GitHub link and video recording, and submit via the course portal.

---

## 10. References & Citations

Full versioned citations for all frameworks, libraries, container base images, design assets, and AI orchestration tools are maintained in [`docs/sources.md`](sources.md).
