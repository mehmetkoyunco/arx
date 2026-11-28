import { describe, expect, it } from "vitest";
import { CORE_SCHEMA_VERSION } from "../src/index.js";

describe("@arx-hq/core bootstrap", () => {
  it("resolves schema version from @arx-hq/contracts", () => {
    expect(CORE_SCHEMA_VERSION).toBe("1.0.0");
  });
});
