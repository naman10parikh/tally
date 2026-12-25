import { describe, expect, it } from "vitest";
import { maskProps } from "../src/capture/pii-mask.js";

describe("maskProps on nested props", () => {
  it("masks PII keys and scrubs URLs inside objects and arrays", () => {
    const { masked, droppedKeys } = maskProps({
      plan: "pro",
      user: { email: "a@b.com", seats: 3 },
      contacts: [{ phone: "555-0100" }],
      page: { url: "https://example.com/buy?email=a@b.com" },
    });

    expect(masked).toEqual({
      plan: "pro",
      user: { email: "***", seats: 3 },
      contacts: [{ phone: "***" }],
      page: { url: "https://example.com/buy" },
    });
    expect(droppedKeys).toEqual(["user.email", "contacts[0].phone"]);
  });

  it("keeps an allow-listed nested key", () => {
    const { masked } = maskProps({ user: { email: "a@b.com" } }, new Set(["email"]));
    expect(masked).toEqual({ user: { email: "a@b.com" } });
  });
});
