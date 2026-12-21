#!/usr/bin/env bash
# workspace-ceo-tick.sh — THE single top-level driver loop for the OMP workspace
# (cmux workspace:4 / surface:14). One loop, one place. Each tick it:
#
#   1. Renders org state for the visible cockpit pane.
#   2. Runs the queue dispatcher (omp-supervisor-once.sh): marks finished jobs,
#      dispatches queued AGENT_QUEUE.json jobs to project controller surfaces,
#      updates cmux status chips. This is how the CEO's staged work reaches
#      projects; projects report back via STATE/RECEIPTS/INBOX.
#   3. Invokes the Workspace CEO agent brain (workspace-ceo-agent.sh) — but only
#      when watched inputs changed since the last run, so idle ticks cost nothing.
#
# This REPLACES the old omp-supervisor-loop.sh (which looped + called a one-shot
# tick) and the per-project continuous loops. Run exactly one of these.

set -uo pipefail   # not -e: a single bad tick must not kill the loop

ROOT="${SPIN_ROOT:-${OMP_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}}"
source "$ROOT/scripts/lib/ceo-waterfall.sh"

# --- kill switch ----------------------------------------------------------
# If org/ceo/runs/STOP exists, the owner has paused the whole system. Refuse to
# run (and exit any loop that finds it appear). Remove the file to resume.
stop_if_requested() {
  if [[ -f "$CEO_RUN_DIR/STOP" ]]; then
    echo "[workspace-ceo-tick] STOP flag present ($CEO_RUN_DIR/STOP) — paused. Remove it to resume." >&2
    exit 0
  fi
}
stop_if_requested

# --- singleton guard ------------------------------------------------------
# Only one workspace CEO driver may run, no matter how it's launched (cmux
# surface, nohup daemon, or a stray re-run). This is the root-cause fix for the
# recurring duplicate-driver problem. If another live instance holds the lock,
# exit immediately.
LOCKFILE="$CEO_RUN_DIR/.workspace-ceo-tick.lock"
spin_lock_acquire "$LOCKFILE" "$ROOT/scripts/workspace-ceo-tick.sh"
lock_rc=$?
if (( lock_rc == 1 )); then
  OTHER_PID="$(spin_lock_read_pid "$LOCKFILE" 2>/dev/null || true)"
  echo "[workspace-ceo-tick] another driver is already running (PID ${OTHER_PID:-unknown}); exiting." >&2
  exit 0
elif (( lock_rc != 0 )); then
  echo "[workspace-ceo-tick] could not acquire singleton lock: $LOCKFILE" >&2
  exit 1
fi
LOCK_TOKEN="$SPIN_LOCK_OWNER_TOKEN"
trap 'spin_lock_release "$LOCKFILE" "$LOCK_TOKEN" >/dev/null 2>&1 || true' EXIT
trap 'exit 0' INT TERM

# Reconcile the visible board immediately after acquiring the driver lock. This
# prevents a restored cmux session from displaying pre-reboot process state while
# the lightweight status watcher is still starting.
bash "$ROOT/scripts/workspace-status.sh" >/dev/null 2>&1 || true

STATE="$ROOT/org/state.json"
QUEUE="$ROOT/org/AGENT_QUEUE.json"
INBOX="$ROOT/org/ceo/INBOX.md"
RUN_DIR="$CEO_RUN_DIR"
INTERVAL="${WORKSPACE_CEO_INTERVAL:-900}"          # 15 min between ticks
AGENT_HASH="$RUN_DIR/.workspace-ceo-agent.hash"    # content-hash gate for the brain
FORCE_EVERY="${WORKSPACE_CEO_FORCE_EVERY:-4}"       # force a brain run every N ticks

mkdir -p "$RUN_DIR"
TICK_COUNT=0; NEXT_FORCE=0

