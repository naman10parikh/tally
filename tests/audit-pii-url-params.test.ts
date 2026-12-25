import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAuditPii, type PiiFinding } from "../src/commands/audit-pii.js";

describe("audit-pii URL parameters", () => {
  let dir: string;
  let out: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-audit-url-"));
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

  function surfaces(line: string): string[] {
    writeFileSync(join(dir, "links.ts"), `${line}\n`);
    runAuditPii(dir, { json: true });
    return (JSON.parse(out) as { findings: PiiFinding[] }).findings.map((f) => f.surface);
  }

  it.each([
    'const u = "https://x.com/welcome?user_email=a@b.com";',
    'const u = "https://x.com/cb?ok=1&access_token=abc";',
    'const u = ["https://x.com/a?plan=pro", "https://x.com/b?email=a@b.com"];',
  ])("flags %s", (line) => {
    expect(surfaces(line)).toEqual(["url"]);
  });

  it("leaves a harmless query alone", () => {
    expect(surfaces('const u = "https://x.com/a?plan=pro&page=2";')).toEqual([]);
  });
});
