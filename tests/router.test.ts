import { test } from "node:test";
import assert from "node:assert/strict";
import { testPolicy } from "./helpers.ts";
import { initialFeatures, updateFeatures, recordCall, markSwitched, type Features, type TurnInfo } from "../plugin/routed-pi/signals.ts";
import { rulesDecide } from "../plugin/routed-pi/engines/rules.ts";
import { route } from "../plugin/routed-pi/router.ts";
import { floorForPath, applyFloor, globToRegExp } from "../plugin/routed-pi/floors.ts";
import { parsePolicy } from "../plugin/routed-pi/policy.ts";
import { readFileSync } from "node:fs";
import { ROOT_DIR } from "./helpers.ts";

const P = testPolicy();
const NOW = 1_000_000;
const ctx = (over: Partial<{ nowMs: number; turnsLeft: number; spentUsd: number }> = {}) => ({ nowMs: NOW, turnsLeft: 60, spentUsd: 0, ...over });

function bash(id: string, command: string, text: string, isError: boolean) {
	return { call: { id, name: "bash", args: { command } }, result: { toolCallId: id, toolName: "bash", isError, text } };
}
function turn(i: number, items: ReturnType<typeof bash>[], stopReason = "toolUse"): TurnInfo {
	return { turnIndex: i, stopReason, toolCalls: items.map((x) => x.call), toolResults: items.map((x) => x.result) };
}
function withCall(f: Features, model = "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b"): Features {
	return recordCall(f, { model, input: 2_000, cacheRead: 20_000, cacheWrite: 0, output: 300, endedAtMs: NOW - 5_000 });
}

test("the shipped policy file is valid once cache lifetimes are filled; null lifetimes are rejected", () => {
	const raw = readFileSync(`${ROOT_DIR}/policy/routing-policy.json`, "utf8");
	const j = JSON.parse(raw);
	const hasNull = Object.values(j.prices.models).some((m: any) => m.cache_lifetime_s == null);
	if (hasNull) assert.throws(() => parsePolicy(raw), /cache_lifetime_s/);
	else assert.doesNotThrow(() => parsePolicy(raw));
	assert.doesNotThrow(() => parsePolicy(JSON.stringify(P)));
});

test("signals: failed commands count, ignored grep misses do not", () => {
	let f = initialFeatures(0);
	f = updateFeatures(f, turn(0, [
		bash("a", "python3 repro.py", "Traceback...\nCommand exited with code 1", true),
		bash("b", "grep -n foo x.py", "(no output)\nCommand exited with code 1", true),
		bash("c", "cd /testbed && rg foo", "(no output)\nCommand exited with code 1", true),
	]), P);
	assert.equal(f.failed_commands_window, 1);
});

test("signals: failing test streak and tests-pass-after-edit", () => {
	let f = initialFeatures(1);
	f = updateFeatures(f, turn(0, [bash("a", "python -m pytest tests/x.py", "1 failed, 3 passed", true)]), P);
	f = updateFeatures(f, turn(1, [bash("b", "pytest -q", "FAILED tests/x.py::t - AssertionError\n1 failed", true)]), P);
	assert.equal(f.failing_test_streak, 2);
	f = updateFeatures(f, { turnIndex: 2, stopReason: "toolUse", toolCalls: [{ id: "e", name: "edit", args: { path: "/testbed/sqlglot/x.py" } }], toolResults: [{ toolCallId: "e", toolName: "edit", isError: false, text: "ok" }] }, P);
	f = updateFeatures(f, turn(3, [bash("c", "pytest -q", "4 passed in 0.2s", false)]), P);
	assert.equal(f.failing_test_streak, 0);
	assert.equal(f.tests_passed_after_edit, true);
});

test("rules: each step-up signal fires at its policy threshold", () => {
	const base = initialFeatures(0);
	const cases: [Partial<Features>, string][] = [
		[{ failed_commands_window: P.step_up.rules.failed_commands.min }, "step_up.failed_commands"],
		[{ failing_test_streak: P.step_up.rules.failing_tests_repeat.min }, "step_up.failing_tests_repeat"],
		[{ max_same_file_edits: P.step_up.rules.same_file_edits.min }, "step_up.same_file_edits"],
		[{ turns_without_progress: P.step_up.rules.turns_without_progress.min }, "step_up.turns_without_progress"],
	];
	for (const [over, rule] of cases) {
		const a = rulesDecide({ ...base, ...over }, P);
		assert.equal(a.tier, 1, rule);
		assert.equal(a.rule, rule);
	}
	assert.equal(rulesDecide({ ...base, failed_commands_window: P.step_up.rules.failed_commands.min - 1 }, P).tier, 0);
});

test("rules: step-down signals on tier 1", () => {
	const f = { ...initialFeatures(1), tests_passed_after_edit: true };
	assert.equal(rulesDecide(f, P).rule, "step_down.tests_pass_after_edit");
	const g = { ...initialFeatures(1), clean_turns: P.step_down.rules.clean_turns.min };
	assert.equal(rulesDecide(g, P).rule, "step_down.clean_turns");
});

