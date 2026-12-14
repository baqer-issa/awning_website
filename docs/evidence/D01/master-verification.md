# D01 Master Verification
- Build: `cd frontend && npm run build` -> exit 0.
- Live Playwright verification (`http://127.0.0.1:18080`):
  - Add twice on `/products/1` -> header shows `Bag (2)`, `localStorage['shadecraft_cart']` stores strictly `[{"product_id":1,"quantity":2}]` (`onlyIdQty: true`).
  - Increment to 3 on `/cart` + reload -> persists as `3`.
  - Inject stale cart `[{product_id:1,quantity:500},{product_id:8,quantity:2}]` -> live API reconciliation clamps product 1 to `11`, removes out-of-stock product 8, and renders accessible `[role=status]` notice.
  - Remove item -> renders empty cart state.
  - Zero horizontal overflow at 1440px and 390px; zero page errors.
- Screenshots: `docs/evidence/ui/D01-cart-1440.png`, `docs/evidence/ui/D01-cart-390.png`.
