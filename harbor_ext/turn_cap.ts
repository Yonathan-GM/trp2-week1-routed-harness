// Turn cap for ALL configurations (A, B, Best): replaces Harbor's max-turns extension.
//
// Why (decision 2026-12-11; FAILURES F-h1, KNOWN_GAPS G6): Harbor's extension counts EVERY turn_end
// and aborts at max_turns. A failed provider attempt (e.g. an NVIDIA 429 that Pi then retries) also
// fires turn_end, so 429s used up the cap: held-out A copier-2646 lost 32 of 81 turns, fusesoc-776
// 31 of 80. Ultra hits far more 429s than lightning, so the old cap biased the comparison against A.
//
// This cap counts only WORKING turns: turns whose assistant message did not end with stopReason
// "error" or "aborted". It aborts at max_working_turns (80, Harbor's --ak max_turns). Two hard
// safety caps make a stuck run end anyway: total turns (any kind) and agent wall-clock time.
// Every turn rewrites a counter file (<trial>/agent/turn-counter.json) with all counters and the
// reason the cap stopped the run, if it did.
//
// The system-prompt line is Harbor's, word for word, so the model sees the same budget as before.
// harbor_ext/pi_in_repo.py fills in the CONFIG line below when it uploads this file.

import * as fs from "node:fs";

export interface TurnCapConfig {
  max_working_turns: number;
  hard_total_turns: number;
  hard_agent_seconds: number;
  counter_path: string | null;
}

const CONFIG: TurnCapConfig = { max_working_turns: 80, hard_total_turns: 200, hard_agent_seconds: 3600, counter_path: null }; // @@CONFIG@@

const RATE = /\b429\b|rate[ -]?limit|too many requests/i;

export interface TurnCounters {
  max_working_turns: number;
  hard_total_turns: number;
  hard_agent_seconds: number;
  total_turns: number;
  working_turns: number;
  error_turns: number;
  error_429_turns: number;
  aborted_turns: number;
  stopped_by: null | "max_working_turns" | "hard_total_turns" | "hard_agent_seconds";
  started_at: string | null;
  elapsed_s: number;
  updated_at: string | null;
}

export function classifyTurn(message: any): "working" | "error_429" | "error" | "aborted" {
  const stop = message?.stopReason;
  if (stop === "aborted") return "aborted";
  if (stop === "error") return RATE.test(String(message?.errorMessage ?? "")) ? "error_429" : "error";
  return "working";
}

export function createTurnCap(pi: any, cfg: TurnCapConfig, deps: { now?: () => number; write?: (p: string, s: string) => void; setTimer?: (fn: () => void, ms: number) => any } = {}) {
  const now = deps.now ?? (() => Date.now());
  const write = deps.write ?? ((p: string, s: string) => { try { fs.writeFileSync(p, s); } catch { /* never break the run */ } });
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => { const t = setTimeout(fn, ms); (t as any).unref?.(); return t; });
  const c: TurnCounters = {
    max_working_turns: cfg.max_working_turns, hard_total_turns: cfg.hard_total_turns, hard_agent_seconds: cfg.hard_agent_seconds,
    total_turns: 0, working_turns: 0, error_turns: 0, error_429_turns: 0, aborted_turns: 0,
    stopped_by: null, started_at: null, elapsed_s: 0, updated_at: null,
  };
  let t0: number | null = null;
  let lastCtx: any = null;
  let timerSet = false;

  const flush = () => {
    if (t0 !== null) c.elapsed_s = Math.round((now() - t0) / 100) / 10;
    c.updated_at = new Date(now()).toISOString();
    if (cfg.counter_path) write(cfg.counter_path, JSON.stringify(c, null, 2) + "\n");
  };
  const stop = (why: TurnCounters["stopped_by"], ctx: any) => {
    if (c.stopped_by) return;
    c.stopped_by = why;
    flush();
    ctx?.abort?.();
  };
  const start = (ctx: any) => {
    lastCtx = ctx ?? lastCtx;
    if (t0 === null) { t0 = now(); c.started_at = new Date(t0).toISOString(); flush(); }
    if (!timerSet && cfg.hard_agent_seconds > 0) {
      timerSet = true;
      setTimer(() => stop("hard_agent_seconds", lastCtx), cfg.hard_agent_seconds * 1000);
    }
  };

  pi.on("before_agent_start", (event: any, ctx: any) => {
    start(ctx);
    return { systemPrompt: `${event.systemPrompt}\n\nYou have a hard budget of ${cfg.max_working_turns} model turns. Complete the task and provide your final answer within that budget.` };
  });

  pi.on("turn_end", (event: any, ctx: any) => {
    start(ctx);
    c.total_turns += 1;
    const kind = classifyTurn(event?.message);
    if (kind === "working") c.working_turns += 1;
    else if (kind === "aborted") c.aborted_turns += 1;
    else { c.error_turns += 1; if (kind === "error_429") c.error_429_turns += 1; }
    flush();
    if (c.working_turns >= cfg.max_working_turns) stop("max_working_turns", ctx);
    else if (c.total_turns >= cfg.hard_total_turns) stop("hard_total_turns", ctx);
    else if (t0 !== null && now() - t0 >= cfg.hard_agent_seconds * 1000) stop("hard_agent_seconds", ctx);
  });

  return c;
}

export default function (pi: any) {
  createTurnCap(pi, CONFIG);
}
