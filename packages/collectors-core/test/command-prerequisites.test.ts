import { CollectorUnavailableError } from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import {
  type CommandResult,
  requireCommandPrerequisites,
} from "../src/utils/exec.js";

function result(overrides: Partial<CommandResult> = {}): CommandResult {
  return {
    exitCode: 1,
    stdout: "",
    stderr: "",
    timedOut: false,
    notFound: false,
    ...overrides,
  };
}

describe("command prerequisite errors", () => {
  it.each([
    { notFound: true },
    { exitCode: 127 },
    { timedOut: true },
    { stderr: "sh: 1: run-p: not found" },
    { stderr: "bash: line 1: mocha: command not found" },
    { stderr: "'mocha' is not recognized as an internal or external command" },
    { stderr: "Error: spawn eslint ENOENT" },
    {
      stderr:
        "Error: Cannot find module 'C:\\project\\node_modules\\mocha\\bin\\mocha.js'",
    },
    {
      stderr:
        "Error: Cannot find module 'runner-helper'\nRequire stack:\n- /project/node_modules/runner/index.js",
    },
    {
      stdout:
        "tsconfig.json(2,13): error TS6053: File '@example/tsconfig' not found.",
    },
  ])("marks an infrastructure error unavailable: %j", (failure) => {
    expect(() => requireCommandPrerequisites(result(failure), "tsc")).toThrow(
      CollectorUnavailableError,
    );
  });

  it.each([
    { exitCode: 0, stdout: "sample: command not found" },
    {
      stderr:
        "Error: Cannot find module './local-file'\nRequire stack:\n- /project/src/app.js",
    },
    { stdout: "FAIL expected text not found" },
    { stderr: "Error: not found" },
    { stdout: "error TS6053: File 'src/missing.ts' not found." },
    { stderr: "Error: ENOENT: no such file or directory, open 'output.txt'" },
  ])("preserves successful runs and real project failures: %j", (output) => {
    expect(() =>
      requireCommandPrerequisites(result(output), "tsc"),
    ).not.toThrow();
  });
});
