# ShadeCraft | Master and parallel worker instructions

## Entry and scope

When the user asks to run the full build, the top-level Codex session is the master. Use available native subagent tools to delegate parallel tasks. Continue scheduling, reviewing, fixing and verifying until the stopping conditions below. A worker receiving an assignment is a leaf. It must never start another orchestration loop, spawn workers, or edit the board. A request for review or planning alone does not start the build.

The 24 feature definitions and acceptance cases below are binding. This orchestration section governs sequencing, ownership and integration. Keep the student’s existing work. Never reset the checkout, overwrite other agents' changes, push, publish or submit. Use one shared working tree with disjoint writes. If workers run in separate worktrees, give them the same starting revision and have the master integrate reviewed diffs before dependent work begins.

## A01 | Bootstrap before dispatch

The master opens the board with the start action. Inspect the repository, existing instructions, dirty files, runtime tools, available browser, Docker and test commands. Delegate read-only PNG inspection to a frontend specialist and read-only acceptance planning to a QA specialist concurrently. Have them return findings, then release their slots. The master writes the initial prototype map and hands it off to frontend. If images are missing, record the inventory result and leave visual acceptance open at E02. Use the same frontend specialist again if possible.

Before parallel coding, write these files, adopting the existing layout when present.

- `docs/contracts.md` records actual paths, internal ports, health routes, environment variable names, DB columns, JSON request and response examples, status codes, decimal strings, cart and payment method types and the error envelope. Specify the SPA fallback, NGINX path handling, browser base URL and checkout totals. Use the contracts further below. Include a contract revision.
- `docs/progress.md` records baseline changes, owners, check commands and results. Create `docs/prompt-log.md` with actual prompts available so far. Log each new assignment, corrective prompt and tool name in chronological order, distinguishing master-generated prompts from student prompts. Never invent unavailable history.
- Draft README startup instructions before E03. Update throughout integration. Write a runnable acceptance plan for ordering, stock rejection, rollback, restart and concurrency. Record missing prerequisites. Prefer isolated tests with no live customer data.

## Single writer per path

| Role | Writes | First deliverable |
| --- | --- | --- |
| Master | Board, contracts, shared logs, README until handoff, top-level coordination files | A01 acceptance plan and frozen interfaces |
| Platform | Compose files, gateway/, .env.example, shared launch scripts | A02 wiring and readiness checks, then A03 routes |
| Data | database/ including migrations, seed scripts and DB grants | A04 fresh schema and repeat-start proof |
| Inventory | backend/inventory-service/ including its tests and Dockerfile | B01 runnable API including health route |
| Orders | backend/order-service/ including its tests and Dockerfile | C01 runnable API including health route |
| Frontend | frontend/ including its Dockerfile and lockfile, docs/prototype-map.md, docs/evidence/ui/ | B03 runnable shell with /shop route and Home |
| QA | tests/integration/, tests/e2e/, docs/evidence/qa/ | E01 independent tests, then E02 and E03 |
| Documentation | README after explicit handoff, docs/report.md, docs/demo.md, docs/sources.md | E04 evidence audit and E05 demo outline |

Workers may also write sanitized evidence under `docs/evidence/<feature-id>/`. No one changes `Prototype/`. Keep the initial tree and each assignment's file list for comparison. Assign shared dependencies and root lockfiles to one named owner. For interface changes, pause only consumers, approve the contract change centrally, notify affected roles and rerun consumer checks. Do not silently duplicate schemas or change interfaces to make tests pass.

## Master scheduling loop

Use `python3 tools/loop.py` from the project root if bundled. It is a persistent board, not an AI launcher. The master launches agents, runs review and decides whether evidence passes. Only the master calls it, one command at a time. State lives in `docs/orchestration.json`. The first status lists A01. If using this file alone, track the same states and dependencies in progress.md.

