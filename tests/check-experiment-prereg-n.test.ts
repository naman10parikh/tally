/**
 * tally check-experiment: a pre-registered N of 0 is not a sample size, so it can never
 * count as "N reached" and let a peeked winner through (BTS-4/O6).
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

describe("check-experiment preRegisteredN", () => {
  it.each([0, -5])("rejects a winner with preRegisteredN %i", (preRegisteredN) => {
    const r = check({ declaringWinner: true, preRegisteredN, observed: [10, 11] });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/preRegisteredN must be above 0/);
  });

  it("refuses a winner when fewer users were observed than N, whatever currentN says", () => {
    const r = check({ declaringWinner: true, currentN: 40000, preRegisteredN: 40000, observed: [600, 600] });
    expect(r.code).toBe(3);
    expect(JSON.parse(r.out)).toMatchObject({ refused: true, currentN: 1200, preRegisteredN: 40000 });
  });

  it("still allows a winner once a real N is reached", () => {
    const r = check({ declaringWinner: true, currentN: 2000, preRegisteredN: 2000, observed: [1000, 1000] });
    expect(r.code).toBe(0);
  });
});
