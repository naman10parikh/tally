/**
 * tally flag-sweep: a --dir that is not a folder has no ledger, so the reuse check must stop
 * instead of passing on an empty one (BTS-6/P27).
 */

import { describe, it, expect, vi } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFlagSweep } from "../src/commands/flag-sweep.js";

function sweep(dir: string, reuse?: string): { code: number; out: string } {
  let out = "";
  let code = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process, "exit").mockImplementation(((c?: number) => {
    throw new Error(`exit ${c}`);
  }) as never);
  try {
    runFlagSweep({ dir, reuse, json: true });
  } catch (err) {
    code = Number(/^exit (\d+)$/.exec((err as Error).message)?.[1] ?? -1);
  } finally {
    vi.restoreAllMocks();
  }
  return { code, out };
}

describe("flag-sweep --dir", () => {
  const dir = mkdtempSync(join(tmpdir(), "tally-sweep-dir-"));
  const ledger = join(dir, "tally-flags.json");
  writeFileSync(ledger, JSON.stringify({ flags: [], tombstones: ["power_peg"] }));

  it("fails on a folder that does not exist", () => {
    const r = sweep(join(dir, "typo"), "power_peg");
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/directory not found/);
  });

  it("fails when --dir is the ledger file itself", () => {
    expect(sweep(ledger, "power_peg").code).toBe(1);
  });

  it("still refuses the retired key in the right folder", () => {
    expect(sweep(dir, "power_peg").code).toBe(3);
  });
});

describe("flag-sweep --reuse", () => {
  const dir = mkdtempSync(join(tmpdir(), "tally-sweep-reuse-"));
  mkdirSync(join(dir, ".tally-plan"));
  writeFileSync(join(dir, "tally-flags.json"), JSON.stringify({ tombstones: ["checkout", "checkout_v2"], flags: [{ key: "checkout_v3" }] }));
  writeFileSync(join(dir, ".tally-plan", "flags.json"), JSON.stringify({ tombstones: ["power_peg"], flags: [{ key: "checkout_v3" }] }));

  it("suggests a key that is neither retired nor in use", () => {
    expect(JSON.parse(sweep(dir, "checkout").out)).toMatchObject({ refused: true, freshKeySuggestion: "checkout_v4" });
  });

  it.each(["power_peg", " checkout", "checkout\n"])("refuses the retired key %j", (key) => {
    expect(sweep(dir, key).code).toBe(3);
  });

  it("counts a flag that is in both ledger files once", () => {
    expect(JSON.parse(sweep(dir).out)).toMatchObject({ temporaryFlags: 1, tombstones: ["checkout", "checkout_v2", "power_peg"] });
  });

  it("fails when there is no key to check", () => {
    expect(sweep(dir, "").code).toBe(1);
  });
});
