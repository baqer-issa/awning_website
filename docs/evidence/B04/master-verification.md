# B04 Master Verification
- Build: `cd frontend && npm run build` (`tsc -b && vite build`) -> exit 0.
- Live Playwright + MySQL verification (`http://127.0.0.1:18080`):
  - `/shop` renders all 8 live products (`allCount: 8`)
  - Search `"Pergola"` calls `/api/products?name=Pergola` and narrows to 1 result (`searchCount: 1`)
  - `/products/1` renders `$899.99`, updates to `$912.34` on reload after MySQL UPDATE, and restores to `$899.99` after restore (`has899: true, priceChanged: true, priceRestored: true`)
  - `/products/999` shows 404 Awning not found state (`hasNotFound: true`)
  - Mobile 390px `/products/1`: `overflow390: false`, `errors: []`.
- Screenshots: `docs/evidence/ui/B04-shop-1440.png`, `B04-product-detail-1440.png`, `B04-product-detail-390.png`.
