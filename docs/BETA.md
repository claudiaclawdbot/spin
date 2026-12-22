# Organizational memory beta

Use a separate checkout and a fresh org. Keep the installed app and its global services on their current release. Do not point both drivers at the same working directory. This source preview does not change the production app version.

[Change history](../CHANGELOG.md) · [Draft PR #4](https://github.com/claudiaclawdbot/spin/pull/4)

## SPIN Daily on Mac

Daily is the 5.0 Beta 1 companion window. It runs alongside the 4.1 app. Build it on macOS 14 or later with the Apple command line tools and Node.js 22 or newer in /usr/local/bin or /opt/homebrew/bin.

```sh
node --test tests/daily.test.js
bash scripts/build-daily.sh --test
open 'dist/SPIN Daily.app'
```

The build produces a ZIP and SHA-256 file in dist. The Mac compatibility job in [beta validation](https://github.com/claudiaclawdbot/spin/actions/workflows/beta-omp.yml) also builds the app. This is an ad-hoc signed development build. It has no Apple notarization or automatic updates. To keep it, copy SPIN Daily.app into your personal Applications folder. Leave SPIN.app in place.

### A first task

1. In **Today**, paste the useful part of a chat and pick a source. Daily previews the matching project and available pin count locally. Ambiguous names go to Inbox. Choose another project if needed. Use **Capture** (Cmd+Return) to save or **Delegate…** to save and preview a brief. Cmd+K searches saved work. Use the plus beside Projects for another local folder.
2. Open a card. Set an objective and acceptance criteria with Edit. Pin decisions you want other tasks in this project to use. New briefs include up to four recent pins of 800 characters each. Completed cards drop out of memory. A registered project can preview and attach a snapshot of its current handoff and recent receipts.
3. For a manual handoff, choose **Hand off…**. **Copy only** leaves the task unchanged. **Copy & track** marks it as handed off. **Copy & open** also opens ChatGPT, Claude or Grok in your browser, or the selected folder in Cursor. For OMP, copy into your existing session. Paste the brief yourself. **Add result** brings a reply back for review. Daily does not scrape, sync or send messages into existing chats.
4. For an internal draft, choose Review brief & delegate. Check the information and both providers before starting. The writer and reviewer run in separate sessions and can use the same account. The reviewer must return evidence. The coordinator can request one revision. A successful review still requires an owner decision to mark the task complete.
5. Navigator in **Today** puts reviews and blockers first. Select a task to open details and press Esc to return. **Needs you** lists all reviews and failures. **Owner brief** summarizes up to eight decisions and 25 projects. It contains cross-project excerpts. Review it before copying. Old floor alerts are read-only. Resolve them in the original workspace.

### Connect agents

Click the agent in the bottom bar. **Install** opens the tool's setup guide when its CLI is missing. **Sign in** and **Set up** open a bundled launcher in Terminal, separate from your project. Keep login codes in the provider's flow.

- **Codex** runs `codex login`. Choose ChatGPT sign-in.
- **Claude Code** runs `claude auth login --claudeai`. Complete the browser prompt.
- **OMP** opens a restricted interactive session. Enter `/login` to connect a provider and `/model` to check the selected model. Daily can verify CLI compatibility but cannot confirm the active OMP account.

Daily checks again when you return. If setup is still in progress, choose **Agents & limits → Recheck agents** when it finishes. The workspace shortcuts open ChatGPT, Claude, Grok or Cursor without copying a brief. Browser sign-in and CLI sign-in are separate.

### Resources and trust

The app checks installed CLIs. OMP runs first in the selector when compatible. The source checkout can use its isolated OMP profile. The standalone window discovers the installed SPIN OMP or a local OMP binary. The 19.8.6 npm compatibility check below does not change the version in SPIN.app. Codex uses the ChatGPT app CLI when present and checks for ChatGPT login. Claude Code needs a local sign-in. Open Agents & limits to inspect versions or recheck after sign-in.

Capturing, searching and preparing a handoff do not start a model. A complete review takes two to four CLI starts. The default limit is eight per local calendar day, including failed starts. Zero disables new model runs. The counter cannot measure tokens, provider retries, dollar charges or subscription balances. OMP can use its configured routing. Verify the model, accounts and billing before use. Daily never silently retries a failed command with a different CLI.

Only one worker runs at once. Pause stops the next step. Stop cancels the selected task. Each step times out after five minutes. Closing the window stops the coordinator. Interrupted or queued work becomes blocked on the next launch and requires an explicit restart. Internal draft sessions use a separate working directory. OMP and Claude disable tools, while Codex uses its read-only sandbox. The CLIs run as the current user. Do not rely on prompts or project scoping for OS isolation. Provider configuration and account access stay with the local CLIs.

### Storage and rollback

The native window speaks JSON lines to `scripts/org daily` on a private pipe. There is no HTTP listener. Local state lives under `~/Library/Application Support/SPIN Daily`. The app locks the profile, writes daily.json atomically and keeps step receipts in org/jobs. Text is stored locally in plain form, including completed work. Keep secrets out of captures. The installed SPIN registry supplies existing repositories and floor summaries. Daily does not write to that registry or to those repositories.

Quit Daily before backing up the whole profile or restoring a copy. Keep the original until you have verified the restored work. To roll back, quit Daily and reopen the original SPIN application. Developers can set SPIN_DAILY_HOME to an empty private folder for isolated tests. The native smoke test opens a temporary profile and verifies that the window receives coordinator state. The offline tests use deterministic workers. Live provider behavior, notarization and migrations still need validation before a general release.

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
