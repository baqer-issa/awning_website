# D04 Master Verification
- Build: `cd frontend && npm run build` -> exit 0.
- Live Playwright end-to-end purchase (`http://127.0.0.1:18080`, Product 6):
  - `POST /api/orders` returned `[201]` (single call).
  - Rendered confirmation view with opaque `SC-...` confirmation number and `PAY-...` payment reference.
  - Cart cleared on 201 (`Bag (0)`, `localStorage['shadecraft_cart'] == []`).
  - Product 6 stock decremented in MySQL (`19 -> 18`).
  - Zero horizontal overflow at 1440px; zero page errors.
- Screenshot: `docs/evidence/ui/D04-order-confirmation-1440.png`.
