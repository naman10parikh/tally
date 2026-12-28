/** tally: three rules that must hold for any input, each checked on generated ones. The seed is fixed. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { maskProps } from "../src/capture/pii-mask.js";
import { runCheckExperiment } from "../src/commands/check-experiment.js";
import { runFlagSweep } from "../src/commands/flag-sweep.js";

// Thousands of runs must not fill logs/runs.jsonl.
vi.mock("../src/observability/run-logger.js", () => ({
  startRun: () => ({ trace: "test", tool: () => undefined, finish: () => undefined }),
}));

let seed = 0;
/** A whole number from 0 to `below` - 1 (mulberry32). */
function int(below: number): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * below);
}
const pick = <T>(items: readonly T[]): T => items[int(items.length)];
const sum = (counts: number[]): number => counts.reduce((a, b) => a + b, 0);

/** Makes `times` inputs and fails with the shortest one that breaks the rule. */
function forAll<T>(times: number, make: () => T, holds: (input: T) => boolean): void {
  seed = 20261227;
  const broken = Array.from({ length: times }, make).filter((input) => !holds(input)).map((input) => JSON.stringify(input));
  broken.sort((a, b) => a.length - b.length);
  expect(broken[0], `${broken.length} of ${times} inputs broke the rule. The shortest`).toBeUndefined();
}

/** Runs a command in this process and returns its exit code and the fresh key it suggests. */
function run(command: () => void): { code: number; suggested?: string } {
  let out = "";
  let code = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => ((out += String(chunk)), true));
  vi.spyOn(process, "exit").mockImplementation((exitCode) => { throw exitCode; });
  try {
    command();
  } catch (exitCode) {
    code = typeof exitCode === "number" ? exitCode : -1;
  } finally {
    vi.restoreAllMocks();
  }
  return { code, suggested: (JSON.parse(out || "{}") as { freshKeySuggestion?: string }).freshKeySuggestion };
}

const PII = "email|e mail|phone|ssn|social security|card|cc number|password|secret|token|api key|dob|date of birth|first name|last name|full name|address|zip|post code".split("|");
/** A PII name as people write it: `first_name`, `First-Name`, `first.name`, `FIRST NAME`, `firstName`. */
function piiKey(): string {
  const words = pick(PII).split(" ");
  const caps = words.map((w) => w[0].toUpperCase() + w.slice(1));
  const gap = pick(["_", "-", " ", ".", "__", " - "]);
  return pick(["", "user_", "billing.", "$"]) + pick([words.join(gap), caps.join(gap), words.join(gap).toUpperCase(), words[0] + caps.slice(1).join("")]);
}
/** An address that holds `secret` in its query, its fragment or its login. */
function address(secret: string): string {
  const scheme = pick(["https://", "myapp://", "mongodb://", "jdbc:postgresql://", "//", "/", "../", ""]);
  const host = pick(["app.x.com", "x.com:8443", "münchen.de", "db1:5432,db2:5432", "x.com:port", ""]);
  const steps = ["/buy", "/ref=sr_1_1", "/list;id=9", "/a,b", "/größe", "/注册", "/Mercury_(planet)", "/@ann", "/a%20b", "/🙂", "/", ""];
  if (/^[a-z]+:\/\/$/.test(scheme) && !int(3)) return `${scheme}ann:${secret}@${host}${pick(steps)}`;
  return scheme + host + pick(steps) + pick(steps) + pick(["?email=", "?a=1&user[token]=", "#access_token=", "#/signup?e=", "?a=b?c="]) + secret;
}
/** The value itself, or the value a few lists and objects deep. */
const nest = (value: unknown): unknown => (int(3) ? value : nest(pick([[null, -0.5, value], { seats: 1e21, note: value }, [[value]]])));

describe("rules that hold for any input", () => {
  it("the mask lets through no PII-named value and no query, fragment or login of an address (O4/P8)", () => {
    const make = () => {
      const [hide, keep] = ["s3cr3t0z", pick(["pro", "größe", "注册", "🙂", "is this ok?", "really? a=b", "C#", "", "x".repeat(3000)])];
      const named = { [piiKey()]: nest(pick([hide, address(hide)])), [pick(["plan", "größe", "价格", "🙂", ""])]: nest(keep) };
      return { hide, keep, props: pick([named, { ...named, page: nest(address(hide)) }, { page: nest(address(hide)), group: nest(named) }]) };
    };
    forAll(2000, make, ({ hide, keep, props }) => {
      const stored = JSON.stringify(maskProps(props).masked);
      return !stored.includes(hide) && stored.includes(JSON.stringify(keep));
    });
  });

  it("a winner passes only with whole user counts that fit the split and reach the pre-registered N (O5/O6)", () => {
    const make = () => {
      const size = pick([40, 1_000, 400_000, 5_000_000_000]);
      const intended = Array.from({ length: 2 + int(5) }, () => pick([1, 1, 2, 0.1, 50]));
      const fair = intended.map((w) => Math.round((size * w) / sum(intended)));
      const [users, rarest] = [sum(fair), intended.indexOf(Math.min(...intended))];
      const skewed = fair.map((_, v) => (v === rarest ? users : 0));
      const wrong = [skewed, fair.map((n) => (n + 0.5) / users), fair.map((n) => -n), [-users, ...fair.slice(1)], fair.map(() => 0), fair.map(String)];
      const observed = pick([fair, fair, fair, ...wrong, fair.map(() => Number.NaN)]);
      const method = pick(["frequentist-fixed-horizon", "frequentist-sequential", "bayesian"]);
      const [preRegisteredN, currentN] = [pick([undefined, 1, users, users + 1, users * 30]), pick([0, -users, users, users * 30])];
      const reached = method !== "frequentist-fixed-horizon" || Math.min(users, currentN) >= (preRegisteredN ?? Infinity);
      return { allowed: observed === fair && reached, spec: { declaringWinner: true, method, observed, intended, currentN, preRegisteredN } };
    };
    forAll(1200, make, ({ allowed, spec }) => (run(() => runCheckExperiment(JSON.stringify(spec), { json: true })).code === 0) === allowed);
  });

  it("a retired or live flag key is never approved, and never suggested as the fresh one (O11/P27)", () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-rules-"));
    const files = [join(dir, ".tally-plan", "flags.json"), join(dir, "tally-flags.json")];
    mkdirSync(join(dir, ".tally-plan"));
    const make = () => {
      const base = pick(["checkout", "power_peg", "New-Dashboard", "größe", "注册", "🙂", "x".repeat(300)]);
      const keys = ["", "_v2", "_v3", "_v4"].map((end) => base + end);
      const key = pick(keys);
      const ledger = () => ({ tombstones: keys.filter(() => !int(3)), flags: keys.filter(() => !int(4)).map((k) => ({ key: k })) });
      return { key, reuse: pick(["", " "]) + key + pick(["", "\n"]), ledgers: [ledger(), ledger()].slice(int(2)) };
    };
    forAll(1000, make, ({ key, reuse, ledgers }) => {
      files.forEach((path, i) => (ledgers[i] ? writeFileSync(path, JSON.stringify(ledgers[i])) : rmSync(path, { force: true })));
      const taken = ledgers.flatMap((l) => [...l.tombstones, ...l.flags.map((f) => f.key)]);
      const { code, suggested } = run(() => runFlagSweep({ dir, reuse, json: true }));
      return code === (taken.includes(key) ? 3 : 0) && !taken.includes(suggested ?? "");
    });
    rmSync(dir, { recursive: true });
  });
});
