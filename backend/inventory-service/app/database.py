"""Read-only inventory repository; each request owns and closes its connection."""
import json
import os
from contextlib import contextmanager

import pymysql


@contextmanager
def connection():
    conn = pymysql.connect(
        host=os.getenv("DB_HOST", "db"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "inventory_app"),
        password=os.environ["DB_PASSWORD"],
        database=os.getenv("DB_NAME", "shadecraft"),
        charset="utf8mb4", cursorclass=pymysql.cursors.DictCursor,
        autocommit=True, connect_timeout=3, read_timeout=3, write_timeout=3,
    )
    try:
        yield conn
    finally:
        conn.close()


SELECT_PRODUCT = """SELECT p.id, p.name, p.description, c.name AS category,
    p.price, p.available_quantity, p.image_url, p.specifications
    FROM products p JOIN categories c ON c.id = p.category_id"""


def serialize_product(row):
    product = dict(row)
    product["price"] = format(row["price"], ".2f")
    if isinstance(product["specifications"], str):
        product["specifications"] = json.loads(product["specifications"])
    return product


class ProductRepository:
    def health(self):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()

    def list_products(self, name=None):
        query, params = SELECT_PRODUCT, ()
        if name:
            # LOCATE makes user '%' and '_' literal partial-name characters.
            query += " WHERE LOCATE(LOWER(%s), LOWER(p.name)) > 0"
            params = (name,)
        query += " ORDER BY p.id"
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(query, params)
            return [serialize_product(row) for row in cursor.fetchall()]

    def get_product(self, product_id):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(SELECT_PRODUCT + " WHERE p.id = %s", (product_id,))
            row = cursor.fetchone()
            return serialize_product(row) if row else None

    def get_stock_by_ids(self, product_ids):
        ordered_ids = sorted(set(product_ids))
        if not ordered_ids:
            return {}
        placeholders = ", ".join(["%s"] * len(ordered_ids))
        query = (
            f"SELECT id, available_quantity FROM products "
            f"WHERE id IN ({placeholders}) ORDER BY id"
        )
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute(query, tuple(ordered_ids))
            return {row["id"]: row["available_quantity"] for row in cursor.fetchall()}
