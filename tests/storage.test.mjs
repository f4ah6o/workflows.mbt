// Shared storage-contract suite, run against every backend. SQLite runs
// unconditionally; PostgreSQL runs when WORKFLOWS_POSTGRES_URL points at a
// server (CI provides a postgres service container) and skips cleanly
// otherwise. Each PostgreSQL storage gets its own schema so concurrent runs
// never share tables; the schemas are dropped when the file finishes.
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { loadProjectConfig } from "../host/config.mjs";
import { WorkflowRuntime } from "../host/engine.mjs";
import { encodeDurableValue } from "../host/serialization.mjs";
import { loadKernel } from "../host/kernel.mjs";
import { PostgresStorage } from "../host/storage/postgres.mjs";
import { SQLiteStorage } from "../host/storage/sqlite.mjs";
import { storageContractTests } from "./storage-contract.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const e2eConfig = join(root, "fixtures/e2e/wrangler.jsonc");
const kernelPath = join(root, "dist/workflows_core.mjs");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll(fn, { timeout = 10_000, every = 20 } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    await wait(every);
  }
  throw new Error(`poll timeout; last=${String(last)}`);
}

// Engine-level proof for a backend: a durable workflow and a waitForEvent
// workflow driven to completion through the real kernel and storage.
function runtimeTests(label, makeStorage) {
  test(`${label}: runtime drives durable and event steps end to end`, async (t) => {
    if (!existsSync(kernelPath)) {
      t.skip("requires the built kernel (npm run build:core)");
      return;
    }
    const buildDir = mkdtempSync(join(tmpdir(), "workflows-mbt-bundles-"));
    t.after(() => rmSync(buildDir, { recursive: true, force: true }));
    const config = loadProjectConfig(e2eConfig, { buildDir });
    const kernel = await loadKernel(kernelPath);
    const storage = makeStorage();
    const runtime = new WorkflowRuntime({ config, kernel, storage, env: {} });
    await runtime.prepare();
    t.after(() => runtime.close());

    const instance = await runtime.trigger("duplicate", {
      id: `${label}-dup-${Date.now()}`,
      params: {},
    });
    const status = await poll(async () => {
      await runtime.runPending();
      const current = runtime.instanceStatus(instance.id);
      if (current.status === "complete") return current;
      return null;
    });
    assert.deepEqual(status.output, [
      { i: 0, count: 1 },
      { i: 1, count: 2 },
      { i: 2, count: 3 },
    ]);

    const waiting = await runtime.trigger("approval", {
      id: `${label}-approval-${Date.now()}`,
      params: {},
    });
    assert.equal(runtime.instanceStatus(waiting.id).status, "waiting");
    await runtime.sendEvent(waiting.id, {
      type: "approved",
      payload: { approved: true },
    });
    const finished = await poll(async () => {
      await runtime.runPending();
      const current = runtime.instanceStatus(waiting.id);
      if (current.status === "complete") return current;
      return null;
    });
    assert.deepEqual(finished.output, { approved: true });
  });

  test(`${label}: waitForEvent preserves Date timestamp across sleep, step completion, restart, legacy ISO, and rejects invalid timestamp`, async (t) => {
    if (!existsSync(kernelPath)) {
      t.skip("requires the built kernel (npm run build:core)");
      return;
    }
    const workDir = mkdtempSync(join(tmpdir(), "workflows-mbt-event-ts-"));
    const buildDir = mkdtempSync(join(tmpdir(), "workflows-mbt-bundles-"));
    t.after(() => {
      rmSync(workDir, { recursive: true, force: true });
      rmSync(buildDir, { recursive: true, force: true });
    });
    const mainFile = join(workDir, "index.mjs");
    const wranglerFile = join(workDir, "wrangler.jsonc");
    writeFileSync(
      mainFile,
      `export class EventReplayWorkflow {
  async run(event, step) {
    const ev = await step.waitForEvent("wait-approval", { type: "approved", timeout: "1 minute" });
    if (!(ev.timestamp instanceof Date)) {
      throw new Error("Expected Date timestamp on initial/replay, got " + typeof ev.timestamp);
    }
    const afterStep = await step.do("record-step", async () => ({
      ms: ev.timestamp.getTime(),
      isDate: ev.timestamp instanceof Date,
      payload: ev.payload,
    }));
    await step.sleep("pause-before-replay", "25 milliseconds");
    return {
      afterStepMs: afterStep.ms,
      afterStepIsDate: afterStep.isDate,
      replayIsDate: ev.timestamp instanceof Date,
      replayMs: ev.timestamp.getTime(),
      payload: ev.payload,
    };
  }
}
`,
    );
    writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: "event-ts-test",
        main: "index.mjs",
        workflows: [
          { name: "event-replay", binding: "EVENT_REPLAY", class_name: "EventReplayWorkflow" },
        ],
      }),
    );

    const config = loadProjectConfig(wranglerFile, { buildDir });
    const kernel = await loadKernel(kernelPath);
    const reopenable = makeStorage({ reopenable: true });
    const storage1 = reopenable.open();
    const runtime1 = new WorkflowRuntime({ config, kernel, storage: storage1, env: {} });
    await runtime1.prepare();

    // 1. Initial delivery + step.do + sleep + restart (fresh connection) + replay
    const instId = `${label}-evts-${Date.now()}`;
    await runtime1.trigger("event-replay", { id: instId, params: {} });
    assert.equal(runtime1.instanceStatus(instId).status, "waiting");
    const beforeSend = Date.now();
    await runtime1.sendEvent(instId, {
      type: "approved",
      payload: { ticket: 42, nested: { ok: true } },
    });
    const afterSend = Date.now();
    await runtime1.runPending();
    await runtime1.close();

    const storage2 = reopenable.open();
    const runtime2 = new WorkflowRuntime({ config, kernel, storage: storage2, env: {} });
    await runtime2.prepare();
    t.after(() => runtime2.close());
    const finished = await poll(async () => {
      await runtime2.runPending();
      const current = runtime2.instanceStatus(instId);
      if (current.status === "complete") return current;
      if (current.status === "errored") throw new Error(String(current.error));
      return null;
    });
    assert.equal(finished.output.afterStepIsDate, true);
    assert.equal(finished.output.replayIsDate, true);
    assert.equal(finished.output.afterStepMs, finished.output.replayMs);
    assert.ok(finished.output.replayMs >= beforeSend && finished.output.replayMs <= afterSend);
    assert.deepEqual(finished.output.payload, { ticket: 42, nested: { ok: true } });

    // 2. Legacy ISO string timestamp stored in completed waitForEvent step replays as Date
    const legacyId = `${label}-evts-legacy-${Date.now()}`;
    const legacyIso = "2026-09-26T08:15:30.250Z";
    storage2.createInstance({ id: legacyId, workflowName: "event-replay", payload: "{}" });
    const waitIdentity = {
      instanceId: legacyId,
      stepKey: kernel.stepKey(legacyId, "waitForEvent", "wait-approval", 1),
      type: "waitForEvent",
      name: "wait-approval",
      count: 1,
    };
    storage2.ensureStep(waitIdentity, 1, "completed", JSON.stringify({ type: "approved" }), "approved");
    storage2.updateStep(waitIdentity, {
      state: "completed",
      output: encodeDurableValue({
        type: "approved",
        payload: { legacy: "iso" },
        timestamp: legacyIso,
      }),
      error: null,
      completed_at: Date.now(),
    });
    const legacyFinished = await poll(async () => {
      await runtime2.runPending();
      const current = runtime2.instanceStatus(legacyId);
      if (current.status === "complete") return current;
      if (current.status === "errored") throw new Error(String(current.error));
      return null;
    });
    assert.equal(legacyFinished.output.replayIsDate, true);
    assert.equal(legacyFinished.output.replayMs, Date.parse(legacyIso));
    assert.deepEqual(legacyFinished.output.payload, { legacy: "iso" });

    // 3. Invalid persisted timestamp fails deterministically
    const badId = `${label}-evts-bad-${Date.now()}`;
    storage2.createInstance({ id: badId, workflowName: "event-replay", payload: "{}" });
    const badIdentity = {
      instanceId: badId,
      stepKey: kernel.stepKey(badId, "waitForEvent", "wait-approval", 1),
      type: "waitForEvent",
      name: "wait-approval",
      count: 1,
    };
    storage2.ensureStep(badIdentity, 1, "completed", JSON.stringify({ type: "approved" }), "approved");
    storage2.updateStep(badIdentity, {
      state: "completed",
      output: encodeDurableValue({
        type: "approved",
        payload: {},
        timestamp: "not-a-timestamp",
      }),
      error: null,
      completed_at: Date.now(),
    });
    const badResult = await poll(async () => {
      await runtime2.runPending();
      const current = runtime2.instanceStatus(badId);
      if (current.status === "errored") return current;
      return null;
    });
    assert.match(
      typeof badResult.error === "string" ? badResult.error : (badResult.error?.message ?? JSON.stringify(badResult.error)),
      /Invalid persisted waitForEvent timestamp/,
    );
  });
}

