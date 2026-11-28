import { ARX_VERSION } from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/index.js";

describe("@arx-hq/cli bootstrap", () => {
  it("prints version and exits 0 for --version", async () => {
    const out: string[] = [];
    const err: string[] = [];

    const code = await runCli(["--version"], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(0);
    expect(out[0]).toContain(`arx ${ARX_VERSION}`);
    expect(err).toHaveLength(0);
  });

  it("exits 3 on unknown command", async () => {
    const out: string[] = [];
    const err: string[] = [];

    const code = await runCli(["nonexistent"], {
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(3);
    expect(err[0]).toContain("Unknown command");
  });
});
