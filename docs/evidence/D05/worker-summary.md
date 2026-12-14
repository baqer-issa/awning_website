# D05 Worker Summary — Checkout Failure & Recovery Handling

## Feature ID
D05 — Comprehensive failure handling on Checkout (`409 INSUFFICIENT_STOCK`, `422 VALIDATION_ERROR`, `404 PRODUCT_NOT_FOUND`, `503 DEPENDENCY_UNAVAILABLE`, `500 INTERNAL_ERROR`, and network/timeout failures).

## Changed Paths
- `frontend/src/pages/Checkout.tsx`
- `frontend/src/api.ts`
- `frontend/src/styles.css`
- `docs/evidence/D05/worker-summary.md`

## Implemented Behavior
1. **409 `INSUFFICIENT_STOCK` recovery**:
   - Cart is never cleared on failure.
   - Immediately calls `fetchProducts()` to refresh live stock numbers in `catalog` without auto-mutating the cart via `reconcileWithCatalog`, keeping the user's cart intact and the 409 alert visible.
   - Parses `submitError.details.shortages` (`[{product_id, requested, available}]`) and resolves each product name from the live catalog or active quote (falling back to `Product #{product_id}`).
   - Accessible `role="alert"` banner (programmatically focused on error) lists each affected item with requested vs. available stock and provides per-item one-click recovery buttons (`Update to {available} available` when `available > 0`, `Remove unavailable item` when `available === 0`), an `Apply all stock adjustments` button when multiple items have shortages, and a `Return to Cart` link.
   - Visually highlights affected rows in the Step 3 Order Review list (`.checkout-quote-row.is-shortage`) with an inline shortage callout and one-click recovery button.
2. **422 `VALIDATION_ERROR` recovery**:
   - Cart and all in-memory form values are preserved.
   - Parses `submitError.details.fields` (`[{field, message}]`, normalizing optional `body.` prefixes) and renders a bulleted list of human-readable field issues.
   - Provides direct `Edit Contact` / `Edit Shipping` buttons (and `Return to Cart` for `items.*`) that populate the corresponding step's inline field errors and jump back without losing any other form values.
3. **404 `PRODUCT_NOT_FOUND` recovery**:
   - Cart is preserved and `fetchProducts()` refreshes catalog state.
   - Identifies missing product IDs from `submitError.details.product_ids`, highlights matching rows in Step 3, and provides `Remove unavailable item`, `Remove all unavailable items` (when multiple), and `Return to Cart`.
4. **503 `DEPENDENCY_UNAVAILABLE`, 500 `INTERNAL_ERROR`, and Network/Timeout (`isTimeout` / HTTP 504) recovery**:
   - Cart is preserved across all error paths.
   - Never silently or automatically resubmits uncertain/timed-out orders.
   - Timeouts and network interruptions display the reassuring notice: *"We couldn't confirm whether your order was received due to a connection timeout. Your cart has been preserved — please check your order status or wait a moment before trying again."* plus an explicit note that the order was not automatically resubmitted.
   - 503 and 500 errors display safe, user-friendly messages without exposing raw stack traces or SQL, allowing manual retry via `Place Order`.
5. **Error clearing & styling**:
   - `submitError` is cleared cleanly whenever the user edits item quantities, removes an item, clicks a recovery action, changes payment method, or navigates back to an earlier step.
   - Styled with ShadeCraft design tokens (`#183d32`, `#f8f6f1`, `#e8dfd0`, accessible error contrast `#9e2a1c`) and responsive stacking rules for zero horizontal overflow at 1440px and 390px.

## Verification Status & Risks
- Static TypeScript/JSX/CSS review completed against `tsconfig.json` (`strict: true`, `react-jsx`) and `docs/contracts.md` revision 1.
- `node`/`npm` are outside the leaf worker sandbox; Master will run `npm run build`, rebuild `frontend`, and execute live Playwright verification for 409 shortage recovery, 422, 503, and timeout scenarios.
