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
| `BestJudge-20261211T090344Z-r1-a1_policy-1.1.0` | BestJudge (llm-judge engine, policy 1.1.0): reward 1.0; 32 judge calls, 9 cut at 2048 tokens, consulted every turn 13–31 → policy 1.1.1 fix; subtask tool not called |
| `Best-20261211T091548Z-r1-a1_policy-1.1.1` | Best (rules, plugin 0.2.0 with subtask tool): reward 1.0, 35 calls, 4 switches, $0.022; subtask not called |
| `BestJudge-20261211T092018Z-r1-a1_policy-1.1.1` | BestJudge after the fix: reward 1.0, 43 calls, 12 judge calls (0 truncated), $0.016 incl. judge; subtask not called |
| `oracle-pdoc-806` | Harbor oracle on second tuning task `mitmproxy__pdoc-806`, reward 1.0 |
| `Best-20261211T113822Z-r1-a1` | Best, plugin 0.2.1 (subtask in system prompt), pdoc-806: reward 1.0; **subtask called once unprompted** (Gemini, ok); stepped up at call 6 and never came down: $0.206 list, over the $0.10 ceiling |
| `B-20261211T115151Z-r1-a1` | B on pdoc-806: reward 1.0, 81 calls (hit turn cap's last call aborted), 3 recovered 429s |
| `Best-20261211T115822Z-r1-a1` | Best, plugin 0.2.1, sqlglot-4696: reward 1.0, 64 calls, 6 switches, $0.039; subtask not called |
| `turncap-check-A-pdoc-806` | A (ultra) with working-turn cap 15: 26 turns, 10 of them 429s, stopped at 15 working turns |
| `best-pdoc-0.3.0` | the ONE verification rerun with frozen plugin 0.3.0 / policy 1.2.0 on pdoc-806: reward 1.0, 63 calls (53 ultra), 1 switch, $0.087 list incl. overhead (ceiling $0.10 not reached, gate did not fire); subtask called once, both attempts timed out (FAILURES F-t4) |
