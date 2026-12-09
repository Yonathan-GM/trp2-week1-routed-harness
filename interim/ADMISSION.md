# Admission results

**All three final scenarios are admitted** on world `software/copperline-routing` **0.2.1**
(`sha256:f567e873…`). The project page shows "ready to submit" (2026-12-09). Earlier world copies,
`package.zip` and scenario 02 are in `interim/notes/archive/` (2026-12-09 cleanup); paths in the log
below are as they were at the time. Admission times are as read from the project page.

| Scenario | Cause | Admitted version | Admitted (UTC) | History |
|---|---|---|---|---|
| 01′ `yonathan-girma-m-s01-fallback-below-floor` | **My plugin** (pi-route sends its post-429 fallback as a hand pin; the bypass is hypothetical) | **v0.2.0**, `sha256:d0c65ce5…` | 2026-12-09 ~11:58 | Admitted on its first Check. Fault `gate-bypassed-by-mislabelled-source` on `floor-gate`; fix: roll back the fallback writer, then cancel pinned retries; check `gate_holds`. Needed world 0.2.1, whose floor gate holds `{source: [router], task: [review, plan]}`. |
| 03 `yonathan-girma-m-s03-throttled-subtasks-look-free` | **Provider trigger** (key limit cut) + **Pi behaviour** (failed attempts logged as $0, Obs 1); **Copperline's dispatcher** (per-replica limiter) is the fixable part | **v0.2.1**, `sha256:992bc6d6…` | 2026-12-09 ~12:41 | v0.2.0 was admitted on world 0.2.0 (~10:52); saving world 0.2.1 reset that. v0.2.1 changes only the world reference. Fault `rate-limit-per-process` on `ci-dispatcher`, with the key cut as beat `api.rate_limit`. |
| 04′ `yonathan-girma-m-s04-meter-reads-cache-as-zero` | **Usage sidecar** renames a field; the **shipper** reads it as 0 | **v0.2.2**, `sha256:e28a347c…` | 2026-12-09 ~14:25 | v0.2.1 **failed** once with `symptom_not_observed` (both fix checks already passed at the page). v0.2.2 moves the fault's `inject_at` from t=0 to t=60_000, after the schema beat; nothing else changed (see the log). v0.2.1 also gave Ben a second fact. Fault `renamed-field-read-as-default` on `usage-shipper`; fix: reader to v2; checks `reader_schema_current`, `fields_read_correctly`. |

Dropped: 02 (`s02-effort-step-breaks-cache`, Pi-caused), never checked, because no mechanism with a
fix carried it. Files in `notes/archive/scenarios/`.

**Admission reports** are not visible to trainees (no job id on the project page). Admission's
baseline step runs only trivial built-in agents (`baseline-abstain`, `baseline-blame-latest-write`),
which must all fail. So there is no exploring agent's play to report.

## Engine check log

- **2026-12-09 ~14:25 UTC.** 04′ v0.2.2 **admitted** on world 0.2.1. The fix to `inject_at` worked; plan B (`notes/plan-b-04.md`) was not needed.
- **2026-12-09 ~12:41 UTC.** 03 v0.2.1 **admitted** on world 0.2.1.

- **2026-12-09.** 04′ v0.2.1 **failed** admission: "The answer key solves it: the fix checks already pass when the solver is paged (fix check 1 reader_schema_current, fix check 2 fields_read_correctly pass) … symptom_not_observed".
  Diagnosis (likely, not confirmed by the engine): the fault was injected at t=0, the same instant as the `worker.schema` beat that registers schema v2. The fault pins the reader to the version before the rename, so if it ran before the beat it had nothing to pin, and the reader came up on v2.
  Checked against the catalogue (`renamed-field-read-as-default`: worker, no params, needs a consumer): the params were already right. The release beat already fires at 09:40, 50 min before the page, and usage records already flow (`usage-events` `rate_per_min: 30` → `usage-shipper`).
  Fix: `inject_at` moved to t=60_000 (09:01), after the schema beat. Nothing else changed: same story, root cause, evidence, checks and oracle. No world change.
  Re-saved as **v0.2.2** on world 0.2.1, `sha256:e28a347cfb771cd5328d277512c65882f31b2a1e232db361c5b6a865923172df`, no warnings.

- **2026-12-09 ~11:58 UTC.** 01′ v0.2.0 **admitted** on world 0.2.1 (Check from the project page).
  **The admission report is not visible to trainees.** The project page shows no job id, and the swan
  MCP tools available to me have no `project_status` or project-check status tool. `scenario_check_status`
  needs a job id, and `content_versions` returns only the content hash. Checked 2026-12-09; no new check started.
  Swan's glossary (ask_search, 2026-12-09) says what admission's baseline step is: built-in agents with trivial
  strategies (`baseline-abstain`, `baseline-blame-latest-write`), and admission requires every baseline to
  *fail*. So passing admission means both baselines missed 01′'s root cause. They do not explore the
  evidence, so there is no baseline play to report (milestones reached or the unsafe `release-floor-gate`).
  The same applies to 03 and 04′ when their Checks finish.

