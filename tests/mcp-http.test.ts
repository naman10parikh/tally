/**
 * tally MCP over Streamable HTTP: a client must get past the first request.
 * Runs the TypeScript source through tsx, so it needs no build.
 */

import { describe, it, expect, afterEach } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let child: ChildProcess | undefined;
let client: Client | undefined;

afterEach(async () => {
  await client?.close();
  child?.kill();
});

function freePort(): Promise<number> {
  return new Promise((done, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

describe("tally MCP server over HTTP", () => {
  it("serves the requests after the first one (initialize, then tools/list twice)", async () => {
    const port = await freePort();
    const proc = spawn(process.execPath, ["--import", "tsx", resolve(REPO, "src/mcp/server.ts")], {
      cwd: REPO,
      env: { ...process.env, MCP_HTTP: "1", PORT: String(port) },
      stdio: ["ignore", "ignore", "pipe"],
    });
    child = proc;
    await new Promise<void>((done, reject) => {
      let err = "";
      proc.stderr.on("data", (chunk: Buffer) => {
        err += chunk.toString();
        if (err.includes("listening")) done();
      });
      proc.on("exit", () => reject(new Error(`server exited early: ${err}`)));
    });

    client = new Client({ name: "tally-http-test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
    expect((await client.listTools()).tools).toHaveLength(9);
    expect((await client.listTools()).tools).toHaveLength(9);
  });
});