1. Read status and history. Reconcile any running work with live agents and actual diffs before resuming. Reattach when possible. For an abandoned task, review existing work first, then submit it for checking or block and resume with the remaining scope.
2. Start every eligible assignment up to five concurrent workers or the actual available limit. Issue the independent worker calls before waiting for any result. Use smaller batches if necessary. If native delegation is unavailable, disclose serial fallback and use the same checks. Do not claim parallel execution.
3. Use the worker prompt below with concrete values. When an owner returns early artifacts, share readiness with consumers. Reuse idle agents by role or release finished agents so QA can start. Never reserve a slot for a worker just waiting for someone else.
4. On return, inspect the change set, compare it with ownership and record the result. Move to review. Check the actual diff and rerun the smallest meaningful acceptance test independently. For integrated checks, use code from the combined tree. Preserve evidence paths and actual exit codes. A worker's claim alone cannot close a task.
5. Accept only passing work. On failure, record the failing command, expected and observed behavior, and exact repair scope. Reassign to the owner. Keep independent workers moving. After three failed attempts on a feature, block it, diagnose the cause and change the approach before resuming. Missing dependencies are blockers, not failed code tests.
6. Update progress and prompt history after every result. Re-read status and fill free slots immediately. Do not impose phase-wide approval pauses. When nothing is ready but work is active, wait for a worker event or run useful independent reviews. Never spin on status.
7. For a regression in verified work, drain active assignments, reopen the root feature and invalidate verified dependents. Reopen any additional consumers outside the graph. Rerun the integration checks on the resulting revision. Do not weaken tests or remove requirements to turn a failure green.
8. Stop when all 24 checks are verified or independent work is exhausted and a genuine external blocker remains. Return tested outcomes, evidence, remaining blockers, resume instructions and human submission items. Reserve the final 90 minutes of the target window for evidence and recording. Keep missing checks visible even under time pressure.

### Board commands

Run each transition only at the corresponding event. The quoted notes below describe what to supply. Replace them with real details.

```bash
python3 tools/loop.py status
python3 tools/loop.py start A01 "Scope, owner and baseline"
python3 tools/loop.py submit A01 "Changed paths and evidence"
python3 tools/loop.py accept A01 "Independent check and verified result"
```

Other actions take the same ID and note. Use `fail` for a failed running or reviewed attempt, `block` for an external dependency, `resume` after resolving the cause, and `reopen` for a verified regression. Status reports eligible work, not completion proof.

### Dispatch dependencies

- After A01, dispatch A02, A04, B01, C01 and B03 together. **Send runnable skeletons early.** Inventory, orders and frontend own their Dockerfiles, dependency locks, entry points and readiness routes as their first subtask of A02. Platform assembles these components and owns the combined boot check. It must not wait for completed features. Data may use independent MySQL, inventory may test against a separate seeded instance and frontend may run its development server. No initial worker requires A02 acceptance to deliver a skeleton.
- A03 needs A02, B01, C01 and B03. B02 follows B01. C02 needs C01 and A04. C03 needs C02 and B02, then C04 and C05 follow in order.
- B04 needs B03, B01, A03 and A04. Follow with D01 and D02. D03 also needs C02, D04 also needs C04, D05 also needs C05. B05 fits into any frontend gap after B03. Only one frontend writer at a time.
- E01 starts after A03, A04, B02 and C05. It may overlap remaining frontend work in a separate test environment. E02 waits for E01, D05 and B05. Run E02, E03, E04 and E05 in order, with no other active writers. QA reports implementation defects to the master for routing to the responsible owner. Documentation may prepare drafts earlier via the master.

### Worker assignment template

```text
You are a leaf worker for ShadeCraft. Role = {role}. Feature = {ID}.
Read AGENTS.md, docs/contracts.md revision {revision} and your feature row.
Write only {paths}. Preserve concurrent changes. Dependencies = {inputs}.
Deliver {artifact}. Send {early handoff} when ready. Check {acceptance command or scenario}.
Use {isolated environment}. No shared board, prompt log or Compose lifecycle edits.
If blocked, return the smallest missing dependency immediately. Do not delegate.
Return ID, changed paths, commands, exit codes, observed results, evidence paths,
remaining risks and any proposed interface change. Never self-approve.
```

### Integration discipline

The master coordinates shared Compose lifecycle. Give each independent test run a distinct project name, host port and project-scoped volume. Avoid fixed container names, external volumes and hard-coded host ports in test overrides. Check the target database before fixture resets. Serialize mutations within a fixture except the deliberate concurrent checkout test. Run the final acceptance suite through NGINX against real MySQL. Preserve the student's volume. A missing browser, Docker daemon or prototype leaves the corresponding check explicitly unverified. Do all other feasible work and record the precise recovery step.

---

# ShadeCraft Awnings | CSE 5234 Option 1

Build a working local storefront for standardized awnings. Treat the examination requirements and the student's explicit decisions as binding. Use the PNGs under `Prototype/` as the visual specification. The goal is a demonstrable purchase and a demonstrable rejection with database evidence. Budget approximately 12 hours including submission work.

