/**
 * tally: Benjamini-Hochberg adjusted p-values agree with the significance flag (BTS-17).
 */

import { describe, it, expect } from "vitest";
import { benjaminiHochberg } from "../src/stats/multiple-comparison.js";

describe("benjaminiHochberg adjusted p-values", () => {
  it("takes the step-up minimum, so a significant segment is not shown above alpha", () => {
    const r = benjaminiHochberg([
      { segment: "a", pValue: 0.04 },
      { segment: "b", pValue: 0.045 },
    ]);
    expect(r.survivors).toBe(2);
    expect(r.segments.map((s) => s.adjusted)).toEqual([0.045, 0.045]);
  });

  it("gives tied p-values the same adjusted value and keeps the input order", () => {
    const r = benjaminiHochberg([
      { segment: "a", pValue: 0.5 },
      { segment: "b", pValue: 0.01 },
      { segment: "c", pValue: 0.01 },
    ]);
    expect(r.segments.map((s) => [s.segment, s.adjusted])).toEqual([
      ["a", 0.5],
      ["b", 0.015],
      ["c", 0.015],
    ]);
  });
});