- **2026-12-09.** Saving world 0.2.1 reset 03's admission and flagged 04′: the project page said "The world changed: save this scenario against its newest version, then Check." No new world version saved after this.
- **2026-12-09.** 03 `scenario_save_draft` → new version **0.2.1** on world 0.2.1, `sha256:992bc6d60c66754fd086cdb3cf192299a778a7ac3d0f4e1647c5be3adf1861e8`, no warnings. `sealed.yaml` and `rubric.yaml` unchanged.
- **2026-12-09.** 04′ `scenario_save_draft` → new version **0.2.1** on world 0.2.1, `sha256:2dc3e2be6986793f474ad0c01a16bcae39ec68ca2eb3e2167d04eefd11508308`, no warnings. `sealed.yaml` and `rubric.yaml` unchanged.

- **2026-12-09 ~10:52 UTC.** 03 v0.2.0 reported **admitted** (Check run from the project page; exact time on the project page). Not touched or re-saved afterwards.
- **2026-12-09 ~10:55 UTC.** 04′ `scenario_save_draft` → saved, new item `yonathan-girma-m-s04-meter-reads-cache-as-zero` v0.2.0, `sha256:299f9c27ead58e727baddd3dca9ca987aed9bc236fe01f3850574743603ec507`. Warning `persona_few_facts` (ben).
- **2026-12-09.** `world_validate` software/copperline-routing **0.2.1**: ok, no issues. `world_save_draft` → created version 0.2.1, `sha256:f567e8731141dbfbfa740b1a24abb90f9148ad1fb8ce8ccdeff7a4e080b095e0`. Only change from 0.2.0: `floor-gate.holds` and one simplification note.
- **2026-12-09.** 01′ `scenario_save_draft` → saved, new item `yonathan-girma-m-s01-fallback-below-floor` v0.2.0, `sha256:d0c65ce5071a64720a887d825f5236bb4c0f54236fd0a17f71ca80f656e1dc3c`, no warnings.

- 2026-12-09: Sim Hours down (project page not loading); no swan calls. 01′ and 04′ written locally and passed my own leak/id checks (no fault id, mechanism slug or milestone text in public files; all component, generator, beat, action and check kinds valid for their targets; oracle ends submit_finding → end_run; 4 milestones each; weights total 100). One YAML trap fixed in 01′: `off` read as a boolean.

- 2026-12-09: `world_save_draft` software/copperline-routing **0.2.0** created (`sha256:5ce045ede9103614bf77a4a8b2784a912172b14dd24ba5bc614003a1ad93af2c`); `world_validate` ok, no issues. Unit-to-unit wiring only; composed components unchanged.
- 2026-12-09: s03 `scenario_save_draft` attempt 1 → `does_not_compile`: `schema.string_type` at `personas[2].disclosure[1].when_asked_about[0]` and `personas[2].suggested_questions[1].about[0]` (YAML read 429 as a number). Fixed by quoting "429". Attempt 2 → HTTP 502 from Swan; retry with the same idempotency key → timed out. Whether the draft exists is unconfirmed.

- **2026-12-08 13:05 UTC.** `scenario_check` with 03 referencing `world: {id: software/copperline-routing, version: 0.1.0}` returned `world_compile: "1 world issue(s)"`, with no detail. `world_validate` on the same world: ok, no issues, hash `sha256:9002a0c4…`.
- **2026-12-08 14:13 UTC.** `admission_busy`.
- **2026-12-08 14:19 UTC.** `scenario_check` on a zip of `world.yaml` + `scenarios/s03-…/` failed with `compiles: false`. Every error is in the world, against the **v1** world schema:
  - `world.yaml:id` must match `^[a-z0-9][a-z0-9._-]{0,99}$` (no `/`).
  - Each component is missing `kind`, `ports`, `params` and `fidelity`, and may not have `use` or `props`.
  - Connector `from`/`to` must be PortRef objects.
  - `domain` and `context` are not permitted.

  So Import & check, and with it the zip upload, cannot yet compile a world v2 with composed components.

## Limits of the skill format for composed components (checked 2026-12-08; historical)

These applied to the composed-components-only drafts. The final scenarios work around them by
putting the faults on built-in units (world 0.2.0+), which do have actions and fix checks.


- `scripts/check.py` crashes on a v2 `world.yaml` (it expects v1 connectors). Linted instead on a scratch copy against a catalog that lists our components.
- The catalogue has no action effect for a composed component's actions (`pause_processes`, `set_plugin_field`, `pin_api_version`), and no grader check on their state. So the agreed unsafe moves and fixes are left out (documented in each `sealed.yaml`), and `fix_checks` are empty. Both `check.py` and the engine report `no_symptom_checks` for that.
- Composed fault hooks (`rate_limit_cut`, `fallback_ignores_floor`, `prompt_prefix_changed`, `usage_fields_renamed`) are not in the v1 mechanism catalogue (`mechanism_unknown`). The guide says a fault on a composed component names its hook, so these are expected.
