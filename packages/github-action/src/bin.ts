#!/usr/bin/env node
import { runGithubActionFromEnv } from "./env-runner.js";

const result = await runGithubActionFromEnv(process.env);
console.log(
  `Arx Gate: ${result.scorecard.status.toUpperCase()}${result.scorecard.coverage?.status === "incomplete" ? " (INCOMPLETE COVERAGE)" : ""} | PRI ${result.scorecard.overallScore}/100 | blocked=${result.scorecard.blocked} | exit=${result.exitCode}`,
);
process.exitCode = result.exitCode;
