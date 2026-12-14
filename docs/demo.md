# ShadeCraft Awnings — Live Demonstration Script & Recording Guide

**Course**: CSE 5234 — Enterprise Distributed Computing (Autumn 2026)  
**Project Option**: Option 1 — Standardized E-Commerce Storefront with Atomic Order Processing  
**Presenter**: Baqer Almaarfawi  
**Target Duration**: **6 minutes 45 seconds** (comfortably within the **5–8 minute** requirement)

> **Privacy & Academic Integrity Reminder**: Keep `.env`, database passwords, and personal browser tabs **off screen** during recording. Use only synthetic customer data (e.g., `demo1@example.test`, `demo2@example.test`, `2025550100`, `123 Test Street, Columbus, OH 43210`) and allowlisted mock payment methods (`DEMO_VISA`, `DEMO_MASTERCARD`, `DEMO_DISCOVER`).

---

## 1. Pre-Recording Setup Checklist (5 Minutes Before Recording)

Run all terminal commands from the repository root (`/home/baqer/Downloads/ShadeCraft-Orchestrator` or your local clone path).

### Step 1 — Ensure `.env` exists and boot the 5-service stack

```bash
# Only if .env does not already exist (creates .env with mode 0600; prints no secrets)
[ -f .env ] || python3 scripts/create-env.py

# Build and start all five services
docker compose up -d --build

# Wait until all 5 services report (healthy)
docker compose ps
```

Expected: `db`, `inventory`, `orders`, `frontend`, and `gateway` all show `Up ... (healthy)`.

### Step 2 — Verify clean initial database state (Product 8 stock = 1, 0 orders)

```bash
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SELECT id, sku, name, price, available_quantity FROM products WHERE id = 8;
  SELECT '\''customers'\'' AS entity, COUNT(*) AS row_count FROM customers
  UNION ALL SELECT '\''orders'\'', COUNT(*) FROM orders
  UNION ALL SELECT '\''order_items'\'', COUNT(*) FROM order_items
  UNION ALL SELECT '\''shipping_info'\'', COUNT(*) FROM shipping_info
  UNION ALL SELECT '\''payments'\'', COUNT(*) FROM payments;
"'
```

Expected:
- Product `8` (`SC-008`, `Pergola Retractable Canopy`, `$1,899.99`) has `available_quantity = 1`.
- All five transactional tables (`customers`, `orders`, `order_items`, `shipping_info`, `payments`) have `row_count = 0`.
- *(If a previous test run already consumed Product 8, run the clean retake reset in Section 3 before recording.)*

### Step 3 — Arrange screen layout & pre-stage Browser Session 2

1. **Left half of screen — Session 1 (Normal browser window)**: Open `http://localhost:8080`. Clear site storage if needed so `Bag (0)` is empty.
2. **Right half of screen — Session 2 (Incognito / Private browser window)**: Open `http://localhost:8080/products/8` in a **separate Incognito/Private window** (so its `localStorage` cart is isolated from Session 1).
   - Add **Pergola Retractable Canopy** (`Product 8`) to cart.
   - Click through **Cart -> Checkout -> Step 1 (Contact)** using synthetic Buyer 2 data (`Jordan`, `Taylor`, `tab2@example.test`, `2025550199`) -> **Step 2 (Shipping)** (`456 Oak Ave`, `Columbus`, `OH`, `43210`, `US`) -> **Step 3 (Review & Payment)** with `DEMO_MASTERCARD` selected.
   - **Stop on Step 3** (do **not** click `Place Order` yet). Keep this window visible or ready to focus at `3:15`.
3. **Bottom or second workspace — Terminal window**: Ready for `docker compose ps`, password-safe MySQL queries, and `docker compose restart`. Make sure `.env` is **not** open in any editor tab or terminal scrollback.

---

## 2. Minute-by-Minute Walkthrough (6:45 Total)

### `0:00–0:45` — Architecture & Running Stack (45s)

