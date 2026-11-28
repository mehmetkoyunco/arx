import { describe, expect, it } from "vitest";
import { ADAPTERS_SCHEMA_VERSION } from "../src/index.js";

describe("@arx-hq/adapters bootstrap", () => {
  it("resolves schema version from @arx-hq/contracts", () => {
    expect(ADAPTERS_SCHEMA_VERSION).toBe("1.0.0");
  });
});
