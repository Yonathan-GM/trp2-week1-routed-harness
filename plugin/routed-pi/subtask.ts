/**
 * Second routing level: the `subtask` tool. The main agent writes a self-contained spec; the plugin
 * runs a fresh, read-only Pi child process on the sub-task model (policy.subtasks.model, Gemini
 * flash-lite) and returns the child's final answer. If that fails (spawn error, non-zero exit,
 * stopReason error/aborted, empty answer, timeout), it retries once on the fallback tier's model
 * (policy.subtasks.fallback_tier, Nemotron lightning).
 *
 * Context the child gets: ONLY the spec (goal, files, facts, constraints, expected output) and the
 * repository on disk. No parent history, no system-prompt additions from the parent, no extensions,
 * no skills, no context files. Tools: policy.subtasks.tools (read-only: read, grep, find, ls).
 * A sub-task starts with a cold cache anyway, so routing it to another model costs no cache refill.
 *
 * Adapted from Pi 1.8.0's examples/extensions/subagent/index.ts (single-task mode only): the child
 * invocation and the JSON event parsing (message_end usage summing) follow that example.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import type { ModelRef, Policy } from "./policy.ts";
import { modelKey, tierOf } from "./policy.ts";

export interface SubtaskSpec {
	goal: string;
	files?: string[];
	facts?: string[];
	constraints?: string;
	expected_output?: string;
}

export interface SubtaskAttempt {
	model: string;
	status: "completed" | "failed" | "timeout";
	exit_code: number | null;
	stop_reason: string | null;
	error: string | null;
	usage: { input: number; cacheRead: number; cacheWrite: number; output: number };
	calls: number;
	latency_ms: number;
	answer_chars: number;
}

export const SUBTASK_PARAMETERS = {
	type: "object",
	properties: {
		goal: { type: "string", description: "What the helper must find out. One question, stated fully." },
		files: { type: "array", items: { type: "string" }, description: "Paths the helper should start from (relative to the repo root)." },
		facts: { type: "array", items: { type: "string" }, description: "Facts the helper needs and cannot see (it has none of this conversation)." },
		constraints: { type: "string", description: "Limits, e.g. 'only look under src/'." },
		expected_output: { type: "string", description: "The shape of the answer you want, e.g. 'file:line of the definition and a 3-line summary'." },
	},
	required: ["goal"],
	additionalProperties: false,
} as const;

export const SUBTASK_DESCRIPTION = [
	"Delegate a READ-ONLY search of the repository to a fresh helper model and get its findings back as text.",
	"Good uses: find where a function, class or keyword is defined or handled; find which tests cover some",
	"behaviour; list the call sites of a function; summarize how one module works.",
	"The helper cannot see this conversation and cannot edit files or run commands: state the full question",
	"in `goal`, and add file paths and facts it needs. Do not use it for edits or for running tests.",
].join(" ");

// Tuning (2026-12-11): without a promptSnippet Pi leaves a custom tool out of the system prompt's <tools>
// section, and Nemotron never called subtask in 3 tuning runs. These two lines are part of the tool's
// definition (fixed at session start; no request is rewritten). A and B have no such tool, so they get
// neither line: describing a tool they cannot call would be wrong.
export const SUBTASK_PROMPT_SNIPPET = "Delegate a read-only repository search (where is X defined, which tests cover Y) to a fresh helper model";
export const SUBTASK_PROMPT_GUIDELINES = [
	"Use subtask for read-only searches that would take several grep/find/read calls, e.g. \"find where X is defined and how it is parsed\" or \"which tests cover Y\"; give it the full question and relevant file paths, then continue with its answer.",
];

/** The child's whole prompt: the spec, nothing else. Pure. */
export function specPrompt(s: SubtaskSpec): string {
	const parts = [`Goal: ${s.goal}`];
	if (s.files?.length) parts.push(`Start from these files:\n${s.files.map((f) => `- ${f}`).join("\n")}`);
	if (s.facts?.length) parts.push(`Known facts:\n${s.facts.map((f) => `- ${f}`).join("\n")}`);
	if (s.constraints) parts.push(`Constraints: ${s.constraints}`);
	parts.push(`Answer with: ${s.expected_output || "a short, precise answer with file paths and line numbers"}`);
	parts.push("You are read-only: do not try to modify files. Finish with your answer as plain text.");
	return parts.join("\n\n");
}

/** The child's argv (after the pi entry point). Pure. */
export function childArgs(model: ModelRef, effort: string, tools: string[], prompt: string): string[] {
	return ["--mode", "json", "-p", "--no-session", "--no-extensions", "--no-skills", "--no-context-files",
		"--provider", model.provider, "--model", model.id, "--thinking", effort, "--tools", tools.join(","), prompt];
}

