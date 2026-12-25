import { describe, expect, it } from "vitest";
import { maskProps } from "../src/capture/pii-mask.js";

describe("maskProps on camelCase keys", () => {
  it.each(["firstName", "lastName", "fullName", "dateOfBirth", "socialSecurity", "ccNumber", "apiKey", "first_name"])(
    "masks %s",
    (key) => {
      const { masked, droppedKeys } = maskProps({ [key]: "private", plan: "pro" });
      expect(masked).toEqual({ [key]: "***", plan: "pro" });
      expect(droppedKeys).toEqual([key]);
    },
  );
});
