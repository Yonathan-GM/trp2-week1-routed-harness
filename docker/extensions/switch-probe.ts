/**
 * switch-probe: a test extension for the switch experiment (notes/pi-test-plan.md).
 *
 * - Logs every outgoing request's `payload.model` (before_provider_request): what was actually sent.
 * - Logs every assistant message_end: the model that answered, stopReason, and Pi's normalised usage.
 * - Logs model_select events.
 * - If PROBE_SWITCH_TO is set, calls pi.setModel(openrouter/<PROBE_SWITCH_TO>) in the first
 *   turn_end. That is mid-run: the agent has tool calls pending, so the loop goes on to another
 *   turn. This tests whether the next LLM call in the SAME run uses the new model.
 *
 * - If PROBE_MAX_REQUESTS is set, aborts the run at turn_end once that many requests have been sent.
 *
 * Output: one JSONL line per event to $PROBE_LOG (default /logs/probe.jsonl).
 * It never logs headers or env, so the API key cannot reach the log.
 */
import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const LOG = process.env.PROBE_LOG || "/logs/probe.jsonl";
const SWITCH_TO = process.env.PROBE_SWITCH_TO || "";
const RUN = process.env.PROBE_RUN_ID || "run";
const MAX_REQUESTS = Number(process.env.PROBE_MAX_REQUESTS || "0");

const REASONING_FIELDS = ["reasoning", "reasoning_content", "reasoning_text", "reasoning_details", "reasoning_opaque"];

let requestN = 0;
let turnN = 0;
let switched = false;

function log(event: string, data: Record<string, unknown>) {
	appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), run: RUN, event, ...data }) + "\n");
}

export default function (pi: ExtensionAPI) {
	pi.on("before_provider_request", (event, ctx) => {
		requestN += 1;
		const p = event.payload as Record<string, unknown>;
		log("request", {
			n: requestN,
			turn: turnN,
			payload_model: p?.model,
			selected_model: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null,
			n_messages: Array.isArray(p?.messages) ? (p.messages as unknown[]).length : null,
			reasoning: p?.reasoning ?? p?.reasoning_effort ?? null,
			payload_chars: JSON.stringify(p ?? null).length,
			// Thinking replayed to the provider: per assistant message in the payload, which
			// reasoning fields are present and how long they are (openai-completions serialisation).
			assistant_reasoning: Array.isArray(p?.messages)
				? (p.messages as any[])
						.filter((msg) => msg?.role === "assistant")
						.map((msg) => {
							const out: Record<string, number> = {};
							for (const f of REASONING_FIELDS) {
								if (msg[f] !== undefined) out[f] = JSON.stringify(msg[f]).length;
							}
							return out;
						})
				: null,
		});
		return undefined; // never modify the payload
	});

	pi.on("message_end", (event) => {
		const m = event.message as any;
		if (m?.role !== "assistant") return;
		log("assistant", {
			turn: turnN,
			provider: m.provider,
			model: m.model,
			stopReason: m.stopReason,
			usage: m.usage,
			content_types: Array.isArray(m.content) ? m.content.map((b: any) => b.type) : null,
		});
	});

	pi.on("model_select", (event) => {
		log("model_select", {
			turn: turnN,
			from: event.previousModel ? `${event.previousModel.provider}/${event.previousModel.id}` : null,
			to: `${event.model.provider}/${event.model.id}`,
			source: event.source,
		});
	});

	pi.on("turn_start", () => {
		turnN += 1;
	});

	pi.on("turn_end", async (event, ctx) => {
		// Hard budget: stop before the next turn sends another request.
		if (MAX_REQUESTS > 0 && requestN >= MAX_REQUESTS) {
			log("budget_abort", { turn: turnN, requests: requestN, max: MAX_REQUESTS });
			ctx.abort();
			return;
		}
		if (!SWITCH_TO || switched) return;
		// Failed attempts (e.g. an upstream 429 that Pi then retries) also fire turn_end (seen in R1,
		// 2026-12-08). Switch only after a successful turn, or the retry would go to the new model and
		// look like a switch working.
		const stop = (event as any).message?.stopReason;
		if (stop === "error" || stop === "aborted") {
			log("switch_deferred", { turn: turnN, reason: `turn ended with stopReason=${stop}` });
			return;
		}
		switched = true;
		const target = ctx.modelRegistry.find("openrouter", SWITCH_TO);
		if (!target) {
			log("switch_failed", { turn: turnN, reason: "model not in registry", target: SWITCH_TO });
			return;
		}
		try {
			const ok = await pi.setModel(target);
			log("switch_called", { turn: turnN, target: SWITCH_TO, ok });
		} catch (err) {
			log("switch_failed", { turn: turnN, reason: String(err), target: SWITCH_TO });
		}
	});
}
