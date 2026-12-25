/** A run that exits before finish() must still leave one event in the run log. */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(REPO, "node_modules", ".bin", "tsx");
const LOGGER = join(REPO, "src", "observability", "run-logger.ts");

/** Run a small script around one run handle and return the events it logged. */
function eventsAfter(body: string): Array<{ command: string; outcome: string }> {
  const dir = mkdtempSync(join(tmpdir(), "tally-run-log-"));
  const log = join(dir, "runs.jsonl");
  const script = join(dir, "run.mts");
  writeFileSync(
    script,
    `import { startRun } from ${JSON.stringify(LOGGER)};\nconst run = startRun("check-experiment", ${JSON.stringify(log)});\n${body}\n`,
  );
  spawnSync(TSX, [script], { cwd: REPO, encoding: "utf8" });
  if (!existsSync(log)) return [];
  return readFileSync(log, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { command: string; outcome: string });
}

describe("run logger on an early exit", () => {
  it("logs an error event when the process exits before finish()", () => {
    const events = eventsAfter("void run;\nprocess.exit(1);");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ command: "check-experiment", outcome: "error" });
  });

  it("logs a finished run once, with its own outcome", () => {
    const events = eventsAfter('run.finish("refused", "peeked winner");\nprocess.exit(3);');
    expect(events).toHaveLength(1);
    expect(events[0].outcome).toBe("refused");
  });
});
