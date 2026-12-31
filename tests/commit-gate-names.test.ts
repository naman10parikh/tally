/** tally: the commit gate knows the names that the mask and identify() know (src/capture, src/identity). */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO_ROOT } from "../eval/harness.js";

const dir = mkdtempSync(join(tmpdir(), "tally-gate-"));
afterAll(() => rmSync(dir, { recursive: true }));

/** What the gate answers to a write of this line: "deny", or nothing. */
function gate(line: string): string {
  const input = JSON.stringify({ tool_name: "Write", tool_input: { file_path: "src/app.ts", content: line } });
  const res = spawnSync(process.execPath, [join(REPO_ROOT, ".claude/hooks/tally-commit-gate.js")], { input, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  return /"permissionDecision":"(\w+)"/.exec(res.stdout)?.[1] ?? "";
}

describe("the commit gate", () => {
  it.each(["'e-mail'", "firstName", "last_name", "'full name'", "apiKey", "dateOfBirth", "token", "address", "zip", "postCode",
    "phoneNumber", "phone_number", "cardNumber", "'card no'", "zipCode", "emailAddress", "addressLine1", "address_line_2", "socialSecurityNumber"])(
    "stops the personal-data key %s",
    (key) => expect(gate(`posthog.capture("signed_up", { ${key}: value });`)).toBe("deny"),
  );
  it.each(["referralSource", "referer", "UTMSource", "signUpSource", "landingPage", "firstTouch"])(
    "stops $set on the first-touch key %s",
    (key) => expect(gate(`client.identify(id, { $set: { ${key}: value } });`)).toBe("deny"),
  );
  it.each(['posthog.capture("signed_up", { plan: "pro", seats: 3 });', "const token = await login();", "identify(id, { $set: { plan } });",
    'posthog.capture("reply", { total_tokens: 12, tokenCount: 12, phone_verified: true, cardinality: 3 });'])(
    "lets %s through",
    (line) => expect(gate(line)).toBe(""),
  );
});
