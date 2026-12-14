import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import pymysql
from starlette.exceptions import HTTPException

from . import db, inventory_client
from .inventory_client import (
    InsufficientStockError,
    InventoryUnavailableError,
    ProductNotFoundError,
)
from .models import Cart, Checkout
from .pricing import calculate_pricing

app = FastAPI(title="ShadeCraft Orders", docs_url=None, redoc_url=None)


def error(status, code, message, details=None):
    content = {"code": code, "message": message}
    if details is not None:
        content["details"] = details
    return JSONResponse(status_code=status, content=content)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Never echo inputs, contexts, request bodies or SQL details.
    fields = [{"field": ".".join(str(p) for p in e["loc"] if p != "body"),
               "message": "Invalid or missing value."} for e in exc.errors()]
    return error(422, "VALIDATION_ERROR", "Check the supplied fields.", {"fields": fields})


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    return error(exc.status_code, "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR", "Request not available.")


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    return error(500, "INTERNAL_ERROR", "The request could not be completed.")


@app.get("/health")
def health():
    try:
        with db.connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        return {"status": "ok"}
    except Exception:
        return error(503, "DEPENDENCY_UNAVAILABLE", "Database is unavailable.")


@app.post("/api/orders/quote")
def quote(payload: Cart):
    product_ids = [item.product_id for item in payload.items]
    placeholders = ", ".join(["%s"] * len(product_ids))
    query = f"SELECT id, name, price FROM products WHERE id IN ({placeholders})"
    try:
        with db.connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute(query, tuple(product_ids))
                rows = cursor.fetchall()
    except pymysql.MySQLError:
        return error(503, "DEPENDENCY_UNAVAILABLE", "Order service is temporarily unavailable.")

    products_by_id = {int(row["id"]): row for row in rows}
    missing_ids = sorted(pid for pid in product_ids if pid not in products_by_id)
    if missing_ids:
        return error(
            404,
            "PRODUCT_NOT_FOUND",
            "A requested product was not found.",
            {"product_ids": missing_ids},
        )

    summary = calculate_pricing(payload.items, products_by_id)
    return summary.to_dict()


def _after_first_write_hook() -> None:
    """No-op hook invoked after the first write; monkeypatched in rollback tests."""
    return None


def _generate_confirmation_number() -> str:
    return f"SC-{uuid.uuid4().hex[:12].upper()}"


def _generate_payment_reference() -> str:
    return f"PAY-{uuid.uuid4().hex[:12].upper()}"


def _safe_rollback(connection) -> None:
    try:
        connection.rollback()
    except Exception:
        pass


