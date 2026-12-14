# Database initialization (schema revision 001)

Mount this directory read-only at `/docker-entrypoint-initdb.d` in the official
`mysql:8.4` image. Keep `init.sh` mode 0644: the image sources it and provides
its authenticated `docker_process_sql` helper. The script reads its SQL files
from subdirectories so the entrypoint does not execute them twice.

Required environment: `MYSQL_DATABASE`, `MYSQL_ROOT_PASSWORD`,
`INVENTORY_DB_PASSWORD`, and `ORDERS_DB_PASSWORD`. The database name must match
`[A-Za-z][A-Za-z0-9_]{0,63}`. Credentials belong in ignored local configuration.
Never enable shell tracing around initialization. SQL password literals use
quote doubling with `NO_BACKSLASH_ESCAPES`. Runtime accounts are distinct:

- `inventory_app`: SELECT on products and categories.
- `orders_app`: SELECT on products and categories; UPDATE only the
  available_quantity product column; SELECT and INSERT on the five checkout
  tables. No DELETE, DDL, account management, or grant rights.

MySQL initializes only an empty data directory. Neither service runs seeds.
Restarting the same project-scoped named volume preserves stock and orders.
Changing SQL files does not migrate an existing database; subsequent schema
changes require a new migration and explicit coordinated application. Do not
rerun seed SQL over existing data.

The seed contains eight synthetic products with prototype names and prices.
Product 8 has one unit rather than the prototype's four, enabling the final-unit
checkout demonstration. Descriptions/specifications are synthetic assumptions.
There are no seeded customers, orders, items, shipping records, or payments.

Offline checks: `bash -n database/init.sh` and
`python3 -B -m unittest discover -s database/tests -v`.
Actual acceptance requires MySQL 8.4; offline checks do not substitute for it.

From the project root, using the master's isolated Compose project/environment:

```bash
docker compose --env-file /tmp/shadecraft-accept.env -p sc_accept_20261213 exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot "$MYSQL_DATABASE"' < database/validate.sql
```

Expect seven InnoDB tables, eight distinct products, all checkout table counts
zero on a fresh volume, and the grants above. For repeat-start proof, capture
product 8 stock, update it to zero **only in the isolated acceptance database**,
restart the database through the master, and verify zero persists. Preserve the
student volume. Later E03 verifies persistence after a real purchase.
