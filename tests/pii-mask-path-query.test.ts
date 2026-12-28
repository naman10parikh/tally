import { describe, expect, it } from "vitest";
import { maskProps, scrubUrl } from "../src/capture/pii-mask.js";

describe("scrubUrl on an address with no scheme", () => {
  it("drops the query string of a path", () => {
    const { masked } = maskProps({ path: "/signup?email=a@b.c", plan: "pro" });
    expect(masked).toEqual({ path: "/signup", plan: "pro" });
  });

  it.each([
    ["/callback#access_token=abc", "/callback"],
    ["/unsubscribe?a@b.com", "/unsubscribe"],
    ["//app.x.com/buy?email=a@b.com", "//app.x.com/buy"],
    ["app.x.com:8443/buy?email=a@b.com", "app.x.com:8443/buy"],
    ["../signup?user[email]=a@b.com", "../signup"],
    ["?plan=pro&email=a@b.com", ""],
    ["#/signup?email=a@b.com", ""],
    ["www.shop.com/dp/B0/ref=sr_1_1?email=a@b.com", "www.shop.com/dp/B0/ref=sr_1_1"],
    ["münchen.de/anmelden?email=a@b.de", "münchen.de/anmelden"],
    ["jdbc:postgresql://db1:5432,db2:5432/app?user=ann&password=pw", "jdbc:postgresql://db1:5432,db2:5432/app"],
  ])("cuts %s", (value, kept) => {
    expect(scrubUrl(value)).toBe(kept);
  });

  it.each(["/signup", "is this ok?", "really? a=b", "ok?", "C#", "#ff0000", '{"ref":"/buy?plan=pro"}'])(
    "keeps %s",
    (value) => {
      expect(scrubUrl(value)).toBe(value);
    },
  );
});
