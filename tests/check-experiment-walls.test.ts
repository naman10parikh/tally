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

  it("stops at a planned split or a decision that it would not read, and names the right field", () => {
    const observed = [9000, 1000];
    for (const [spec, field] of [
      [{ observed, preRegistration: { ...preRegistration, split: [50, 50] } }, "intended"],
      [{ observed, preRegistration: { ...preRegistration, expected_split: { a: 0.5, b: 0.5 } } }, "intended"],
      [{ observed, planned: [50, 50] }, "intended"],
      [{ observed: [500, 500], preRegistration: { ...preRegistration, declare_winner: true } }, "declaringWinner"],
    ] as const) {
      const r = check(spec);
      expect(r.code, JSON.stringify(spec)).toBe(1);
      expect(JSON.stringify(r.json), JSON.stringify(spec)).toContain(field);
    }
    const noted = check({ observed: [500, 500], preRegistration: { ...preRegistration, owner: "Ana", duration: "2 weeks" } });
    expect(noted.code).toBe(0);
  });

  it("is valid once the pre-registered N is reached", () => {
    const r = check({ observed: [20000, 20000], currentN: 40000, preRegisteredN: 40000 });
    expect(r.code).toBe(0);
    expect(r.json.peekingSafe).toBe(true);
    expect(r.json.verdict).toBe("valid");
  });
});
