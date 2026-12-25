/**
 * tally flag-sweep: an expiry that cannot be read as a date never comes due, so the flag is
 * debt and must be listed (O10).
 */

import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFlagSweep } from "../src/commands/flag-sweep.js";

describe("flag-sweep expiry", () => {
  it("lists a temporary flag whose expiry is not a valid date, and only that one", () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-sweep-expiry-"));
    const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    writeFileSync(
      join(dir, "tally-flags.json"),
      JSON.stringify({
        flags: [
          { key: "old_banner", type: "temporary", expiry: "31/12/2025" },
          { key: "new_banner", type: "temporary", expiry: nextYear },
        ],
      }),
    );
    let out = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
    try {
      runFlagSweep({ dir, json: true });
    } finally {
      vi.restoreAllMocks();
    }
    const { zombies } = JSON.parse(out) as { zombies: Array<{ key: string; reason: string }> };
    expect(zombies.map((z) => z.key)).toEqual(["old_banner"]);
    expect(zombies[0].reason).toMatch(/not a valid date/);
  });
});
