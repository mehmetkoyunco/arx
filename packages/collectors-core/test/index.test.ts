import { describe, expect, it } from "vitest";
import { COLLECTORS_CORE_SCHEMA_VERSION } from "../src/index.js";

describe("@arx/collectors-core bootstrap", () => {
  it("resolves schema version from @arx/contracts", () => {
    expect(COLLECTORS_CORE_SCHEMA_VERSION).toBe("1.0.0");
  });
});
