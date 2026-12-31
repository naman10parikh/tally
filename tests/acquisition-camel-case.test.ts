/**
 * First-touch props must be `$set_once` however the key is spelled (O3/BTS-3).
 */

import { describe, it, expect } from "vitest";
import { buildIdentify } from "../src/identity/identify.js";
import { buildRegistry } from "../src/commands/track-plan.js";

describe("camelCase acquisition props", () => {
  it("buildIdentify routes them to $set_once and leaves other props in $set", () => {
    const p = buildIdentify("u1", { referralSource: "google", utmSource: "ads", utm_medium: "cpc", plan: "pro" });
    expect(p.$set_once).toEqual({ referralSource: "google", utmSource: "ads", utm_medium: "cpc" });
    expect(p.$set).toEqual({ plan: "pro" });
  });

  it("counts UTMSource, signUpSource and the HTTP spelling of referrer", () => {
    const p = buildIdentify("u1", { UTMSource: "ads", utmsource: "ads", signUpSource: "ads", referer: "https://g.co/", plan: "pro" });
    expect(Object.keys(p.$set)).toEqual(["plan"]);
  });

  it("keeps a first name in $set, so that a person can correct it", () => {
    const p = buildIdentify("u1", { first_name: "Ann", firstName: "Ann", first_touch: "ads", firstSeen: 1 });
    expect(Object.keys(p.$set)).toEqual(["first_name", "firstName"]);
    expect(Object.keys(p.$set_once)).toEqual(["first_touch", "firstSeen"]);
  });

  it("buildRegistry marks them set_once", () => {
    const reg = buildRegistry([{ name: "signup", file: "a.ts", line: 1, props: { utmSource: "ads", plan: "pro" } }]);
    expect(reg.events[0].props).toEqual([
      { name: "utm_source", type: "string", identity: "set_once" },
      { name: "plan", type: "string" },
    ]);
  });
});
