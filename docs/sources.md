# Sources, Dependencies & Provenance Citations

This document cites all software frameworks, libraries, container base images, design assets, and AI development tools used to build **ShadeCraft Awnings** (CSE 5234 Autumn 2026, Option 1). Exact versions are taken directly from `frontend/package.json`, `backend/*/requirements*.txt`, `Dockerfiles`, and `compose.yaml`.

---

## 1. Frontend Frameworks & Tooling

Declared in [`frontend/package.json`](../frontend/package.json) and locked in `frontend/package-lock.json`:

| Package | Version | Purpose | Reference |
| --- | --- | --- | --- |
| `react` / `react-dom` | `19.0.0` | Component UI library and DOM renderer | https://react.dev/ |
| `react-router-dom` | `7.1.1` | Client-side SPA routing (`/`, `/shop`, `/products/:id`, `/cart`, `/checkout`, `/about`, `/contact`) | https://reactrouter.com/ |
| `vite` | `6.0.5` | Frontend build tool and dev server | https://vite.dev/ |
| `@vitejs/plugin-react` | `4.3.4` | Official React Fast Refresh and JSX plugin for Vite | https://github.com/vitejs/vite-plugin-react |
| `typescript` | `5.7.2` | Static type checking (`tsc -b`) | https://www.typescriptlang.org/ |
| `@types/react` / `@types/react-dom` | `19.0.3` / `19.0.2` | TypeScript definitions for React 19 | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@playwright/test` | `1.49.1` | Headless Chromium browser automation for responsive & two-tab E2E verification | https://playwright.dev/ |

---

## 2. Backend Microservices Frameworks & Libraries

Declared in [`backend/inventory-service/requirements.txt`](../backend/inventory-service/requirements.txt), [`backend/order-service/requirements.txt`](../backend/order-service/requirements.txt), and their corresponding `requirements-test.txt` files:

| Package | Version | Purpose | Reference |
| --- | --- | --- | --- |
| `fastapi` | `0.115.12` | ASGI REST API framework for `inventory` and `orders` microservices | https://fastapi.tiangolo.com/ |
| `uvicorn` | `0.34.2` | ASGI web server (`--no-access-log` to avoid request logging) | https://www.uvicorn.org/ |
| `pydantic` / `pydantic-core` | `2.11.4` / `2.33.2` | Strict typed request/response validation (`extra="forbid"`) | https://docs.pydantic.dev/ |
| `starlette` | `0.46.2` | Underlying ASGI toolkit and `TestClient` | https://www.starlette.io/ |
| `PyMySQL` | `1.1.1` | Pure-Python MySQL client with parameterized queries and explicit InnoDB transactions | https://pymysql.readthedocs.io/ |
| `cryptography` | `44.0.3` | Required by PyMySQL for MySQL 8.4 `caching_sha2_password` authentication | https://cryptography.io/ |
| `pytest` | `8.3.5` | Unit and black-box HTTP integration test runner | https://docs.pytest.org/ |
| `httpx` | `0.28.1` | HTTP client used by FastAPI/Starlette `TestClient` in backend test suites | https://www.python-httpx.org/ |

---

## 3. Container Base Images & Local Infrastructure

Declared in [`compose.yaml`](../compose.yaml), [`gateway/Dockerfile`](../gateway/Dockerfile), [`frontend/Dockerfile`](../frontend/Dockerfile), [`backend/inventory-service/Dockerfile`](../backend/inventory-service/Dockerfile), and [`backend/order-service/Dockerfile`](../backend/order-service/Dockerfile):

| Component | Image / Version | Purpose | Reference |
| --- | --- | --- | --- |
| MySQL Database | `mysql:8.4` (verified `8.4.13` InnoDB) | Persistent relational database, `SELECT ... FOR UPDATE` row locking, `CHECK` constraints | https://hub.docker.com/_/mysql |
| Python Runtime | `python:3.12-slim` | Slim Debian-based Python 3.12 runtime for `inventory` and `orders` services | https://hub.docker.com/_/python |
| Node.js Build Stage | `node:22-alpine` | Multi-stage frontend build environment (`npm ci && npm run build`) | https://hub.docker.com/_/node |
| Gateway NGINX | `nginx:1.28-alpine` | Single browser entry point, path-preserving reverse proxy, JSON `404` for unknown `/api/*` | https://hub.docker.com/_/nginx |
| Frontend NGINX | `nginx:1.27-alpine` | Static SPA asset server with `try_files $uri $uri/ /index.html` and `/health` | https://hub.docker.com/_/nginx |
| Container Runtime | Docker Engine `29.7.2` / Docker Compose `5.5.1` | Local multi-service container orchestration and isolated test stacks | https://docs.docker.com/compose/ |

---

## 4. Supplied Design Assets (`Prototype/`)

- **Source**: 678 Figma-exported PNG layer files supplied in the course project workspace under `Prototype/` across 20 screen/state folders (SHA-256 baseline recorded in `docs/evidence/A01/initial-tree.json`, full 1-to-1 route inventory in [`docs/prototype-map.md`](prototype-map.md)).
- **Usage**: All original files under `Prototype/` remain completely unmodified. Selected product, hero, lifestyle, and leadership portrait assets were copied into `frontend/public/assets/` (`product-1.png` through `product-8.png`, `hero.png`, `hero-mobile.png`, `about.png`, `commercial.png`, `craft.png`, `garden.png`, `motorized.png`, `residential.png`, `daniel.png`, `james.png`, `olivia.png`) and served as static frontend assets.
- **External Fonts / Stock Assets**: None added. Typography uses system sans-serif fallback (`Arial, Helvetica, sans-serif`) because raw PNG exports did not include font metadata.

---

## 5. AI & Orchestration Provenance

- **OpenAI Codex**: Used during the initial build session for repository discovery, baseline SHA-256 inventory, frozen interface contracts (`docs/contracts.md` rev. 1), and initial delivery/verification of A01, A04, and B01.
- **Google Antigravity (Master & Leaf Specialist Agents)**: Used following explicit mid-build handoff to complete, independently verify, and document features A02, A03, B02–B05, C01–C05, D01–D05, and E01–E05.
- **Board Tracker**: Local Python CLI [`tools/loop.py`](../tools/loop.py) persisting feature state transitions in `docs/orchestration.json`.
- **Prompt Provenance**: Chronological prompt and tool history is logged in [`docs/prompt-log.md`](prompt-log.md), with exact task prompts archived in `docs/prompts/`. Historical Figma AI / ChatGPT prompts used prior to repository checkout were not supplied and are flagged for student recovery from original chat histories (never reconstructed from memory).
