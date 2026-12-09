# Archive: earlier drafts, not final

Kept as a record of how the world got to its final form. None of these is what Sim Hours uses;
the final files are listed in `interim/README.md`.

| File | What it is | Why it is not final |
|---|---|---|
| `world.md` | Markdown draft of the Copperline world (2026-12-08), written before the Sim Hours format was released. | Rationale only. The loaded world is `interim/world/world.v2-0.2.1.*`; numbers in this draft (prices, rates, totals) are not what the simulation uses. |
| `worlds/world.v2-0.1.0.json`, `.yaml` | World `software/copperline-routing` 0.1.0, saved 2026-12-08: composed components only. | Composed components cannot carry repairable faults or fix checks, so no scenario on it could be admitted. Replaced by 0.2.0. |
| (removed duplicate) | `interim/world/world.yaml` was a byte-identical copy of `world.v2-0.1.0.yaml`, used as the `world.yaml` inside `package.zip`. | Kept once, as `worlds/world.v2-0.1.0.yaml`. The zip route only compiles v1 worlds and rejected it (`schema.*` errors in `interim/ADMISSION.md`). |
| `worlds/world.v2-0.2.0.json`, `.yaml` | World 0.2.0 (2026-12-09): 0.1.0 plus built-in units for the repairable paths. | Superseded by 0.2.1, which changes only the floor gate's hold rule (needed for 01′). Saving 0.2.1 reset 03's admission on 0.2.0. |
| `package.zip` | Hand-built multi-scenario zip for the skill upload route (2026-12-08). | Same v1-only problem as above; the scenarios inside it are the pre-unit versions without fixes. |
| `scenarios/s02-effort-step-breaks-cache/` | Scenario 02′ in the skill format (effort step-down breaks prefix caching). | Dropped: no published component or built-in unit carries this mechanism with a fix, so it cannot be admitted. Original idea kept in `../scenarios/scenario-02.md`. |
