/** A path that is not a folder must never be reported as a clean scan. */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");

function plannedApp(): { dir: string; app: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "tally-wrong-path-"));
  const app = join(dir, "app.js");
  const out = join(dir, "plan");
  writeFileSync(app, 'capture("checkout_started");\n');
  expect(spawnSync(TSX, [CLI, "track-plan", dir, "--out", out, "--json"], { encoding: "utf8" }).status).toBe(0);
  return { dir, app, out };
}

describe("a path that is not a folder", () => {
  it("fails the generated CI check", () => {
    const { dir, out } = plannedApp();
    const gate = (target: string) => spawnSync(process.execPath, [join(out, "ci-check-events.mjs"), target], { encoding: "utf8" });
    expect(gate(dir).status).toBe(0);
    const r = gate(join(dir, "scr"));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/directory not found/);
  });

  it("stops track-plan before it replaces the registry", () => {
    const { app, out } = plannedApp();
    const before = readFileSync(join(out, "registry.json"), "utf8");
    const r = spawnSync(TSX, [CLI, "track-plan", app, "--out", out, "--json"], { encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).error).toMatch(/directory not found/);
    expect(readFileSync(join(out, "registry.json"), "utf8")).toBe(before);
  });
});
