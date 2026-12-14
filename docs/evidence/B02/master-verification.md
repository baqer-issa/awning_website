# B02 Master Verification
- Unit tests: `cd backend/inventory-service && .venv/bin/pytest -q` -> exit 0, 31 passed in 0.33s.
- Live MySQL check (`sc_accept_20261213-inventory-1`):
  - Before stock: `{1: 11, 2: 8, 3: 25, 4: 6, 5: 15, 6: 20, 7: 10, 8: 1}`
  - Available cart (id 1 qty 1, id 8 qty 1): 200 `{'available': True, 'shortages': []}`
  - Mixed cart with duplicate aggregation (id 1 qty 1, id 8 qty 1 + 1): 200 `{'available': False, 'shortages': [{'product_id': 8, 'requested': 2, 'available': 1}]}`
  - Missing product (id 999): 404 `PRODUCT_NOT_FOUND` with `details.product_ids: [999]`
  - After stock equals before stock: True (no writes).
