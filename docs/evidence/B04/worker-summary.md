# B04 Worker Summary — Live Catalog, Featured Products & Product Detail

**Feature ID:** B04  
**Role:** Frontend Developer Agent  
**Contract revision:** 1 (`docs/contracts.md`)

## Changed Paths

- `frontend/src/types.ts` (new): Shared `Product`, `ApiErrorEnvelope`, `StockInfo`, `formatMoney`, `getStockInfo` (low-stock <= 3, out-of-stock === 0), and `matchesShopCategory` helpers.
- `frontend/src/api.ts` (new): Typed relative-URL API client (`fetchProducts` supporting `GET /api/products` and `GET /api/products?name=...`, and `fetchProductById` for `GET /api/products/{id}`) with `ApiClientError` preserving status codes (`404`, `5xx`) and safe error messages.
- `frontend/src/components/Header.tsx` (new): Extracted shared ShadeCraft header, announcement bar, mobile menu drawer (Escape + route-change close), and bag link (accepts `cartCount` prop for D01).
- `frontend/src/components/Footer.tsx` (new): Extracted shared ShadeCraft footer with category deep links (`/shop?category=...`).
- `frontend/src/components/ProductCard.tsx` (new): Reusable live-data product card linking to `/products/{id}`, showing live price, category, stock status (`Only N left` / `Currently unavailable` badges), View Details action, disabled unavailable button when `available_quantity === 0`, and optional `onAddToCart` hook for D01.
- `frontend/src/pages/Home.tsx` (new): Preserves B03 Home layout and connects Featured Products ("Our best sellers") to live `GET /api/products` with loading skeleton, error + retry button, empty state, and low/out-of-stock states.
- `frontend/src/pages/Shop.tsx` (new): Connected `/shop` to live `GET /api/products` and `GET /api/products?name=...` (250ms debounced typing + form submit + clear button), interactive category filter pills (`All`, `Residential`, `Commercial`, `Motorized`) synced with `?category=`, results count live region, loading skeleton, error + retry, empty state ("No awnings match your search" + "Clear filters"), and out-of-stock/low-stock states.
- `frontend/src/pages/ProductDetail.tsx` (new): Connected `/products/:id` to live `GET /api/products/{id}` with breadcrumb (`Home / Shop / {name}`), large image, category eyebrow, live formatted price, stock availability badge, description, specifications key-value table from `product.specifications`, quantity selector (disabled when out of stock), Add to Cart placeholder button with polite status feedback (ready for D01), loading skeleton, 404 "Awning not found" state with link to `/shop`, and 5xx/network error state with retry button.
- `frontend/src/App.tsx` (modified): Simplified to root router wiring `Header`, `Footer`, `Home`, `Shop`, `ProductDetail`, and placeholders for `/about`, `/contact`, `/cart`, and `*`.
- `frontend/src/styles.css` (modified): Added ShadeCraft-consistent WCAG AA styles for shop controls, category pills, search bar, stock badges, skeleton cards, and responsive Product Detail layout (1440px and 390px, zero horizontal overflow).

## Static Verification Performed

- Verified zero hardcoded catalog product names or prices in `frontend/src/`.
- Verified all API requests use relative URLs (`/api/products`, `/api/products?name=...`, `/api/products/${id}`).
- Verified strict TypeScript types (`strict: true`, `isolatedModules: true`, `type` imports, null guards).

## Remaining Verification / Risks

- `node`/`npm` and Docker are outside the leaf worker sandbox; Master needs to run `npm run build` (`tsc -b && vite build`), rebuild the `frontend` container, and run live Playwright + DB price-change refresh verification.
- `Add to Cart` on `ProductDetail` currently provides a polite status placeholder until D01 connects `localStorage` cart persistence.
