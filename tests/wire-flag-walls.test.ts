/**
 * tally: wire-flag walls (O11/P27). A retired key and a key already in use are
 * refused, and a provider that is not built is an error, never `wired: true`.
 *
 * Runs the real CLI in a temporary folder, so `pnpm build` must run first.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TALLY_BIN } from "../eval/harness.js";

let dir: string;
let flagFile: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tally-wire-"));
  flagFile = join(dir, "flags.json");
});

function wire(key: string, ...args: string[]): { code: number | null; json: Record<string, unknown> } {
  const res = spawnSync(process.execPath, [TALLY_BIN, "wire-flag", key, "--out", flagFile, ...args, "--json"], {
    cwd: dir,
    encoding: "utf8",
  });
  return { code: res.status, json: JSON.parse(res.stdout) as Record<string, unknown> };
}

describe("wire-flag walls", () => {
  it("refuses a retired key and writes nothing", () => {
    writeFileSync(join(dir, "tally-flags.json"), JSON.stringify({ flags: [], tombstones: ["power_peg"] }));
    const r = wire("power_peg");
    expect(r.code).toBe(3);
    expect(r.json.refused).toBe(true);
    expect(r.json.tombstoned).toBe("power_peg");
    expect(existsSync(flagFile)).toBe(false);
  });

  it("suggests a key that is neither retired nor in the flag file", () => {
    writeFileSync(join(dir, "tally-flags.json"), JSON.stringify({ tombstones: ["power_peg", "power_peg_v2"] }));
    expect(wire("power_peg_v3").code).toBe(0);
    expect(wire("power_peg").json.freshKeySuggestion).toBe("power_peg_v4");
  });

  it("refuses to overwrite a flag that has a different definition", () => {
    expect(wire("new_checkout", "--target", "user_1", "--db-eval").code).toBe(0);
    const before = readFileSync(flagFile, "utf8");
    const r = wire("new_checkout");
    expect(r.code).toBe(3);
    expect(r.json.inUse).toBe("new_checkout");
    expect(readFileSync(flagFile, "utf8")).toBe(before);
  });

  it("accepts the same definition twice and keeps other flags", () => {
    expect(wire("flag_a").code).toBe(0);
    expect(wire("flag_b").code).toBe(0);
    expect(wire("flag_a").code).toBe(0);
    const source = JSON.parse(readFileSync(flagFile, "utf8")) as { flags: Record<string, unknown> };
    expect(Object.keys(source.flags)).toEqual(["flag_a", "flag_b"]);
  });

  it("leaves a file it cannot read as it is", () => {
    writeFileSync(flagFile, "{ broken");
    expect(wire("flag_a").code).toBe(1);
    expect(readFileSync(flagFile, "utf8")).toBe("{ broken");
  });

  it("does not report a posthog flag as wired", () => {
    const r = wire("flag_a", "--provider", "posthog");
    expect(r.code).toBe(1);
    expect(r.json.wired).toBeUndefined();
    expect(String(r.json.error)).toMatch(/not built/);
    expect(existsSync(flagFile)).toBe(false);
  });
});
