/**
 * tally: an event's properties come from its own call, not from another object on the line (P12).
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverEvents } from "../src/registry/discover.js";

function scan(line: string): Array<[string, Record<string, unknown> | undefined]> {
  const app = mkdtempSync(join(tmpdir(), "tally-call-props-"));
  writeFileSync(join(app, "app.tsx"), line + "\n");
  return discoverEvents(app).map((e) => [e.name, e.props]);
}

describe("discoverEvents property source", () => {
  it("skips a style object that comes before the call", () => {
    expect(
      scan('<Button style={{ width: 5 }} onClick={() => capture("checkout_started", { plan: "pro" })} />'),
    ).toEqual([["checkout_started", { plan: "pro" }]]);
  });

  it("gives each of two calls on one line its own properties", () => {
    expect(scan('capture("a_done"); capture("b_done", { amount: 49 });')).toEqual([
      ["a_done", undefined],
      ["b_done", { amount: 49 }],
    ]);
  });
});
