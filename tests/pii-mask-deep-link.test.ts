import { describe, expect, it } from "vitest";
import { maskProps, scrubUrl } from "../src/capture/pii-mask.js";

describe("scrubUrl on app deep links", () => {
  it("drops the query string of a custom-scheme URL", () => {
    const { masked } = maskProps({ $current_url: "myapp://reset/start?token=abc&email=a@b.com" });
    expect(masked.$current_url).toBe("myapp://reset/start");
  });

  it("keeps web URLs and plain text as before", () => {
    expect(scrubUrl("https://app.x.com:8443/buy?email=a@b.com")).toBe("https://app.x.com:8443/buy");
    expect(scrubUrl("is this ok?")).toBe("is this ok?");
  });
});
