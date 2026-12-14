#!/bin/bash
# Keep non-executable: official mysql:8.4 entrypoint sources this script,
# providing docker_process_sql and authenticated initialization connection.
shadecraft_initialize() {
  : "${MYSQL_DATABASE:?MYSQL_DATABASE is required}"
  : "${INVENTORY_DB_PASSWORD:?INVENTORY_DB_PASSWORD is required}"
  : "${ORDERS_DB_PASSWORD:?ORDERS_DB_PASSWORD is required}"
  if [[ ! "$MYSQL_DATABASE" =~ ^[A-Za-z][A-Za-z0-9_]{0,63}$ ]]; then
    echo 'MYSQL_DATABASE must be a safe SQL identifier (1–64 characters).' >&2
    return 1
  fi
  if ! declare -F docker_process_sql >/dev/null; then
    echo 'This script must be sourced by the official MySQL entrypoint.' >&2
    return 1
  fi
  local source_dir inventory_password_sql orders_password_sql
  source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  # NO_BACKSLASH_ESCAPES + doubled quotes safely handles SQL literal values.
  inventory_password_sql="${INVENTORY_DB_PASSWORD//\'/\'\'}"
  orders_password_sql="${ORDERS_DB_PASSWORD//\'/\'\'}"
  docker_process_sql --database="$MYSQL_DATABASE" < "$source_dir/migrations/001_schema.sql"
  docker_process_sql --database="$MYSQL_DATABASE" < "$source_dir/seeds/001_products.sql"
  docker_process_sql <<SQL
SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES';
CREATE USER 'inventory_app'@'%' IDENTIFIED BY '${inventory_password_sql}';
CREATE USER 'orders_app'@'%' IDENTIFIED BY '${orders_password_sql}';
GRANT SELECT ON \`${MYSQL_DATABASE}\`.categories TO 'inventory_app'@'%';
GRANT SELECT ON \`${MYSQL_DATABASE}\`.products TO 'inventory_app'@'%';
GRANT SELECT ON \`${MYSQL_DATABASE}\`.categories TO 'orders_app'@'%';
GRANT SELECT ON \`${MYSQL_DATABASE}\`.products TO 'orders_app'@'%';
GRANT UPDATE (available_quantity) ON \`${MYSQL_DATABASE}\`.products TO 'orders_app'@'%';
GRANT SELECT, INSERT ON \`${MYSQL_DATABASE}\`.customers TO 'orders_app'@'%';
GRANT SELECT, INSERT ON \`${MYSQL_DATABASE}\`.orders TO 'orders_app'@'%';
GRANT SELECT, INSERT ON \`${MYSQL_DATABASE}\`.order_items TO 'orders_app'@'%';
GRANT SELECT, INSERT ON \`${MYSQL_DATABASE}\`.shipping_info TO 'orders_app'@'%';
GRANT SELECT, INSERT ON \`${MYSQL_DATABASE}\`.payments TO 'orders_app'@'%';
SQL
}
shadecraft_initialize
unset -f shadecraft_initialize
