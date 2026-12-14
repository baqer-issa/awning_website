# A02 Combined Boot Master Verification
- Command: `docker compose -p sc_accept_20261213 --env-file /tmp/shadecraft-qa.env up -d --build && docker compose -p sc_accept_20261213 --env-file /tmp/shadecraft-qa.env ps`
- Exit code: 0
- All 5 services healthy:
  - `sc_accept_20261213-db-1`: Up (healthy)
  - `sc_accept_20261213-inventory-1`: Up (healthy)
  - `sc_accept_20261213-orders-1`: Up (healthy)
  - `sc_accept_20261213-frontend-1`: Up (healthy)
  - `sc_accept_20261213-gateway-1`: Up (healthy), 127.0.0.1:18080->80/tcp
