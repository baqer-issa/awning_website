# D03 Master Verification
- Build: `cd frontend && npm run build` -> exit 0.
- Live Playwright verification (`http://127.0.0.1:18080/checkout` Step 3):
  - Product 1 qty 1 calls `POST /api/orders/quote` (200) and renders exact server totals (`$899.99`, `$49.99` shipping, `$67.50` tax, `$1,017.48` total).
  - Selected `DEMO_MASTERCARD` and clicked `+` (qty 1 -> 2): fresh `POST /api/orders/quote` (200) fired automatically and updated totals to `$1,934.98` (`$135.00` tax, complimentary shipping).
  - Zero raw card fields; zero horizontal overflow at 1440px; zero page errors.
- Screenshot: `docs/evidence/ui/D03-checkout-review-1440.png`.
