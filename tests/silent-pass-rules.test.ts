/** tally: two rules against a quiet pass, each checked on generated inputs. The seed is fixed. */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blastRadius } from "../src/flags/openfeature-adapter.js";
import { runCheckExperiment } from "../src/commands/check-experiment.js";
import { runWireFlag } from "../src/commands/wire-flag.js";

vi.mock("../src/observability/run-logger.js", () => ({ startRun: () => ({ trace: "test", tool: () => undefined, finish: () => undefined }) }));

let seed = 20261228;
const int = (below: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return Math.floor((seed / 2 ** 32) * below);
};
const pick = <T>(items: readonly T[]): T => items[int(items.length)];

afterEach(() => void vi.restoreAllMocks());
/** Runs a command in this process: its exit code and its JSON. */
async function run(command: () => void | Promise<void>): Promise<{ code: number; json: Record<string, unknown> }> {
  let out = "";
  let code = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => ((out += String(chunk)), true));
  vi.spyOn(process, "exit").mockImplementation((exitCode) => { throw exitCode; });
  try {
    await command();
  } catch (exitCode) {
    if (typeof exitCode !== "number") throw exitCode;
    code = exitCode;
  } finally {
    vi.restoreAllMocks();
  }
  return { code, json: JSON.parse(out) as Record<string, unknown> };
}

/** The other ways in which people write a field name. */
const spellings = (name: string): string[] => {
  const snake = name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  return [snake, snake.replaceAll("_", "-"), name.toUpperCase(), name[0].toUpperCase() + name.slice(1), `${name}_`].filter((s) => s !== name);
};

describe("nothing passes quietly", () => {
  it("check-experiment never passes over a field that it did not read (O5/O6)", async () => {
    const full = { method: "bayesian", declaringWinner: true, observed: [9000, 1000], intended: [9, 1], preRegisteredN: 100, currentN: 10_000,
      preRegistration: { hypothesis: "h", metric: "m" }, segments: [{ segment: "new", pValue: 0.001 }, { segment: "old", pValue: 0.002 }], retention: "bounded" };
    const names = Object.keys(full) as (keyof typeof full)[];
    const wrong: unknown[] = [];
    for (let i = 0; i < 1000; i++) {
      const moved = names.filter(() => int(6) === 0);
      const extra = pick([[], [], ["owner"], ["notes", "team"]]);
      const spec = Object.fromEntries([...names.map((n) => [moved.includes(n) ? pick(spellings(n)) : n, full[n]]), ...extra.map((n) => [n, "x"])]);
      const { code, json } = await run(() => runCheckExperiment(JSON.stringify(spec), { json: true }));
      const right = moved.length > 0 ? code === 1 && moved.every((n) => String(json.error).includes(`use "${n}"`)) || (code === 1 && /observed/.test(String(json.error)))
        : code === 0 && json.verdict === (extra.length > 0 ? "valid-with-warnings" : "valid") && extra.every((n) => JSON.stringify(json.warnings).includes(n));
      if (!right) wrong.push({ spec, code, json });
    }
    expect(wrong.slice(0, 2)).toEqual([]);
  });

  it.each([
    [{ declaringWinner: true, method: "bayesian", observed: [5000, 5000], intended_split: [0.9, 0.1] }, /use "intended"/],
    [{ declareWinner: true, currentN: 1200, preRegisteredN: 40000, observed: [600, 600] }, /use "declaringWinner"/],
    [{ declaringWinner: true, method: "bayesian", observed: [900, 900, 900], intended: [1, 1] }, /one weight for each observed count/],
  ])("refuses to read %j", async (spec, reason) => {
    const { code, json } = await run(() => runCheckExperiment(JSON.stringify(spec), { json: true }));
    expect(code).toBe(1);
    expect(json.error).toMatch(reason);
  });

  it("wire-flag says wired only for a flag that holds the target it was given (BTS-12)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-wired-"));
    const out = join(dir, "flags.json");
    const wrong: unknown[] = [];
    for (let i = 0; i < 1000; i++) {
      rmSync(out, { force: true });
      const target = pick([undefined, "plan", "email", "country", "environment", "user_1", "distinct_id", "größe", "42", "ann-7", "person.plan"]);
      const opts = { provider: "flagd" as const, target, dbEval: int(2) === 0, pinnedProps: pick([undefined, '{"plan":"pro"}']), out, json: true };
      const { code, json } = await run(() => runWireFlag("new_checkout", opts));
      const rule = existsSync(out) ? JSON.stringify((JSON.parse(readFileSync(out, "utf8")) as { flags: { new_checkout: { targeting?: unknown } } }).flags.new_checkout.targeting ?? null) : "";
      const right = code === 0 ? json.wired === true && (target === undefined ? rule === "null" : rule.includes(JSON.stringify(target))) : code === 3 && target !== undefined && !opts.dbEval && rule === "";
      if (!right) wrong.push({ opts, code, json });
    }
    rmSync(dir, { recursive: true });
    expect(wrong.slice(0, 2)).toEqual([]);
  });

  it("the blast radius of one user in 5,000 is not 0", () => {
    const population = Array.from({ length: 5000 }, (_, i) => `u${i}`);
    expect(blastRadius({ evalPath: "db", target: "u7", population })).toBe(1 / 5000);
  });
});
