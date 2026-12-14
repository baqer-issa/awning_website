# D02 Master Verification
- Build: `cd frontend && npm run build` -> exit 0.
- Live Playwright verification (`http://127.0.0.1:18080/checkout`):
  - Empty Step 1 submit -> blocked with 4 inline `role="alert"` errors.
  - Empty Step 2 submit -> blocked with 4 inline `role="alert"` errors.
  - Valid Step 1 & Step 2 -> reaches Step 3; clicking Back twice preserves `address: "123 Patio Way"` and `email: "demo@example.test"` in memory.
  - `localStorage` keys strictly `["shadecraft_cart"]` (zero customer/shipping persistence).
  - Zero horizontal overflow at 1440px, zero page errors.
- Screenshots: `docs/evidence/ui/D02-checkout-contact-1440.png`, `D02-checkout-shipping-1440.png`.
