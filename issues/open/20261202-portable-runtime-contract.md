# Portable runtime P0: Capture legacy transitions and define the commit contract

Status: open
Model: GPT-6
Created: 2026-12-02
Updated: 2026-12-02
Branch: test/portable-runtime-contract
Kind: compatibility evidence / contract
Baseline: `main` @ `dac416614f892e91a48b94b35444bdefe5ee5a36`

## Overview

Extend P0/P1 of the [existing roadmap](20261010-runtime-ir-js-mbt-roadmap.md) with durable boundary fixtures and a shared transition/commit contract. Follow the [research](../../docs/research/host-independent-runtime.md) for the dependency and ownership analysis.

## Scope

1. Capture the Node contract against `ExecutionContext`, `WorkflowInstanceHandle`, and both SQL adapters. Include step identity/ordinal, stale attempts, event-vs-timeout priority, pause/terminate/restart, and rollback order.
2. Freeze versioned compatibility traces and at least one old SQLite fixture with sleeping, parallel, and rollback state. Include exact tagged values and streams.
3. Specify observed input, revision, lease fence, staged effect visibility, idempotency and crash outcomes. Set a separate profile for legacy input without a dedup key.
4. Classify pinned/latest/hosted evidence separately and document required runtimes. Coordinate acquisition and drift tracking with [upstream tracking](20260928-upstream-tracking-pipeline.md).

## Acceptance

1. Existing core, host, E2E, consumer, storage and pinned-oracle gates run on their supported environment. PG runs explicitly with a service and zero PG skips. A blocked oracle gives a blocked gate.
2. Race fixtures use deterministic barriers and assert selected event, resulting state, persisted attempt/history and process restart outcome. No undocumented gaps are assumed to be guaranteed.
3. Versioned contract states which writes share a transaction, which clocks are authoritative, and which cases can redeliver effects. Trace normalization lists each removed field and retains useful differences.

## Dependencies

None. Enables [portable core](20261202-portable-runtime-core.md).
