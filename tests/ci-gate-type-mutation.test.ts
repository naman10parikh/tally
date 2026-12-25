/** The generated CI check must fail on a type-changed property, as the README promises (P12). */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");

describe("generated CI check: property types", () => {
  it("passes the clean tree and fails when a number becomes a string", () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-gate-types-"));
    const app = join(dir, "app.js");
    writeFileSync(app, 'capture("checkout_started", { cartSize: 2, amount: 49, at: "2026-01-02" });\n');
    expect(spawnSync(TSX, [CLI, "track-plan", dir, "--json"], { encoding: "utf8" }).status).toBe(0);
    const gate = () => spawnSync(process.execPath, [join(dir, ".tally-plan", "ci-check-events.mjs"), dir], { encoding: "utf8" });
    expect(gate().status).toBe(0);

    writeFileSync(app, 'capture("checkout_started", { cartSize: "2", amount: "49", at: "2026-01-02" });\n');
    const r = gate();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/type-mutation.*"amount" expected number, got string/);
    expect(r.stderr).toMatch(/type-mutation.*"cartSize" expected number, got string/);
  });
});
