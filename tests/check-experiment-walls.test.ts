/**
 * tally: check-experiment walls (O5/O6, BTS-4/5). No winner without an SRM
 * result, and an early look at a fixed-horizon test is never plain "valid".
 *
 * Runs the real CLI, so `pnpm build` must run first.
 */

import { describe, it, expect } from "vitest";
import { tally } from "../eval/harness.js";

const preRegistration = { hypothesis: "the new page lifts signups", metric: "signup_completed" };

function check(spec: Record<string, unknown>): ReturnType<typeof tally> {
  return tally(["check-experiment", JSON.stringify({ preRegistration, ...spec })]);
}

describe("check-experiment walls", () => {
  it("refuses a winner when there are no observed counts", () => {
    for (const observed of [undefined, [0, 0]]) {
      const r = check({ method: "bayesian", declaringWinner: true, observed });
      expect(r.code).toBe(3);
      expect(r.json.refused).toBe(true);
      expect(String(r.json.reason)).toMatch(/observed/);
    }
  });

  it("reports srmPass null when the SRM check did not run", () => {
    const r = check({ method: "bayesian" });
    expect(r.code).toBe(0);
    expect(r.json.srmPass).toBeNull();
    expect(r.json.verdict).toBe("valid-with-warnings");
  });

  it("warns on an early look even when no winner is declared", () => {
    const r = check({ observed: [600, 600], currentN: 1200, preRegisteredN: 40000 });
    expect(r.code).toBe(0);
    expect(r.json.peekingSafe).toBe(false);
    expect(r.json.verdict).toBe("valid-with-warnings");
    expect((r.json.warnings as string[]).join(" ")).toMatch(/do not declare a winner/);
  });

  it("is valid once the pre-registered N is reached", () => {
    const r = check({ observed: [20000, 20000], currentN: 40000, preRegisteredN: 40000 });
    expect(r.code).toBe(0);
    expect(r.json.peekingSafe).toBe(true);
    expect(r.json.verdict).toBe("valid");
  });
});
