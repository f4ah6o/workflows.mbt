import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evidence, transition } from "../compat/daily-policy.mjs";
import { npmLsGraph } from "../compat/candidate.mjs";

function fixture() {
  const phase = { runId: "run", candidateId: "id" };
  const empty = { added: [], changed: [], removed: [] };
  const expected = { output: "a" };
  const actual = { output: "b" };
  return {
    phases: { runId: "run", summary: { candidate: 0, typecheck: 0, contract: 0, inventory: 0,
      differential: 1, "docs-watch": 0, verdict: 1, response: 0, "update-candidate": 0 } },
    candidate: { runId: "run", id: "id", status: "ok", installDir: "/candidate" },
    verdict: { runId: "run", candidate: { id: "id" }, pass: false, verdict: "semantic-drift" },
    contract: { ...phase, pass: true, drift: empty },
    types: { ...phase, pass: true, diagnostics: [] },
    inventory: { ...phase, status: "ok", api: empty, config: empty },
    items: { ...phase, status: "ok", items: [] },
    differential: { ...phase, pass: false, probes: ["probe"], probeErrors: {},
      sideErrors: { cloudflare: null, workflowsMbt: null },
      cloudflare: { probe: expected }, workflowsMbt: { probe: actual },
      differences: { probe: { expected, actual } } },
    capabilities: { latestRunId: "run", latestFreshness: "fresh", pass: false, errors: ["derived"], derivedErrors: ["row"] },
    coverage: { status: "INVALID" }, docs: { unfetchable: [] }, latestExit: 1, reportExit: 1,
  };
}

test("daily notification tracks new, repeat, changed, resolved, recurred and cache loss", () => {
  const input = fixture();
  const original = evidence(input);
  const first = transition(undefined, original, "2026-01-01", true);
  assert.equal(first.status, "new");
  assert.equal(first.action, "fail");
  input.candidate.versions = { wrangler: "new" };
  input.contract.checkedAt = "2026-01-02";
  const next = transition(first.state, evidence(input), "2026-01-02", true);
  assert.equal(next.action, "warn");
  assert.equal(next.state.first, first.state.first);
  assert.equal(next.state.count, 2);
  assert.equal(transition(next.state, original, "2026-01-03", false).action, "fail");
  const changed = fixture();
  changed.differential.cloudflare.probe.output = "different";
  const third = transition(next.state, evidence(changed), "2026-01-03", true);
  assert.equal(third.action, "fail");
  assert.equal(third.status, "changed");
  const clean = transition(third.state, null, "2026-01-04", true);
  assert.equal(clean.status, "resolved");
  assert.equal(clean.action, "pass");
  const again = transition(clean.state, original, "2026-01-05", true);
  assert.equal(again.status, "recurred");
  assert.equal(again.action, "fail");
  assert.equal(transition(undefined, original, "2026-01-06", true).action, "fail");
  assert.throws(() => transition({ ...next.state, count: -1 }, original, "2026-01-06", true));
});

test("invalid evidence and independent coverage failures never qualify for suppression", () => {
  for (const mutate of [
    (x) => x.phases.summary.inventory = 1,
    (x) => x.candidate.status = "acquisition-failure",
    (x) => x.contract.runId = "stale",
    (x) => x.capabilities.errors.push("independent"),
    (x) => x.capabilities.latestFreshness = "stale",
    (x) => x.differential.probeErrors.probe = "timeout",
    (x) => delete x.differential.cloudflare.probe,
    (x) => x.types.phaseStatus = "toolchain-failure",
    (x) => x.reportExit = null,
    (x) => x.docs.unfetchable.push("unreachable"),
  ]) {
    const input = fixture();
    mutate(input);
    assert.throws(() => evidence(input));
  }
});

test("npm ls accepts extraneous-only trees and rejects missing or invalid dependencies", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "npm-tree-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (dir, pkg) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  };
  write(root, { name: "fixture", version: "1.0.0" });
  write(join(root, "node_modules/extra"), { name: "extra", version: "1.0.0" });
  assert.equal((await npmLsGraph(root)).count, 0);
  write(root, { name: "fixture", dependencies: { required: "1.0.0" } });
  await assert.rejects(npmLsGraph(root));
  write(join(root, "node_modules/required"), { name: "required", version: "2.0.0" });
  await assert.rejects(npmLsGraph(root));
});
