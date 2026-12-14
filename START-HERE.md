# Start the ShadeCraft build

Copy AGENTS.md and the tools directory into the project root beside Prototype/. Merge any existing instructions and preserve existing tools with conflicting filenames. Open the project in a Codex session with subagent support. Use Python 3.10+ for the task board. The session performs delegation. Running the Python file alone only displays the board.

## Paste into the master session

> Act as the ShadeCraft master orchestrator. Read AGENTS.md and run the full 24-feature implementation loop now. Use native parallel subagents, starting with A01 discovery. Maintain the board with python3 tools/loop.py, log exact prompts and verify each result independently. Dispatch eligible work as slots free up, route failures back to owners and keep going through E05. Preserve Prototype/ and existing edits. Do not publish or submit. Show me evidence, outstanding checks and the remaining student actions.

## Resume after closing the session

> Read AGENTS.md, docs/orchestration.json, docs/progress.md and current changes. Reconcile interrupted work and resume the full parallel build at the first eligible tasks. Preserve verified results unless the code has changed. Continue until complete or genuinely blocked.

## Inspect without launching work

Run `python3 tools/loop.py status` from the project root. Run `python3 -B tools/test_loop.py` to simulate scheduling only. These checks do not exercise the storefront. The board survives closing the session. Workers require a live session.
