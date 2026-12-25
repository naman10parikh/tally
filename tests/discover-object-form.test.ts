/**
 * tally: posthog-node's capture({ distinctId, event }) is an event call-site too (O1/BTS-1).
 */

import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTrackPlan } from "../src/commands/track-plan.js";
import { discoverEvents } from "../src/registry/discover.js";

describe("a capture call in the object form", () => {
  it("is found by discoverEvents, also after a nested object", () => {
    const app = mkdtempSync(join(tmpdir(), "tally-object-"));
    writeFileSync(
      join(app, "server.ts"),
      [
        'client.capture({ distinctId: id, event: "signup_completed" });',
        "client.capture({",
        "  distinctId: id,",
        '  properties: { event: "not_this_one" },',
        '  event: "checkout_started",',
        "});",
        "",
      ].join("\n"),
    );
    expect(discoverEvents(app).map((e) => [e.name, e.line])).toEqual([
      ["signup_completed", 1],
      ["checkout_started", 2],
    ]);
  });

  it("fails the generated CI gate when it is a case-variant", () => {
    const app = mkdtempSync(join(tmpdir(), "tally-object-app-"));
    const plan = mkdtempSync(join(tmpdir(), "tally-object-plan-"));
    writeFileSync(join(app, "ok.ts"), 'posthog.capture("checkout_started");\n');
    runTrackPlan(app, { app: "demo", out: plan, json: true });
    const gate = join(plan, "ci-check-events.mjs");
    expect(spawnSync(process.execPath, [gate, app], { encoding: "utf8" }).status).toBe(0);

    writeFileSync(join(app, "server.ts"), 'client.capture({ distinctId: id, event: "Checkout Started" });\n');
    const planted = spawnSync(process.execPath, [gate, app], { encoding: "utf8" });
    expect(planted.status).toBe(1);
    expect(planted.stderr).toMatch(/case-variant/);
  });
});
