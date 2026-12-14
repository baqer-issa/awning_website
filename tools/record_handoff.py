"""Master-only snapshot helper; never changes scheduler status."""
from pathlib import Path
import datetime,json,sys
root=Path(__file__).resolve().parents[1]
state=json.loads((root/'docs/orchestration.json').read_text())
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
note=' '.join(sys.argv[1:]) or 'State snapshot'
verified=[k for k,v in state.items() if v['status']=='verified']
active=[k+': '+v['status'] for k,v in state.items() if v['status'] in ('running','review')]
pending=[k for k,v in state.items() if v['status']=='pending']
blocked=[k for k,v in state.items() if v['status']=='blocked']
text=f'''# ShadeCraft handoff

Current master: OpenAI Codex /root. Last updated: {now}.
Phase/milestone: {note}

- Verified: {', '.join(verified) or 'none'}.
- Active assignments: {', '.join(active) or 'none'}. Exact scopes and prompts: docs/prompt-log.md and docs/prompts/.
- Pending: {', '.join(pending) or 'none'}.
- Blocked: {', '.join(blocked) or 'none'}.
- Modified files: docs/evidence/A01/initial-tree.json preserves baseline; all later non-Prototype application files are new. Detailed owner deliverables/checks in docs/progress.md. No usable Git checkout (.git empty at start).
- Architecture: contract revision 1 in docs/contracts.md. Five services, MySQL 8.4 InnoDB, atomic checkout writes owned by orders, Decimal prices, mock payments. Three simultaneous worker slots. See docs/decisions.md.
- Known issues / failed tests / last successful commands: docs/known-issues.md and latest entries in docs/progress.md; actual artifacts in docs/evidence/. Do not infer passing status from files alone.
- Docker: daemon accessible only with approved escalation. Preserve existing workloads. Master owns lifecycle. Isolated project sc_accept_20261213 at 18080, later sc_fresh_20261213 at 18081. Secrets in external /tmp/shadecraft-qa.env or ignored .env; never print contents. No down -v on student projects.
- Next recommended actions: {note}
- Resume: read AGENTS.md, START-HERE.md, contracts, progress, known issues and this handoff. Run python3 tools/loop.py status and inspect JSON history. Reconcile active assignments with live agents and actual files before resuming or blocking; do not restart verified tasks. Continue eligible features with disjoint writes and independent master acceptance. Native workers are leaves. Keep frontend PNG originals untouched. Never publish/push/submit.
- Human actions remaining: recover original Figma/ChatGPT transcripts, individual review/reflection, record 5–8 minute demo, confirm GitHub access and submit coursework personally. No human review or authorship is inferred.
'''
(root/'HANDOFF.md').write_text(text)
with (root/'docs/progress.md').open('a') as f:f.write(f'\n## {now}\n{note}\nVerified: {", ".join(verified)}. Active: {", ".join(active)}. Blocked: {", ".join(blocked)}.\n')
