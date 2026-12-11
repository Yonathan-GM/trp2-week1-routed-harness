/**
 * Engine 1: rules on session signals. No LLM. Deterministic.
 * Step up when any step_up rule reaches its threshold; propose a step down when a step_down rule
 * fires. Thresholds come from the policy. The payback check for step-downs is the router's job.
 */
import type { Engine, EngineAnswer } from "../engine.ts";
import type { Policy } from "../policy.ts";
import type { Features } from "../signals.ts";

export function rulesDecide(f: Features, p: Policy): EngineAnswer {
	const up = p.step_up.rules;
	if (f.tier < p.step_up.to_tier) {
		const fired: [string, number, number][] = [
			["failed_commands", f.failed_commands_window, up.failed_commands.min],
			["failing_tests_repeat", f.failing_test_streak, up.failing_tests_repeat.min],
			["same_file_edits", f.max_same_file_edits, up.same_file_edits.min],
			["turns_without_progress", f.turns_without_progress, up.turns_without_progress.min],
		];
		for (const [rule, value, min] of fired) {
			if (value >= min) {
				return {
					tier: p.step_up.to_tier, rule: `step_up.${rule}`, confidence: 1,
					reason: `${rule.replace(/_/g, " ")} = ${value} (threshold ${min})${rule === "same_file_edits" && f.most_edited_file ? ` on ${f.most_edited_file}` : ""}`,
				};
			}
		}
		return { tier: f.tier, rule: "stay.no_signal", confidence: 1, reason: "no step-up signal" };
	}
	const down = p.step_down.rules;
	if (f.tier > p.step_down.to_tier) {
		if (down.tests_pass_after_edit.enabled && f.tests_passed_after_edit) {
			return { tier: p.step_down.to_tier, rule: "step_down.tests_pass_after_edit", confidence: 1, reason: "tests passed after an edit" };
		}
		if (f.clean_turns >= down.clean_turns.min) {
			return { tier: p.step_down.to_tier, rule: "step_down.clean_turns", confidence: 1, reason: `${f.clean_turns} clean turns on the strong model (threshold ${down.clean_turns.min})` };
		}
	}
	return { tier: f.tier, rule: "stay.no_signal", confidence: 1, reason: "no step-down signal" };
}

export const rulesEngine: Engine = { name: "rules", decide: rulesDecide };
