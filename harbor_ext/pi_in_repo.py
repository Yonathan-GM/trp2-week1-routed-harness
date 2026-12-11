"""Harbor agent for ALL configurations (A, B, Best): Harbor's Pi adapter, started in the task's repo.

Why (notes/observations.md, Observation 7): the SWE-rebench task images have WORKDIR "/", the repo is
elsewhere (here /testbed), the instruction never names it, and Harbor's Pi adapter runs `pi` with no
working directory. In the tuning run tuning-runs/pi-nvidia-lightning-sqlglot-4696/ Nemotron then
`pip install`ed sqlglot from PyPI, debugged that copy and never edited the repo (reward 0).
Decision (2026-12-11): start Pi in the repo directory, identically for A, B and Best.

How the repo is found: the task's own verifier rule (tests/test.sh resolve_repo_dir, solution/solve.sh):
  1. PI_REPO_DIR, if given with --ae (explicit override; logged as such)
  2. /testbed/.git exists                      → /testbed
  3. otherwise exactly ONE .git dir within depth 3 of / (excluding /proc, /tmp, /root/.nvm: Pi's
     own Node install is a git clone)           → its parent
Anything else (none, or several candidates) FAILS the trial loudly: we never guess. The result must be
a git work tree (`git rev-parse --show-toplevel`). It is written to <trial>/agent/repo-dir.json.
The verifier's last two fallbacks (/testbed without .git, then pwd) are deliberately not accepted.

Resolution runs in install(), so `harbor run --install-only` checks it with no model calls.

Retry setting (decision 2026-12-11, after every first-attempt A trial ended on NVIDIA 429s with Pi's
default 3 retries; runs/A-retry3/): install() merges PI_RETRY_SETTINGS into Pi's global settings file
(${PI_CODING_AGENT_DIR:-~/.pi/agent}/settings.json), identically for A, B and Best. The file Pi will
read is copied to <trial>/agent/pi-settings.json; Pi's auto_retry_start events show maxAttempts.

Turn cap (decision 2026-12-11, FAILURES F-h1): Harbor's max-turns extension counts every turn_end, and
a failed provider attempt (a 429 that Pi retries) fires turn_end too, so 429s used up the 80-turn cap
(held-out A copier-2646: 32 of 81 turns; fusesoc-776: 31 of 80). _build_max_turns_extension() is
overridden to upload harbor_ext/turn_cap.ts instead: it counts only WORKING turns (not ending on
stopReason error/aborted) against --ak max_turns, plus hard safety caps (HARD_TOTAL_TURNS turns of any
kind, HARD_AGENT_SECONDS of agent time). Harbor still writes it to the same path and passes the same
--extension flag. Counters per trial: <trial>/agent/turn-counter.json. Identical for A, B and Best.

nvm install without git (2026-12-11 16:00 UTC): github.com became unreachable from the run host
(git clone of nvm failed mid-transfer: A copier-2646 and fusesoc-776 infra_failed) while
raw.githubusercontent.com, nodejs.org and the npm registry still worked. Harbor's install snippet runs
nvm's install.sh; with METHOD=script that script downloads nvm with curl from raw.githubusercontent.com
instead of `git clone`. PiInRepo passes METHOD=script to the install commands only. Same Node, same Pi.

Nothing else changes: model, auth, logs and trajectory are Harbor's Pi adapter as is.
"""

from __future__ import annotations

import json
import re
import shlex
from pathlib import Path

from harbor.agents.installed.pi import Pi
from harbor.environments.base import BaseEnvironment

RESOLVE_REPO = r"""
set -u
if [ -n "${PI_REPO_DIR:-}" ]; then d="$PI_REPO_DIR"; src="override:PI_REPO_DIR"
elif [ -d /testbed/.git ]; then d=/testbed; src="testbed_git"
else
  c=$(find / -maxdepth 3 -name .git -type d -not -path '/proc/*' -not -path '/tmp/*' -not -path '/root/.nvm/*' 2>/dev/null | sed 's|/.git$||' | sort -u)
  n=$(printf '%s\n' "$c" | grep -c . || true)
  if [ "$n" != 1 ]; then echo "REPO_DIR_UNRESOLVED candidates=$n: $(echo $c)" >&2; exit 3; fi
  d="$c"; src="single_git_dir"
fi
top=$(git -c safe.directory='*' -C "$d" rev-parse --show-toplevel 2>/dev/null) || { echo "REPO_DIR_NOT_A_GIT_WORKTREE: $d" >&2; exit 4; }
head=$(git -c safe.directory='*' -C "$top" rev-parse HEAD 2>/dev/null || echo unknown)
printf '{"repo_dir":"%s","source":"%s","head":"%s"}\n' "$top" "$src" "$head"
"""


PI_RETRY_SETTINGS = {"retry": {"enabled": True, "maxRetries": 15, "baseDelayMs": 2000, "maxAgentDelayMs": 60000}}

