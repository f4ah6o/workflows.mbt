# Portable runtime P2: Browser JS and Wasm GC with IndexedDB

Status: open
Model: GPT-6
Created: 2026-12-02
Updated: 2026-12-02
Branch: feat/portable-runtime-browser
Kind: host implementation

## Overview

Run a portable MoonBit workflow in a dedicated worker against IndexedDB. Use one driver and storage contract across the JS and Wasm GC artifacts.

## Scope

1. Implement async revision/epoch commit including state, inbox, journal, timers and outbox. Negotiate browser storage and Wasm capabilities. Prove JS first, then Wasm GC via a versioned ABI.
2. Implement deadline catch-up, local event admission, cancellation token handling, history cursors and multi-tab owner reclaim. Provide visible diagnostics for missing definitions, quota and unsupported environment.
3. Keep OPFS, always-on background delivery and Cloudflare source import outside the browser profile.

## Acceptance

1. Run shared portable fixtures in real Chromium for both JS and Wasm GC. Report Safari/Firefox results separately, including unsupported Wasm capabilities. Inspect static bundle graph and run with no Node polyfill or runtime backend calls.
2. Terminate or reload a worker while waiting, then reopen into overdue timer completion with one committed transition. Use two tabs to show a previous claim cannot commit after reclaim.
3. Abort a transaction and deny storage using fault injection. Confirm the app reports failure and state/history/effects remain consistent. Capture portable trace equivalence to Node and native when those fixtures are available.

## Dependencies

Requires [portable core](20261202-portable-runtime-core.md) and the portable program/action ABI from the [native issue](20261202-portable-runtime-native.md). Can start IndexedDB/ABI contract tests while native acceptance runs. Enables [BPMN integration](20261202-portable-runtime-bpmn.md).
