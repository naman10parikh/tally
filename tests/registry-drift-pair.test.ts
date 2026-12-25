/**
 * tally: registering a case-variant beside its canonical name does not get it past the gate (BTS-1).
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTrackPlan } from "../src/commands/track-plan.js";
import { validateEvents, type Registry } from "../src/registry/registry.js";

describe("a registry that holds a drift pair", () => {
  it("validateEvents flags the second spelling and accepts the first", () => {
    const reg: Registry = {
      version: 1,
      casing: "snake_case",
      events: [
        { name: "checkout_started", props: [], registered: true },
        { name: "Checkout Started", props: [], registered: true },
      ],
    };
    const violations = validateEvents(reg, [{ name: "checkout_started" }, { name: "Checkout Started" }]);
    expect(violations.map((v) => [v.kind, v.event, v.canonical])).toEqual([
      ["case-variant", "Checkout Started", "checkout_started"],
    ]);
  });

  it("the generated CI gate fails on the second spelling", () => {
    const app = mkdtempSync(join(tmpdir(), "tally-drift-app-"));
    const plan = mkdtempSync(join(tmpdir(), "tally-drift-plan-"));
    writeFileSync(join(app, "ok.ts"), 'capture("checkout_started");\n');
    runTrackPlan(app, { app: "demo", out: plan, json: true });

    const registryPath = join(plan, "registry.json");
    const reg = JSON.parse(readFileSync(registryPath, "utf8")) as Registry;
    reg.events.push({ name: "Checkout Started", props: [], registered: true });
    writeFileSync(registryPath, JSON.stringify(reg));
    writeFileSync(join(app, "variant.ts"), 'capture("Checkout Started");\n');

    const gate = spawnSync(process.execPath, [join(plan, "ci-check-events.mjs"), app], { encoding: "utf8" });
    expect(gate.status).toBe(1);
    expect(gate.stderr).toMatch(/case-variant/);
  });
});