storageContractTests("sqlite", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "workflows-mbt-sqlite-"));
  const storage = new SQLiteStorage(join(dir, "workflows.db"));
  t.after(() => storage.close());
  return storage;
});
runtimeTests("sqlite", (opts) => {
  const dir = mkdtempSync(join(tmpdir(), "workflows-mbt-sqlite-"));
  const dbPath = join(dir, "workflows.db");
  if (opts?.reopenable) return { open: () => new SQLiteStorage(dbPath) };
  return new SQLiteStorage(dbPath);
});

const pgUrl = process.env.WORKFLOWS_POSTGRES_URL;
if (pgUrl == null) {
  test(
    "postgres storage contract + runtime",
    { skip: "WORKFLOWS_POSTGRES_URL is not set" },
    () => {},
  );
} else {
  const pg = (await import("pg")).default;
  const admin = new pg.Client(pgUrl);
  await admin.connect();
  const schemas = [];
  let seq = 0;
  const openPostgres = (t, schema = null) => {
    schema ??= `wf_test_${Date.now().toString(36)}_${(seq += 1)}`;
    schemas.push(schema);
    const storage = new PostgresStorage(pgUrl, { schema });
    t.after(() => storage.close());
    return storage;
  };
  after(async () => {
    for (const schema of schemas) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    }
    await admin.end();
  });

  storageContractTests("postgres", openPostgres);
  runtimeTests("postgres", (opts) => {
    if (opts?.reopenable) {
      const schema = `wf_test_${Date.now().toString(36)}_${(seq += 1)}`;
      schemas.push(schema);
      return { open: () => new PostgresStorage(pgUrl, { schema }) };
    }
    return openPostgres({ after() {} });
  });

  test("postgres: concurrent executors cannot claim one instance", async (t) => {
    // Two separate connections to the same schema race the same claim.
    const shared = `wf_test_${Date.now().toString(36)}_race`;
    const first = openPostgres(t, shared);
    const second = openPostgres(t, shared);
    const workflow = {
      name: "race-wf",
      binding: "WF",
      className: "Race",
      main: "src/index.ts",
    };
    first.registerWorkflow(workflow);
    const instance = first.createInstance({
      id: `race-${Date.now()}`,
      workflowName: workflow.name,
      payload: "{}",
    });
    // Two separate connections race the same claim; exactly one wins.
    assert.equal(first.claimInstance(instance.id, "exec-a", 60_000), true);
    assert.equal(second.claimInstance(instance.id, "exec-b", 60_000), false);

    // Scheduled firing claims are also single-winner across connections.
    const scheduledTime = Math.floor(Date.now() / 60_000) * 60_000;
    const claim = { cron: "* * * * *", scheduledTime };
    const results = [
      first.claimScheduledInstance({
        id: `cf_a_${Date.now()}`, workflowName: workflow.name,
        payload: "{}", ...claim,
      }),
      second.claimScheduledInstance({
        id: `cf_b_${Date.now()}`, workflowName: workflow.name,
        payload: "{}", ...claim,
      }),
    ];
    assert.deepEqual(
      results.map((result) => result.created).sort(),
      [false, true],
    );
    assert.equal(
      first.listInstances(workflow.name).rows.filter(
        (row) => row.schedule_cron != null,
      ).length,
      1,
    );
  });
}
