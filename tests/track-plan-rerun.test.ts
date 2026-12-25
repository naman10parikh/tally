/** A second track-plan run must keep the owner and the types people wrote into the registry. */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");

describe("track-plan on a folder that already has a registry", () => {
  const dir = mkdtempSync(join(tmpdir(), "tally-rerun-"));
  const app = join(dir, "app.js");
  const registry = join(dir, ".tally-plan", "registry.json");
  const plan = () => spawnSync(TSX, [CLI, "track-plan", dir, "--json"], { encoding: "utf8" });

  it("keeps the owner and the hand-typed property, and adds what is new", () => {
    writeFileSync(app, 'capture("checkout_started", { amount: total, plan: "pro" });\n');
    expect(plan().status).toBe(0);
    const reg = JSON.parse(readFileSync(registry, "utf8"));
    reg.events[0].owner = "growth";
    reg.events[0].props.push({ name: "amount", type: "number" });
    writeFileSync(registry, JSON.stringify(reg));

    writeFileSync(app, 'capture("checkout_started", { amount: total, plan: "pro", seats: 3 });\ncapture("signup_started");\n');
    expect(plan().status).toBe(0);
    const after = JSON.parse(readFileSync(registry, "utf8"));
    expect(after.events.map((e: { name: string }) => e.name)).toEqual(["checkout_started", "signup_started"]);
    expect(after.events[0].owner).toBe("growth");
    expect(after.events[0].props).toEqual([
      { name: "plan", type: "string" },
      { name: "amount", type: "number" },
      { name: "seats", type: "number" },
    ]);
  });

  it("does not overwrite a registry it cannot read", () => {
    writeFileSync(registry, "<<<<<<< HEAD\n");
    expect(plan().status).toBe(1);
    expect(readFileSync(registry, "utf8")).toBe("<<<<<<< HEAD\n");
  });
});
