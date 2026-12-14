# E04 Submission Checklist Audit

**Feature ID**: E04  
**Auditor Role**: Documentation Agent  
**Audit Date**: 2026-12-13  
**Reference Standard**: `AGENTS.md` ("Submission checklist") & `docs/contracts.md` (revision 1)

---

## 1. Repository & Operational Deliverables

| Checklist Item | Status | Verified Artifact(s) | Notes |
| --- | --- | --- | --- |
| `README.md` with exact prerequisites, configuration, start, stop, health, test, and DB inspection commands | **PASS** | `README.md` | Includes `python3 scripts/create-env.py`, `docker compose up -d --build`, `docker compose ps`, health/API curls, unit/integration test commands, safe `docker compose down` warning, and simulation disclaimer. |
| Versioned schema SQL, separate seed script, and least-privilege grants | **PASS** | `database/migrations/001_schema.sql`, `database/seeds/001_products.sql`, `database/init.sh`, `database/tests/test_init.py` | 7 InnoDB tables, 8 synthetic products (Product 8 stock = 1), 0 sample orders, non-root `inventory_app` & `orders_app` grants. |
| Dependency lockfiles & pinned requirements | **PASS** | `frontend/package-lock.json`, `backend/inventory-service/requirements.txt`, `backend/inventory-service/requirements-test.txt`, `backend/order-service/requirements.txt`, `backend/order-service/requirements-test.txt` | All runtime and test dependencies pinned to exact versions. |
| Local secrets kept out of Git & placeholder-only example | **PASS** | `.gitignore`, `.env.example`, `scripts/create-env.py` | `.env` and `.env.*` ignored (except `!.env.example`). `create-env.py` writes mode `0600` without printing secrets. |
| `Prototype/` originals preserved untouched | **PASS** | `Prototype/`, `docs/prototype-map.md`, `docs/evidence/A01/initial-tree.json` | 678/678 PNGs mapped; copied selected images into `frontend/public/assets/` without editing `Prototype/`. |

---

## 2. Academic Report & Citations (`docs/report.md`, `docs/sources.md`)

| Checklist Item | Status | Verified Artifact(s) | Notes |
| --- | --- | --- | --- |
| Numbered report for Baqer Almaarfawi, CSE 5234 Autumn 2026, Option 1 | **PASS** | `docs/report.md` | Numbered Sections 1–10 covering business context, assumptions, architecture, DB schema, atomic checkout, frontend fidelity, process/tests, AI disclosure, limitations, and citations. |
| Labeled architecture diagram & service/API tables | **PASS** | `docs/report.md` (Section 3) | Mermaid topology diagram + 5-service table + REST contract table. |
| AWS mapping (React → Amplify, NGINX → API Gateway, FastAPI → ECS Fargate, MySQL → RDS) + persistence, networking & transaction ownership | **PASS** | `docs/report.md` (Section 3.4) | Explicitly maps all 4 managed AWS tiers and explains private VPC subnets, RDS persistence, and `orders` ACID write ownership. |
| Technology tradeoffs documented | **PASS** | `docs/report.md` (Section 3.5) | Covers shared DB vs. Saga, PyMySQL vs. ORM, NGINX single-origin gateway vs. CORS. |
| Actual verified test results table (no fabricated numbers) | **PASS** | `docs/report.md` (Section 7.2) | Cross-checked directly against `docs/evidence/A01`–`E03` (3 DB init, 31 inventory, 67 orders, 30 integration, 10 Playwright viewport captures, real MySQL rollback/contention/restart). |
| Review findings, corrections & retests recorded | **PASS** | `docs/report.md` (Section 7.3) | Records A02/A04 mount alignment, `create-env.py` regex fix, TestClient sandbox escalation note, and E02 WCAG AA eyebrow contrast fix. |
| AI disclosure & full dependency/asset citations | **PASS** | `docs/report.md` (Section 8), `docs/sources.md` | Cites exact versions of React 19, Vite 6, TS 5.7, RR 7, FastAPI 0.115, Pydantic 2.11, PyMySQL 1.1, MySQL 8.4, NGINX 1.27/1.28, Playwright 1.49, Pytest 8.3, `Prototype/` assets, OpenAI Codex, and Google Antigravity. |
| Personal reflection & unconfirmed authorship left to student | **PASS** | `docs/report.md` (Section 9.2) | Explicitly marked `[STUDENT ACTION REQUIRED — DO NOT FABRICATE]`. |

---

## 3. Prompt Log & Evidence Completeness

| Checklist Item | Status | Verified Artifact(s) | Notes |
| --- | --- | --- | --- |
| Chronological prompt & tool log maintained | **PASS** | `docs/prompt-log.md`, `docs/prompts/001`–`010` | Records student prompts, Codex session, Antigravity handoff, and all worker delegations. |
| Missing historical Figma AI / ChatGPT prompts flagged (never reconstructed) | **PASS** | `docs/prompt-log.md`, `docs/known-issues.md`, `docs/report.md` | Explicitly flagged for student recovery from original chat histories. |
| Evidence directory coverage (`A01`–`E03`, `ui/`) | **PARTIAL / NOTE** | `docs/evidence/A01/`–`E03/`, `docs/evidence/ui/` | All feature evidence directories exist and contain verified logs/screenshots. **Minor gap noted**: `docs/evidence/E01/db-before-after.txt` contains only section headers (`=== DB BEFORE E01 ===` / `=== DB AFTER E01 ===`) without table output; however, full MySQL before/after evidence is preserved in `docs/evidence/A04/master-db-inspection.txt`, `docs/evidence/C05/real-mysql-verification.json`, and `docs/evidence/E03/fresh-boot-and-restart.txt`. |

---

## 4. Outstanding Student-Owned & Pending Items

| Item | Status | Owner / Next Feature |
| --- | --- | --- |
| 5–8 minute demo outline (`docs/demo.md`) | **PENDING (E05)** | Documentation Agent (next feature ID: **E05**) |
| Personal reflection & independent code/report review | **STUDENT ACTION REQUIRED** | Baqer Almaarfawi |
| Recover original Figma AI / ChatGPT chat transcripts | **STUDENT ACTION REQUIRED** | Baqer Almaarfawi |
| Record 5–8 minute demo video | **STUDENT ACTION REQUIRED** | Baqer Almaarfawi |
| Initialize/push GitHub repo (excluding `.env`), verify grader access & submit coursework | **STUDENT ACTION REQUIRED** | Baqer Almaarfawi (never publish/submit without explicit student authorization) |
