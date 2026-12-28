import { describe, expect, it } from "vitest";
import { maskProps, scrubUrl } from "../src/capture/pii-mask.js";

const stored = (value: unknown): unknown => maskProps({ note: value }).masked.note;

describe("personal data in a value whose key does not say so", () => {
  it.each([
    ["ann@x.com", "***"],
    ["write to ann.lee+shop@mail.x.co.uk today", "write to *** today"],
    ["/users/ann%40x.com/orders", "/users/***/orders"],
    ["email=ann@x.com&token=abc&plan=pro", "email=***&token=***&plan=pro"],
    ["Server=db;Password=s3cret;Pooling=true", "Server=db;Password=***;Pooling=true"],
    ["see https://x.com/a?session=abc now", "see https://x.com/a now"],
  ])("stores %s as %s", (value, kept) => expect(stored(value)).toBe(kept));

  it.each(["is this ok?", "react@18.2.0", "@ann", "a=b", "https://x.com/@ann", "5 @ 3.50", "see https://x.com/a, then stop"])("keeps %s", (value) => {
    expect(stored(value)).toBe(value);
  });

  it("covers lists and key names, says what it masked, and obeys the allowlist", () => {
    const props = { username: "ann@x.com", votes: { "ann@x.com": 3 }, cc: ["ann@x.com", "none"] };
    const { masked, droppedKeys } = maskProps(props);
    expect(masked).toEqual({ username: "***", votes: { "***": 3 }, cc: ["***", "none"] });
    expect(droppedKeys).toEqual(["username", "votes.***", "cc[0]"]);
    expect(maskProps({ username: "ann@x.com" }, new Set(["username"])).masked).toEqual({ username: "ann@x.com" });
  });
});

describe("scrubUrl on a login that the parser does not see", () => {
  it.each([
    ["jdbc:mysql://ann:pw1@db/app", "jdbc:mysql://db/app"],
    ["jdbc:mysql://ann:pw1@db/app?useSSL=true", "jdbc:mysql://db/app"],
    ["postgres://ann:pw1#x@db/app", "postgres://***"],
    ["postgres://ann:1234#x@db/app", "postgres://***"],
    ["postgres://ann:p/w?x@db/app", "postgres://***"],
  ])("drops the login of %s", (value, kept) => expect(scrubUrl(value)).toBe(kept));

  it.each([
    ["https://app.x.com:8443/buy?a@b.com", "https://app.x.com:8443/buy"],
    ["https://app.x.com:8443?email=a@b.com", "https://app.x.com:8443/"],
  ])("still keeps the host of %s", (value, kept) => expect(scrubUrl(value)).toBe(kept));
});
