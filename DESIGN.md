# Design (DRAFT, max two pages when final)

Sections still to write:
- engines and their interface;
- levels of routing;
- the switch-cost model;
- what each switch loses;
- compaction.

The plan is in `notes/plugin-plan.md`.

## Pinned platform and how the plugin is run
- **Pi 1.8.0** (`@earendil-works/pi-coding-agent`). **Harbor 0.28.0**, Pi adapter
  `harbor.agents.installed.pi.Pi`.
- **Our agent classes:**
  - `harbor_ext/pi_in_repo.py:PiInRepo` (configurations A and B);
  - `harbor_ext/routed_pi.py:RoutedPi` (Best), which is `PiInRepo` plus
    `--extension /tmp/harbor-pi-agent/routed-pi/index.ts`, the same mechanism Harbor uses for its
    max-turns extension.
- **Proof the plugin loaded:** the first line of `<trial>/agent/router/decisions.jsonl` is
  `{"event": "plugin_loaded", …}`, which logs every test-only switch. It's present in the tuning run
  `tuning-runs/Best/Best-20261211T083045Z-a1/`.

### Starting directory (decision 2026-12-11)
- **What we do:** Pi is started in the task's repository for all three configurations.
- **How the directory is found:** with the task verifier's own rule. If that fails, the trial fails.
- **Why:** with Harbor's default start directory `/`, the cheap model patched a pip-installed copy of
  the library instead of the repo.
- Evidence and limits: KNOWN_GAPS.md G1 and `notes/observations.md` Observation 7.

## Does a model change take effect at the next LLM call?
**Yes.**
- **Source:** Pi's agent loop reads the selected model before every turn and every request
  (`agent-session.js:521-534`, `agent-loop.js:96-110`).
- **Live:** observed live on 2026-12-08 (Observation 2): `pi.setModel` in `turn_end`, and the next
  request's payload carried the new model.
- **Re-confirmed with the plugin:** in the 2026-12-11 smoke run
  (`logs/smoke/20261211T082940Z/logs/router/decisions.jsonl`), the switch at call 3 logged
  `payload_model` = ultra, and the response came from ultra.
- **In Harbor:** the same holds in the Harbor tuning run (5 switches; `tests/check_trace.py` passes).

## Effort
- **What the plugin does:** it sets effort after every model change (design decision 2).
- **What Pi sends to NVIDIA:** no effort field at all (KNOWN_GAPS.md G2, Observation 6). So in this
  pool, effort is not a routing lever, and the traces say so per call (`effort_transport`).
