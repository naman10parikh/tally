import { describe, expect, it } from "vitest";
import { scrubUrl } from "../src/capture/pii-mask.js";

describe("scrubUrl on an address that cannot be parsed", () => {
  it.each([
    "https://app.x.com:port/cb#access_token=abc",
    "https://app.x.com:port/cb#email=a@b.com?ref=1",
    "https://app.x.com:port/cb?email=a@b.com#top",
  ])("drops the query and the fragment of %s", (value) => {
    expect(scrubUrl(value)).toBe("https://app.x.com:port/cb");
  });

  it.each([
    ["mongodb://ann:pw@db1:27017,db2:27017/app?tls=true", "mongodb://db1:27017,db2:27017/app"],
    ["postgres://ann:p/w@db.x.com:5432/app", "postgres://db.x.com:5432/app"],
  ])("drops the login of %s", (value, kept) => {
    expect(scrubUrl(value)).toBe(kept);
  });
});
