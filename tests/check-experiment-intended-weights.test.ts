/**
 * tally check-experiment: the SRM check skips a variant with an expected count of 0, so a
 * zero intended weight must be rejected before it can hide a broken split (BTS-5/P14).
 */

import { describe, it, expect, vi } from "vitest";
import { runCheckExperiment } from "../src/commands/check-experiment.js";

function check(spec: Record<string, unknown>): { code: number; out: string } {
  let out = "";
  let code = 0;
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process, "exit").mockImplementation(((c?: number) => {
    throw new Error(`exit ${c}`);
  }) as never);
  try {
    runCheckExperiment(JSON.stringify(spec), { json: true });
  } catch (err) {
    code = Number(/^exit (\d+)$/.exec((err as Error).message)?.[1] ?? -1);
  } finally {
    vi.restoreAllMocks();
  }
  return { code, out };
}

describe("check-experiment intended weights, observed counts and p-values", () => {
  it.each([
    { observed: [5000, 5000, 40], intended: [1, 1, 0] },
    { observed: [9000, 1000], intended: [0, 0] },
  ])("does not pass SRM for observed $observed with intended $intended", (split) => {
    const r = check({ method: "bayesian", declaringWinner: true, ...split });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/intended weight must be above 0/);
  });

  it.each([
    [[0.52, 0.48], /whole user counts, not shares/],
    [[-40, 39], /cannot be below 0/],
  ])("does not pass SRM for observed %j", (observed, reason) => {
    const r = check({ method: "bayesian", declaringWinner: true, observed });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(reason);
  });

  it.each([4, -1])("rejects %d as a p-value (4 is a percentage)", (pValue) => {
    const segments = [{ segment: "new", pValue }, { segment: "old", pValue: 0.6 }];
    const r = check({ method: "bayesian", observed: [900, 900], segments });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/pValue must be from 0 to 1/);
  });

  it("still accepts an uneven split that matches its weights", () => {
    const r = check({ method: "bayesian", declaringWinner: true, observed: [9000, 1000], intended: [0.9, 0.1] });
    expect(r.code).toBe(0);
  });
});
