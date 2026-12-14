# E02 Two-Tab Demo & Visual Audit Report

- **Base URL**: `http://127.0.0.1:18080` (`sc_accept_20261213`)
- **Viewports audited**: Desktop `1440x900` and Mobile `390x844` across `/`, `/shop`, `/products/8`, `/about`, `/contact`, plus `/cart`, `/checkout` steps 1–3, Confirmation, and 409 Shortage views.
- **Responsive & Asset Results** (`docs/evidence/E02/results.json`):
  - Zero horizontal overflow (`scrollWidth <= innerWidth`) across all 10 desktop/mobile captures.
  - Zero broken images (`brokenImgs: 0`) across all views.
  - Zero JavaScript console/page errors (`errors: []`).
- **Two-Tab Final-Unit Checkout Demo** (Product 8: `Pergola Retractable Canopy`, stock = 1):
  - Tab 1 (`tab1@example.test`) placed order -> HTTP `201`, Confirmation `SC-94FFD42D7DBA`, cart cleared.
  - Tab 2 (`tab2@example.test`) placed order -> HTTP `409 INSUFFICIENT_STOCK`, cart preserved (`[{"product_id":8,"quantity":1}]`), alert identified `"Pergola Retractable Canopy"` with `0` available.
  - Final `GET /api/products/8` stock: `0`.
- **Documented Prototype Assumptions & Departures**:
  - `Prototype/` contains 678 individual Figma-exported PNG layers (no full-page composite screenshots, layout coordinates, or font metadata). All layouts, spacing, and typography were reconstructed faithfully from the extracted palette (`#183d32`, `#f8f6f1`, `#e8dfd0`, terracotta accent) and individual layer dimensions in `docs/evidence/A01/prototype-findings.json`.
  - Product 8 (`Pergola Retractable Canopy`) seeded with `available_quantity = 1` (vs. 4 in prototype text) to guarantee a demonstrable final-unit purchase & 409 rejection.
  - Raw payment card fields replaced with allowlisted simulated payment methods (`DEMO_VISA`, `DEMO_MASTERCARD`, `DEMO_DISCOVER`).
  - `.eyebrow` terracotta color darkened slightly (`#a65c3d` -> `#8c472b`) to meet WCAG AA >= 4.5:1 text contrast on both `#f8f6f1` and `#e8dfd0`.
- **Comparison Screenshots**: `docs/evidence/ui/E02-*.png`, `B03-*.png`, `B04-*.png`, `D01-*.png`, `D02-*.png`, `D03-*.png`, `D04-*.png`, `D05-*.png`, `B05-*.png`.
