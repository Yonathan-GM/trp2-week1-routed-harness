# Claims (DRAFT, being filled during the final week)

Each claim has a confidence and the file behind it. Tuning-task numbers below are NOT results:
they come from one task (`tobymao__sqlglot-4696`), which is not in the held-out list.

## C-draft-1. The receipt's "cost if pinned to A" assumes Best's own trajectory; it is not a prediction of A
- **Claim:** the receipt line "estimated cost if pinned to configuration A's model" can be far off A's
  real cost. On the tuning task it **underestimated** A by about 40%.
  - Best rerun's estimate: **$0.082** (`notes/evidence/tuning/Best-20261211T084042Z-a1/receipt.md`).
    The $0.090 figure was the earlier pipeline-check run with Pi started in `/`.
  - A's actual run, at the same list prices: **$0.135**, from `scripts/measure_trial.py` token counts
    (`notes/evidence/tuning/A-20261211T084748Z-a1/measure.json`) × `notes/prices.md`.
- **Why:** the estimate reprices *Best's own calls and token counts* at ultra prices. A pinned run makes
  different calls.

  | | calls | mean prompt per call | uncached in | cached in | output | total |
  |---|---|---|---|---|---|---|
  | Best's calls repriced at ultra | 59 | 11.2k tokens | $0.038 | $0.032 | $0.012 | $0.082 |
  | A's actual run | 50 | 29.6k tokens | $0.044 | $0.080 | $0.011 | $0.135 |

  The gap is almost all **cached input**. A's run carried a context about 2.6× larger per call, so it
  re-read 1.33M cached tokens against Best's 0.54M. Output and uncached input are close. The estimate
  assumes the same trajectory, so it cannot see a model that reads more files or keeps more history.
- **Consequences:**
  - The receipt's "saved vs A" figure is **not** evidence of savings.
  - Savings claims in RESULTS.md and MEMO.md compare against the measured A runs on the same held-out
    ids. The receipt's estimate stays labelled ESTIMATE, and the receipt text will say it assumes
    Best's trajectory.
- **Confidence:**
  - The direction holds for this one task: high (both numbers come from files).
  - That it underestimates in general: low. One task; to check on held-out ids by comparing each
    Best receipt estimate with A's measured cost on the same id.
