/**
 * tally: capture-event registry wall (O2/BTS-1). When a registry exists, an event
 * that is not in it is refused before anything is stored.
 *
 * Runs the real CLI, so `pnpm build` must run first.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tally } from "../eval/harness.js";

let registry: string;
let sink: string;

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "tally-registry-"));
  registry = join(dir, "registry.json");
  sink = join(dir, "events.jsonl");
  writeFileSync(
    registry,
    JSON.stringify({
      version: 1,
      casing: "snake_case",
      events: [{ name: "checkout_started", props: [], registered: true }],
    }),
  );
});

function capture(name: string): ReturnType<typeof tally> {
  return tally(["capture-event", name, "--registry", registry, "--out", sink]);
}

describe("capture-event registry wall", () => {
  it("refuses an event that is not registered and stores nothing", () => {
    const r = capture("mystery_event");
    expect(r.code).toBe(3);
    expect(r.json.refused).toBe(true);
    expect(r.json.registered).toBe(false);
    expect(existsSync(sink)).toBe(false);
  });

  it("stores a registered event", () => {
    const r = capture("Checkout Started");
    expect(r.code).toBe(0);
    expect(r.json.registered).toBe(true);
    expect(existsSync(sink)).toBe(true);
  });

  it("stores nothing when the given registry is broken", () => {
    writeFileSync(registry, "{ broken");
    expect(capture("checkout_started").code).toBe(1);
    expect(existsSync(sink)).toBe(false);
  });
});
