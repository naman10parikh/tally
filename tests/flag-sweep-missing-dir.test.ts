/**
 * tally flag-sweep: a --dir that is not a folder has no ledger, so the reuse check must stop
 * instead of passing on an empty one (BTS-6/P27).
 */

import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFlagSweep } from "../src/commands/flag-sweep.js";

function sweep(dir: string, reuse: string): { code: number; out: string } {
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