def _execute_checkout(payload: Checkout):
    items = sorted(payload.items, key=lambda item: item.product_id)
    product_ids = [item.product_id for item in items]
    placeholders = ", ".join(["%s"] * len(product_ids))
    lock_query = (
        "SELECT id, name, price, available_quantity "
        f"FROM products WHERE id IN ({placeholders}) ORDER BY id ASC FOR UPDATE"
    )

    try:
        with db.connect(autocommit=False) as connection:
            committed = False
            try:
                connection.begin()
                with connection.cursor() as cursor:
                    cursor.execute(lock_query, tuple(product_ids))
                    rows = cursor.fetchall()

                    locked_products_by_id = {int(row["id"]): row for row in rows}
                    missing_ids = sorted(
                        pid for pid in product_ids if pid not in locked_products_by_id
                    )
                    if missing_ids:
                        connection.rollback()
                        return error(
                            404,
                            "PRODUCT_NOT_FOUND",
                            "A requested product was not found.",
                            {"product_ids": missing_ids},
                        )

                    shortages = []
                    for item in items:
                        available = int(locked_products_by_id[item.product_id]["available_quantity"])
                        if item.quantity > available:
                            shortages.append(
                                {
                                    "product_id": item.product_id,
                                    "requested": item.quantity,
                                    "available": available,
                                }
                            )
                    if shortages:
                        connection.rollback()
                        return error(
                            409,
                            "INSUFFICIENT_STOCK",
                            "Some items are no longer available.",
                            {"shortages": shortages},
                        )

                    summary = calculate_pricing(items, locked_products_by_id)
                    confirmation_number = _generate_confirmation_number()
                    payment_reference = _generate_payment_reference()

                    cursor.execute(
                        "INSERT INTO customers (first_name, last_name, email, phone) "
                        "VALUES (%s, %s, %s, %s)",
                        (
                            payload.customer.first_name,
                            payload.customer.last_name,
                            payload.customer.email,
                            payload.customer.phone,
                        ),
                    )
                    customer_id = cursor.lastrowid

                    _after_first_write_hook()

                    cursor.execute(
                        "INSERT INTO orders "
                        "(customer_id, confirmation_number, status, subtotal, shipping_cost, tax, total) "
                        "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                        (
                            customer_id,
                            confirmation_number,
                            "CONFIRMED",
                            summary.subtotal,
                            summary.shipping_cost,
                            summary.tax,
                            summary.total,
                        ),
                    )
                    order_id = cursor.lastrowid

                    for line in summary.lines:
                        cursor.execute(
                            "INSERT INTO order_items "
                            "(order_id, product_id, quantity, unit_price, line_total) "
                            "VALUES (%s, %s, %s, %s, %s)",
                            (
                                order_id,
                                line.product_id,
                                line.quantity,
                                line.unit_price,
                                line.line_total,
                            ),
                        )

                    cursor.execute(
                        "INSERT INTO shipping_info "
                        "(order_id, address, apartment, city, state, zip_code, country) "
                        "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                        (
                            order_id,
                            payload.shipping.address,
                            payload.shipping.apartment,
                            payload.shipping.city,
                            payload.shipping.state,
                            payload.shipping.zip_code,
                            payload.shipping.country,
                        ),
                    )

                    cursor.execute(
                        "INSERT INTO payments "
                        "(order_id, payment_reference, method, amount, status) "
                        "VALUES (%s, %s, %s, %s, %s)",
                        (
                            order_id,
                            payment_reference,
                            payload.payment_method,
                            summary.total,
                            "SIMULATED",
                        ),
                    )

                    for item in items:
                        cursor.execute(
                            "UPDATE products "
                            "SET available_quantity = available_quantity - %s "
                            "WHERE id = %s AND available_quantity >= %s",
                            (item.quantity, item.product_id, item.quantity),
                        )
                        if cursor.rowcount != 1:
                            connection.rollback()
                            available = int(
                                locked_products_by_id[item.product_id]["available_quantity"]
                            )
                            return error(
                                409,
                                "INSUFFICIENT_STOCK",
                                "Some items are no longer available.",
                                {
                                    "shortages": [
                                        {
                                            "product_id": item.product_id,
                                            "requested": item.quantity,
                                            "available": available
                                            if available < item.quantity
                                            else 0,
                                        }
                                    ]
                                },
                            )

                connection.commit()
                committed = True
            except pymysql.MySQLError:
                if not committed:
                    _safe_rollback(connection)
                return error(
                    503,
                    "DEPENDENCY_UNAVAILABLE",
                    "Order service is temporarily unavailable.",
                )
            except Exception:
                if not committed:
                    _safe_rollback(connection)
                return error(
                    500,
                    "INTERNAL_ERROR",
                    "The request could not be completed.",
                )
    except pymysql.MySQLError:
        return error(
            503,
            "DEPENDENCY_UNAVAILABLE",
            "Order service is temporarily unavailable.",
        )
    except Exception:
        return error(
            500,
            "INTERNAL_ERROR",
            "The request could not be completed.",
        )

    return JSONResponse(
        status_code=201,
        content={
            **summary.to_dict(),
            "confirmation_number": confirmation_number,
            "payment_reference": payment_reference,
        },
    )


@app.post("/api/orders")
def checkout(payload: Checkout):
    try:
        inventory_client.check_availability(payload.items)
    except InsufficientStockError as exc:
        return error(
            409,
            "INSUFFICIENT_STOCK",
            "Some items are no longer available.",
            {"shortages": exc.shortages},
        )
    except ProductNotFoundError as exc:
        return error(
            404,
            "PRODUCT_NOT_FOUND",
            "A requested product was not found.",
            {"product_ids": exc.product_ids},
        )
    except InventoryUnavailableError:
        return error(
            503,
            "DEPENDENCY_UNAVAILABLE",
            "Inventory service is temporarily unavailable.",
        )

    return _execute_checkout(payload)