- **On screen**: Terminal running `docker compose ps`, then Browser Session 1 on `http://localhost:8080`.
- **Actions**:
  1. Run `docker compose ps` to show all five healthy containers (`gateway`, `frontend`, `inventory`, `orders`, `db`).
  2. Briefly scroll the **Home** page at desktop width (`1440px`), then toggle DevTools responsive mode (`390px` mobile width) to show clean layout and navigation with zero horizontal overflow.
  3. Click **About Us** (`/about`) to highlight mission, strategy, and fictional leadership, then **Contact Us** (`/contact`) and submit a quick test message to show the explicit disclosure banner confirming **no message was transmitted**.
- **Talking points**:
  - *"ShadeCraft Awnings runs as five Docker Compose services behind a single NGINX gateway on `localhost:8080`: React/Vite frontend, read-only Inventory FastAPI service, write-owning Orders FastAPI service, and MySQL 8.4 InnoDB."*
  - *"All catalog items, contacts, and payment methods are synthetic."*

---

### `0:45–1:45` — Live Catalog, Search & NGINX SPA Fallback (60s)

- **On screen**: Browser Session 1 navigating `/shop` and `/products/8`.
- **Actions**:
  1. Click **Shop** (`/shop`) to load all 8 seeded awnings from live MySQL via `GET /api/products`.
  2. Type `Pergola` into the search bar (invoking `GET /api/products?name=Pergola`) and click category filter pills (`Residential` / `Commercial` / `All`) to show live filtering.
  3. Perform a **direct browser refresh** (`F5` / `Ctrl+R`) while on `http://localhost:8080/shop` to prove NGINX SPA fallback returns HTTP `200` React HTML (whereas unknown `/api/*` routes return JSON `404`).
  4. Click **Pergola Retractable Canopy** (`/products/8`) and point out the price (`$1,899.99`) and low-stock badge **`Only 1 left`**.
- **Talking points**:
  - *"Every product price and stock count comes directly from MySQL through the NGINX gateway. Product 8 is intentionally seeded with 1 unit remaining so we can demonstrate both a real purchase and a real stock-conflict rejection."*

---

### `1:45–3:15` — Successful Purchase in Session 1 (90s)

- **On screen**: Browser Session 1 (`/products/8` -> `/cart` -> `/checkout` -> Confirmation).
- **Actions**:
  1. On `/products/8`, click **Add to Cart** and open `/cart`. Note that browser `localStorage` stores only `[{"product_id": 8, "quantity": 1}]` (no customer or payment data).
  2. Click **Proceed to Checkout**:
     - **Step 1 (Contact)**: Briefly click **Next** with empty/invalid fields to show accessible inline validation blocking progress, then enter synthetic Buyer 1 details (`Alex`, `Rivera`, `tab1@example.test`, `2025550100`).
     - **Step 2 (Shipping)**: Enter `123 Test Street`, `Columbus`, `OH`, `43210`, `US` and click **Next** (optionally click **Back** and **Next** to show values preserved in React memory).
     - **Step 3 (Review & Payment)**: Highlight the server-calculated quote from `POST /api/orders/quote`:
       - Subtotal: **`$1,899.99`**
       - Shipping: **`$0.00`** (free shipping threshold `>= $1,000.00` inclusive)
       - Tax (`7.5%`, `ROUND_HALF_UP`): **`$142.50`**
       - Total: **`$2,042.49`**
     - Select allowlisted simulated payment method **`DEMO_VISA`** (no raw card fields).
  3. Click **`Place Order`** (button disables while pending to prevent double submission).
  4. Show the HTTP `201` **Order Confirmation** screen with server-generated `SC-...` confirmation number, `PAY-...` payment reference, and header badge reset to **`Bag (0)`**.
- **Talking points**:
  - *"Totals are never trusted from the browser. `POST /api/orders` runs a bounded inventory precheck, then opens a single InnoDB transaction, locks requested products in ascending ID order with `SELECT ... FOR UPDATE`, inserts all five order tables, decrements stock with a guarded update, and commits before returning `201`."*

