# f4ah6o/workflows

This JavaScript-targeted MoonBit module provides the deterministic decision
functions used by [workflows.mbt](https://github.com/f4ah6o/workflows.mbt).
The foreign library in `src/core` exports JavaScript functions for step IDs,
retry delays, deadlines and replay. For example, `wf_step_key` derives a
stable key from the instance ID, step type, name and occurrence count.

The Node.js host supplies storage, scheduling, HTTP and callback execution.
For the complete local Cloudflare Workflows compatibility runtime, follow
the [host installation instructions](https://github.com/f4ah6o/workflows.mbt#readme).
This is an independent project.

The files in this Mooncakes module are licensed under Apache-2.0.
See LICENSE-MOONCAKES for the license text.
