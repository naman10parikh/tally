/**
 * tally: a capture call split over lines is still an event call-site (O1/BTS-1).
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTrackPlan } from "../src/commands/track-plan.js";
import { discoverEvents } from "../src/registry/discover.js";

const SPLIT_CALL = [
  "export function pay() {",
  "  posthog.capture(",
  '    "Checkout Started",',
  '    { plan: "pro" },',
  "  );",
  "}",
  "",
].join("\n");

describe("a capture call with its name on the next line", () => {
  it("is found by discoverEvents, at the line of the call", () => {
    const app = mkdtempSync(join(tmpdir(), "tally-multiline-"));
    writeFileSync(join(app, "pay.ts"), SPLIT_CALL);
    const found = discoverEvents(app);
    expect(found.map((e) => [e.name, e.file, e.line])).toEqual([["Checkout Started", "pay.ts", 2]]);
  });

  it("fails the generated CI gate when it is a case-variant", () => {
    const app = mkdtempSync(join(tmpdir(), "tally-multiline-app-"));
    const plan = mkdtempSync(join(tmpdir(), "tally-multiline-plan-"));
    writeFileSync(join(app, "ok.ts"), 'posthog.capture("checkout_started", { plan: "pro" });\n');
    runTrackPlan(app, { app: "demo", out: plan, json: true });
    const gate = join(plan, "ci-check-events.mjs");
    expect(spawnSync(process.execPath, [gate, app], { encoding: "utf8" }).status).toBe(0);

    writeFileSync(join(app, "pay.ts"), SPLIT_CALL);
    const planted = spawnSync(process.execPath, [gate, app], { encoding: "utf8" });
    expect(planted.status).toBe(1);
    expect(planted.stderr).toMatch(/case-variant/);
  });
});
