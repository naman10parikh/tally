/** The bm25 CLI must also run when the clone is reached through a symlink (macOS /tmp is one). */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(REPO, "node_modules", ".bin", "tsx");

describe("bm25 CLI through a symlinked clone", () => {
  it("prints the entry instead of exiting 0 with no output", () => {
    const link = join(mkdtempSync(join(tmpdir(), "tally-link-")), "tally");
    symlinkSync(REPO, link, "dir");
    const res = spawnSync(TSX, [join(link, "src", "memory", "bm25.ts"), "explain", "P27"], {
      cwd: REPO,
      encoding: "utf8",
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Knight Capital");
  });
});
