import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Policy } from "../plugin/routed-pi/policy.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The real policy file, with test-only cache lifetimes where the file still has null (probe pending). */
export function testPolicy(over: (p: Policy) => void = () => {}): Policy {
	const p = JSON.parse(readFileSync(join(ROOT, "policy/routing-policy.json"), "utf8")) as Policy;
	for (const m of Object.values(p.prices.models)) if (m.cache_lifetime_s == null) m.cache_lifetime_s = 300;
	over(p);
	return p;
}

export const ROOT_DIR = ROOT;
