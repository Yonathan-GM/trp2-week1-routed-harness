# Plan B for 04′ (use only if v0.2.2 fails again with `symptom_not_observed`)

Written 2026-12-09 while v0.2.2 waits for Check. Nothing here has been saved to Sim Hours.

## What the catalogue and the template say

- **The fault** (`reference/catalog.json` → `fault_drivers.renamed-field-read-as-default`): it applies
  to `worker`, takes **no params** and needs a consumer. 04′ already matches. Timing is the only lever.
- **What the fault does** (`01-authoring-guide.md` §8): it pins the reader to "the schema version before
  the rename". The health view then shows `schema reader: <subject> vN-1`, and the log gains a
  `DEBUG schema resolution … using default` line only once a message written with the newer schema
  is read.
- **The checks** (`04-grading.md`):
  - `reader_schema_current` passes when the reader knows the writer's *current* version and is at
    least `min_version`.
  - `fields_read_correctly` passes when no defaulted field reached the target since `since_min`, and
    none can now.
  - So both pass at the page if the reader is not pinned below the writer's version by then.
- **The worked example** (`templates/sealed.yaml`, "Bread on the shelf"): it does not use t=0 or a fixed
  time. Its fault "rides in with the release": `inject_at: {after_beat: b-release}`.

## Plan B: v0.2.3, the fault rides in with the 09:40 release

One change, to `sealed.yaml` only:

```yaml
    inject_at: {after_beat: b-release}   # was {t_virtual_ms: 60000} in v0.2.2, {t_virtual_ms: 0} in v0.2.1
```

`scenario.yaml` only bumps `version: 0.2.3`. Everything else stays the same: the story, root cause,
evidence, checks, actions, oracle and rubric. The world is untouched (0.2.1), so 01′ and 03 are not
affected.

**Why this is the most robust option:**
- The pin then happens after the writer is on v2, whatever order the engine applies a t=0 beat and a
  fault in.
- It is the documented pattern.
- It still fits the story: the shipper never moved to v2 when the sidecar did.

**Expected timeline:**
- 09:40: the release; from here the reader is on v1 and the writer on v2.
- 09:40–10:30: every second record reaches `meter-ingest` with cached tokens defaulted to 0.
- 10:30, the page: both fix checks fail (reader v1 < writer v2).
- After the oracle's `shipper-reader-v2` and its 20-minute wait: both pass (`since_min: 110` falls
  after the fix).

**Ready to save:** the files are in `/tmp/claude-1000/s/686351786171/scratchpad/planb-04/`
(`scenario.yaml`, `sealed.yaml`, `rubric.yaml`), YAML checked. To use them:
1. Copy them into `interim/world/scenarios/s04-meter-reads-cache-as-zero/`.
2. `scenario_save_draft` with idempotency key `s04-v0.2.3-save-1`.
3. Click Check.

## Plan C (if v0.2.3 also fails the same way)

Then the timing is not the problem, and the fault is not pinning the reader on this world. Likely
reasons:
- the `worker.schema` beat's `writer_id` must be the queue's producer rather than `pi-sidecar`;
- `service.schema_release` does not bump the version the `worker.schema` beat declares.

Either way it needs the engine's answer (Ask Swan or support), not another guess. Do not drop 04′:
with only 01′ and 03 admitted the interim is one short of the three scenarios required. Raise it
with the tutor before the deadline.
