# A04 database worker result

Commands actually executed:

- `bash -n database/init.sh` — exit 0.
- `python3 -B -m unittest discover -s database/tests -v` — exit 0, three tests passed; output in `offline-checks.txt`.

Offline tests check sourced entrypoint behavior, unsafe database identifier
rejection, and literal password escaping with synthetic quote/backslash values.
They do not execute MySQL. Master retains fresh database, grant enforcement and
restart acceptance. `database/validate.sql` is read-only inspection support.

Files created: `database/migrations/001_schema.sql`,
`database/seeds/001_products.sql`, `database/init.sh`, `database/validate.sql`,
`database/README.md`, `database/tests/test_init.py`,
`docs/evidence/A04/offline-checks.txt`, and this result.

Integration agreement with platform: mount entire `database/` read-only at
`/docker-entrypoint-initdb.d`; `init.sh` stays non-executable and resolves SQL
relative to its actual location. No interface revision proposed.

Catalog departure: product 8 stock is one rather than prototype four for final
unit demonstration, as specified by contract revision 1. Descriptions and
specifications are synthetic assumptions. No customer/order fixtures seeded.
