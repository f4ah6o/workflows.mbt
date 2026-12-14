import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { diffTrace } from "./normalize.mjs";

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

// Compare normalized probe traces only. Metadata such as resolution time,
// versions and run IDs never enters the notification identity.
export function evidence({ phases, candidate, verdict, contract, differential, types,
  inventory, items, capabilities, coverage, docs, latestExit, reportExit }) {
  const { runId, summary } = phases;
  assert.ok(runId && candidate.id && candidate.status === "ok");
  assert.equal(candidate.runId, runId);
  assert.equal(verdict.runId, runId);
  assert.equal(verdict.candidate.id, candidate.id);
  for (const phase of [contract, differential, types, inventory, items]) {
    assert.equal(phase.runId, runId);
    assert.equal(phase.candidateId, candidate.id);
    assert.ok(!phase.phaseStatus && !phase.error);
  }
  for (const name of ["candidate", "inventory", "docs-watch", "response", "update-candidate"]) {
    assert.equal(summary[name], 0, name + " failed");
  }
  assert.deepEqual(docs.unfetchable, []);
  assert.equal(inventory.status, "ok");
  assert.equal(items.status, "ok");
  assert.deepEqual(differential.probeErrors, {});
  assert.deepEqual(differential.sideErrors, { cloudflare: null, workflowsMbt: null });
  assert.ok(differential.probes.length > 0);
  const differences = {};
  for (const id of differential.probes) {
    const expected = differential.cloudflare[id];
    const actual = differential.workflowsMbt[id];
    assert.ok(expected && actual, "Missing trace for " + id);
    if (diffTrace(expected, actual)) differences[id] = { expected, actual };
  }
  assert.deepEqual(differential.differences, differences);
  const changes = [];
  for (const [surface, diff] of Object.entries({ contract: contract.drift, api: inventory.api, config: inventory.config })) {
    for (const kind of ["added", "changed", "removed"]) {
      for (const id of [...diff[kind]].sort()) {
        const change = { surface, kind, id };
        if (surface !== "contract" && kind !== "removed") {
          const item = items.items.find((row) => row.id === id && row.kind === surface);
          assert.ok(item?.fingerprint);
          change.fingerprint = item.fingerprint;
          change.membersHash = item.membersHash;
        }
        changes.push(change);
      }
    }
  }
  const diagnostics = types.diagnostics.map((line) => {
    assert.match(line, /error TS\d+/);
    return line.replaceAll(candidate.installDir + "/", "");
  }).sort();
  const failed = changes.length + diagnostics.length + Object.keys(differences).length > 0;
  assert.equal(contract.pass, !changes.some((c) => c.surface === "contract"));
  assert.equal(types.pass, !diagnostics.length);
  assert.equal(differential.pass, !Object.keys(differences).length);
  assert.equal(verdict.pass, !failed);
  assert.ok(failed ? ["contract-drift", "semantic-drift"].includes(verdict.verdict) : verdict.verdict === "compatible");
  for (const [key, result] of Object.entries({ contract, differential, typecheck: types, verdict })) {
    assert.equal(summary[key], Number(!result.pass));
  }
  assert.equal(latestExit, Number(failed));
  // report invokes coverage and its validator. Only violations explicitly
  // attributed to mismatched latest probes can accompany a repeated drift.
  assert.equal(capabilities.latestRunId, runId);
  assert.equal(capabilities.latestFreshness, "fresh");
  assert.equal(capabilities.errors.length, capabilities.derivedErrors.length);
  assert.equal(capabilities.pass, capabilities.errors.length === 0);
  if (!capabilities.pass) assert.ok(Object.keys(differences).length > 0);
  assert.equal(coverage.status, capabilities.pass ? "ok" : "INVALID");
  assert.equal(reportExit, Number(!capabilities.pass));
  return failed ? { changes, diagnostics, differences } : null;
}

export function transition(previous, details, date, scheduled) {
  if (previous !== undefined) {
    assert.ok(previous && Array.isArray(previous.seen));
    for (const hash of previous.seen) assert.match(hash, /^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(previous.count) && previous.count >= 0);
    if (previous.count) {
      assert.ok(previous.seen.includes(previous.hash));
      assert.ok(Number.isFinite(Date.parse(previous.first)));
    } else {
      assert.equal(previous.hash, null);
      assert.equal(previous.first, null);
    }
  }
  const seen = new Set(previous?.seen);
  const hash = details ? createHash("sha256").update(JSON.stringify(canonical(details))).digest("hex") : null;
  const repeat = hash && hash === previous?.hash;
  const status = !hash ? (previous?.hash ? "resolved" : "clean")
    : repeat ? "continuing" : seen.has(hash) ? "recurred" : previous?.hash ? "changed" : "new";
  if (hash) seen.add(hash);
  const state = { hash, seen: [...seen], first: repeat ? previous.first : hash ? date : null,
    count: repeat ? previous.count + 1 : Number(Boolean(hash)) };
  return { state, status, action: !hash ? "pass" : scheduled && repeat ? "warn" : "fail" };
}
