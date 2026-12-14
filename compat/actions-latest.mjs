// GitHub Actions only. Local compat:latest and the verdict always stay strict.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { resultsDirFor } from "./candidate.mjs";
import { evidence, transition } from "./daily-policy.mjs";

const dir = resultsDirFor();
const read = (name) => JSON.parse(readFileSync(join(dir, name + ".json"), "utf8"));
const path = join(dir, "drift-state.json");
const scheduled = process.env.GITHUB_EVENT_NAME === "schedule";
const prior = existsSync(path) ? read("drift-state") : { keys: {} };
assert.ok(prior.keys && typeof prior.keys === "object" && !Array.isArray(prior.keys));
const run = (script) => spawnSync(process.execPath, ["compat/" + script + ".mjs"], { stdio: "inherit" }).status;
const latestExit = run("run-latest");
const reportExit = run("report");
const details = evidence({
  phases: read("latest-phases"), candidate: read("candidate-latest"), verdict: read("verdict-latest"),
  contract: read("drift-latest"), differential: read("differential-latest"), types: read("typecheck-latest"),
  inventory: read("inventory-diff-latest"), items: read("inventory-latest"), docs: read("docs-watch"),
  capabilities: read("capability-check"), coverage: read("coverage"), latestExit, reportExit,
});
const result = transition(prior.daily, details, new Date().toISOString(), scheduled);
const { state, status, action } = result;
const notification = { ...result, details, previous: prior.daily?.hash ?? null };
writeFileSync(join(dir, "notification.json"), JSON.stringify(notification, null, 2));
if (scheduled) {
  const updated = read("drift-state");
  updated.daily = state;
  writeFileSync(path, JSON.stringify(updated, null, 2));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "save=true\n");
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const summary = JSON.stringify(notification, null, 2).slice(0, 24000).replaceAll("`", "\\u0060");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    "## Compatibility " + status + " (" + (details ? "FAIL" : "PASS") + ")\n\nFirst detected " +
    (state.first ?? prior.daily?.first ?? "—") + " · observations " + state.count + "\n\n```json\n" + summary + "\n```\n");
}
if (action === "warn") console.log("::warning::Repeated compatibility drift. Verification still fails.");
if (action === "fail") process.exitCode = 1;
