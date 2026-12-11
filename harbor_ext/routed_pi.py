"""Harbor agent for configuration Best: PiInRepo (Harbor's Pi adapter started in the task repo, the same
class A and B use) plus the routed-pi extension. Routing is the only difference between the configs.

Use: harbor run -a harbor_ext.routed_pi:RoutedPi ...   (with this repo on PYTHONPATH)

Everything is inherited from harbor_ext.pi_in_repo.PiInRepo → harbor.agents.installed.pi.Pi (Harbor 0.28.0): install, auth, the
max-turns extension, logs and ATIF trajectory. Two additions only:
  1. install(): upload plugin/routed-pi/** and policy/routing-policy.json into the task container at
     /tmp/harbor-pi-agent/routed-pi/ (same place and upload helper Harbor uses for its max-turns extension).
  2. build_cli_flags(): add `--extension /tmp/harbor-pi-agent/routed-pi/index.ts`, the same flag
     Harbor itself passes for max-turns (harbor/agents/installed/pi.py:511-518).
Proof of loading: the first line of <trial>/agent/router/decisions.jsonl is {"event": "plugin_loaded", ...}
(ROUTER_OUT=/logs/agent/router via --ae).
"""

from __future__ import annotations

import json
import shlex
import subprocess
from pathlib import Path, PurePosixPath

from harbor_ext.pi_in_repo import PiInRepo
from harbor.environments.base import BaseEnvironment

REPO = Path(__file__).resolve().parent.parent
PLUGIN_DIR = REPO / "plugin" / "routed-pi"
POLICY_FILE = REPO / "policy" / "routing-policy.json"
REMOTE_DIR = PurePosixPath("/tmp/harbor-pi-agent/routed-pi")


def build_info() -> dict:
    """Git commit of this repo and whether the plugin/policy differ from it (recorded in every Best trial)."""
    def git(*a: str) -> str:
        try:
            return subprocess.run(["git", "-C", str(REPO), *a], capture_output=True, text=True, timeout=10).stdout.strip()
        except Exception:
            return ""
    dirty = git("status", "--porcelain", "--", "plugin", "policy", "harbor_ext")
    return {"git_commit": git("rev-parse", "HEAD") or None, "plugin_policy_dirty": bool(dirty),
            "dirty_files": dirty.splitlines()[:20]}


def plugin_files() -> list[tuple[Path, PurePosixPath]]:
    files = [(p, REMOTE_DIR / p.relative_to(PLUGIN_DIR).as_posix()) for p in sorted(PLUGIN_DIR.rglob("*.ts"))]
    files.append((POLICY_FILE, REMOTE_DIR / "routing-policy.json"))
    return files


class RoutedPi(PiInRepo):
    async def install(self, environment: BaseEnvironment) -> None:
        await super().install(environment)
        dirs = sorted({str(remote.parent) for _, remote in plugin_files()})
        await self.exec_as_agent(environment, command="mkdir -p " + " ".join(shlex.quote(d) for d in dirs))
        for local, remote in plugin_files():
            await self._upload_config_text(
                environment,
                content=local.read_text(encoding="utf-8"),
                remote_path=remote.as_posix(),
                filename=local.name,
            )
        info = build_info()
        await self._upload_config_text(environment, content=json.dumps(info) + "\n",
                                       remote_path=(REMOTE_DIR / "build-info.json").as_posix(), filename="build-info.json")
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        (self.logs_dir / "build-info.json").write_text(json.dumps(info, indent=2) + "\n")

    def build_cli_flags(self) -> str:
        base = super().build_cli_flags()
        ext = f"--extension {shlex.quote((REMOTE_DIR / 'index.ts').as_posix())}"
        return f"{base} {ext}".strip()
