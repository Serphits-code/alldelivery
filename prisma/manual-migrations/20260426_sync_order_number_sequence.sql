SELECT setval(
  pg_get_serial_sequence('"orders"', 'orderNumber'),
  COALESCE((SELECT MAX("orderNumber") FROM "orders"), 0) + 1,
  false
);