-- Synthetic catalog. Names/prices/stock follow the supplied prototype inventory.
-- Product 8 deliberately has one unit (prototype: four) for the stale-cart demo.
-- Descriptions/specifications are synthetic assumptions, not manufacturer claims.
START TRANSACTION;
INSERT INTO categories (id, name) VALUES (1, 'Residential'), (2, 'Commercial');
INSERT INTO products (id, category_id, sku, name, description, image_url, specifications, price, available_quantity) VALUES
(1, 1, 'SC-001', 'Retractable Patio Awning', 'Adjustable shade for relaxing on a residential patio.', '/assets/product-1.png', JSON_OBJECT('Type','Retractable','Use','Patio'), 899.99, 12),
(2, 1, 'SC-002', 'Motorized Luxury Awning', 'Convenient motorized shade for outdoor living spaces.', '/assets/product-2.png', JSON_OBJECT('Type','Motorized','Use','Patio'), 1499.99, 8),
(3, 1, 'SC-003', 'Window Canopy Awning', 'A compact canopy for a residential window.', '/assets/product-3.png', JSON_OBJECT('Type','Fixed canopy','Use','Window'), 249.99, 25),
(4, 2, 'SC-004', 'Commercial Storefront Awning', 'Welcoming shade for a storefront entrance.', '/assets/product-4.png', JSON_OBJECT('Type','Fixed canopy','Use','Storefront'), 1199.99, 6),
(5, 1, 'SC-005', 'Freestanding Garden Awning', 'Independent shade for a garden seating area.', '/assets/product-5.png', JSON_OBJECT('Type','Freestanding','Use','Garden'), 649.99, 15),
(6, 1, 'SC-006', 'Door Entrance Awning', 'Compact overhead cover for a doorway.', '/assets/product-6.png', JSON_OBJECT('Type','Fixed canopy','Use','Entrance'), 189.99, 20),
(7, 1, 'SC-007', 'Vertical Privacy Awning', 'Vertical shade and privacy for an outdoor seating space.', '/assets/product-7.png', JSON_OBJECT('Type','Vertical','Use','Privacy'), 349.99, 10),
(8, 1, 'SC-008', 'Pergola Retractable Canopy', 'Retractable overhead shade for a pergola.', '/assets/product-8.png', JSON_OBJECT('Type','Retractable canopy','Use','Pergola'), 1899.99, 1);
COMMIT;