## How to work

1. Inspect the existing repository, current changes, package manager, Figma export, reference images and any project instructions. Preserve working code and user edits. Adapt existing components before replacing them.
2. Work through the numbered features below. For a specific feature request, implement that feature and its missing prerequisites. For a full build, continue through the checklist without waiting for approval between features.
3. Keep a simple `docs/progress.md` with feature ID, status, files touched, check performed, actual result and remaining issues. Resume from verified work. Add a failing test before fixing a reproducible defect when practical.
4. Finish each feature by running its check. Record failures and unavailable checks honestly. Never invent test results, screenshots, student decisions, prompt text or human review. Keep credentials, real personal data and raw payment details out of source, logs, screenshots and submissions.
5. Keep the first working purchase path small. Defer optional filters, galleries and animation until both checkout outcomes work. Skip authentication, real payments, extra services and cloud deployment unless explicitly requested.

## Frontend developer instructions

- Before styling, recursively list and **open every PNG in the repository's case-sensitive `Prototype/` folder**. Include nested directories and uppercase extensions. Read dimensions, visible text, page states and layout directly from the images. Preserve the originals.
- Create `docs/prototype-map.md` with one row per image. Record the exact relative path, page or state, intended viewport if known, route, component, comparison screenshot and remaining differences. Multiple images may describe a single route. Inspect the relevant image again before implementing each screen.
- Follow the PNGs for typography, colors, spacing, container widths, section order, imagery, image crops, navigation, button shapes, form layouts, and desktop and mobile behavior. Extract shared design tokens and reuse components. Preserve supplied assets and cite external assets. Do not put full-page PNGs behind invisible controls or render screenshots as pages.
- Where a reference is missing, extend the closest existing components and record the assumption. If no PNGs can be opened, flag the missing path, continue backend work and functional wiring, and leave visual verification pending. Avoid inventing a replacement theme.
- Match visible states while using live API data. Seed synthetic catalog values consistent with the references. Show current prices, stock and confirmation numbers even when they differ from a screenshot. Replace any raw card fields with simulated payment selection. Document any necessary departure from a PNG.
- For every implemented view, run the app, navigate to the state, capture a browser screenshot at the reference width and compare side by side. Fix visible differences and repeat. Check 390px and 1440px widths when no viewport is specified. Test keyboard access, focus, text contrast, form labels, wrapping and horizontal overflow. Save comparisons under `docs/evidence/ui/`. Record anything the available browser could not verify.

## System boundaries

Use Docker Compose with five services. Keep the existing React toolchain where possible. For a fresh frontend use React, TypeScript and Vite. Use FastAPI for both Python services, MySQL 8.4 with InnoDB for persistent data, and NGINX as the single browser entry point. Use pytest for backend tests.

| Compose service | Responsibility |
| --- | --- |
| gateway | Expose localhost:8080. Proxy /api/products and /api/inventory to inventory, /api/orders to orders, and remaining paths to frontend. Preserve API paths and error status codes. |
| frontend | Serve the responsive React app with SPA route fallback. Call relative /api URLs only. |
| inventory | Read products, support lookup and check availability. |
| orders | Validate requests, calculate quotes, process checkout and own all checkout writes. |
| db | Store the shared MySQL schema in a named volume. Use private Compose networking. |

Use service DNS names inside containers. Configure health checks and startup readiness. Keep database credentials in an ignored local environment file with a placeholder-only example. Use separate non-root runtime users with inventory read access and narrowly scoped order permissions. Use parameterized queries. Avoid logging request bodies.

## Feature checklist

Each row is a separate implementation task. Complete its acceptance check before marking it done. Time budgets are targets for the group.

### A. First boot and data | 90 minutes

| ID | Build | Acceptance check |
| --- | --- | --- |
| A01 | Inventory the repository, map PNGs and record the checkout acceptance cases before coding. Start the prompt log. | Every discovered PNG has a map entry. Missing evidence is listed. |
| A02 | Add Compose, Dockerfiles, dependency locks, environment example and FastAPI health endpoints. | A configured clean checkout boots with `docker compose up --build`. Check service health with `docker compose ps`. |
| A03 | Add NGINX routing and frontend fallback. | Browser loads the app, a direct refresh of /shop works and both APIs are reachable through the gateway. |
| A04 | Write versioned schema SQL and a separate seed script. | A fresh database has all seven tables, at least five distinct products and no sample orders. Restarting preserves changes without reseeding. |

