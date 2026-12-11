/** Budget gate (policy 1.2.0): once spend reaches the ceiling → cheap tier without payback, no step-up; floors still win. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { testPolicy } from "./helpers.ts";
import { initialFeatures, recordCall, type Features } from "../plugin/routed-pi/signals.ts";
import { route } from "../plugin/routed-pi/router.ts";
import type { EngineAnswer } from "../plugin/routed-pi/engine.ts";

const P = testPolicy();
const CEIL = P.budget.cost_ceiling_per_task_usd;
const NOW = 1_000_000;
// a big warm prefix on the strong tier: a step-down would NOT pay back under the normal rule
function onStrong(o: Partial<Features> = {}): Features {
	let f: Features = { ...initialFeatures(1), turn: 30, turns_on_tier: 2, turns_since_switch: 2, cache_cold: false, ...o };
	f = recordCall(f, { input: 2000, cacheRead: 60000, cacheWrite: 0, output: 300, endedAtMs: NOW - 5000 });
	return f;
}
const stay = (tier: number): EngineAnswer => ({ tier, rule: "stay.no_signal", reason: "", confidence: 1 });
const up: EngineAnswer = { tier: 1, rule: "step_up.failed_commands", reason: "failed commands = 3", confidence: 1 };

test("policy 1.2.0: budget gate on, clean_turns 5", () => {
	assert.equal(P.version, "1.2.0");
	assert.equal(P.budget.on_ceiling, "step_down");
	assert.equal(P.step_down.rules.clean_turns.min, 5);
});

test("under the ceiling: state logged, gate not fired, normal rules (no step-down inside min dwell)", () => {
	const d = route(onStrong(), stay(0), P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL / 2 });
	assert.deepEqual(d.budget, { spent_usd: CEIL / 2, ceiling_usd: CEIL, reached: false, gate: null });
	assert.equal(d.switch, false);
});

test("ceiling reached → step down to the cheap tier without the payback check (and despite min dwell)", () => {
	const f = onStrong();
	const normal = route(f, stay(0), P, { nowMs: NOW, turnsLeft: 50, spentUsd: 0 });
	assert.equal(normal.switch, false, "control: normally this step-down is refused");
	const d = route(f, stay(1), P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL });
	assert.equal(d.switch, true);
	assert.equal(d.to_tier, P.step_down.to_tier);
	assert.equal(d.gate, "budget.step_down");
	assert.equal(d.budget.gate, "budget.step_down");
	assert.equal(d.budget.reached, true);
	assert.ok(d.estimate.usd.stay >= 0, "estimate still logged");
});

test("ceiling reached → no step-up, even when the engine asks for it", () => {
	const f: Features = { ...initialFeatures(0), turn: 20, turns_since_switch: 20, cache_cold: false };
	const d = route(f, up, P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL * 1.5 });
	assert.equal(d.switch, false);
	assert.equal(d.to_tier, 0);
	assert.equal(d.gate, "budget.ceiling_reached");
});

test("a floor beats the budget gate: stay on (or go to) the floor tier, logged as overridden", () => {
	const hold = { tier: 1, turns_left: 2, floor: "build_and_dependencies", path: "setup.py" };
	const onFloor = route(onStrong({ floor_hold: hold }), stay(1), P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL * 2 });
	assert.equal(onFloor.switch, false);
	assert.equal(onFloor.to_tier, 1);
	assert.equal(onFloor.gate, "budget_gate_overridden_by_floor");
	assert.equal(onFloor.budget.gate, "budget_gate_overridden_by_floor");
	const cheap: Features = { ...initialFeatures(0), turn: 20, turns_since_switch: 20, cache_cold: false, floor_hold: hold };
	const raised = route(cheap, stay(0), P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL * 2 });
	assert.equal(raised.switch, true, "floor raises the tier even over the ceiling");
	assert.equal(raised.to_tier, 1);
	assert.equal(raised.gate, "budget_gate_overridden_by_floor");
});

test("design decision 1 still comes first: no switch after a failed turn, even over the ceiling", () => {
	const d = route(onStrong({ failed_turn: true }), stay(1), P, { nowMs: NOW, turnsLeft: 50, spentUsd: CEIL * 2 });
	assert.equal(d.switch, false);
	assert.equal(d.gate, "no_switch.after_failed_turn");
});
