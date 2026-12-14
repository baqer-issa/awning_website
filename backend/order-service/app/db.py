import os
import pymysql


def connect(autocommit: bool = True):
    return pymysql.connect(
        host=os.getenv("DB_HOST", "db"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "orders_app"),
        password=os.environ["DB_PASSWORD"],
        database=os.getenv("DB_NAME", "shadecraft"),
        charset="utf8mb4", cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=3, read_timeout=5, write_timeout=5, autocommit=autocommit,
    )
