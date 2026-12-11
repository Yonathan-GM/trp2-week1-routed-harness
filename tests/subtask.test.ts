/** Second routing level: the subtask tool's spec, child invocation, event parsing and fallback. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { testPolicy } from "./helpers.ts";
import { childArgs, parseChildEvents, runSubtask, specPrompt, SUBTASK_PARAMETERS } from "../plugin/routed-pi/subtask.ts";
import { validatePolicy } from "../plugin/routed-pi/policy.ts";

const P = testPolicy();
const U = { input: 3000, cacheRead: 0, cacheWrite: 0, output: 400 };

test("policy: sub-tasks go to gemini flash-lite with read-only tools; a write tool is rejected", () => {
	assert.deepEqual(P.subtasks.model, { provider: "google", id: "gemini-3.5-flash-lite" });
	assert.deepEqual(P.subtasks.tools, ["read", "grep", "find", "ls"]);
	assert.ok(validatePolicy(testPolicy((p) => { p.subtasks.tools = ["read", "bash"]; })).some((e) => /bash.*not read-only/.test(e)));
});

test("the child sees only the spec: no extensions, skills, context files or session", () => {
	const prompt = specPrompt({ goal: "Where is AUTOINCREMENT parsed?", files: ["sqlglot/dialects/snowflake.py"], facts: ["repo is sqlglot"], expected_output: "file:line" });
	assert.match(prompt, /^Goal: Where is AUTOINCREMENT parsed\?/);
	assert.match(prompt, /- sqlglot\/dialects\/snowflake.py/);
	assert.match(prompt, /Answer with: file:line/);
	const a = childArgs(P.subtasks.model, P.subtasks.effort, P.subtasks.tools, prompt);
	for (const flag of ["--no-session", "--no-extensions", "--no-skills", "--no-context-files"]) assert.ok(a.includes(flag), flag);
	assert.equal(a[a.indexOf("--tools") + 1], "read,grep,find,ls");
	assert.equal(a[a.indexOf("--provider") + 1], "google");
	assert.equal(a.at(-1), prompt, "the spec is the whole prompt");
	assert.deepEqual(SUBTASK_PARAMETERS.required, ["goal"]);
});

test("child events: usage summed over assistant messages; the last text is the answer", () => {
	const ev = (stop: string, text: string) => JSON.stringify({ type: "message_end", message: { role: "assistant", stopReason: stop, usage: U, content: text ? [{ type: "text", text }] : [] } });
	const r = parseChildEvents([ev("toolUse", ""), "not json", JSON.stringify({ type: "turn_end" }), ev("stop", "snowflake.py:42")]);
	assert.equal(r.calls, 2);
	assert.deepEqual(r.usage, { input: 6000, cacheRead: 0, cacheWrite: 0, output: 800 });
	assert.equal(r.answer, "snowflake.py:42");
	assert.equal(r.stop_reason, "stop");
});

const attempt = (model: string, ok: boolean, answer = "found it") => ({ model, status: ok ? "completed" as const : "failed" as const, exit_code: ok ? 0 : 1, stop_reason: ok ? "stop" : "error", error: ok ? null : "429 Too Many Requests", usage: U, calls: 1, latency_ms: 900, answer_chars: answer.length, answer: ok ? answer : "" });

test("routing: gemini first; on failure the fallback tier (lightning); answer capped", async () => {
	const seen: string[] = [];
	const okRun = async (m: any) => { seen.push(`${m.provider}/${m.id}`); return attempt(`${m.provider}/${m.id}`, true, "x".repeat(P.subtasks.max_answer_chars + 50)); };
	const r1 = await runSubtask({ goal: "g" }, P, "/tmp", undefined, okRun as any);
	assert.deepEqual(seen, ["google/gemini-3.5-flash-lite"]);
	assert.ok(r1.ok && r1.answer.includes("answer cut"));
	seen.length = 0;
	const failFirst = async (m: any) => { seen.push(`${m.provider}/${m.id}`); return attempt(`${m.provider}/${m.id}`, m.provider !== "google"); };
	const r2 = await runSubtask({ goal: "g" }, P, "/tmp", undefined, failFirst as any);
	assert.deepEqual(seen, ["google/gemini-3.5-flash-lite", "nvidia/nvidia/nemotron-3.5-lightning-30b-a3b"]);
	assert.equal(r2.ok, true); assert.equal(r2.attempts.length, 2);
	const r3 = await runSubtask({ goal: "g" }, P, "/tmp", undefined, (async (m: any) => attempt(`${m.provider}/${m.id}`, false)) as any);
	assert.equal(r3.ok, false);
});
