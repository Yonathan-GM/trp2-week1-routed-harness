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
