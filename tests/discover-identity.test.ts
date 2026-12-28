/**
 * tally: the identity scan names every property, so audit-pii can check each one (P8).
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverIdentity } from "../src/registry/discover.js";

function scan(line: string): Array<[string, string | undefined]> {
  const app = mkdtempSync(join(tmpdir(), "tally-identity-"));
  writeFileSync(join(app, "app.ts"), line + "\n");
  return discoverIdentity(app).map((d) => [d.op, d.prop]);
}

describe("discoverIdentity property keys", () => {
  it("reports every identify() property, shorthand included", () => {
    expect(scan("posthog.identify(user.id, { plan: user.plan, email: user.email, phone });")).toEqual([
      ["identify", "plan"],
      ["identify", "email"],
      ["identify", "phone"],
    ]);
  });

  it("reports the $set properties after the first one", () => {
    expect(scan("const p = { $set: { plan: u.plan, phone: u.phone } };")).toEqual([
      ["set", "plan"],
      ["set", "phone"],
    ]);
  });

  it("reports quoted keys and keys that start with $, but not $set itself", () => {
    expect(scan("analytics.identify({ '$email': user.email, \"first-name\": user.first, $phone: user.phone });")).toEqual([
      ["identify", "$email"],
      ["identify", "first-name"],
      ["identify", "$phone"],
    ]);
    const nested = scan('posthog.identify(id, { $set: { "e-mail": user.email } });').map(([, prop]) => prop);
    expect(nested).toContain("e-mail");
    expect(nested).not.toContain("$set");
  });

  it("still reports a call with no readable property once", () => {
    expect(scan("posthog.identify(user.id);")).toEqual([["identify", undefined]]);
  });
});
