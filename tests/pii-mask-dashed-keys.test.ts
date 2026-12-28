import { describe, expect, it } from "vitest";
import { maskProps } from "../src/capture/pii-mask.js";

describe("maskProps on keys with a dash, a space or a dot", () => {
  it.each(["first-name", "Last Name", "full-name", "date-of-birth", "social-security", "cc-number", "api-key", "e-mail", "E-Mail", "first.name", "api.key", "post code"])(
    "masks %s",
    (key) => {
      const { masked, droppedKeys } = maskProps({ [key]: "private", plan: "pro" });
      expect(masked).toEqual({ [key]: "***", plan: "pro" });
      expect(droppedKeys).toEqual([key]);
    },
  );
});
