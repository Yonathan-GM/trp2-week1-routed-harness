# runs/A-infra-github — evidence only, never counted (`infra_failed`)

Held-out A, third start (2026-12-11 16:00–16:10 UTC): retry 15, working-turn cap, `-n 1`.
github.com became unreachable from the run host; raw.githubusercontent.com, nodejs.org, the npm
registry and the NVIDIA API still worked.

| task | what happened | model calls |
|---|---|---|
| copier-2646 | Pi install failed: nvm `git clone` broke mid-transfer (`NonZeroAgentExitCodeError`) | 0 |
| fusesoc-776 | same | 0 |
| pyinfra-1679 | cancelled during setup when we stopped the run (16:10 UTC) | 0 |
| ytmusicapi-909 | cancelled during setup when we stopped the run | 0 |
| hermes-webui-330 | not started | 0 |

Fix (user-approved 2026-12-11): PiInRepo runs the install with `METHOD=script`, so nvm's installer
downloads nvm with curl from raw.githubusercontent.com instead of cloning from github.com (A, B and
Best alike). A then restarted from scratch on all five ids. Rule: a trial that fails before its first
model call is `infra_failed`, rerun once at the end of the batch, never counted as pass or fail.
