# Tuning-run evidence (tuning task `swe-rebench/tobymao__sqlglot-4696`; never in RESULTS.md)

Small summaries copied from `tuning-runs/` (raw Harbor output stays local and is gitignored):
`trial-result.json` (Harbor's trial result), `measure.json` (`scripts/measure_trial.py`),
and where present `repo-dir.json`, the routed-pi `decisions.jsonl` and `receipt.{json,md}`.

| dir | what |
|---|---|
| `oracle-sqlglot-4696` | Harbor oracle, reward 1.0 (2026-12-11) |
| `pi-nvidia-lightning-sqlglot-4696` | plan step 2c: stock Harbor Pi, lightning, max_turns 40, Pi started in `/` (Observation 7) |
| `Best-20261211T083045Z-a1_old-start-dir` | first Best run: pipeline check only (Pi started in `/`) |
| `Best-20261211T084042Z-a1` | Best rerun with Pi started in the repo (PiInRepo) |
| `B-20261211T084102Z-a1` | B (PiInRepo, lightning pinned) |
| `A-20261211T084748Z-a1` | A (PiInRepo, ultra pinned), run after Best+B finished |
