// Run after compat:latest. Keep this separate from the Workflow probe matrix:
// the outbound service is a controlled sink, never a public network request.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { resultsDirFor } from "./candidate.mjs";
import { WorkerExecutionContext } from "../host/execution-context.mjs";

const candidate = JSON.parse(readFileSync(join(resultsDirFor(), "candidate-latest.json"), "utf8"));
const require = createRequire(join(candidate.installDir, "package.json"));
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const worker = {
  name: "address-test",
  modules: true,
  compatibilityDate: candidate.conditions.probesCompatibilityDate,
  serviceBindings: { TARGET: () => new Response("target") },
  outboundService: () => new Response("outbound"),
  script: `export default {
    async fetch(request, env, ctx) {
      const address = ctx.mapVirtualHost(env.TARGET, 8080);
      const response = await fetch("http://" + address + "/");
      return Response.json({ address, route: await response.text() });
    }
  }`,
};
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [worker] }));
try {
  const { address, route } = await (await mf.dispatchFetch("http://localhost")).json();
  const ctx = new WorkerExecutionContext({ config: { compatProfile: "latest" } });
  for (const host of [address, ctx.mapVirtualHost({ fetch() {} }, 8080)]) {
    assert.match(host, /^[a-f0-9]{32}\.workers\.alt:8080$/);
  }
  assert.equal(route, "outbound");
  console.log("mapVirtualHost address matched. Worker fetch reached the outbound sink.");
} finally {
  await mf.dispose();
}
