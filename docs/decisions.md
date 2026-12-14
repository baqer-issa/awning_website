# Decisions

- 2026-12-13, master: use mandated five-service architecture and contract revision 1; shared MySQL enables atomic checkout, with explicit service coupling.
- Available concurrency is three workers plus master. Schedule batches without reserving waiting workers.
- Repository baseline contains only instructions, scheduler and 678 PNGs; .git is empty, so preserve baseline using SHA-256 inventory rather than Git diffs. Do not initialize or publish Git without need.
- Docker daemon accessible with approved sandbox escalation. Preserve existing containers and volumes. Use isolated project sc_accept_20261213 at port 18080.
- All customer/contact/payment examples are simulated. Tax 7.5% and inclusive $1,000 free shipping are simulation rules, not jurisdictional claims.
