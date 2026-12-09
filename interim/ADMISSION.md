# Admission results

| Scenario | Result | Date (UTC) | Notes / fixes made |
|---|---|---|---|
| 01 (`s01-fallback-below-floor`) | not checked by engine | 2026-12-08 | Built in skill format; `check.py` clean except the v2 limits noted below. |
| 02 (`s02-effort-step-breaks-cache`) | not checked by engine | 2026-12-08 | As 01. |
| 03 (`s03-throttled-subtasks-look-free`) | v0.2.0 draft saved (save status unconfirmed, see log); Check pending on the project page | 2026-12-09 | Rebuilt on world 0.2.0 (`sha256:5ce045ed…`): fault `rate-limit-per-process` on built-in unit `ci-dispatcher`, provider key cut as beat `api.rate_limit`; containment and fix checks, 5 actions, 4 milestones. Root cause changed with approval: provider cut = trigger, per-process limiter = fixable cause. |
| 04 (`s04-meter-reads-cache-as-zero`, spare) | not checked by engine | 2026-12-08 | As 01. |

## Engine check log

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

## Limits of the skill format for composed components (checked 2026-12-08)

- `scripts/check.py` crashes on a v2 `world.yaml` (it expects v1 connectors). Linted instead on a scratch copy against a catalog that lists our components.
- The catalogue has no action effect for a composed component's actions (`pause_processes`, `set_plugin_field`, `pin_api_version`), and no grader check on their state. So the agreed unsafe moves and fixes are left out (documented in each `sealed.yaml`), and `fix_checks` are empty. Both `check.py` and the engine report `no_symptom_checks` for that.
- Composed fault hooks (`rate_limit_cut`, `fallback_ignores_floor`, `prompt_prefix_changed`, `usage_fields_renamed`) are not in the v1 mechanism catalogue (`mechanism_unknown`). The guide says a fault on a composed component names its hook, so these are expected.
