import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index.js";

describe("@gympass/shared setup", () => {
  it("exports package identifier", () => {
    expect(PACKAGE_NAME).toBe("@gympass/shared");
  });
});
