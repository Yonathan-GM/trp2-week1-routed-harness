/**
 * The shared engine interface. An engine only ANSWERS which tier it wants; it never switches models.
 * The router core (router.ts) applies floors, no-switch rules and the payback gate afterwards,
 * so engines can be swapped (policy "engine") without any policy change.
 */
import type { Effort, Policy } from "./policy.ts";
import type { Features } from "./signals.ts";

export interface EngineAnswer {
	tier: number;
	effort?: Effort; // optional override; the router otherwise uses the tier's policy effort
	rule: string; // which rule (or "llm-judge") produced the answer
	reason: string; // plain-words reason for /route and traces
	confidence: number; // 0..1
	raw?: unknown; // the engine's raw output (e.g. the judge's JSON), for traces
}

export interface Engine {
	name: string;
	decide(features: Features, policy: Policy, signal?: AbortSignal): EngineAnswer | Promise<EngineAnswer>;
}
