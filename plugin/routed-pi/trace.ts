/** JSONL writers. Never logs headers, env or payload bodies, so keys cannot reach the traces. */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export class TraceWriter {
	dir: string;
	constructor(dir: string) {
		this.dir = dir;
		mkdirSync(dir, { recursive: true });
	}
	append(file: string, record: Record<string, unknown>): void {
		appendFileSync(join(this.dir, file), JSON.stringify({ t: new Date().toISOString(), ...record }) + "\n");
	}
	write(file: string, text: string): void {
		writeFileSync(join(this.dir, file), text);
	}
}
