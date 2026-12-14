"""Standalone real-MySQL C05 verification script.

Uses DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, and INVENTORY_BASE_URL
from the environment so it can run directly inside the `orders` container
against real MySQL 8.4 without requiring pytest or httpx.

Verifies:
  (a) Injected `_after_first_write_hook` failure rolls back cleanly across all
      5 order-related tables and leaves product stock untouched.
  (b) Two simultaneous checkouts racing on a 1-stock product (default product 8,
      override via TARGET_PRODUCT_ID) serialize via InnoDB `SELECT ... FOR UPDATE`,
      producing statuses [201, 409], exactly 1 new row per order-related table,
      and product stock decremented from 1 to 0.
"""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import threading

if "__file__" in globals():
    _service_root = str(Path(__file__).resolve().parents[1])
    if _service_root not in sys.path:
        sys.path.insert(0, _service_root)
if "/app" not in sys.path and Path("/app/app").is_dir():
    sys.path.insert(0, "/app")
if "" not in sys.path:
    sys.path.insert(0, "")

from app import db, main  # noqa: E402
from app.models import Checkout  # noqa: E402

ORDER_TABLES = ("customers", "orders", "order_items", "shipping_info", "payments")


def snapshot_db(product_id: int) -> dict:
    counts: dict[str, int] = {}
    with db.connect(autocommit=True) as connection:
        with connection.cursor() as cursor:
            for table in ORDER_TABLES:
                cursor.execute(f"SELECT COUNT(*) AS cnt FROM {table}")
                counts[table] = int(cursor.fetchone()["cnt"])
            cursor.execute(
                "SELECT id, name, available_quantity FROM products WHERE id = %s",
                (product_id,),
            )
            product = cursor.fetchone()
    if product is None:
        raise RuntimeError(f"Target product_id={product_id} does not exist in products table.")
    return {
        "counts": counts,
        "product": {
            "id": int(product["id"]),
            "name": product["name"],
            "available_quantity": int(product["available_quantity"]),
        },
    }


def make_checkout_payload(product_id: int, email: str) -> Checkout:
    return Checkout.model_validate(
        {
            "customer": {
                "first_name": "Verify",
                "last_name": "C05",
                "email": email,
                "phone": "2025550199",
            },
            "shipping": {
                "address": "500 Contention Ave",
                "apartment": "",
                "city": "Columbus",
                "state": "OH",
                "zip_code": "43210",
                "country": "US",
            },
            "items": [{"product_id": product_id, "quantity": 1}],
            "payment_method": "DEMO_VISA",
        }
    )


def verify_rollback(product_id: int) -> dict:
    before = snapshot_db(product_id)
    original_hook = main._after_first_write_hook

    def injected_failure() -> None:
        raise RuntimeError("C05 real-MySQL injected rollback failure after first write")

    main._after_first_write_hook = injected_failure
    try:
        response = main.checkout(make_checkout_payload(product_id, "rollback-c05@example.test"))
    finally:
        main._after_first_write_hook = original_hook

    after = snapshot_db(product_id)
    body = json.loads(response.body.decode("utf-8"))

    assert response.status_code == 500, f"Expected 500 on injected failure, got {response.status_code}: {body}"
    assert body == {
        "code": "INTERNAL_ERROR",
        "message": "The request could not be completed.",
    }, f"Unexpected rollback error envelope: {body}"
    assert after == before, f"Rollback did not restore DB state!\nbefore={before}\nafter={after}"

    return {
        "before": before,
        "after": after,
        "status_code": response.status_code,
        "body": body,
        "passed": True,
    }


def verify_contention(product_id: int) -> dict:
    before = snapshot_db(product_id)
    assert before["product"]["available_quantity"] == 1, (
        f"Contention test requires product {product_id} to have available_quantity == 1, "
        f"found {before['product']['available_quantity']}"
    )

    barrier = threading.Barrier(2)
    original_execute = main._execute_checkout

    def synchronized_execute(payload: Checkout):
        # Both threads pass the real HTTP inventory precheck first, then wait here
        # so both enter InnoDB SELECT ... FOR UPDATE simultaneously.
        barrier.wait(timeout=10)
        return original_execute(payload)

    main._execute_checkout = synchronized_execute
    try:
        def run_buyer(email: str) -> dict:
            resp = main.checkout(make_checkout_payload(product_id, email))
            return {
                "email": email,
                "status_code": resp.status_code,
                "body": json.loads(resp.body.decode("utf-8")),
            }

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(run_buyer, "race-buyer-1@example.test")
            f2 = pool.submit(run_buyer, "race-buyer-2@example.test")
            outcomes = [f1.result(timeout=15), f2.result(timeout=15)]
    finally:
        main._execute_checkout = original_execute

    after = snapshot_db(product_id)

    statuses = sorted(o["status_code"] for o in outcomes)
    assert statuses == [201, 409], f"Expected statuses [201, 409], got {statuses}: {outcomes}"

    winner = next(o for o in outcomes if o["status_code"] == 201)
    loser = next(o for o in outcomes if o["status_code"] == 409)

    assert winner["body"].get("confirmation_number", "").startswith("SC-"), f"Invalid winner body: {winner}"
    assert winner["body"].get("payment_reference", "").startswith("PAY-"), f"Invalid winner body: {winner}"
    assert loser["body"] == {
        "code": "INSUFFICIENT_STOCK",
        "message": "Some items are no longer available.",
        "details": {
            "shortages": [{"product_id": product_id, "requested": 1, "available": 0}],
        },
    }, f"Unexpected loser 409 body: {loser}"

    assert after["product"]["available_quantity"] == 0, (
        f"Expected stock 0 after contention test, got {after['product']['available_quantity']}"
    )
    for table in ORDER_TABLES:
        expected = before["counts"][table] + 1
        actual = after["counts"][table]
        assert actual == expected, (
            f"Table {table}: expected {expected} rows after contention test, got {actual}"
        )

    return {
        "before": before,
        "after": after,
        "statuses_sorted": statuses,
        "outcomes": outcomes,
        "passed": True,
    }


def main_cli() -> int:
    product_id = int(os.getenv("TARGET_PRODUCT_ID", "8"))
    report = {
        "target_product_id": product_id,
        "rollback_test": verify_rollback(product_id),
        "contention_test": verify_contention(product_id),
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main_cli())
