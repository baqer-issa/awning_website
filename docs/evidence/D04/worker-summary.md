# D04 Worker Summary — Place Order, Double-Submit Guard & Order Confirmation

## Feature ID
- **D04**: Wire `Place Order` to `POST /api/orders`, disable repeat clicks while pending, clear cart only on 201 success, refetch inventory, and render the Order Confirmation screen.

## Changed Paths
- `frontend/src/types.ts`
- `frontend/src/api.ts`
- `frontend/src/pages/Checkout.tsx`
- `frontend/src/styles.css`
- `docs/evidence/D04/worker-summary.md`

## Implementation Details
1. **Types (`frontend/src/types.ts`)**:
   - Added `ApiErrorField`, `ApiErrorShortage`, `ApiErrorDetails`, and updated `ApiErrorEnvelope` to match contract revision 1 (`code`, `message`, optional `details.fields`, `details.shortages`, `details.product_ids`).
   - Added `OrderCreatePayload` (`{ customer, shipping, items, payment_method }`) and `OrderConfirmation` (`OrderQuote & { confirmation_number, payment_reference }`).
2. **API Client (`frontend/src/api.ts`)**:
   - Kept `ApiClientError` for existing consumers (`ProductDetail.tsx`) and added `ApiRequestError` carrying `status`, `code`, `message`, `details`, and `isTimeout`.
   - Added `createOrder(payload)` calling relative `POST /api/orders` with a bounded 15s `AbortController` timeout and zero automatic retries.
   - Returns parsed `OrderConfirmation` on HTTP `201`; safely parses JSON error envelopes (with generic fallback for non-JSON) into `ApiRequestError` on non-201 responses; throws `ApiRequestError` with `status: 0`, `code: "NETWORK_OR_TIMEOUT"`, and `isTimeout: true` on network/timeout errors.
3. **Checkout Submission & Confirmation (`frontend/src/pages/Checkout.tsx`)**:
   - Wired `handlePlaceOrder` with both React `submitting` state and a synchronous `submittingRef` guard so rapid double-clicks cannot trigger concurrent `POST /api/orders` calls.
   - Disabled `Place Order` (`aria-busy="true"`, label `"Placing order…"`), Step 3 `Back`, Contact/Shipping `Edit`, stepper back buttons, quantity/remove controls, and payment radios while `submitting` is true.
   - On `201` success: saves the server `OrderConfirmation` (plus submitted customer, shipping, and payment label) in state, calls `clearCart()` only on success, triggers a background `fetchProducts()` refetch to refresh catalog stock, and renders the Order Confirmation view before the empty-cart guard.
   - Order Confirmation displays prominent `confirmation_number` and `payment_reference`, simulated payment badge, purchased line items, exact server `subtotal`, `shipping_cost`, `tax`, `total`, delivery/contact summary, and a `Continue Shopping` link to `/shop`.
   - On any failure (409, 422, 404, 503, 500, timeout/network): preserves the cart untouched and renders an accessible `role="alert"` error banner.
4. **Styling (`frontend/src/styles.css`)**:
   - Added `.checkout-submit-error`, disabled button states, and `.confirmation-*` layout/typography rules using ShadeCraft design tokens (`#183d32`, `#f8f6f1`, `#e8dfd0`), WCAG AA contrast, `overflow-wrap: anywhere` for UUID references/emails, and responsive single-column breakpoints for 390px mobile viewports.

## Verification & Remaining Checks
- Static symbol check (`grep`) confirmed all new types, `ApiRequestError`, `createOrder`, `submittingRef`, and removal of the temporary `orderPendingNotice` placeholder (exit code `0`).
- `node`/`npm` are outside the worker sandbox, so TypeScript compilation (`npm run build`), Docker `frontend` rebuild, and live end-to-end Playwright verification through NGINX + MySQL remain for Master to run.
- D05 will refine 409 item-level shortage rendering, 422 field-level error mapping, and timeout/service-failure recovery UX on top of `submitError: ApiRequestError | null`.