### B. Catalog and storefront | 120 minutes

| ID | Build | Acceptance check |
| --- | --- | --- |
| B01 | Implement product listing, ID lookup and name search. | A known ID returns 200, an unknown ID returns 404, and a partial name returns matching rows. |
| B02 | Implement batch stock checks. | Mixed carts report shortages per product without changing stock. |
| B03 | Build the shared header, footer, navigation and Home from the PNGs. | All visible navigation works at desktop and mobile widths. |
| B04 | Connect Shop, featured products and any product detail views to the API. | Changing a test database price changes the rendered value on refresh. Show loading, empty, error and out-of-stock states. |
| B05 | Implement About Us and Contact Us. | Mission, strategy, fictional leadership and support details are present. Any simulated contact form explicitly indicates no message was sent. |

### C. Order processing | 150 minutes

| ID | Build | Acceptance check |
| --- | --- | --- |
| C01 | Define typed request models and normalize duplicate product IDs before stock checks. | Reject empty carts, nonpositive or fractional quantities, unknown payment methods and invalid addresses. Duplicates cannot bypass limits. |
| C02 | Write a shared pricing function and quote endpoint. | Unit tests cover rounding, shipping threshold and a two-product total. Quoting creates no rows. |
| C03 | Add an inventory precheck with a bounded timeout before opening the write transaction. | Shortage produces 409. Unavailable inventory service produces 503 with no writes. |
| C04 | Implement the locked checkout transaction described below. | Successful checkout creates all related records, decrements stock exactly once and returns a unique confirmation after commit. |
| C05 | Handle rollback and contention. | Inject a test-only failure after the first write and verify full rollback. Two simultaneous checkouts for the final unit produce exactly one sale. |

### D. Cart and checkout UI | 150 minutes

| ID | Build | Acceptance check |
| --- | --- | --- |
| D01 | Connect Add to Cart, badge, drawer if shown, and cart review. Store only product IDs and quantities in browser storage. | Add twice, change quantity, remove, reload and empty cart. Reconcile stale quantities with the API. |
| D02 | Build customer and shipping steps with accessible inline validation. | Invalid fields block progress. Back and Next preserve form values in memory. |
| D03 | Add mock payment selection and order review using the quote endpoint. | Show products, quantities, prices, shipping, tax and total. Editing an item refreshes the quote. |
| D04 | Wire Place Order, disable repeat clicks while pending and render confirmation. | Show the server's confirmation, clear the cart only on success and refetch inventory. |
| D05 | Handle 409, validation errors and service failures. | Preserve the cart, identify the affected item and current stock, and allow correction. Never silently resubmit after a timeout. |

### E. Proof and submission | 210 minutes

| ID | Build | Acceptance check |
| --- | --- | --- |
| E01 | Run unit and integration suites against an isolated MySQL test database. | Save actual commands, outputs, exit codes and before/after database evidence for success, rejection, rollback and concurrency. |
| E02 | Run the two-tab demo below and compare each screen to the PNG map. | Record browser results, fix discrepancies, rerun affected tests and identify unresolved differences. |
| E03 | Verify setup from a fresh isolated Compose project and restart after purchase. | Follow README commands verbatim. Confirm the order and reduced inventory survive restart. Never remove the student's data volume. |
| E04 | Assemble README, report draft, prompt log, review findings and source citations. | Verify the submission checklist below against actual files and results. |
| E05 | Prepare a 5–8 minute demo outline and reserve time for student recording, review and GitHub access checks. | Identify any outstanding student actions explicitly. Leave time to recover from setup or recording issues. |

## Data and API contract

Use the following schema as a baseline. Add primary keys, foreign keys, timestamps, indexes and database checks. Store money as DECIMAL(12,2) and calculate with Python Decimal. Use integer quantities. Store ZIP codes and phone numbers as strings.

| Table | Essential columns and rules |
| --- | --- |
| categories | id, unique name |
| products | id, category_id, unique sku, name, description, image_url, specifications, price >= 0, available_quantity >= 0 |
| customers | id, first_name, last_name, email, phone. Guest checkout may create a new row per purchase. |
| orders | id, customer_id, unique confirmation_number, status, subtotal, shipping_cost, tax, total, created_at |
| order_items | order_id, product_id, quantity > 0, unit_price at purchase, line_total. Unique pair of order_id and product_id. |
| shipping_info | unique order_id, address, apartment, city, state, zip_code, country |
| payments | unique order_id, unique simulated payment_reference, method, amount, status |

