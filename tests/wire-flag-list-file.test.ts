/**
 * tally wire-flag must not report "wired" for a flags file it cannot add a flag to.
 * Runs the TypeScript source through tsx, so it needs no build.
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("wire-flag with a flags file that holds a list", () => {
  it("fails and leaves the file as it is", () => {
    const file = join(mkdtempSync(join(tmpdir(), "tally-flag-list-")), "flags.json");
    const before = '{"flags":[]}';
    writeFileSync(file, before);
    const res = spawnSync(
      process.execPath,
      ["--import", "tsx", resolve(REPO, "src/cli/index.ts"), "wire-flag", "list_file_flag", "--out", file, "--json"],
      { cwd: REPO, encoding: "utf8" },
    );
    expect(res.status).toBe(1);
    expect((JSON.parse(res.stdout) as { error: string }).error).toMatch(/not a valid flagd file/);
    expect(readFileSync(file, "utf8")).toBe(before);
  });
});
