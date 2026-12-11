/**
 * Floors: minimum tiers for sensitive paths. Applied AFTER the engine's answer, so no engine
 * (rules or LLM judge) can route below them. Pure.
 */
import type { Floor, Policy } from "./policy.ts";

/** Tiny glob: `**` any path, `*` any chars except '/', `?` one char. Patterns without '/' match the basename too. */
export function globToRegExp(glob: string): RegExp {
	let out = "";
	for (let i = 0; i < glob.length; i++) {
		const c = glob[i];
		if (c === "*" && glob[i + 1] === "*") { out += ".*"; i++; if (glob[i + 1] === "/") i++; }
		else if (c === "*") out += "[^/]*";
		else if (c === "?") out += "[^/]";
		else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
	}
	return new RegExp(`^${out}$`);
}

export function normalisePath(p: string, cwd?: string): string {
	let s = p.replace(/\\/g, "/");
	if (cwd && s.startsWith(cwd.replace(/\/$/, "") + "/")) s = s.slice(cwd.replace(/\/$/, "").length + 1);
	return s.replace(/^\.\//, "").replace(/^\/+/, "");
}

/** The floor a path falls under (highest min_tier wins), or undefined. */
export function floorForPath(path: string, policy: Policy, cwd?: string): Floor | undefined {
	const rel = normalisePath(path, cwd);
	const base = rel.split("/").pop() ?? rel;
	let best: Floor | undefined;
	for (const f of policy.floors) {
		const hit = f.paths.some((g) => {
			const rx = globToRegExp(g);
			if (rx.test(rel)) return true;
			// a pattern without '/' (e.g. "setup.py", "*.lock") also matches the file name anywhere
			if (!g.includes("/") && rx.test(base)) return true;
			// absolute paths: try every suffix (e.g. /testbed/.github/x.yml against ".github/**")
			const parts = rel.split("/");
			for (let i = 1; i < parts.length; i++) if (rx.test(parts.slice(i).join("/"))) return true;
			return false;
		});
		if (hit && (!best || f.min_tier > best.min_tier)) best = f;
	}
	return best;
}

/** final tier = max(engine tier, active floor). Returns the tier and the floor that raised it, if any. */
export function applyFloor(engineTier: number, hold: { tier: number; floor: string } | null): { tier: number; raisedBy: string | null } {
	if (hold && hold.tier > engineTier) return { tier: hold.tier, raisedBy: hold.floor };
	return { tier: engineTier, raisedBy: null };
}
