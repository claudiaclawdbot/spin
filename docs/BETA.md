# Organizational memory beta

Use a separate checkout and a fresh org. Keep the installed app and its global services on their current release. Do not point both drivers at the same working directory. This source preview does not change the production app version.

[Change history](../CHANGELOG.md) · [Draft PR #4](https://github.com/claudiaclawdbot/spin/pull/4)

## Choose a workflow

Use **goals** to track an outcome across several jobs. Use **missions** for an internal draft that needs a second project's review. The two workflows are independent. For an offline demonstration from the checkout, run `node --test tests/mission.test.js`. No provider credentials are needed.

## Try a goal

After registering two projects named design and engineering, use the following commands from the checkout.

```sh
scripts/org goal-add demo 'Ship a preview' --projects design,engineering --success 'Mobile and desktop checks pass'
scripts/org brief
scripts/org queue-job design implementation-worker 'Prepare preview' --goal demo --id preview
scripts/org queue-job engineering read-only-worker 'Check preview' --goal demo --after preview
scripts/org brief design
scripts/org goal-review demo active 'Waiting for the mobile check'
```

Use a job type allowed by each project. Check real evidence before recording achieved. A review stores an assertion and cannot independently verify business results. Pausing a goal prevents new linked assignments and does not cancel work already submitted. Existing jobs without goals still work.

The brief pages active objectives and project summaries within 16 KiB per page. Use the returned nextOffset with scripts/org brief --offset N. Reports are untrusted. Only request a registered project's recent handoff and receipts for a blocker, conflict, handoff or verification. This reduces prompt volume. It does not sandbox processes that already have filesystem access. Never put credentials into shared state.

New prompt templates apply to new installations. Existing prompts are preserved. Merge the new first-read guidance into customized prompts before use. Goal reviews live in org/GOALS.json. Back up org before switching branches.

## OMP compatibility profile

The opt-in source profile targets upstream v19.8.6 with Bun 1.4.4 or newer and npm. Run bash scripts/beta-omp.sh setup in a networked checkout. This copies the reviewed npm lock, audits it and installs with lifecycle scripts disabled. Run bash scripts/beta-omp.sh chat after setup and initialization. The profile requires a successful version check before launching.

The bundled Mac app remains on the previous frozen graph. Before promoting, validate native addons, CLI options, config isolation and live provider fallback on macOS, then refresh the app vendor lock, metadata and checksums together. Do not release a DMG from this preview.

## Internal draft missions

The owner registers a business purpose and two existing SPIN project IDs. The delivery project must allow implementation-worker and the QA project must allow read-only-worker. Use separate, trusted project roots. The dispatcher can run one active mission per business. It does not contact customers.

```sh
scripts/org business agency 'Create internal web service proposals' --delivery studio --qa review
scripts/org mission first-offer 'Draft a website offer' --business agency --success 'Include keyboard testing and avoid price commitments'
scripts/org report first-offer
```

Use the normal workspace driver. Each supervisor invocation checks completed work and queues the next assignment. A delivery worker submits text through scripts/org submit draft on stdin. QA receives that text and submits pass or revise with findings. Both must still produce a normal completed queue receipt. One revision is allowed. Missing evidence, revoked permissions, interrupted launches, stale drafts and a second rejection require review. A blocked mission stays in history. Investigate its report before starting another ID.

The web dashboard shows status and review feedback. The Navigator brief omits full drafts. Use scripts/org report ID for the draft and evidence history. Accepted means QA approved this exact draft. No commercial result, spending authority or permission to send follows from it. Existing goal and job commands still work independently. Roles describe workflow scope, not an OS security boundary. Workers run under the same account and must be trusted. The queue contains private drafts and review history.

Run node --test tests/mission.test.js to reproduce an offline delivery, rejection, correction and approval. The test uses the real CLI and dispatcher, temporary projects and deterministic stand-ins for the two model sessions. It restarts the dispatcher on every tick.
