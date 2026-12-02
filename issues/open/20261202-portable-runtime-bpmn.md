# Portable runtime P3: Reuse bpmn.mbt token transitions in a local BPMS

Status: open
Model: GPT-6
Created: 2026-12-02
Updated: 2026-12-02
Branch: feat/portable-runtime-bpmn
Kind: cross-repository integration
BPMN baseline: `main` @ `781105da00c4a223b801861a93b7d38b207ce894`

## Overview

Reuse the simulator's BPMN token semantics through one interpreter with complete explicit state and two drivers. The existing workbench keeps manual control. The durable driver uses the portable runtime's state/history/inbox/effect store.

## Scope

1. Extract frame, token allocation, join and boundary rules from `Simulator::step_selected` and `Simulator::trigger_boundary` in bpmn.mbt. Preserve existing simulator tests and diagnostics through an in-memory wrapper.
2. Roll out a definition-pinned process with a UserTask, parallel gateway, single-shot timer or correlated message and end. Commit work item changes, token marking and effects together. Add interrupting boundary timer after the cancellation-generation rule is verified.
3. Reject compensation and unsupported BPMN features with named diagnostics at deployment. Specify a separate versioned compensation profile before enabling handlers.

## Acceptance

1. Simulator and durable driver produce equivalent projected token traces under the same logical inputs. Horizon includes frame-scoped joins and stable token IDs after reload.
2. In the browser, suspend at a work item, reload, finish it once, then resume a timer or correlated event. Open a new definition version and prove a previously started instance resumes the earlier one. Missing version errors are visible.
3. A boundary timer cancels only the selected scope atomically. Late completion and duplicate messages cannot move the canceled branch. The application uses the shared worker/store and no Cloudflare-specific source runtime.

## Dependencies

Requires the [portable core](20261202-portable-runtime-core.md), [browser JS host](20261202-portable-runtime-browser.md), and corresponding interpreter extraction in bpmn.mbt. Native and Wasm GC parity extend the same fixture when the hosts are ready.
