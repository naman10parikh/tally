import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runFlagSweep } from "../src/commands/flag-sweep.js";

describe("flag-sweep with a broken ledger", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-ledger-"));
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("fails instead of passing a tombstoned key", () => {
    writeFileSync(
      join(dir, "tally-flags.json"),
      JSON.stringify({ flags: [{ key: "new_nav", type: "release" }], tombstones: ["power_peg"] }),
    );
    expect(() => runFlagSweep({ dir, reuse: "power_peg", json: true })).toThrow("exit 1");
  });

  it("still refuses a tombstoned key in a valid ledger", () => {
    writeFileSync(join(dir, "tally-flags.json"), JSON.stringify({ flags: [], tombstones: ["power_peg"] }));
    expect(() => runFlagSweep({ dir, reuse: "power_peg", json: true })).toThrow("exit 3");
  });
});
