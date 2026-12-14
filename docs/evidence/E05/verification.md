# E05 Verification Summary — Live Demo Script & Student Action Checklist

- **Feature ID**: `E05`
- **Deliverable**: `docs/demo.md` (240 lines, 2,126 words, 15,318 bytes)
- **Verification Command**:
  ```bash
  wc -l -w docs/demo.md && ls -la docs/demo.md README.md docs/report.md docs/evidence/E01/integration-pytest.txt docs/evidence/C05/real-mysql-verification.json docs/evidence/E02/two-tab-and-visual-audit.md docs/evidence/E03/fresh-boot-and-restart.txt scripts/create-env.py
  ```
- **Exit Code**: `0`

## Cross-Check Against Repository Contracts & Evidence

1. **Timing & Structure**: Covers a 6:45 timed walkthrough (within the 5–8 minute target) across all 7 required segments:
   - `0:00–0:45`: Architecture & running 5-service stack (`docker compose ps`), desktop/mobile Home, About Us & Contact Us simulated form disclosure.
   - `0:45–1:45`: Live catalog (`/shop`), `?name=` search, category pills, direct refresh SPA fallback, and `/products/8` (`Only 1 left`).
   - `1:45–3:15`: Session 1 purchase of Product 8 (`$1,899.99` subtotal, `$0.00` free shipping `>= $1,000.00`, `$142.50` tax at `7.5%` `ROUND_HALF_UP`, `$2,042.49` total, `DEMO_VISA`, `201` confirmation with `SC-...`/`PAY-...`, `Bag (0)`).
   - `3:15–4:30`: Session 2 (Incognito/Private window for isolated `localStorage`) stale-cart submission -> `409 INSUFFICIENT_STOCK` identifying `"Pergola Retractable Canopy"` with `0` available, preserved cart, and `Remove unavailable item`.
   - `4:30–5:30`: Password-safe `docker compose exec -T db` MySQL 8.4 queries (`MYSQL_PWD="$MYSQL_ROOT_PASSWORD"`) proving 1 confirmed order across all 5 transactional tables and `available_quantity = 0` for Product 8.
   - `5:30–6:15`: `docker compose restart`, reload `/products/8` (`Currently unavailable`), and post-restart MySQL verification.
   - `6:15–6:45`: Automated test summary aligned with `docs/report.md` (31 inventory unit tests, 67 order unit tests, 30 live integration tests, C05 real-MySQL rollback & 2-thread contention proof).
2. **Recovery & Safety**: Includes port `8080` conflict recovery (`GATEWAY_PORT=18080`), targeted SQL retake reset without `docker compose down -v`, Incognito session isolation note, and post-restart health check wait.
3. **Remaining Student Actions**: Explicitly lists all 4 student-owned items (recovering original Figma AI/ChatGPT transcripts, completing `[STUDENT ACTION REQUIRED — DO NOT FABRICATE]` sections in `docs/report.md`, recording/reviewing the 5–8 minute demo video, and verifying GitHub access & personal submission).
4. **Scope Compliance**: Only `docs/demo.md` and `docs/evidence/E05/verification.md` were written. No code, board, prompt log, or Docker Compose lifecycle files were modified.