# Inputs whose SUBSTANTIVE content should wake the CEO brain. We deliberately do
# NOT watch AGENT_QUEUE.json (the dispatcher rewrites its timestamp every tick) or
# org/state.json (the brain writes it itself) — those cause self-triggering. The
# real "something happened" signals are INBOX (project reports), project STATE
# files, and HUMAN_QUEUE. content_changed() also strips volatile timestamp fields,
# so refresh scripts touching STATE.json don't falsely wake the brain.
watched_inputs() {
  echo "$ROOT/org/GOALS.json"
  echo "$ROOT/org/ceo/APPROVALS.md" "$INBOX" "$ROOT/org/HUMAN_QUEUE.md"
  local p; for p in "$ROOT"/org/projects/*/STATE.json; do echo "$p"; done
}

while true; do
  stop_if_requested
  bash "$ROOT/scripts/workspace-status.sh" >/dev/null 2>&1 || true
  if [[ -t 1 && -n "${TERM:-}" ]]; then
    clear
  fi
  echo "============================================================"
  echo "WORKSPACE CEO  |  $(date '+%Y-%m-%d %H:%M:%S %Z')   tick #$TICK_COUNT"
  echo "============================================================"
  echo

  # -- 1. Org state display ------------------------------------------------
  if [[ -f "$STATE" ]]; then
    node - "$STATE" <<'NODE' 2>/dev/null || echo "(state.json unreadable)"
const s = JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));
const isActive = status => {
  const value = String(status || '').toLowerCase();
  return value && !/^(candidate|inactive|complete(?:d)?|archived|paused|disabled)(?:$|-)/.test(value);
};
console.log(`Master: ${s.master_orchestrator?.name}  [${s.master_orchestrator?.status}]`);
console.log('Project orchestrators:');
for (const p of s.project_orchestrators || []) {
  if (!isActive(p.status)) continue;
  console.log(`  ${p.id}  [${p.status}]${p.cmux_workspace ? ' | '+p.cmux_workspace : ''}`);
}
const hq = s.human_queue || [];
if (hq.length) { console.log('\nHuman queue:'); hq.forEach(i => console.log(`  - ${i}`)); }
NODE
  fi
  echo
  if codex_is_blocked; then
    echo "Provider: claude (codex blocked until $(format_epoch "$(cat "$CEO_LOCKOUT_FILE")"))"
  else
    echo "Provider: $(select_provider true)  (codex available for project jobs)"
  fi
  echo; echo "Inbox (recent):"; tail -4 "$INBOX" 2>/dev/null | sed 's/^/  /' || echo "  (empty)"

  # -- 2. Queue dispatch + job lifecycle -----------------------------------
  echo; echo "[dispatch] running queue tick…"
  "$ROOT/scripts/omp-supervisor-once.sh" 2>&1 | sed 's/^/  /' || echo "  (dispatch tick failed)"
  stop_if_requested

  # -- 3. CEO agent brain (change-gated) -----------------------------------
  echo
  FORCE=0
  if (( FORCE_EVERY > 0 && SECONDS >= NEXT_FORCE )); then
    FORCE=1
    NEXT_FORCE=$((SECONDS + FORCE_EVERY * INTERVAL))
  fi
  # content_changed updates the hash as a side effect, so evaluate it once.
  inputs=()
  while IFS= read -r input; do inputs+=("$input"); done < <(watched_inputs)
  GATE_OPEN=1; content_changed "$AGENT_HASH" "${inputs[@]}" || GATE_OPEN=0
  if (( FORCE == 1 || GATE_OPEN == 1 )); then
    REASON=$([[ $FORCE == 1 ]] && echo "scheduled" || echo "content changed")
    echo "[ceo] invoking agent brain ($REASON)…"
    BRAIN_TIMEOUT="${WORKSPACE_CEO_BRAIN_TIMEOUT:-240}"
    run_with_timeout "$BRAIN_TIMEOUT" "$ROOT/scripts/workspace-ceo-agent.sh"; brc=$?
    if (( brc == 0 )); then
      echo "[ceo] agent run complete."
    elif (( brc == 124 || brc == 143 || brc == 137 )); then
      echo "[ceo] agent run TIMED OUT after ${BRAIN_TIMEOUT}s — killed, continuing loop."
    else
      echo "[ceo] agent run failed (rc=$brc; see org/ceo/runs/)."
    fi
  else
    echo "[ceo] no substantive input changes — skipping (free idle tick)."
  fi

  echo; echo "Latest CEO receipt:"
  LATEST="$(ls -t "$RUN_DIR"/workspace-ceo-agent-*.md 2>/dev/null | head -1)"
  [[ -n "$LATEST" ]] && tail -6 "$LATEST" | sed 's/^/  /' || echo "  (none yet)"

  echo; echo "Next tick on change or in ${INTERVAL}s  (Ctrl-C to stop)"
  stop_if_requested
  TICK_COUNT=$((TICK_COUNT + 1))
  node "$ROOT/scripts/lib/wake.js" "$ROOT/org" "$INTERVAL" || sleep "$INTERVAL"
done
