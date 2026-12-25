/** tally read must refuse a window that is not bounded (P17) or not explicit (P18). */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");
const read = (...args: string[]) => spawnSync(TSX, [CLI, "read", "--query", "retention", ...args, "--json"], { encoding: "utf8" });

describe("tally read windows", () => {
  it.each(["7d", "0", "-5", "Infinity"])("rejects --retention-days %s", (days) => {
    const r = read(`--retention-days=${days}`);
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).error).toMatch(/--retention-days/);
  });

  it("rejects an empty conversion window", () => {
    const r = read("--conversion-window", "");
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).error).toMatch(/--conversion-window/);
  });

  it("keeps a valid window", () => {
    const r = read("--retention-days", "14");
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).retention).toEqual({ kind: "bounded", days: 14 });
  });
});
