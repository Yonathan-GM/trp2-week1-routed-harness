/**
 * Offline wiring test: load the real extension with a fake `pi`, replay a session's events, and
 * check what it did (setModel / setThinkingLevel calls) and what it wrote (decisions.jsonl, receipt).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { testPolicy } from "./helpers.ts";

const LIGHT = { provider: "nvidia", id: "nvidia/nemotron-3.5-lightning-30b-a3b" };
const ULTRA = { provider: "nvidia", id: "nvidia/nemotron-3-ultra-550b-a55b" };

function fakePi() {
	const handlers: Record<string, Function[]> = {};
	const state = { model: { ...LIGHT }, thinking: "medium", log: [] as string[], commands: {} as Record<string, any> };
	const pi = {
		on(ev: string, h: Function) { (handlers[ev] ??= []).push(h); },
		async setModel(m: any) { state.model = { provider: m.provider, id: m.id }; state.log.push(`setModel ${m.id}`); return true; },
		setThinkingLevel(l: string) { state.thinking = l; state.log.push(`setThinkingLevel ${l}`); },
		getThinkingLevel() { return state.thinking; },
		registerTool(t: any) { (globalThis as any).__routedTools = { ...((globalThis as any).__routedTools ?? {}), [t.name]: t }; },
		registerCommand(name: string, opts: any) { state.commands[name] = opts; },
	};
	const ctx = () => ({ model: state.model, modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) }, ui: { notify() {} } });
	const emit = async (ev: string, e: any) => { let r; for (const h of handlers[ev] ?? []) r = await h(e, ctx()); return r; };
	return { pi, state, emit, ctx };
}

function assistant(stopReason: string, model = LIGHT, toolCalls: any[] = []) {
	return { role: "assistant", provider: model.provider, model: model.id, stopReason, timestamp: Date.now() - 1500,
		usage: { input: 1500, cacheRead: 12000, cacheWrite: 0, output: 200 }, content: toolCalls.map((c) => ({ type: "toolCall", ...c })) };
}
function failedBash(id: string) {
	return { call: { id, name: "bash", arguments: { command: "python3 repro.py" } }, result: { toolCallId: id, toolName: "bash", isError: true, content: [{ type: "text", text: "Traceback\nCommand exited with code 1" }] } };
}

async function setup(env: Record<string, string> = {}) {
	const dir = mkdtempSync(join(tmpdir(), "routed-pi-"));
	writeFileSync(join(dir, "policy.json"), JSON.stringify(testPolicy()));
	Object.assign(process.env, { ROUTER_POLICY: join(dir, "policy.json"), ROUTER_OUT: join(dir, "out"), ROUTER_MODE: "on", ROUTER_FORCE_STEP_UP_AT: "", ROUTER_FORCE_STEP_DOWN_AT: "" }, env);
	const mod = await import(`../plugin/routed-pi/index.ts?${Math.random()}`);
	const f = fakePi();
	mod.default(f.pi);
	await f.emit("session_start", { reason: "startup" });
	const records = () => readFileSync(join(dir, "out", "decisions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
	return { ...f, dir, records };
}

async function oneCall(f: Awaited<ReturnType<typeof setup>>, stopReason: string, bashes: ReturnType<typeof failedBash>[] = []) {
	await f.emit("before_provider_request", { payload: { model: f.state.model.id, reasoning_effort: f.state.thinking } });
	const msg = assistant(stopReason, f.state.model, bashes.map((b) => b.call));
	await f.emit("message_end", { message: msg });
	await f.emit("turn_end", { message: msg, toolResults: bashes.map((b) => b.result) });
}

test("plugin_loaded records test switches (off by default)", async () => {
	const f = await setup();
	const first = f.records()[0];
	assert.equal(first.event, "plugin_loaded");
	assert.deepEqual(first.test_switches, { ROUTER_FORCE_STEP_UP_AT: null, ROUTER_FORCE_STEP_DOWN_AT: null });
	assert.equal(first.mode, "on");
});

test("step-up on failed commands: setModel then setThinkingLevel; next call logs effort sent", async () => {
	const f = await setup();
	await oneCall(f, "toolUse", [failedBash("a"), failedBash("b")]);
	assert.equal(f.state.model.id, LIGHT.id, "2 failed commands: below threshold 3");
	await oneCall(f, "toolUse", [failedBash("c")]);
	assert.equal(f.state.model.id, ULTRA.id, "3 failed commands in the window: step up");
	const i = f.state.log.lastIndexOf(`setModel ${ULTRA.id}`);
	assert.ok(i >= 0 && f.state.log[i + 1]?.startsWith("setThinkingLevel"), "design decision 2: effort set right after setModel");
	await oneCall(f, "toolUse");
	const calls = f.records().filter((r) => r.event === "decision");
	const sw = calls.find((r) => r.switch && r.gate === "step_up.failed_commands");
	assert.ok(sw, "a decision record for the switched call");
	assert.equal(sw.model_served, `nvidia/${ULTRA.id}`);
	assert.equal(sw.effort_sent, "medium");
	assert.ok(sw.estimate.usd.stay > 0 && sw.estimate.usd.switch > 0);
});

test("design decision 1: no switch in a turn_end whose message failed", async () => {
	const f = await setup();
	await oneCall(f, "toolUse", [failedBash("a"), failedBash("b")]);
	await oneCall(f, "error", [failedBash("c")]);
	assert.equal(f.state.model.id, LIGHT.id);
	await oneCall(f, "aborted");
	assert.equal(f.state.model.id, LIGHT.id);
	await oneCall(f, "toolUse");
	assert.equal(f.state.model.id, ULTRA.id, "switches after the next successful turn");
	assert.ok(f.records().some((r) => r.gate === "no_switch.after_failed_turn"));
});

test("floor: an edit to setup.py on the cheap tier is blocked, then the router steps up", async () => {
	const f = await setup();
	await oneCall(f, "toolUse");
	const r = await f.emit("tool_call", { toolName: "edit", input: { path: "setup.py" } });
	assert.equal(r?.block, true);
	await oneCall(f, "toolUse");
	assert.equal(f.state.model.id, ULTRA.id);
	await oneCall(f, "toolUse"); // the call the floor decision governed: its record is written at message_end
	assert.ok(f.records().some((x) => x.event === "floor_block"));
	assert.ok(f.records().some((x) => x.event === "decision" && String(x.gate).startsWith("floor.")));
});

test("test switch forces a step-up at the given turn and is logged", async () => {
	const f = await setup({ ROUTER_FORCE_STEP_UP_AT: "1" });
	assert.equal(f.records()[0].test_switches.ROUTER_FORCE_STEP_UP_AT, 1);
	await oneCall(f, "toolUse");
	assert.equal(f.state.model.id, ULTRA.id);
	await oneCall(f, "toolUse");
	assert.ok(f.records().some((x) => x.test_switches_used === "ROUTER_FORCE_STEP_UP_AT"));
});

test("off switch: env pins A's model; /route off pins it mid-session", async () => {
	const f = await setup({ ROUTER_MODE: "off" });
	assert.equal(f.state.model.id, ULTRA.id);
	await oneCall(f, "toolUse", [failedBash("a"), failedBash("b"), failedBash("c")]);
	assert.equal(f.state.model.id, ULTRA.id);
	const g = await setup();
	const text = await g.state.commands.route.handler("off", g.ctx());
	assert.match(text, /Routing is OFF/);
	assert.equal(g.state.model.id, ULTRA.id);
	const expl = await g.state.commands.route.handler("explain 3", g.ctx());
	assert.match(expl, /Now: tier/);
});

test("receipt at agent_settled: list-price cost, A-pinned estimate labelled", async () => {
	const f = await setup();
	await oneCall(f, "toolUse");
	await oneCall(f, "stop");
	await f.emit("agent_settled", {});
	const r = JSON.parse(readFileSync(join(f.dir, "out", "receipt.json"), "utf8"));
	assert.equal(r.calls, 2);
	assert.ok(r.cost_usd_list_price.total > 0);
	assert.ok(r.estimated_cost_if_pinned_to_A_usd > r.cost_usd_list_price.total);
	assert.match(r.estimate_note, /ESTIMATE/);
	assert.match(readFileSync(join(f.dir, "out", "receipt.md"), "utf8"), /\*\*Estimate\*\*/);
});