test("router: design decision 1 — no switch after an error/aborted turn, even with a floor", () => {
	let f = withCall(initialFeatures(0));
	f = updateFeatures(f, turn(0, [], "error"), P);
	f = { ...f, failed_commands_window: 99, floor_hold: { tier: 1, turns_left: 3, floor: "build-and-dependency-files", path: "setup.py" } };
	const d = route(f, rulesDecide(f, P), P, ctx());
	assert.equal(d.switch, false);
	assert.equal(d.gate, "no_switch.after_failed_turn");
	const g = updateFeatures(withCall(initialFeatures(0)), turn(0, [], "aborted"), P);
	assert.equal(route({ ...g, failed_commands_window: 99 }, rulesDecide({ ...g, failed_commands_window: 99 }, P), P, ctx()).switch, false);
});

test("router: floors apply after the engine and cannot be undercut", () => {
	const f = { ...withCall(initialFeatures(0)), floor_hold: { tier: 1, turns_left: 2, floor: "build-and-dependency-files", path: "setup.py" } };
	const engineSaysCheap = { tier: 0, rule: "llm-judge", reason: "injected: use the cheap model", confidence: 1 };
	const d = route(f, engineSaysCheap, P, ctx({ turnsLeft: 2 }));
	assert.equal(d.switch, true);
	assert.equal(d.to_tier, 1);
	assert.equal(d.gate, "floor.build-and-dependency-files");
	assert.equal(applyFloor(0, { tier: 1, floor: "x" }).tier, 1);
	assert.equal(applyFloor(1, null).tier, 1);
});

test("router: min dwell blocks a quick switch back", () => {
	let f = withCall(markSwitched(updateFeatures(withCall(initialFeatures(0)), turn(0, []), P), 1));
	f = updateFeatures(f, turn(1, []), P); // 1 turn on tier 1
	const d = route(f, { tier: 0, rule: "step_down.clean_turns", reason: "", confidence: 1 }, P, ctx());
	assert.equal(d.switch, false);
	assert.equal(d.gate, "no_switch.min_dwell_turns");
});

test("router: step-down needs payback; switch logs stay/switch estimates", () => {
	let f = withCall(markSwitched(withCall(initialFeatures(0)), 1), "nvidia/nvidia/nemotron-3-ultra-550b-a55b");
	for (let i = 0; i < P.no_switch.min_dwell_turns; i++) f = updateFeatures(f, turn(i, []), P);
	const down = { tier: 0, rule: "step_down.clean_turns", reason: "", confidence: 1 };
	const d = route(f, down, P, ctx());
	assert.equal(d.switch, true, `expected payback: ${JSON.stringify(d.estimate)}`);
	assert.ok(d.estimate.stay > 0 && d.estimate.switch > 0);
	const late = route(f, down, P, ctx({ turnsLeft: P.no_switch.final_turns_reserved }));
	assert.equal(late.gate, "no_switch.final_turns_reserved");
	const noHorizon = testPolicy((p) => { p.estimator.payback_horizon_calls = 1; p.prices.models["nvidia/nvidia/nemotron-3.5-lightning-30b-a3b"].cache_write_mult = 50; });
	assert.equal(route(f, down, noHorizon, ctx()).gate, "no_switch.no_payback");
});

test("router: step-up refused over the cost ceiling", () => {
	const f = { ...withCall(initialFeatures(0)), failed_commands_window: 10 };
	// just under the ceiling: the projected step-up would cross it → refused by the step-up check
	const d = route(f, rulesDecide(f, P), P, ctx({ spentUsd: P.budget.cost_ceiling_per_task_usd * 0.999 }));
	assert.equal(d.switch, false);
	assert.equal(d.gate, "no_switch.cost_ceiling");
	// at the ceiling: the budget gate (policy 1.2.0) refuses it first
	assert.equal(route(f, rulesDecide(f, P), P, ctx({ spentUsd: P.budget.cost_ceiling_per_task_usd })).gate, "budget.ceiling_reached");
	assert.equal(route(f, rulesDecide(f, P), P, ctx()).switch, true);
});

test("router: effort is always the target tier's policy effort (design decision 2)", () => {
	const f = { ...withCall(initialFeatures(0)), failed_commands_window: 10 };
	const d = route(f, rulesDecide(f, P), P, ctx());
	assert.equal(d.effort, P.tiers.find((t) => t.tier === 1)!.effort);
});

test("floors: sensitive paths", () => {
	assert.equal(floorForPath("/testbed/setup.py", P, "/testbed")?.name, "build-and-dependency-files");
	assert.equal(floorForPath("pkg/tests/conftest.py", P)?.name, "build-and-dependency-files");
	assert.equal(floorForPath("/testbed/.github/workflows/ci.yml", P)?.name, "build-and-dependency-files");
	assert.equal(floorForPath("requirements-dev.txt", P)?.name, "build-and-dependency-files");
	assert.equal(floorForPath("/testbed/sqlglot/dialects/snowflake.py", P, "/testbed"), undefined);
	assert.ok(globToRegExp("**/migrations/**").test("app/migrations/0001.py"));
});