/** Parse the child's JSON event stream (one event per line). Pure. */
export function parseChildEvents(lines: string[]): { usage: SubtaskAttempt["usage"]; calls: number; stop_reason: string | null; error: string | null; answer: string } {
	const usage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
	let calls = 0, stop: string | null = null, error: string | null = null, answer = "";
	for (const line of lines) {
		let e: any;
		try { e = JSON.parse(line); } catch { continue; }
		if (e?.type !== "message_end" || e.message?.role !== "assistant") continue;
		const m = e.message, u = m.usage ?? {};
		calls += 1;
		usage.input += u.input ?? 0; usage.cacheRead += u.cacheRead ?? 0; usage.cacheWrite += u.cacheWrite ?? 0; usage.output += u.output ?? 0;
		stop = m.stopReason ?? null; error = m.errorMessage ?? null;
		const text = (Array.isArray(m.content) ? m.content : []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("");
		if (text.trim()) answer = text;
	}
	return { usage, calls, stop_reason: stop, error, answer };
}

function piInvocation(): { command: string; args: string[] } {
	const script = process.argv[1];
	if (script && existsSync(script)) return { command: process.execPath, args: [script] };
	return { command: "pi", args: [] };
}

export async function runChild(model: ModelRef, effort: string, policy: Policy, prompt: string, cwd: string, signal?: AbortSignal): Promise<SubtaskAttempt & { answer: string }> {
	const inv = piInvocation();
	const t0 = Date.now();
	const lines: string[] = [];
	let stderr = "", buf = "", timedOut = false;
	const result = await new Promise<{ code: number | null; spawnError?: string }>((resolve) => {
		let proc: ReturnType<typeof spawn>;
		try {
			proc = spawn(inv.command, [...inv.args, ...childArgs(model, effort, policy.subtasks.tools, prompt)], { cwd, shell: false, stdio: ["ignore", "pipe", "pipe"], env: process.env });
		} catch (e) { resolve({ code: null, spawnError: String(e) }); return; }
		const kill = () => { try { proc.kill("SIGTERM"); } catch {} };
		const timer = setTimeout(() => { timedOut = true; kill(); }, policy.subtasks.timeout_s * 1000);
		signal?.addEventListener("abort", kill, { once: true });
		proc.stdout?.on("data", (d) => { const parts = (buf + d.toString()).split("\n"); buf = parts.pop() ?? ""; lines.push(...parts); });
		proc.stderr?.on("data", (d) => { if (stderr.length < 4000) stderr += d.toString(); });
		proc.on("error", (e) => { clearTimeout(timer); resolve({ code: null, spawnError: String(e) }); });
		proc.on("close", (code) => { clearTimeout(timer); if (buf.trim()) lines.push(buf); resolve({ code }); });
	});
	const p = parseChildEvents(lines);
	const failed = timedOut || result.spawnError || result.code !== 0 || p.stop_reason === "error" || p.stop_reason === "aborted" || !p.answer.trim();
	return {
		model: modelKey(model), status: timedOut ? "timeout" : failed ? "failed" : "completed",
		exit_code: result.code, stop_reason: p.stop_reason,
		error: failed ? (result.spawnError ?? p.error ?? (timedOut ? `timeout after ${policy.subtasks.timeout_s}s` : stderr.trim().slice(-300) || "no answer")) : null,
		usage: p.usage, calls: p.calls, latency_ms: Date.now() - t0, answer_chars: p.answer.length, answer: p.answer,
	};
}

export type ChildRunner = typeof runChild;

/** Route a sub-task: sub-task model first, the fallback tier on failure. */
export async function runSubtask(spec: SubtaskSpec, policy: Policy, cwd: string, signal?: AbortSignal, run: ChildRunner = runChild) {
	const prompt = specPrompt(spec);
	const attempts: (SubtaskAttempt & { answer: string })[] = [];
	const first = await run(policy.subtasks.model, policy.subtasks.effort, policy, prompt, cwd, signal);
	attempts.push(first);
	if (first.status !== "completed" && !signal?.aborted) {
		const fb = tierOf(policy, policy.subtasks.fallback_tier);
		attempts.push(await run(fb.model, fb.effort, policy, prompt, cwd, signal));
	}
	const ok = attempts.find((a) => a.status === "completed");
	const max = policy.subtasks.max_answer_chars;
	const answer = ok ? (ok.answer.length > max ? `${ok.answer.slice(0, max)}\n…[answer cut at ${max} chars]` : ok.answer) : "";
	return { prompt, attempts, ok: !!ok, answer };
}
