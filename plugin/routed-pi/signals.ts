/**
 * Session signals → features. Pure: updateFeatures(prev, turn, policy) returns a new Features.
 * The features are all an engine sees (both engines get the same object).
 */
import type { Policy } from "./policy.ts";

export interface ToolCallInfo { id: string; name: string; args: Record<string, unknown> }
export interface ToolResultInfo { toolCallId: string; toolName: string; isError: boolean; text: string }
export interface TurnInfo {
	turnIndex: number;
	stopReason: string | undefined; // assistant message stopReason: toolUse | stop | length | error | aborted
	toolCalls: ToolCallInfo[];
	toolResults: ToolResultInfo[];
}
export interface CallUsage {
	model: string; // provider/id
	input: number; cacheRead: number; cacheWrite: number; output: number;
	endedAtMs: number;
}

export interface Features {
	turn: number; // completed turns so far
	tier: number;
	turns_on_tier: number;
	turns_since_switch: number;
	last_stop_reason: string | null;
	failed_turn: boolean; // last turn ended with error/aborted (design decision 1)
	failed_commands_window: number; // failed (non-ignored) commands in the last window_turns turns
	failing_test_streak: number; // test runs in a row that failed
	tests_passed_after_edit: boolean; // this turn: a test run passed and there was an edit since the previous test run
	max_same_file_edits: number;
	most_edited_file: string | null;
	turns_without_progress: number;
	clean_turns: number; // consecutive turns with no failed command and no failing test
	floor_hold: { tier: number; turns_left: number; floor: string; path: string } | null;
	cache_cold: boolean; // set by compaction (cache reset); cleared after the next call
	calls: CallUsage[]; // reported usage per call, in order
	pending_tool_chars: number; // tool-result text added since the last call (part of the next prefix)
	// internal bookkeeping (kept in features so updates stay pure)
	_failed_per_turn: number[];
	_edits: Record<string, number>;
	_edited_since_test: boolean;
	_best_passed: number;
}

export function initialFeatures(tier: number): Features {
	return {
		turn: 0, tier, turns_on_tier: 0, turns_since_switch: 0, last_stop_reason: null, failed_turn: false,
		failed_commands_window: 0, failing_test_streak: 0, tests_passed_after_edit: false,
		max_same_file_edits: 0, most_edited_file: null, turns_without_progress: 0, clean_turns: 0,
		floor_hold: null, cache_cold: true, calls: [], pending_tool_chars: 0,
		_failed_per_turn: [], _edits: {}, _edited_since_test: false, _best_passed: 0,
	};
}

function re(src: string): RegExp {
	return new RegExp(src, "im");
}

export function classifyTestRun(command: string, output: string, isError: boolean, policy: Policy): "pass" | "fail" | null {
	if (!re(policy.signals.test_command_pattern).test(command)) return null;
	if (isError || re(policy.signals.test_failed_pattern).test(output)) return "fail";
	if (re(policy.signals.test_passed_pattern).test(output)) return "pass";
	return null; // a test command whose outcome we cannot read: not counted
}

function passedCount(output: string): number {
	const m = output.match(/\b(\d+) passed\b/);
	return m ? Number(m[1]) : 0;
}

export function updateFeatures(prev: Features, t: TurnInfo, policy: Policy): Features {
	const f: Features = { ...prev, _edits: { ...prev._edits }, _failed_per_turn: [...prev._failed_per_turn], calls: prev.calls };
	f.turn = prev.turn + 1;
	f.turns_on_tier = prev.turns_on_tier + 1;
	f.turns_since_switch = prev.turns_since_switch + 1;
	f.last_stop_reason = t.stopReason ?? null;
	f.failed_turn = t.stopReason === "error" || t.stopReason === "aborted";
	f.tests_passed_after_edit = false;

	const byId = new Map(t.toolCalls.map((c) => [c.id, c]));
	const ignore = re(policy.signals.ignore_failed_commands_pattern);
	let failed = 0, failingTests = 0, progress = false;
	let toolChars = 0;

	for (const r of t.toolResults) {
		toolChars += r.text.length;
		const call = byId.get(r.toolCallId);
		const args = call?.args ?? {};
		if (policy.signals.edit_tools.includes(r.toolName)) {
			if (!r.isError && typeof args.path === "string") {
				const n = (f._edits[args.path] ?? 0) + 1;
				f._edits[args.path] = n;
				if (n > f.max_same_file_edits) { f.max_same_file_edits = n; f.most_edited_file = args.path; }
				f._edited_since_test = true;
				progress = true;
			}
			continue;
		}
		if (r.toolName === "bash") {
			const cmd = String(args.command ?? "");
			const outcome = classifyTestRun(cmd, r.text, r.isError, policy);
			if (outcome === "fail") {
				failingTests += 1;
				f.failing_test_streak += 1;
				f._edited_since_test = false;
			} else if (outcome === "pass") {
				if (f._edited_since_test) f.tests_passed_after_edit = true;
				const n = passedCount(r.text);
				if (n > f._best_passed) { f._best_passed = n; progress = true; }
				if (f.failing_test_streak > 0) progress = true;
				f.failing_test_streak = 0;
				f._edited_since_test = false;
			} else if (r.isError && !ignore.test(cmd)) {
				failed += 1;
			}
		}
	}
	f._failed_per_turn.push(failed);
	if (f._failed_per_turn.length > policy.signals.window_turns) f._failed_per_turn.shift();
	f.failed_commands_window = f._failed_per_turn.reduce((a, b) => a + b, 0);
	f.turns_without_progress = progress ? 0 : prev.turns_without_progress + 1;
	f.clean_turns = failed === 0 && failingTests === 0 && !f.failed_turn ? prev.clean_turns + 1 : 0;
	f.pending_tool_chars = prev.pending_tool_chars + toolChars;
	if (f.floor_hold) {
		f.floor_hold = f.floor_hold.turns_left > 1 ? { ...f.floor_hold, turns_left: f.floor_hold.turns_left - 1 } : null;
	}
	return f;
}

/** Record that a switch happened (resets tier counters). */
export function markSwitched(f: Features, tier: number): Features {
	return { ...f, tier, turns_on_tier: 0, turns_since_switch: 0, clean_turns: 0 };
}

/** Record a finished LLM call's reported usage. */
export function recordCall(f: Features, u: CallUsage): Features {
	return { ...f, calls: [...f.calls, u], pending_tool_chars: 0, cache_cold: false };
}

/** Compaction rewrites the prefix: the next call is a cache miss (BRIEF "Context integrity"). */
export function markCacheCold(f: Features): Features {
	return { ...f, cache_cold: true };
}
