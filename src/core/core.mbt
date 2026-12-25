///|
/// Deterministic durable-execution decisions shared by every host operation.
/// OS I/O, SQLite calls, and JavaScript callback invocation deliberately live
/// outside this package; the host cannot override these state-machine rules.
#export_name("wf_step_key")
pub fn step_key(
  instance_id : String,
  step_type : String,
  name : String,
  count : Int32,
) -> String {
  instance_id + "/" + step_type + "/" + name + "/" + count.to_string()
}

///|
fn pow2(n : Int32) -> Int32 {
  if n <= 0 {
    1
  } else {
    2 * pow2(n - 1)
  }
}

///|
/// Compute the durable delay after a failed attempt. attempt is 1-origin and is
/// the attempt which just failed, so the first exponential retry uses base_ms.
#export_name("wf_retry_delay_ms")
pub fn retry_delay_ms(
  base_ms : Int32,
  attempt : Int32,
  backoff : String,
) -> Int32 {
  if base_ms < 0 {
    0
  } else if backoff == "linear" {
    base_ms * attempt
  } else if backoff == "exponential" {
    base_ms * pow2(attempt - 1)
  } else {
    base_ms
  }
}

///|
#export_name("wf_default_retry_limit")
pub fn default_retry_limit() -> Int32 {
  5
}

///|
#export_name("wf_default_retry_delay_ms")
pub fn default_retry_delay_ms() -> Int32 {
  10000
}

///|
#export_name("wf_default_step_timeout")
pub fn default_step_timeout() -> String {
  "10 minutes"
}

///|
#export_name("wf_default_wait_timeout_ms")
pub fn default_wait_timeout_ms() -> Int32 {
  86400000
}

///|
#export_name("wf_default_backoff")
pub fn default_backoff() -> String {
  "exponential"
}

///|
/// Only terminal completed steps replay their durable output without executing
/// user callback code again.
#export_name("wf_should_replay_output")
pub fn should_replay_output(state : String) -> Bool {
  state == "completed"
}

///|
/// A persisted deadline, not process uptime, decides whether a timer is ready.
#export_name("wf_deadline_ready")
pub fn deadline_ready(now_ms : Double, wake_at_ms : Double) -> Bool {
  now_ms >= wake_at_ms
}

///|
#export_name("wf_can_execute_instance")
pub fn can_execute_instance(status : String) -> Bool {
  status == "queued" ||
  status == "running" ||
  status == "waiting" ||
  status == "waitingForPause"
}

///|
/// Restart-from-step reuses every step that precedes the target ordinal.
#export_name("wf_reuse_before_restart")
pub fn reuse_before_restart(
  step_ordinal : Int32,
  target_ordinal : Int32,
) -> Bool {
  step_ordinal < target_ordinal
}

///|
/// Idempotency receipt check shared by durable hosts and BPMS command gateways.
/// Returns "accept" when no prior receipt exists, "replay" when the fingerprint
/// matches, or "conflict" when the same idempotency key is reused with a
/// different payload fingerprint.
#export_name("wf_check_receipt")
pub fn check_receipt(
  existing_fingerprint : String,
  incoming_fingerprint : String,
) -> String {
  if existing_fingerprint == "" {
    "accept"
  } else if existing_fingerprint == incoming_fingerprint {
    "replay"
  } else {
    "conflict"
  }
}

///|
/// Optimistic concurrency revision check. A negative expected_revision disables
/// the check; otherwise expected_revision must equal actual_revision.
#export_name("wf_check_revision")
pub fn check_revision(
  expected_revision : Int32,
  actual_revision : Int32,
) -> Bool {
  expected_revision < 0 || expected_revision == actual_revision
}

///|
/// Deterministic durable event delivery decision matching storage deadline
/// ordering (`created_at < deadline_ms`).
/// Returns "replay", "failed", "deliver", or "wait".
#export_name("wf_decide_event_delivery")
pub fn decide_event_delivery(
  step_state : String,
  event_created_at_ms : Double,
  deadline_ms : Double,
  has_event : Bool,
) -> String {
  if step_state == "completed" {
    "replay"
  } else if step_state == "failed" {
    "failed"
  } else if has_event && event_created_at_ms < deadline_ms {
    "deliver"
  } else {
    "wait"
  }
}

///|
/// Deterministic durable timer firing decision.
/// Returns "ignore" for non-waiting timers, "fire" when now_ms >= wake_at_ms,
/// or "wait" otherwise.
#export_name("wf_decide_timer")
pub fn decide_timer(
  now_ms : Double,
  wake_at_ms : Double,
  status : String,
) -> String {
  if status != "waiting" {
    "ignore"
  } else if deadline_ready(now_ms, wake_at_ms) {
    "fire"
  } else {
    "wait"
  }
}

///|
/// Deterministic retry decision after a failed attempt (1-origin).
/// Returns "fail" when non_retryable is true or attempt exceeds retry_limit,
/// or "retry" otherwise.
#export_name("wf_decide_retry")
pub fn decide_retry(
  attempt : Int32,
  retry_limit : Int32,
  non_retryable : Bool,
) -> String {
  if non_retryable || attempt > retry_limit {
    "fail"
  } else {
    "retry"
  }
}

///|
/// Deterministic recovery decision for durable execution instances after host
/// restart. Returns "skip", "wait", or "resume".
#export_name("wf_decide_recovery")
pub fn decide_recovery(
  status : String,
  has_due_timer : Bool,
  has_pending_event : Bool,
) -> String {
  if !can_execute_instance(status) {
    "skip"
  } else if status == "waiting" && !has_due_timer && !has_pending_event {
    "wait"
  } else {
    "resume"
  }
}
