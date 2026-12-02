# Portable runtime P2: Execute a typed MoonBit workflow on native SQLite

Status: open
Model: GPT-6
Created: 2026-12-02
Updated: 2026-12-02
Branch: feat/portable-runtime-native
Kind: host implementation

## Overview

Use the pure runtime and an async-capable host contract with native SQLite. Introduce one portable program API and typed action registry without JavaScript callbacks. Keep PostgreSQL native support for a later proposal.

## Scope

1. Define a minimal portable program containing an action, timer and event wait. Persist the definition and action versions and use the existing shared decision engine.
2. Implement native claim/renew/release, revisioned commits, recovery and history. Link SQLite via native FFI. Register MoonBit action implementations and report missing versions/actions.
3. Add a portable fixture runner available to Node as a second consumer of the exact same core.

## Acceptance

1. Execute the workflow using a native executable with Node/npm absent from PATH. Show that only the intended linked dependencies are required at runtime.
2. Kill after a committed wait and after effect application before acknowledgement, reopen the same DB, and verify outcomes, redelivery key, stale result fencing and cursor continuity.
3. A duplicate keyed input and a transaction fault leave step advancement and history consistent. Native traces match the shared Node portable fixture on agreed observables.

## Dependencies

Requires [portable core](20261202-portable-runtime-core.md). The portable program and action ABI is shared with [browser hosts](20261202-portable-runtime-browser.md). Native PG and cross-host DB import are outside this issue.
