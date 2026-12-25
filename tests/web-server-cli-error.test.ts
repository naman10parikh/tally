/** The cockpit must not send a typed CLI error ({error}, exit 1 or 2) as a 200 success. */
import { afterAll, beforeAll, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER = resolve(dirname(fileURLToPath(import.meta.url)), "..", "web", "server.mjs");
let child: ChildProcess;
let base: string;

beforeAll(async () => {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  child = spawn(process.execPath, [SERVER], { env: { ...process.env, TALLY_WEB_PORT: String(port) } });
  await once(child.stdout!, "data");
  base = `http://127.0.0.1:${port}`;
});

afterAll(() => {
  child?.kill("SIGKILL");
});

it("answers 404 with the CLI's message for an ID that is not in the brain", async () => {
  const res = await fetch(`${base}/api/explain?id=P999`);
  const body = (await res.json()) as { error?: string };
  expect(res.status).toBe(404);
  expect(body.error).toContain("P999");
});

it("still answers 200 for a known ID", async () => {
  const res = await fetch(`${base}/api/explain?id=P27`);
  const body = (await res.json()) as { id?: string };
  expect(res.status).toBe(200);
  expect(body.id).toBe("P27");
});
