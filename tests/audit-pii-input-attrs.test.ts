import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAuditPii, type PiiFinding } from "../src/commands/audit-pii.js";

describe("audit-pii input name and id", () => {
  let dir: string;
  let out: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-audit-"));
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

  it.each([
    '<input type="text" name="email" id="field1" />',
    '<input type="text" id="field1" name="email" />',
  ])("flags %s", (tag) => {
    writeFileSync(join(dir, "form.tsx"), `${tag}\n`);
    runAuditPii(dir, { json: true });
    const { findings } = JSON.parse(out) as { findings: PiiFinding[] };
    expect(findings.map((f) => f.surface)).toEqual(["autocapture-input-meta"]);
  });
});
