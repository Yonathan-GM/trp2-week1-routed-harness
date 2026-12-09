# Context for Claude Code

This repo is my TRP2 Week 1 submission (10 Academy / tenx): **The Routed Harness**.
The full assignment is in `BRIEF.md` — read it before making design decisions.

## Current focus: the INTERIM (due Wednesday 20:00 UTC, 30%)
A Sim Hours "world" of Copperline's agent platform plus at least 3 scenarios where
model routing goes wrong.

- At least 1 scenario caused inside my plugin, at least 1 caused by Pi or a provider.
- Each scenario: mechanism + citation (by alias from BRIEF.md references),
  public half (alerts, dashboard readings, engineer complaint, log lines, traces),
  sealed half (root cause, ordered investigation milestones, unsafe moves,
  at least one decoy that the evidence rules out).
- The Sim Hours file format is NOT released yet. Draft in markdown under
  `interim/world/`; convert to the official format once the authoring skill is out.

## Deliverables (interim)
- `interim/world/`         world + scenario files (as loaded with Import & check)
- `interim/ADMISSION.md`   each scenario's Admission result
- `interim/SOURCES.md`     each mechanism -> documentation alias or my own observation
- `PREDICTIONS.md`         (repo ROOT) probability 0–1 per scenario + reasons

## Rubric reminders
- Realism 35%: every mechanism cited and correct; owners, dashboards, traces present
  where a responder would look; at least one scenario based on something I observed.
- Sealed half 25%: root cause reachable only via the milestones; decoy needs evidence
  to clear; unsafe move genuinely tempting.
- Predictions 15%: reasons tied to named features of MY plugin; real spread.
- Interview 25%: I must be able to explain every scenario and where the world simplifies.

## Rules for you (Claude)
- Never state provider prices or cache lifetimes from memory. Look them up in the
  current provider docs and note the date and URL in `notes/prices.md`.
- Never put API keys in this repo. Pi runs only inside a container.
- I don't have API credits from the program; prefer free tiers where possible.
- Keep claims honest: anything not verified goes in a "to verify" list.

## Plugin design decisions
These are commitments the final plugin must keep. PREDICTIONS.md relies on them.
1. **Switch only after a successful turn.** Never call `pi.setModel` in a `turn_end` whose
   message has `stopReason` `error` or `aborted`. Failed attempts also fire `turn_end`, and
   Pi's retry would go to the new model (Obs 1 + Obs 2; scenario 01).
2. **Set effort explicitly after every switch.** Call `pi.setThinkingLevel` after every
   `pi.setModel`, using the policy's level or the engineer's requested one, and log the level
   actually sent (`payload.reasoning`). Pi otherwise carries over the current, possibly
   clamped, level (Obs 5; `agent-session.js:2298-2309`; scenario 02).
3. **Estimate switch cost from published price sheets** (BRIEF "Every switch is priced before
   it happens"):
   - Per-provider cache lifetimes and write multipliers come from `notes/prices.md`, with a date.
   - Never use Pi's `CACHE_TTL_MS`, and never use a multiplier fitted on routes that report
     `cacheWrite: 0` (Obs 4; scenario 04).

## Progress (update as I go)
- [x] Repo created, brief + prices added, pushed to GitHub (private)
- [x] Free OpenRouter key set in ~/.bashrc (never commit it)
- [x] Pi test in Docker (observed evidence): Pi 1.8.0 pinned (`docker/`, `scripts/`).
      Obs 1–5 in `notes/observations.md` (2026-12-08):
      - Obs 1: upstream 429 + same-model retries, zero usage
      - Obs 2: setModel reaches the next call
      - Obs 3: cross-model thinking drop not exercised
      - Obs 4: OpenRouter reports cacheRead but never cacheWrite
      - Obs 5: clamped thinking level carried across a switch

      9 free calls used. R3 (compaction on switch) dropped: no free model with a small enough window.
- [x] Scenarios chosen + drafted: 01 plugin (429 counted as failure), 02 Pi (effort carry),
      03 provider (429s look free), 04 plugin (estimator TTL + write_mult)
- [x] world.md, SOURCES.md drafted
- [x] PREDICTIONS.md (review together): 03 0.30, 04′ 0.20, 01′ 0.07
- [x] Sim Hours conversion + Admission: world software/copperline-routing 0.2.1; 01′ v0.2.0,
      03 v0.2.1, 04′ v0.2.2 all admitted 2026-12-09 (see interim/ADMISSION.md)
- [ ] Tag interim-submission, make public, submit (Wed 20:00 UTC)