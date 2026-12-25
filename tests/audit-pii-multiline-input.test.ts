import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAuditPii, type PiiFinding } from "../src/commands/audit-pii.js";

describe("audit-pii on formatted JSX inputs", () => {
  let dir: string;
  let out: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-audit-lines-"));
    out = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  function audit(source: string): Array<[string, number]> {
    writeFileSync(join(dir, "form.tsx"), source);
    runAuditPii(dir, { json: true });
    const { findings } = JSON.parse(out) as { findings: PiiFinding[] };
    return findings.map((f) => [f.surface, f.line]);
  }

  it("flags a tag split over lines, at the line where it starts", () => {
    expect(audit('<form>\n  <input\n    type="text"\n    name="email"\n  />\n</form>\n')).toEqual([
      ["autocapture-input-meta", 2],
    ]);
  });

  it("flags a name that comes after an arrow function", () => {
    expect(audit('<input onChange={(e) => set(e)} name="email" />\n')).toEqual([["autocapture-input-meta", 1]]);
  });

  it("accepts ph-no-capture on any line of the tag", () => {
    expect(audit('<input\n  name="email"\n  className="ph-no-capture"\n/>\n')).toEqual([]);
  });
});
