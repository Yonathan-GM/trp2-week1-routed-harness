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

### Turn cap counts working turns (decision 2026-12-11)
Harbor's max-turns extension counts every `turn_end`, and a failed provider attempt (a 429 that Pi then
retries) fires `turn_end` too. On held-out A, 429s took 32 of copier-2646's 81 turns and 31 of
fusesoc-776's 80 (`runs/A-turncap429/`, FAILURES F-h1); ultra hits far more 429s than lightning, so
the cap was in effect smaller for A. `harbor_ext/turn_cap.ts` replaces it for A, B and Best: only turns
that did not end with stopReason `error`/`aborted` count against 80, with hard caps of 200 turns of any
kind and 60 min of agent time, and per-trial counters in `agent/turn-counter.json`. The model sees
Harbor's budget sentence unchanged. The plugin is not involved: it is the same harness for all configs.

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

## The budget gate (policy 1.2.0): why it exists
- **What happened:** in the tuning run of Best on `mitmproxy__pdoc-806` (plugin 0.2.1, policy 1.1.1,
  `notes/evidence/tuning/Best-20261211T113822Z-r1-a1/`), the rules engine stepped up at call 6
  (3 failed commands). It then stayed on ultra for the remaining 50 calls.
  - **Why it never stepped down:** the step-down rule needed 8 clean turns in a row, and the run's
    longest clean streak was 6, reached three times. No test passed after an edit until the end.
  - **Why the ceiling didn't help:** it only guarded step-ups.
  - **Cost:** $0.206 at list prices against a $0.10 ceiling. B solved the same task on lightning
    alone.
- **Fix 1, the budget gate** (`router.ts`):
  - **When:** spend so far (agent + judge + sub-task calls) ≥ the ceiling.
  - **What it does:** the cheap tier, with no payback check and no hysteresis; no step-up after
    that.
  - **Order:** design decision 1 (no switch after a failed turn) still comes first, and a floor
    still wins (`budget_gate_overridden_by_floor`).
  - **Logging:** every decision record carries `budget {spent_usd, ceiling_usd, reached, gate}`, and
    the receipt says when the gate fired.
- **Fix 2:** `step_down.clean_turns` lowered from 8 to 5.
- **What it costs:** after the gate fires, a hard task finishes on the cheap model. We accept that
  quality risk for a known cost bound. The ceiling is a list-price estimate, as is every cost here.
