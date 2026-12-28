/**
 * tally: capture-event and an email address as the distinct_id (O4/P8). The ID is stored as given,
 * so an email address there is refused before anything is stored.
 *
 * Runs the real CLI, so `pnpm build` must run first.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tally } from "../eval/harness.js";
import { lastCaptured } from "../src/capture/local-sink.js";

let sink: string;

beforeEach(() => {
  sink = join(mkdtempSync(join(tmpdir(), "tally-distinct-id-")), "events.jsonl");
});

function capture(distinctId: string): ReturnType<typeof tally> {
  return tally(["capture-event", "checkout_started", "--distinct-id", distinctId, "--out", sink]);
}

describe("capture-event distinct_id", () => {
  it.each(["a@b.c", "Ann.Lee+shop@example.co.uk", "mailto:a@b.com", "ann%40example.com"])(
    "refuses the email address %s and stores nothing",
    (id) => {
      const r = capture(id);
      expect(existsSync(sink)).toBe(false);
      expect(r.code).toBe(3);
      expect(r.json.refused).toBe(true);
      // The reason ends up in logs, so it must not repeat the address.
      expect(r.stdout).not.toContain(id);
    },
  );

  it.each(["user_42", "@ann", "42@tenant-7"])("stores an event for the ID %s", (id) => {
    expect(capture(id).code).toBe(0);
    expect(lastCaptured("checkout_started", sink)?.distinctId).toBe(id);
  });
});
