/**
 * The RSI watch must scan the brain itself, and its proposal must list real findings,
 * not the strings planted for the detector's self-test. Runs a temp copy of the workflow.
 */

import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Run the loop on a copy of the brain, with the tool matrix changed by `edit`. */
function runLoop(edit: (toolMatrix: string) => string): { gatePassed: boolean; findings: { found: unknown }[] } {
  const root = mkdtempSync(join(tmpdir(), "tally-rsi-drift-"));
  temps.push(root);
  for (const dir of ["workflows", "brain", "bin"]) mkdirSync(join(root, dir));
  writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(root, "bin", "tally.js"), 'process.stdout.write("{}");\n');
  for (const file of ["workflows/rsi.workflow.js", "brain/KNOWN-PITFALLS.md"]) {
    cpSync(join(REPO, file), join(root, file));
  }
  writeFileSync(
    join(root, "brain", "TOOL-MATRIX.md"),
    edit(readFileSync(join(REPO, "brain", "TOOL-MATRIX.md"), "utf8")),
  );

  const res = spawnSync(
    process.execPath,
    [join(root, "workflows", "rsi.workflow.js"), "--deterministic", "--json"],
    // An empty PATH keeps the best-effort gh check offline.
    { cwd: root, encoding: "utf8", env: { ...process.env, PATH: join(root, "no-bin") } },
  );
  const out = JSON.parse(res.stdout) as {
    gatePassed: boolean;
    steps: { step: string; detail: { proposalPath?: string } }[];
  };
  const proposalPath = out.steps.find((s) => s.step === "propose")?.detail.proposalPath ?? "";
  const proposal = JSON.parse(readFileSync(proposalPath, "utf8")) as { findings: { found: unknown }[] };
  return { gatePassed: out.gatePassed, findings: proposal.findings };
}

describe("tally RSI loop: drift in the brain", () => {
  it("fails the gate and proposes the real finding when one brain file has a wrong HogQL limit", () => {
    const out = runLoop((text) => {
      const changed = text.replace("**HogQL 120/hr", "**HogQL 240/hr");
      expect(changed).not.toBe(text);
      return changed;
    });
    expect(out.gatePassed).toBe(false);
    expect(out.findings.map((f) => f.found)).toEqual([240]);
  });

  it("passes the shipped brain with no findings", () => {
    const out = runLoop((text) => text);
    expect(out.findings).toEqual([]);
    expect(out.gatePassed).toBe(true);
  });
});
