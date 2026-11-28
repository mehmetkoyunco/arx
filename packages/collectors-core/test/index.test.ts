import { describe, expect, it } from "vitest";
import { COLLECTORS_CORE_SCHEMA_VERSION } from "../src/index.js";

describe("@arx-hq/collectors-core bootstrap", () => {
  it("resolves schema version from @arx-hq/contracts", () => {
    expect(COLLECTORS_CORE_SCHEMA_VERSION).toBe("1.0.0");
  });
});