# Plain shell (node is not on PATH outside Harbor's run command). Harbor writes no settings.json for
# built-in providers; if one exists anyway we refuse to guess a merge and fail the trial loudly.
WRITE_SETTINGS = r"""
set -eu
d="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"; mkdir -p "$d"
if [ -s "$d/settings.json" ]; then echo "PI_SETTINGS_EXISTS: $d/settings.json" >&2; exit 5; fi
printf '%s\n' "$SETTINGS" > "$d/settings.json"
printf '{"path":"%s","settings":%s}\n' "$d/settings.json" "$(cat "$d/settings.json")"
"""


TURN_CAP_TS = Path(__file__).with_name("turn_cap.ts")
HARD_TOTAL_TURNS = 200
HARD_AGENT_SECONDS = 3600
TURN_COUNTER_PATH = "/logs/agent/turn-counter.json"  # /logs/agent = <trial>/agent on the host


def build_turn_cap_extension(max_turns: int) -> str:
    """turn_cap.ts with its CONFIG line filled in (fails loudly if the marker is missing)."""
    src = TURN_CAP_TS.read_text()
    cfg = {"max_working_turns": int(max_turns), "hard_total_turns": HARD_TOTAL_TURNS,
           "hard_agent_seconds": HARD_AGENT_SECONDS, "counter_path": TURN_COUNTER_PATH}
    new, n = re.subn(r"^const CONFIG: TurnCapConfig = .*// @@CONFIG@@$",
                     f"const CONFIG: TurnCapConfig = {json.dumps(cfg)}; // @@CONFIG@@", src, flags=re.M)
    if n != 1:
        raise RuntimeError("PiInRepo: turn_cap.ts CONFIG marker not found")
    return new


class RepoDirError(RuntimeError):
    pass


INSTALL_ENV = {"METHOD": "script"}  # nvm install.sh: download with curl, not git clone


class PiInRepo(Pi):
    _repo_dir: str | None = None
    _run_cwd: str | None = None
    _installing: bool = False

    @staticmethod
    def _build_max_turns_extension(max_turns: int) -> str:  # type: ignore[override]
        return build_turn_cap_extension(max_turns)

    async def _resolve_repo_dir(self, environment: BaseEnvironment) -> str:
        try:
            result = await self.exec_as_agent(environment, command=f"bash -c {shlex.quote(RESOLVE_REPO)}")
        except Exception as exc:  # exec raises on non-zero exit
            raise RepoDirError(f"PiInRepo: could not resolve the task's repo directory: {exc}") from exc
        lines = [l for l in (result.stdout or "").splitlines() if l.startswith("{")]
        if not lines:
            raise RepoDirError(f"PiInRepo: no repo directory reported (stdout={result.stdout!r}, stderr={getattr(result, 'stderr', '')!r})")
        info = json.loads(lines[-1])
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        (self.logs_dir / "repo-dir.json").write_text(json.dumps(info, indent=2) + "\n")
        self.logger.info(f"PiInRepo: repo dir {info['repo_dir']} ({info['source']}, HEAD {info['head']})")
        return info["repo_dir"]

    async def _write_retry_settings(self, environment: BaseEnvironment) -> None:
        cmd = f"SETTINGS={shlex.quote(json.dumps(PI_RETRY_SETTINGS))} bash -c {shlex.quote(WRITE_SETTINGS)}"
        result = await self.exec_as_agent(environment, command=cmd)
        out = (result.stdout or "").strip().splitlines()
        info = json.loads(out[-1]) if out and out[-1].startswith("{") else None
        if not info or info["settings"].get("retry", {}).get("maxRetries") != PI_RETRY_SETTINGS["retry"]["maxRetries"]:
            raise RuntimeError(f"PiInRepo: Pi retry settings not written (stdout={result.stdout!r})")
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        (self.logs_dir / "pi-settings.json").write_text(json.dumps(info, indent=2) + "\n")

    async def install(self, environment: BaseEnvironment) -> None:
        self._installing = True
        try:
            await super().install(environment)
        finally:
            self._installing = False
        await self._write_retry_settings(environment)
        self._repo_dir = await self._resolve_repo_dir(environment)

    async def run(self, instruction, environment, context) -> None:  # type: ignore[override]
        if not self._repo_dir:
            self._repo_dir = await self._resolve_repo_dir(environment)
        self._run_cwd = self._repo_dir
        try:
            await super().run(instruction, environment, context)
        finally:
            self._run_cwd = None

    async def exec_as_agent(self, environment, command, env=None, cwd=None, timeout_sec=None):  # type: ignore[override]
        if cwd is None and self._run_cwd is not None:
            cwd = self._run_cwd
        if self._installing:
            env = {**INSTALL_ENV, **(env or {})}
        return await super().exec_as_agent(environment, command, env=env, cwd=cwd, timeout_sec=timeout_sec)
