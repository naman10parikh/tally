/**
 * tally MCP over Streamable HTTP: only a local Host header is served (DNS rebinding).
 * Runs the TypeScript source through tsx, so it needs no build.
 */

import { describe, it, expect, afterEach } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let child: ChildProcess | undefined;

afterEach(() => {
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

/** POST an initialize request with the given Host header and return the status code. */
function initialize(port: number, host: string): Promise<number | undefined> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
  });
  return new Promise((done, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path: "/mcp",
        method: "POST",
        headers: {
          host,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": Buffer.byteLength(body),
        },
      },
      (res) => {
        res.resume();
        done(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

describe("tally MCP server over HTTP: Host check", () => {
  it("refuses a foreign Host and still serves 127.0.0.1 and localhost", async () => {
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

    expect(await initialize(port, `127.0.0.1:${port}`)).toBe(200);
    expect(await initialize(port, `localhost:${port}`)).toBe(200);
    expect(await initialize(port, `evil.example:${port}`)).toBe(403);
  });
});
