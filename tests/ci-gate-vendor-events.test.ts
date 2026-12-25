/** PostHog's own $pageview is not a case-variant; every other spelling still is. */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(ROOT, "node_modules", ".bin", "tsx");
const CLI = join(ROOT, "src", "cli", "index.ts");

describe("generated CI check: PostHog's own events", () => {
  it("accepts $pageview and still fails on a variant or an invented $ name", () => {
    const dir = mkdtempSync(join(tmpdir(), "tally-vendor-events-"));
    writeFileSync(join(dir, "app.js"), 'posthog.capture("$pageview");\nposthog.capture("checkout_started");\n');
    expect(spawnSync(TSX, [CLI, "track-plan", dir, "--json"], { encoding: "utf8" }).status).toBe(0);
    const gate = () => spawnSync(process.execPath, [join(dir, ".tally-plan", "ci-check-events.mjs"), dir], { encoding: "utf8" });
    expect(gate().status).toBe(0);

    writeFileSync(join(dir, "variant.js"), 'posthog.capture("$Pageview");\nposthog.capture("$checkout_started");\n');
    const r = gate();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('"$Pageview" is a case/format variant');
    expect(r.stderr).toContain('"$checkout_started" is a case/format variant');
  });
});
