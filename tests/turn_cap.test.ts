/** Turn cap (harbor_ext/turn_cap.ts): only WORKING turns count against max_turns; hard caps still end a stuck run. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTurnCap, classifyTurn, type TurnCapConfig } from "../harbor_ext/turn_cap.ts";

function fakePi() {
  const h: Record<string, Function> = {};
  return { on: (ev: string, fn: Function) => { h[ev] = fn; }, h };
}
function setup(cfg: Partial<TurnCapConfig> = {}) {
  const pi = fakePi();
  let t = 0;
  const writes: string[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const full: TurnCapConfig = { max_working_turns: 3, hard_total_turns: 10, hard_agent_seconds: 3600, counter_path: "/x/turn-counter.json", ...cfg };
  const c = createTurnCap(pi, full, { now: () => t, write: (_p, s) => writes.push(s), setTimer: (fn, ms) => timers.push({ fn, ms }) });
  let aborts = 0;
  const ctx = { abort: () => { aborts += 1; } };
  const turn = (message: any) => pi.h.turn_end({ message }, ctx);
  return { pi, c, ctx, turn, writes, timers, aborts: () => aborts, tick: (ms: number) => { t += ms; } };
}
const OK = { stopReason: "toolUse" };
const E429 = { stopReason: "error", errorMessage: '429 {"status":429,"title":"Too Many Requests"}' };
const E500 = { stopReason: "error", errorMessage: "500 internal" };
const ABORT = { stopReason: "aborted", errorMessage: "This operation was aborted" };

test("classifyTurn: working / 429 / other error / aborted", () => {
  assert.equal(classifyTurn(OK), "working");
  assert.equal(classifyTurn({ stopReason: "stop" }), "working");
  assert.equal(classifyTurn(E429), "error_429");
  assert.equal(classifyTurn(E500), "error");
  assert.equal(classifyTurn(ABORT), "aborted");
});

test("429 turns do not use up the cap (the F-h1 bug)", () => {
  const s = setup({ hard_total_turns: 20 });
  for (let i = 0; i < 9; i++) s.turn(E429);     // 9 failed attempts: Harbor's cap of 3 would have aborted at turn 3
  assert.equal(s.aborts(), 0);
  s.turn(OK); s.turn(OK);
  assert.equal(s.aborts(), 0);
  s.turn(OK);                                     // 3rd working turn → stop
  assert.equal(s.aborts(), 1);
  assert.equal(s.c.stopped_by, "max_working_turns");
  assert.deepEqual([s.c.total_turns, s.c.working_turns, s.c.error_turns, s.c.error_429_turns], [12, 3, 9, 9]);
});

test("other errors and aborted turns are not working turns either", () => {
  const s = setup();
  s.turn(E500); s.turn(ABORT); s.turn(OK);
  assert.deepEqual([s.c.working_turns, s.c.error_turns, s.c.error_429_turns, s.c.aborted_turns], [1, 1, 0, 1]);
  assert.equal(s.aborts(), 0);
});

test("hard total-turn cap ends a run stuck on errors", () => {
  const s = setup({ hard_total_turns: 5 });
  for (let i = 0; i < 4; i++) s.turn(E429);
  assert.equal(s.aborts(), 0);
  s.turn(E429);
  assert.equal(s.aborts(), 1);
  assert.equal(s.c.stopped_by, "hard_total_turns");
});

test("hard agent-time cap: checked at turn_end and by a timer started at agent start", () => {
  const s = setup({ hard_agent_seconds: 60 });
  s.pi.h.before_agent_start({ systemPrompt: "SYS" }, s.ctx);
  assert.equal(s.timers.length, 1);
  assert.equal(s.timers[0].ms, 60_000);
  s.tick(30_000); s.turn(OK);
  assert.equal(s.aborts(), 0);
  s.tick(31_000); s.turn(OK);
  assert.equal(s.c.stopped_by, "hard_agent_seconds");
  assert.equal(s.aborts(), 1);
  s.timers[0].fn();                               // the timer firing later does not abort twice
  assert.equal(s.aborts(), 1);
});

test("timer alone stops a run with no turn_end (stuck tool call)", () => {
  const s = setup({ hard_agent_seconds: 60 });
  s.pi.h.before_agent_start({ systemPrompt: "SYS" }, s.ctx);
  s.timers[0].fn();
  assert.equal(s.c.stopped_by, "hard_agent_seconds");
  assert.equal(s.aborts(), 1);
});

test("system prompt gets Harbor's budget line, word for word, with the working-turn cap", () => {
  const s = setup({ max_working_turns: 80 });
  const r = s.pi.h.before_agent_start({ systemPrompt: "SYS" }, s.ctx);
  assert.equal(r.systemPrompt, "SYS\n\nYou have a hard budget of 80 model turns. Complete the task and provide your final answer within that budget.");
});

test("counter file is rewritten every turn with all counters", () => {
  const s = setup();
  s.turn(E429); s.turn(OK);
  const last = JSON.parse(s.writes.at(-1)!);
  assert.equal(last.total_turns, 2);
  assert.equal(last.working_turns, 1);
  assert.equal(last.error_429_turns, 1);
  assert.equal(last.stopped_by, null);
  assert.equal(last.max_working_turns, 3);
});
