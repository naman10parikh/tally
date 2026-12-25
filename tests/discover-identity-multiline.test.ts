/**
 * tally: an identity call split over lines still names its properties (P8).
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverIdentity } from "../src/registry/discover.js";

function scan(lines: string[]): Array<[string, string | undefined, number]> {
  const app = mkdtempSync(join(tmpdir(), "tally-identity-lines-"));
  writeFileSync(join(app, "app.ts"), lines.join("\n") + "\n");
  return discoverIdentity(app).map((d) => [d.op, d.prop, d.line]);
}

describe("an identity call split over lines", () => {
  it("reports every identify() property at the line of the call", () => {
    expect(
      scan(["posthog.identify(user.id, {", "  plan: user.plan, // shown in the app", "  email: user.email,", "});"]),
    ).toEqual([
      ["identify", "plan", 1],
      ["identify", "email", 1],
    ]);
  });

  it("reports every $set property and stops where the object closes", () => {
    expect(scan(["const p = {", "  $set: {", "    phone: u.phone,", "  },", "  other: 1,", "};"])).toEqual([
      ["set", "phone", 2],
    ]);
  });
});
