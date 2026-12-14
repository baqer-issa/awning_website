-- Read-only; run as administrator against the isolated acceptance database.
SELECT DATABASE() AS inspected_database, VERSION() AS mysql_version;
SELECT table_name, engine FROM information_schema.tables
WHERE table_schema = DATABASE() ORDER BY table_name;
SELECT COUNT(*) AS table_count, SUM(engine = 'InnoDB') AS innodb_count
FROM information_schema.tables WHERE table_schema = DATABASE();
SELECT id, name, price, available_quantity FROM products ORDER BY id;
SELECT 'customers' AS entity, COUNT(*) AS row_count FROM customers
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'order_items', COUNT(*) FROM order_items
UNION ALL SELECT 'shipping_info', COUNT(*) FROM shipping_info
UNION ALL SELECT 'payments', COUNT(*) FROM payments;
SELECT constraint_name, constraint_type FROM information_schema.table_constraints
WHERE constraint_schema = DATABASE() ORDER BY table_name, constraint_name;
SHOW GRANTS FOR 'inventory_app'@'%';
SHOW GRANTS FOR 'orders_app'@'%';
