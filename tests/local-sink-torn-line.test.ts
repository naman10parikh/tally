import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureToSink, readSink, type CapturedEvent } from "../src/capture/local-sink.js";

const event = (name: string): CapturedEvent => ({
  ts: "2026-12-25T00:00:00.000Z",
  event: name,
  distinctId: "u1",
  properties: {},
});

describe("local sink after a write that was cut short", () => {
  let dir: string;
  let sink: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tally-torn-"));
    sink = join(dir, "events.jsonl");
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps the events on both sides of the partial line", () => {
    writeFileSync(sink, JSON.stringify(event("first")) + '\n{"ts":"2026-12');
    captureToSink(event("second"), sink);
    captureToSink(event("third"), sink);
    expect(readSink(sink).map((e) => e.event)).toEqual(["first", "second", "third"]);
  });

  it("keeps a last event that has no newline", () => {
    writeFileSync(sink, JSON.stringify(event("first")));
    captureToSink(event("second"), sink);
    expect(readSink(sink).map((e) => e.event)).toEqual(["first", "second"]);
  });
});
