# Harbor setup and first runs (2026-12-11) — steps 0–1 done, step 2 not run

## Machine (checked 2026-12-11)
| | value | source |
|---|---|---|
| RAM visible to WSL | 11 GiB total, ~10 GiB available, 3 GiB swap | `free -h` |
| Host RAM | 23.8 GB | `Win32_ComputerSystem` |
| CPUs | 8 threads (i5-10210U, 4 cores × 2) | `nproc`, `lscpu` |
| Disk | WSL vhdx shows 953 G free, but it is backed by host C:, which has **113 GB free** | `df -h /mnt/c` |
| Docker | Desktop / engine 29.10.1, WSL2 backend, WSL integration on (`/usr/bin/docker`, `/var/run/docker.sock`); no `.wslconfig` | `docker info` |
| Docker memory limit | **MemTotal 12,431,552,512 B = 11.6 GiB**, NCPU 8 (= the WSL VM's limits) | `docker info`, 2026-12-11 |

Brief needs ≥4 GB Docker memory, ~30 GB disk → both fine. Run tasks one at a time
(`-n 1`): 4 GB × 4 Harbor-default concurrency would not fit in 11 GiB.

Docker wiring: `docker` in this distro is the Windows binary (`/mnt/c/.../DockerDesktop/...`),
and there is no `/var/run/docker.sock`. Harbor (Python in WSL) should use Linux Docker:
in Docker Desktop → Settings → Resources → WSL integration, enable this distro, then check
`which docker` → `/usr/bin/docker` and `ls /var/run/docker.sock`.

## Harbor facts (docs read 2026-12-11)
- Version: **0.28.0** = latest stable on PyPI (0.28.1.devYYYYMMDD builds are nightlies; don't use).
  Python ≥3.12. Install `uv tool install harbor` or `pip install harbor`.
  https://docs.harborframework.com/getting-started/installation.md
- Pi agent: `-a pi`, adapter `src/harbor/agents/installed/pi.py` → `npm install -g --ignore-scripts
  @earendil-works/pi-coding-agent@<version>` (`@latest` if unset). Pin with `--ak version=1.8.0`
  (spelling inferred from the generic agent-kwargs mechanism; verify with `--dry-run`/source).
  Options: `reasoning_effort`/`--effort`, `max_turns`, `max_output_tokens`, `context_window`.
  **No option to load extensions** → Best runs need my own agent class (`--agent-import-path`).
  Model `provider/model`: `openrouter/<vendor>/<model>`. Writes `pi.txt` (JSONL),
  `trajectory.json` (ATIF), and `pi/sessions/*.jsonl`.
  https://raw.githubusercontent.com/harbor-framework/harbor/main/src/harbor/agents/installed/pi.py
  https://docs.harborframework.com/agents/agent-auth-resolution.md
- Auth: host env vars are collected automatically (`OPENROUTER_API_KEY`; Gemini:
  `GEMINI_API_KEY`/`GOOGLE_API_KEY`). `--dry-run` shows the resolved credential/endpoint.
- Oracle: `-a oracle` (default agent). Runs no model; executes the task's reference solution.
  It tests that the task image and verifier work. https://raw.githubusercontent.com/harbor-framework/harbor/main/src/harbor/agents/oracle.py
- SWE-rebench: `swe-rebench/swe-rebench-leaderboard` v1.0.1, 860 Python tasks, ids
  `<owner>__<repo>-<PR>`, e.g. `tobymao__sqlglot-4696`; pre-built images.
  Also `ibragim-badertdinov/swe-rebench-07-2026` (111 tasks, 5 languages).
  https://hub.harborframework.com/orgs/swe-rebench/datasets/swe-rebench-leaderboard/latest/readme
- Results: `jobs/` by default, or `-o DIR --job-name NAME`; `harbor view jobs` to browse.

## Free models (OpenRouter /api/v1/models, 2026-12-11 06:41 UTC)
Tools + reasoning supported, prompt price 0: `nvidia/nemotron-3.5-lightning:free`,
`nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`,
`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`.

## Free-tier limits (docs read 2026-12-11; no "last updated" date shown unless noted)

### OpenRouter `:free` models — https://openrouter.ai/docs/api-reference/limits , https://openrouter.ai/docs/faq
| credits ever purchased | RPM | requests/day (free models) |
|---|---|---|
| < $10 | 20 | **50** |
| ≥ $10 | 20 | **1000** |
- Tier is set by all-time credits purchased. Extra keys or accounts don't help: "we govern capacity
  globally". The day is the UTC day.
- Whether failed or 429 requests count against the daily limit: **not stated**. (They do count for
  key-management limits.) Our Obs 1 saw upstream 429s plus retries, so assume they count.
- Live counter: `GET https://openrouter.ai/api/v1/key` → `free_model_daily_requests.{used,limit,remaining}`.
- Paid list prices, from the OpenRouter `/api/v1/models` API (2026-12-11 06:53 UTC), $/M in / cache-read / out:
  `nemotron-3.5-lightning` 0.025 / 0.005 / 0.10; `nemotron-3.5-super-vl` 0.15 / 0.02 / 0.47;
  `nemotron-3-ultra-550b-a55b` 0.30 / 0.06 / 1.20.

### Google AI Studio (Gemini API) — https://aistudio.google.com/docs/rate-limits , /docs/pricing , /docs/models (ai.google.dev 301s here)
- Limits apply **per project, not per key**. The daily request limit resets at **midnight Pacific**.
- **Free-tier RPM/TPM/RPD for text models: not given in the docs.** They point to the live table at
  https://aistudio.google.com/rate-limit (needs login). → Read it in your AI Studio console.
- Free tier available: `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, …
  **Not** on the free tier: `gemini-4-carbon`, `gemini-4-neon`, `gemini-3.1-pro-preview`.
- Free-tier content **is used to improve Google's products** (paid tier: not used). SWE-rebench tasks are
  public repos, so that's acceptable, but disclose it.
- Free-tier context caching: "Free of charge" for gemini-4-hydrogen and 3.8/3.6-flash; "Not available" for flash-lite.
- Paid prices, $/M in / cached / out: `gemini-4-hydrogen` 1.50 / 0.075 / 7.50; `gemini-3.8-flash` 0.75 / 0.075 / 3.75
  until 2026-12-31 (then 1.50 / 0.15 / 7.50). The pricing page was truncated on fetch; these rows are verbatim.
- **Model id for Pi/Harbor:** Pi provider `google`, env var `GEMINI_API_KEY` (Pi docs/providers.md). The pinned
  Pi 1.8.0 image knows `gemini-4-hydrogen`, `gemini-3.8-flash`, … (read from `pi-ai/dist/providers/data/google.json`
  inside `trp2-pi:1.8.0`). In Harbor `-m` is parsed by LiteLLM: `google/…` or `gemini/…` → forwards
  `GOOGLE_API_KEY`/`GEMINI_API_KEY`/`GOOGLE_GENERATIVE_AI_API_KEY`
  (https://docs.harborframework.com/agents/agent-auth-resolution.md). Candidate: **`-m google/gemini-4-hydrogen`**
  — the exact string is unverified until `--dry-run`. Do NOT take prices from Pi's built-in table (its
  gemini-2.5-pro row differs from the docs); use the rows above.
- Strong/cheap price ratio: hydrogen 1.50 vs lightning 0.025 input = 60×, so it clears the brief's ≥3× rule.

### NVIDIA API Catalog (build.nvidia.com) — https://build.nvidia.com/ , https://docs.api.nvidia.com/nim/reference/llm-apis (updatedAt 2026-10-23)
- "Free inference with leading models", for prototyping. Endpoint is OpenAI-compatible:
  `https://integrate.api.nvidia.com/v1/chat/completions`.
- **RPM, credits and expiry: not stated** on any public page. Check them in the build.nvidia.com account.
- Ids: `nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/nemotron-3-ultra-550b-a55b`, `nvidia/nemotron-3.5-bolt-e4b`, …
- Pi 1.8.0 has a built-in `nvidia` provider (`NVIDIA_API_KEY`, baseUrl `https://integrate.api.nvidia.com/v1`) with
  those ids. Harbor maps provider `nvidia` → `NVIDIA_API_KEY`. Likely `-m nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`
  (unverified). Unknown: whether NVIDIA reports cached tokens (needed for cache hit rate) and what a "price paid" would be.

### Do 30 runs × 40–60 calls fit? (estimate)
Total ≈ 1,200–1,800 LLM calls, plus retries. Split by configuration, assuming 10 held-out ids × A/B/Best:
B (Nemotron) ≈ 400–600; A (Gemini) ≈ 400–600; Best ≈ 400–600 split between them. So roughly
**600–900 Nemotron calls and 600–900 Gemini calls**. Time left: now (Fri 2026-12-11 ~07:00 UTC) to Sat 20:00 UTC
= 2 UTC days (Fri + Sat), and ~2 Pacific days for Google.
- OpenRouter without $10: 50/day × 2 = **100 calls → does not fit** (about 2 tasks in total).
- OpenRouter with $10: 1000/day × 2 = 2,000 → **fits on paper**. The 20 RPM limit is fine for one task at a time.
  The risk is upstream 429s on shared free capacity (Obs 1).
  Alternative with the same $10: use **paid** `nemotron-3.5-lightning` (≈ 50 calls × ~30k prefix ≈ 1.5M input tokens
  ≈ $0.04/task at list price, before cache). That avoids free-pool 429s, and "price paid" becomes a real number.
- Gemini free: **unknown until the console RPD is read.** It needs ≥ ~450 RPD on the strong model for 2 days, and
  per-minute TPM matters too (each call resends a 20–60k-token prefix). Pro-class models aren't free, so the strong tier
  is hydrogen or 3.8-flash.
- NVIDIA: limits unknown. It could be a backup cheap tier, but its cached-token reporting is unverified.
- Wall time: 30 runs × 10–30 min = **5–15 h at `-n 1`**. Tuning and fixes come on top of that. This is tighter than the API limits.

## `.wslconfig` with `memory=16GB` (not created)
- WSL VM and Docker MemTotal would go from 11.6 GiB to ~15.6 GiB. Windows keeps ~8 GB of the 23.8 GB host.
- Applying it needs `wsl --shutdown`, which stops Docker Desktop and every WSL shell.
- `-n 2`: two tasks at the brief's ≥4 GB each ≈ 8 GB plus overhead. That probably fits **even at today's 11.6 GiB**,
  because 4 GB is a minimum, not a reservation. 16 GB adds headroom for test-suite peaks. The bigger limits are the
  4 physical cores (two test suites compete) and shared API limits (two agents share 20 RPM and the Gemini RPM).
  Measure first: `docker stats` peak memory during the step-2 Pi run decides it.

## Results so far
- Step 0 (2026-12-11): uv 0.13.14 and Harbor **0.28.0** installed (`uv tool install harbor==0.28.0`, runs on Python 3.14;
  harmless SyntaxWarning in `harbor/cli/tasks.py:112`).
- Step 1: oracle on `swe-rebench/tobymao__sqlglot-4696` → **reward 1.0**, 0 exceptions, 39 tests passed.
  Wall time 7m14s. Phases (trial `result.json`): environment setup **6m44s** (image pull + build of `hb__…`),
  agent 0.8s, verifier 3s. Harbor host process: 384 MB max RSS. No key-like strings in the job files.
  Output: `tuning-runs/oracle-sqlglot-4696/` (tuning only — never in `runs/` or RESULTS.md).
- Harbor deletes the built environment after each trial by default (`--delete`). For repeat runs on the same task
  (A, B and Best on each held-out id), `--no-delete` should save most of the ~6.5 min setup (to verify), at the
  cost of disk (~1–3 GB per task image; 113 GB free).

## Step 2 prep: NVIDIA via Harbor (dry runs, 2026-12-11; budget decision $0, free tiers only)
- `-m nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`: LiteLLM does **not** resolve provider `nvidia` ("Parsed provider:
  Not resolved"), so Harbor forwards no key by default. It looks only for `OPENAI_API_KEY`, the pi adapter's fallback.
  (This contradicts the auth doc's `nvidia → NVIDIA_API_KEY` row, at least in 0.28.0.)
- Fix: `--api-key-name NVIDIA_API_KEY`. The dry run then shows "selected (********-key)". The pi adapter
  (`harbor/agents/installed/pi.py:478-527`) splits on the first `/` → `pi --provider nvidia --model
  nvidia/nemotron-3.5-lightning-30b-a3b`, which Pi 1.8.0's built-in `nvidia` provider knows.
  Harbor also scrubs `--api-key-name` values from trial output (`trial/trial.py:1320`).
- `max_turns` is implemented as an extension Harbor writes and passes with `--extension` (`pi.py:511-518`).
  So Pi's `--extension` path works under Harbor, which is useful for loading my plugin later.

- Keys: the `export` lines in `~/.bashrc` sit after its non-interactive `return` (lines 6–8), so Claude's shell
  doesn't see them. Commands load just those lines: `source <(grep -E '^export (NVIDIA|GEMINI)_API_KEY=' ~/.bashrc)`.
- Dry run with the real key (2026-12-11): `--api-key-name NVIDIA_API_KEY — selected`, "Dry run OK".

## Probes (2026-12-11, direct curl, 3 calls total)
- **NVIDIA reports cached tokens** (OpenAI format `usage.prompt_tokens_details.cached_tokens`). Two identical requests
  to `nvidia/nemotron-3.5-lightning-30b-a3b` (8,044 prompt tokens, max 5 output): call 1 `cached_tokens: 0`, call 2
  `cached_tokens: 6336` (79%; the uncached tail suggests block-granular caching). No cache-write field at all
  (like OpenRouter, Obs 4). Reasoning tokens are reported (`completion_tokens_details.reasoning_tokens`).
  Cache lifetime: not documented (to verify, by probing with increasing gaps).
- **Gemini** `gemini-3.8-flash:generateContent`, key in the `x-goog-api-key` header (key format `AQ.…`): **HTTP 503
  UNAVAILABLE, "currently experiencing high demand"**. No auth error was returned, but whether Google checks the key before
  returning 503 is not documented: the key is **unconfirmed** (to verify with one retry). Not retried (one-request limit).

## Step 2 result: Pi 1.8.0 + NVIDIA nemotron-3.5-lightning on tobymao__sqlglot-4696 (2026-12-11)
`tuning-runs/pi-nvidia-lightning-sqlglot-4696/` — measured with `scripts/measure_trial.py`
| | value |
|---|---|
| Reward | **0.0** (1 of 39 tests failed: `test_snowflake`). 0 exceptions |
| LLM calls | **41**: 40 `toolUse` + 1 `aborted` (the `max_turns=40` extension aborted the 41st) |
| Tokens | uncached in **54,318**; cache read **299,904**; cache write 0 (never reported); out **9,232** (of which reasoning 4,032) |
| Cache hit rate | **84.7%** of prompt tokens; largest prompt 16.9k tokens |
| Per-call latency | median **2.28 s**, p90 5.38 s (record end − request start; includes streaming) |
| Wall time | **5m15s** = env setup 7 s + **agent setup 2m36s** (Harbor installs nvm/node + Pi via npm in the task container) + agent 2m21s + verifier 5 s |
| Peak memory | task container **312 MiB** (docker stats every 10 s); Harbor host process 401 MiB max RSS |
| 429 / rate limits | **none**. 0 matches for 429 / rate limit / too many requests in `pi.txt`, the session JSONL, `trial.log`, `job.log` and the console log; no Pi retry events. The only "retry" hit is `"willRetry":false` on the final aborted turn |
| Key leak check | no key string in `tuning-runs/` |
Harbor's own totals agree: `n_input_tokens` 354,222 = 54,318 + 299,904; `n_cache_tokens` 299,904; `n_output_tokens` 9,232.

Observations:
- Env setup was 7 s this time (oracle: 6m44s). Docker kept the layers from the first build even without
  `--no-delete` on the oracle run. So the 6.5 min is a first-time cost per task image.
- Agent setup (2.6 min) is now the biggest fixed cost, paid on **every** trial. 30 trials ≈ 78 min. Worth a custom
  agent or image with Pi pre-installed (needed anyway for loading the plugin).
- Memory: one trial uses well under 1 GiB here, so `-n 2` fits easily in 11.6 GiB without `.wslconfig`
  (other repos' test suites may need more; re-measure on a held-out task).
- The cap aborted the final turn → a `turn_end` with `stopReason: aborted` in a real Harbor run. This is the case
  design decision 1 guards against (never switch on an aborted/error turn).
- 41 calls in 2m21s ≈ 17 calls/min. That is under OpenRouter's 20 RPM; NVIDIA's limit is unknown.
- At $0 there is no cost. At OpenRouter's paid list price for `nemotron-3.5-lightning` (0.025 / 0.005 / 0.10 $/M,
  notes/prices.md) this run would be 54,318×0.025 + 299,904×0.005 + 9,232×0.10 per M ≈ $0.0038 (estimate, list price,
  not paid).

## Probe: NVIDIA `nvidia/nemotron-3-ultra-550b-a55b` headers (2026-12-11 07:44 UTC, 1 call, max 5 output tokens)
- **HTTP 200**: the free key works for Ultra too.
- **No rate-limit, credit, quota or Retry-After headers.** All response header names: `date`, `content-type`,
  `access-control-expose-headers`, `nvcf-reqid`, `nvcf-status`, `vary`, `x-request-id`.
- So NVIDIA's free limits cannot be read from responses (unlike OpenRouter's `GET /api/v1/key`). We will only learn
  them when a 429 arrives. The plugin and run scripts must treat a 429 as "limit unknown, back off", not as a quota
  they can plan around. → To verify: the account page on build.nvidia.com may show limits or credits.

## Gemini key confirmed (2026-12-11 08:12 UTC)
One request to `gemini-3.5-flash-lite:generateContent` (max 5 output tokens): **HTTP 200**, `usageMetadata`
`{promptTokenCount: 2, candidatesTokenCount: 1, totalTokenCount: 3, serviceTier: standard}`. The `AQ.` key works.

## NVIDIA cache lifetime probe (2026-12-11 08:12–08:28 UTC, 8 calls)
`scripts/probe_cache_lifetime.sh` → `logs/probes/nvidia-cache-lifetime-2026-12-11.jsonl`. Identical 8,061-token prompt
(fresh nonce), max 5 output tokens; each gap measured from the previous call.
| gap | lightning cached | ultra cached |
|---|---|---|
| first call | 0 | 0 |
| 60 s | 6,336 (79%) | 4,384 (54%) |
| 300 s | 6,336 | 4,384 |
| 600 s | 6,336 | 4,384 |
→ Cache lifetime **≥ 600 s** for both (lower bound; longer gaps not probed). Coverage is stable per model:
lightning 0.79, ultra 0.54. Policy v1.0.0 uses 600 s and these coverages.

## Commands (in order; each shown to Yonathan before running)
```bash
# 0. Prereqs: Docker Desktop started, WSL integration on (see above)
docker info --format 'MemTotal={{.MemTotal}} NCPU={{.NCPU}}'
curl -LsSf https://astral.sh/uv/install.sh | sh        # uv (not installed yet)
uv tool install harbor==0.28.0 && harbor --version

# 1. Oracle on one tuning task (no API calls, no cost)
harbor run -t swe-rebench/tobymao__sqlglot-4696 -a oracle -n 1 \
  -o tuning-runs --job-name oracle-sqlglot-4696
#   fallback if -t does not resolve:
#   harbor run -d swe-rebench/swe-rebench-leaderboard -i 'tobymao__sqlglot-4696' -a oracle -n 1 -o tuning-runs ...

# 2a. Dry run of Pi: check credential, endpoint, Pi version (no model calls)
harbor run -t swe-rebench/tobymao__sqlglot-4696 -a pi \
  -m openrouter/nvidia/nemotron-3.5-lightning:free --ak version=1.8.0 -n 1 --dry-run

# 2b. Real run (free model; OPENROUTER_API_KEY taken from env, never on the command line)
harbor run -t swe-rebench/tobymao__sqlglot-4696 -a pi \
  -m openrouter/nvidia/nemotron-3.5-lightning:free --ak version=1.8.0 --ak max_turns=60 \
  -n 1 -o tuning-runs --job-name pi-nemotron-lightning-sqlglot-4696

# 3. Before any git add: make sure no key landed in job files
grep -rl "$OPENROUTER_API_KEY" tuning-runs/ && echo "KEY FOUND - do not commit"
```
Measure from the trial dir: LLM calls = assistant messages in `pi/sessions/*.jsonl`;
tokens = the `usage` per message (input / cacheRead / cacheWrite / output); wall time = trial
start→end in the result file; reward from the verifier.

## To verify
- The task is not in HELDOUT.md once it arrives (if it is, discard and pick another).
- `-t swe-rebench/<id>` resolves; `--ak version=1.8.0` really pins Pi 1.8.0 (check `pi.txt`/dry run).
- Gemini free-tier RPM/TPM/RPD from the AI Studio console (not in public docs); `-m google/gemini-4-hydrogen` via `--dry-run`.
- NVIDIA build.nvidia.com limits from the account page; whether it reports cached tokens.
- Whether OpenRouter counts failed/429 requests toward the 50 or 1000 per day.
- Pool rule "most expensive ≥3× cheapest" when both tiers are free ($0 paid): which list
  prices to use, and say so in KNOWN_GAPS.md.
