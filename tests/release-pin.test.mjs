// The release path must not depend on MoonBit's moving `latest` channel —
// the emergency artifact is only reproducible if it installs the toolchain
// bytes recorded in .moonbit-toolchain.json, verified by sha256.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

for (const workflow of ["ci", "compat-latest", "release"]) {
  test(workflow + " installs the verified MoonBit toolchain", () => {
    const yaml = readFileSync(join(root, ".github/workflows", workflow + ".yml"), "utf8");
    assert.match(yaml, /run: node scripts\/install-toolchain\.mjs/);
    assert.doesNotMatch(yaml, /setup-moonbit|version:\s*["']?latest/);
  });
}

test("toolchain pin file records immutable release assets with sha256", () => {
  const pin = JSON.parse(readFileSync(join(root, ".moonbit-toolchain.json"), "utf8"));
  assert.match(pin.release?.tag ?? "", /^toolchain\//);
  for (const field of ["moonAsset", "moonSha256", "coreAsset", "coreSha256"]) {
    assert.ok(pin.release?.[field], `pin.release.${field} required`);
  }
  assert.match(pin.release.moonSha256, /^[0-9a-f]{64}$/);
  assert.match(pin.release.coreSha256, /^[0-9a-f]{64}$/);
});
