# Interim submission: what is final

## Sim Hours world

Sim Hours uses **`software/copperline-routing` version 0.2.1**
(`sha256:f567e8731141dbfbfa740b1a24abb90f9148ad1fb8ce8ccdeff7a4e080b095e0`).
The exact copy saved there is `world/world.v2-0.2.1.json` (and the same document as `.yaml`).

## Final scenarios (all admitted on world 0.2.1, 2026-12-09)

| Folder | Scenario | Cause | Sim Hours id and admitted version |
|---|---|---|---|
| `world/scenarios/s01-fallback-below-floor/` | 01′: fallback retries tagged as hand pins get past the floor gate | My plugin | `yonathan-girma-m-s01-fallback-below-floor` 0.2.0 |
| `world/scenarios/s03-throttled-subtasks-look-free/` | 03: sub-tasks fail on 429s while spend looks lower | Provider trigger (key limit cut) + Pi behaviour (failed attempts logged as $0); Copperline's dispatcher is the fixable part | `yonathan-girma-m-s03-throttled-subtasks-look-free` 0.2.1 |
| `world/scenarios/s04-meter-reads-cache-as-zero/` | 04′: Agent Spend jumps fourfold | Usage sidecar renames a field; the shipper reads it as 0 | `yonathan-girma-m-s04-meter-reads-cache-as-zero` 0.2.1 |

Each folder holds `scenario.yaml` (public half), `sealed.yaml` (root cause, milestones, decoy,
unsafe moves, checks, oracle) and `rubric.yaml` (weights and oracle trajectory), exactly as saved.

## Other files

- `ADMISSION.md`: each scenario's Check/Admission result with dates, and the full engine log.
- `SOURCES.md`: each mechanism mapped to a BRIEF.md alias or my own observation (Obs 1–5).
- `notes/scenarios/`: my original markdown scenarios 01–04 (2026-12-08), kept as rationale. The
  final scenarios differ from them; `SOURCES.md` ("Earlier drafts") and each `sealed.yaml`
  header say how.
- `notes/archive/`: superseded world copies (0.1.0, 0.2.0), the 8 Dec `world.md` draft, the
  zip-route `package.zip` and the dropped scenario 02. See `notes/archive/README.md`.
- Outside `interim/`: `notes/observations.md` (Obs 1–5), `notes/logs-excerpts/` (the log lines
  behind them), `notes/prices.md` (prices and limits with dates and URLs), and `PREDICTIONS.md`.

The sealed halves are in this repo. Anyone who can read the repo can read the answers.
