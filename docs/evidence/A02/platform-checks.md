# Infrastructure handoff — A02 / A03 preparation

Infrastructure leaf; 2026-12-13. Contract revision 1. No shared Compose lifecycle commands run.

Files delivered: `compose.yaml`, `gateway/Dockerfile`, `gateway/nginx.conf`, `.env.example`, `scripts/create-env.py`, this evidence file.

## Actual checks

- `docker compose version`: exit 0, Docker Compose version 5.5.1.
- `python3 scripts/create-env.py --output /tmp/shadecraft-platform-validation.env --port 18080`: exit 0; created synthetic local environment with mode 0600 without printing credentials.
- `docker compose --env-file /tmp/shadecraft-platform-validation.env config --quiet`: exit 0.
- `docker compose --env-file /tmp/shadecraft-platform-validation.env config --services`: exit 0; frontend, db, inventory, orders, gateway.
- Inline Python subprocess check of create-env.py: exit 0; creation exit 0, second invocation exit 2, mode 0600, configured port and byte-for-byte preservation on refusal all asserted.
- `docker image ls --format '{{.Repository}}:{{.Tag}}'` in sandbox: exit 1 (Docker socket permission). Repeated with approved escalation: exit 0. MySQL 8.4 available locally; nginx:1.28-alpine absent. No container launched.
- Repository git diff unavailable: checkout contains no readable Git repository (`git status --short`: exit 128). Existing files were inspected before creating owned new files.

Master review found database-name validation broader than the data initializer. Corrected to `[A-Za-z][A-Za-z0-9_]{0,63}` and reran Compose configuration validation plus invalid-name rejection checks (exit 0).

## Integration requirements and pending checks

- The complete `database/` directory mounts at `/docker-entrypoint-initdb.d:ro`, allowing non-executable `init.sh` to be sourced by the official MySQL entrypoint and read sibling migrations/seeds. This alignment follows the data owner and master review.
- Frontend owner supplies Dockerfile and dependency lock, serves on port 80, implements `/health`, and handles SPA fallback including direct `/shop` refresh.
- API owners supply Dockerfiles and dependency locks, serve port 8000, and make `/health` test the database connection.
- Gateway image runs as nginx user; config uses writable `/tmp` pid/temp paths. NGINX API proxy retains complete URI, upstream response status and disables retrying requests to avoid accidental checkout resubmission. Unknown API routes return JSON 404.
- Only gateway publishes a port bound to 127.0.0.1. Services use Compose DNS and a project-scoped default network. Named `db_data` is project-scoped, not external, and no fixed container names are set.
- All database credentials required via environment. Local generated env files must remain ignored; master owns root `.gitignore`.
- **Not yet verified:** image build, `nginx -t`, live service health, routing, browser direct refresh and restart persistence. Master must run these after all skeletons arrive, in isolated project `sc_accept_20261213` on 18080, then fresh project `sc_fresh_20261213` on 18081. Missing skeletons at initial handoff are dependencies, not passing implementation evidence.
