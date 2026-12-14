# D05 Master Verification
- Build: `cd frontend && npm run build` -> exit 0.
- Live Playwright two-tab 409 + 503/timeout verification (`http://127.0.0.1:18080`):
  - Tab 1 & Tab 2 both prepared checkout for Product 8 (stock = 1).
  - Tab 1 succeeded (`201`, confirmation number rendered).
  - Tab 2 received real live `409 INSUFFICIENT_STOCK`: preserved cart `[{"product_id":8,"quantity":1}]`, rendered `role="alert"` identifying `"Pergola Retractable Canopy"` with `0` available, highlighted shortage row, and rendered `"Remove unavailable item"` recovery button.
  - 503 `DEPENDENCY_UNAVAILABLE` and network timeout both preserved cart and never auto-resubmitted (`postAttempts: 2` for 2 manual clicks).
- Screenshot: `docs/evidence/ui/D05-409-shortage-1440.png`.
