# Portable runtime P1: Move durable decisions into MoonBit under the Node host

Status: open
Model: GPT-6
Created: 2026-12-02
Updated: 2026-12-02
Branch: feat/portable-runtime-core
Kind: incremental implementation

## Overview

Introduce a pure transition contract and extend it behind the current Node APIs. Retain callback invocation, platform compatibility and driver I/O in the Node host. Keep SQL write atomicity during extraction.

## Scope

1. Extract replay/identity and attempt classification first. Move events and timers next, then cancellation, recovery, compensation and history rules. Use observed time and ordered inputs. Use shadow comparison during each extraction and remove the replaced decision path at cutover.
2. Introduce plan, effect and observation types with versioned ABI. Adapt Node DB operations behind the commit contract. Preserve old row keys, outputs and lease behavior until an explicitly tested schema or fencing change.
3. Leave JS Promise semantics, closure hydration, tracing and tagged JavaScript values in the compatibility adapter. Preserve public behavior, source imports, binaries and fixtures.

## Acceptance

1. Replay the semantic corpus through MoonBit JS, Wasm GC and native targets. Canonical traces agree. Build dependencies show no Node APIs for the pure core.
2. Old DB state resumes without re-running committed steps or losing stream outputs. Fault tests cover incomplete attempts, consume-and-advance, rollback recoverability and stale writers.
3. Current Node E2E, service-backed storage and pinned-oracle gates pass at each slice. Include new regression traces for observed policy moved from SQL or JS. Existing deliberately unsupported profiles retain diagnostics.

## Dependencies

Requires [P0 contract and evidence](20261202-portable-runtime-contract.md). Enables the [native](20261202-portable-runtime-native.md) and [browser](20261202-portable-runtime-browser.md) paths.