---

### `3:15–4:30` — Demonstrable Stock Rejection in Session 2 (75s)

- **On screen**: Focus Browser Session 2 (Incognito window already staged on Checkout Step 3 for Product 8).
- **Actions**:
  1. Point out that Session 2 added Product 8 **before** Session 1 completed checkout, so its review screen still reflects the stale cart (`Pergola Retractable Canopy × 1`).
  2. Click **`Place Order`** in Session 2.
  3. Show the immediate HTTP `409 INSUFFICIENT_STOCK` recovery banner identifying **`"Pergola Retractable Canopy"`** with **`0` available**.
  4. Show that Session 2's cart is **preserved** (never wiped on error, never silently retried) and click the one-click **`Remove unavailable item`** recovery control (or show the preserved cart badge).
- **Talking points**:
  - *"When the second buyer attempts to purchase the same final unit, the server rejects the order with HTTP `409 INSUFFICIENT_STOCK`, writes zero database rows, preserves the customer's cart, and tells them exactly which item ran out and how many remain."*

---

### `4:30–5:30` — Live MySQL 8.4 Database Evidence (60s)

- **On screen**: Terminal running password-safe `docker compose exec -T db` queries.
- **Actions**: Run both queries below:

```bash
# 1. Confirm Product 8 stock is 0 and exactly 1 row exists in each order table
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SELECT id, sku, name, available_quantity FROM products WHERE id = 8;
  SELECT '\''customers'\'' AS entity, COUNT(*) AS row_count FROM customers
  UNION ALL SELECT '\''orders'\'', COUNT(*) FROM orders
  UNION ALL SELECT '\''order_items'\'', COUNT(*) FROM order_items
  UNION ALL SELECT '\''shipping_info'\'', COUNT(*) FROM shipping_info
  UNION ALL SELECT '\''payments'\'', COUNT(*) FROM payments;
"'

# 2. Show the joined confirmed order across customers, orders, order_items, shipping_info, and payments
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SELECT o.confirmation_number, o.status, o.subtotal, o.shipping_cost, o.tax, o.total,
         c.email, s.city, s.state, p.method, p.payment_reference, oi.product_id, oi.quantity
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN shipping_info s ON s.order_id = o.id
  JOIN payments p ON p.order_id = o.id
  JOIN order_items oi ON oi.order_id = o.id
  ORDER BY o.id DESC;
"'
```

- **Talking points**:
  - *"MySQL confirms the exact ACID outcome: Product 8 `available_quantity` is `0`, there is exactly `1` row in each of `customers`, `orders`, `order_items`, `shipping_info`, and `payments` matching Session 1's `SC-...` confirmation and `$2,042.49` total, and zero partial records from Session 2's rejected checkout."*
  - *"Runtime services never connect as MySQL `root`: `inventory_app` has `SELECT`-only access and `orders_app` has narrowly scoped `INSERT` plus `UPDATE(available_quantity)` only."*

---

### `5:30–6:15` — Persistence Across Container Restart (45s)

- **On screen**: Terminal + Browser Session 1.
- **Actions**:
  1. Run `docker compose restart` in the terminal (wait ~10 seconds for containers to report healthy).
  2. Reload `http://localhost:8080/products/8` in Browser Session 1 and show the **`Currently unavailable`** state (confirming stock did not reset to `1`).
  3. Re-run the quick MySQL verification:

```bash
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SELECT confirmation_number, status, total FROM orders;
  SELECT id, available_quantity FROM products WHERE id = 8;
"'
```

- **Talking points**:
  - *"Because MySQL stores data in the named `db_data` volume and `database/init.sh` runs only on an empty data directory, restarting the stack preserves both the confirmed order and the decremented inventory without reseeding."*

---

### `6:15–6:45` — Automated Test & Concurrency Summary (30s)

