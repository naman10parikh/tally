import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAuditPii } from "../src/commands/audit-pii.js";

describe("audit-pii on a file path", () => {
  let dir: string;
  let out: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-audit-file-"));
    out = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${String(code)}`);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("exits 1 and never says clean", () => {
    const file = join(dir, "replay.ts");
    writeFileSync(file, "export const replay = { maskAllInputs: false };\n");
    expect(() => runAuditPii(file, { json: true })).toThrow("exit 1");
    const result = JSON.parse(out) as { error?: string; clean?: boolean };
    expect(result.error).toMatch(/not a directory/);
    expect(result.clean).toBeUndefined();
  });
});