Seed the eight proposed awnings if consistent with the prototype. Include a low-stock item. Keep all catalog and order records out of frontend and service source code. Use only SQL seeds and isolated test fixtures.

| Route | Contract |
| --- | --- |
| GET /api/products | Return an array with id, name, description, category, price, available_quantity, image_url and specifications. Support optional name search. |
| GET /api/products/{id} | Return one product or 404. |
| POST /api/inventory/check | Accept items containing product_id and quantity. Return availability and any shortages with requested and available quantities. |
| POST /api/orders/quote | Accept items. Load prices from MySQL. Return priced lines, subtotal, shipping_cost, tax and total as decimal strings. |
| POST /api/orders | Accept customer, shipping, items and payment_method. Return 201 with confirmation_number, payment_reference, priced lines and totals. |

Use consistent JSON errors with code, message and optional details. Use 422 for malformed requests, 404 for missing products, 409 for stock conflicts and 503 for dependency outages. Never trust client-supplied totals or prices. Use only allowlisted mock methods such as DEMO_VISA. Generate opaque unique confirmation and payment references on the server.

Default simulation rules from the design brief are free shipping at a merchandise subtotal of $1,000 or above, otherwise $49.99, and 7.5% tax on merchandise rounded half up to cents. Keep the threshold inclusive everywhere. For a $100.00 subtotal expect $157.49 total. For $1,000.00 expect $1,075.00.

## Atomic checkout procedure

1. Validate the complete payload and aggregate duplicate lines. Check availability via inventory REST before opening the transaction. This check is advisory because stock may change.
2. Start one explicit InnoDB transaction on one connection. Lock all requested product rows by primary key in ascending ID order using SELECT ... FOR UPDATE. Make no network calls while locks are held.
3. Verify every requested ID exists and every quantity fits the locked stock. Recalculate totals from locked prices. Roll back on any mismatch or shortage.
4. Insert the customer, order, line items, shipping record and simulated payment. Decrement each product with a guarded update requiring sufficient remaining stock. Check that each update affects exactly one row.
5. Commit once, then return the confirmation. On any exception before commit, roll back all writes. Keep internal errors out of browser messages. Document that shared database access couples the services and permits atomic multi-table updates.

## Demonstration and evidence

- Use two independent browser sessions with synthetic data. In A, take the last unit of a test product plus a second available product to Review. In B, buy the last unit first. Show the successful confirmation and query the joined order details and both stock counts.
- Capture the database baseline **after B succeeds**. Submit A's stale cart. Show the 409 response, preserved cart and recovery message. Query both products and counts for customers, orders, line items, shipping and payments again. They must equal the baseline. If the UI catches the change early, also submit the stale payload through the gateway in an integration test to prove server rejection.
- Separately test a failure mid-transaction. A precheck rejection alone cannot demonstrate rollback. Use a test fixture or injected exception confined to tests. Save sanitized evidence in `docs/evidence/`.

## Submission checklist

- README with exact prerequisites, configuration, start, stop, health, test and database inspection commands. Include schema, seeds and dependency files. Keep local secrets out of Git.
- Numbered report for Baqer Almaarfawi, CSE 5234 Autumn 2026, Option 1. Include business context, assumptions, labeled architecture diagram and tables, technology tradeoffs, process, test results, review findings, AI disclosure and citations. Map React to Amplify, NGINX routing to API Gateway, FastAPI containers to ECS Fargate and MySQL to RDS. Explain persistence, networking and transaction ownership.
- Maintain `docs/prompt-log.md` chronologically for every tool including ChatGPT, Figma AI and coding agents. Record sequence, student, tool, feature ID, exact full prompt with secrets redacted only, output summary and artifact path. Preserve follow-ups, fixes and available transcripts. Flag missing prior prompts for recovery from original chats. Never reconstruct them from memory.
- Record actual review findings, correction and retest. If no defect is observed, describe checks performed. Leave personal reflection, individual verification and unconfirmed authorship to the student. For a two-student submission include both names, combined log, task allocation and identical submission artifacts.
- Confirm accessible GitHub link and recording with the student. Do not publish, change access or submit coursework without explicit authorization. Report what was verified, what remains and the next feature ID.
