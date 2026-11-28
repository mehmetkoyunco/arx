import assert from "node:assert/strict";
import test from "node:test";

test("basic arithmetic passes cleanly", () => {
  assert.equal(20 + 22, 42);
});