- **On screen**: Show `docs/report.md` Section 7.2 (or terminal summary of verified test evidence under `docs/evidence/`).
- **Talking points**:
  - *"Beyond this live walkthrough, the repository includes automated verification across every layer:"*
    - **31 inventory unit tests** (`backend/inventory-service/tests`) — listing, lookup, search, batch checks, duplicate aggregation, `404`/`422`/`503`.
    - **67 order unit tests** (`backend/order-service/tests`) — validation, `Decimal` rounding & `$1,000` inclusive shipping threshold, bounded inventory precheck, atomic checkout, rollback, and contention.
    - **30 live integration tests** (`tests/integration/`) — executed through the NGINX gateway against real MySQL 8.4 (`docs/evidence/E01/integration-pytest.txt`).
    - **Real-MySQL C05 proof** (`docs/evidence/C05/real-mysql-verification.json`) — injected mid-transaction failure rolled back cleanly (`0 -> 0` rows, stock `1 -> 1`), and two synchronized threads racing for Product 8 produced exactly `[201, 409]` with one committed order and final stock `0`.
  - *"Thank you for watching."*

---

## 3. Recording Recovery Steps (If Anything Glitches)

### Glitch A — Port `8080` is already in use on your machine

Start the stack on an alternate loopback port without editing `compose.yaml`:

```bash
GATEWAY_PORT=18080 docker compose up -d
```

Then open `http://localhost:18080` in both browser windows.

### Glitch B — Need a fast, clean retake (reset Product 8 stock & clear demo orders)

> **Never run `docker compose down -v`** if you have unrelated data you want to keep.

To reset **only** the synthetic order tables and restore Product 8 back to `available_quantity = 1` inside the running stack:

```bash
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -u root -D "$MYSQL_DATABASE" -e "
  SET FOREIGN_KEY_CHECKS = 0;
  TRUNCATE TABLE payments;
  TRUNCATE TABLE shipping_info;
  TRUNCATE TABLE order_items;
  TRUNCATE TABLE orders;
  TRUNCATE TABLE customers;
  SET FOREIGN_KEY_CHECKS = 1;
  UPDATE products SET available_quantity = 1 WHERE id = 8;
"'
```

Then clear browser `localStorage` in Session 1 (or refresh after clearing site data) and re-stage Session 2 (Incognito window) on Step 3.

### Glitch C — Session 1 cleared Session 2's cart

If both tabs were opened in the **same** browser profile, they share `localStorage`. Open Session 2 in an **Incognito / Private window** (or a second browser) so both sessions have independent carts.

### Glitch D — Brief `503` immediately after `docker compose restart`

Wait 5–15 seconds and check `docker compose ps` until `db`, `inventory`, `orders`, `frontend`, and `gateway` all return to `(healthy)` before reloading `/products/8`.

---

## 4. Explicit Remaining Student Actions Checklist

Before final CSE 5234 submission, **Baqer Almaarfawi** must personally complete the following items (not automated or fabricated by agents):

- [ ] **Recover exact original Figma AI / ChatGPT prompt transcripts**: Export the pre-build Figma AI and ChatGPT conversations used to create the original `Prototype/` assets and append them to `docs/prompt-log.md` (do **not** reconstruct prompts from memory).
- [ ] **Complete personal review & reflection in `docs/report.md`**: Fill in every section marked `[STUDENT ACTION REQUIRED — DO NOT FABRICATE]` (Section 9.2 personal reflection, lessons learned, and individual authorship verification).
- [ ] **Record and review the 5–8 minute demo video**: Follow Section 2 above, verify clear audio/video, confirm no `.env` or secret values appeared on screen, and allow buffer time for a retake if needed.
- [ ] **Verify GitHub repository access & submit coursework**: Initialize/push the repository (confirming `.env` is ignored and never committed), verify grader access to both the GitHub repository link and demo video, and submit personally through the course portal.
