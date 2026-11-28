import { describe, expect, it } from "vitest";
import { ARX_SCHEMA_VERSION, ARX_VERSION } from "../src/index.js";

describe("@arx-hq/contracts bootstrap", () => {
  it("exports canonical schema and package version constants", () => {
    expect(ARX_SCHEMA_VERSION).toBe("1.0.0");
    expect(ARX_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});
