/** wire-flag must stop when the flag ledger cannot be read: its retired keys are hidden (P27). */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");

describe("wire-flag with a broken flag ledger", () => {
  it("exits 1 and creates no flag", () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-broken-ledger-"));
    writeFileSync(join(dir, "tally-flags.json"), '{ "tombstones": ["power_peg",] }');
    const r = spawnSync(TSX, [CLI, "wire-flag", "power_peg", "--json"], { cwd: dir, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).error).toMatch(/not a valid flag ledger/);
    expect(existsSync(join(dir, "flags", "flags.json"))).toBe(false);
  });
});
