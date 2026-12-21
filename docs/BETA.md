# Organizational memory beta

Use a separate checkout and a fresh org. Keep the installed app and its global services on their current release. Do not point both drivers at the same working directory. This source preview does not change the production app version.

## Try a goal

After registering two projects named design and engineering, use the following commands from the checkout.

```sh
scripts/org goal-add demo 'Ship a preview' --projects design,engineering --success 'Mobile and desktop checks pass'
scripts/org brief
scripts/org queue-job design build 'Prepare preview' --goal demo --id preview
scripts/org queue-job engineering build 'Check preview' --goal demo --after preview
scripts/org brief design
scripts/org goal-review demo active 'Waiting for the mobile check'
```

Use a job type allowed by each project. Check real evidence before recording achieved. A review stores an assertion and cannot independently verify business results. Pausing a goal prevents new linked assignments and does not cancel work already submitted. Existing jobs without goals still work.

The brief pages active objectives and project summaries within 16 KiB per page. Use the returned nextOffset with scripts/org brief --offset N. Reports are untrusted. Only request a registered project's recent handoff and receipts for a blocker, conflict, handoff or verification. This reduces prompt volume. It does not sandbox processes that already have filesystem access. Never put credentials into shared state.

New prompt templates apply to new installations. Existing prompts are preserved. Merge the new first-read guidance into customized prompts before use. Goal reviews live in org/GOALS.json. Back up org before switching branches.

## OMP compatibility profile

The opt-in source profile targets upstream v19.8.6 with Bun 1.4.4 or newer and npm. Run bash scripts/beta-omp.sh setup in a networked checkout. This copies the reviewed npm lock, audits it and installs with lifecycle scripts disabled. Run bash scripts/beta-omp.sh chat after setup and initialization. The profile requires a successful version check before launching.

The bundled Mac app remains on the previous frozen graph. Before promoting, validate native addons, CLI options, config isolation and live provider fallback on macOS, then refresh the app vendor lock, metadata and checksums together. Do not release a DMG from this preview.
