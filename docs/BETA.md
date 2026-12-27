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

### Run a bounded development queue

Daily is manual by default. A private portfolio plan opts the Mac into automatic assignments. Only install a plan you trust. An enabled plan authorizes sending the named tracked file and task to the signed-in approved subscription team. It can consume subscription quota and create local branches. There is no remote push, deployment, shell command or project test run in this workflow.

The local coordinator reads `portfolio.json` beside `daily.json` on account refresh and about once a minute while Daily is open. Use an owner-only regular file with mode 0600. Keep the legacy driver paused and resolve existing work first. Avoid adding customer data, credentials or private account details. The plan has these fields.

- Set `schema` to 1 and `enabled` to true. Set `executiveReview` to true to send project names, goals, tasks, holds, commit references and receipt counts to an available advisor for one decision brief per changed set of terminal results.
- Supply an ordered `projects` array with a unique registered `id`, exact absolute `dir`, display `name` and `goal` for every managed project. Use a `hold` string to exclude a project and show the reason. Unlisted registered projects are also excluded when a plan is present.
- An assignment needs a `task` identifier, `text` objective, `base` commit, relative `file` and repository-local `author` and `email` matching the registered GitHub no-reply identity. Only one assignment per project is active in a plan. Use a fresh task identifier and base for the next cycle.
- Omit `insert` for a general replacement. Inspect the reviewed proposal and choose **Create local branch** to proceed. For a narrow additive edit, set `insert` to the exact new fragment. After independent review, Daily checks that only this fragment and adjacent whitespace changed before automatically creating a local branch.

Open **Navigator** to pause new assignments, inspect results or view the **Owner brief**. Pause leaves the current assignment running. Use **Stop** on the card to interrupt it. A malformed review can be retried once from verified writer evidence. Check the resulting diff and run project-specific tests before release. The last report is saved to `portfolio-report.json`. Closing Daily stops monitoring. Interrupted work requires review on reopen.

### Discovery and subscription recovery

A local controller can call `scripts/lib/daily-discovery.js` to rank findings from a list of explicitly enrolled tracked files. Supply a pinned base and `discover` file list. The controller passes the resulting assignments to Daily through the private plan. Source checks cover error announcements, loading status, disclosure state and redundant icons. A match can justify a local review branch. It cannot approve a release.

For an exploratory task, set `scout` to true on a single-file assignment and omit `insert`. The first agent may decline or propose a concrete fix with a unique quotation from that file and an observable check. Only a proposal with matching evidence enters writing and independent review. The reviewed draft still needs a separate branch decision. Use a new goal and task identifier when the reviewed scope changes.

An ordered `providers` array opts managed cards into automatic quota recovery. The supported subscription keys are `codex`, `claude` and `grok`. The last stays on standby unless `grokIncludedOnlyConfirmed` is true and the Cursor Pro and model checks pass. Check that on-demand billing is disabled before enabling it. A CLI login cannot guarantee a billing ceiling. Keep paid API fallback off.

If a writer reaches a usage limit, Daily retries the same brief with an eligible writer and reserves a different reviewer. A reviewer handoff retains the exact draft and checks its receipt. When no independent team is available, Daily waits. Retry windows depend on the reported limit. Billing failures require manual resolution. Each provider gets at most two attempts per role and round. A general task failure, owner stop or changed scope never authorizes an automatic provider switch. Completed work and daily start counters persist across restarts.

### Manage by exception

1. Open **Navigator** in the sidebar or press **⌘ J** with an empty composer and Auto project selected. **Set goal** gives a project up to 180 characters of direction. That goal appears in its new worker briefs and in the advisor preview when the project is included.
2. The overview updates from Daily activity and checks the installed SPIN queue about once a minute while the window is running. It uses project names, goals, counts and links to the relevant task or floor. Open a row to inspect the underlying work. **Mark updates seen** saves a local checkpoint across restarts. It leaves unresolved work in **Needs you**.
3. For a second opinion, choose **Ask for advice…**. Choose one project or all, preview the exact prompt and select an available advisor. The 8 KiB limit includes instructions, question and summaries. Changed projects appear first. The preview shows omissions. Choose a single project to inspect one that did not fit. Each request uses one start on an idle queue. Only the latest recommendation is retained, and it cannot launch work.
4. For routine internal drafts, check **Let Navigator file passing internal drafts** on the review preview. This applies to that run only. Navigator checks the exact draft, both receipts and the current brief before filing it in **Completed**. Inspect or reopen it there. A failed review, changed goal, changed notes or missing evidence still needs attention. Filing cannot send, publish, deploy or authorize spending.

Keep the distinction between views in mind. The Mac dashboard holds full local cards for search. **Owner brief** contains excerpts, and **Plan report** can include complete drafts. Neither is supplied to the advisor. The advisor sees the text in its preview, including any details you type into a goal or question. Worker sessions use their own project briefs. Daily does not keep a model running in the background or synchronize open chat histories.

### Brief and delegate

Try “Catch me up on Studio” with your project name, then press **⌘ J**. You can also open **Brief & delegate** in Navigator. The brief shows the owner goal, a short excerpt from the last completed result and any registered project report. The report can contain a status, a goal, two blockers and a next action. Reports older than 14 days or with unreliable dates need confirmation. Older dated queue alerts are counted separately and stay available on the original floor.

1. Choose up to two sources. **Handoff** and **Receipts** read the end of the registered project records. **SPIN.md** and **README.md** read the beginning of a guide in the project folder. Daily reads these excerpts only when selected. Check for sensitive information before sharing.
2. Choose **Prepare assignment**, edit the task and preview the worker brief. The project stays fixed. Daily rechecks the report and selected excerpts before saving or starting. A saved plan retains that snapshot. Rebuild it if the evidence changes.
3. For a group of projects, **Plan next steps** proposes up to six separate assignments. It skips active floors and projects with unfinished Daily work. It allows at least two starts per review when possible. With fewer than two starts left, save the plan for later. A historical brief can help frame a question. A Daily text worker cannot verify the live repository from that brief.
4. To carry one decision into another project, open a passing draft or a manual reply you marked complete. Choose **Pass an excerpt to another project…**, select up to 800 characters and choose the destination. The handoff includes the source name and that exact passage. The destination supplies its own goal and pins.

**Include short progress reports** in **Ask for advice…** adds up to 650 characters per project, including possible excerpts from completed work. It starts off and shares no selected document files. The full preview still fits within 8 KiB.

**Request status…** is available on idle, unpaused OMP floors that allow a read-only worker. Confirming enqueues one fixed request on the installed SPIN queue and counts one Daily attempt. The floor needs its own running controller. Its provider, retries, permissions and possible API charges apply independently. Read-only describes the worker's assignment. The controller can update its records. Closing Daily leaves queued floor work in place. A completed job needs a matching outcome and receipt before Navigator displays its report. Check the original floor if evidence is missing.

For a local shortcut, type “Open Studio in Cursor”, “Open Studio in Grok Build” or “Show Studio in Finder” in Today and choose **Ask Navigator**. Use the exact connected project name. The first two open its folder in Cursor. The last reveals the folder in Finder. These commands send no prompt and use no starts.

### Review a file change

1. In **Navigator → Brief & delegate**, choose **Propose a file change…**. From a reviewed result, **Propose a file change from this result…** also includes up to 1,600 characters from that result. Describe one focused change.
2. Select one tracked source or documentation file in a standard local Git checkout. The current file and its staged version must match HEAD. The limit is 12 KiB of UTF-8 with LF line endings. Hidden paths, executables, links and some sensitive names are excluded. Check the full preview for private information. Pattern checks can miss secrets.
3. Choose two different signed-in accounts. A third account can take over once on a usage limit if you select it. The selected providers receive the file text, brief and relevant draft or feedback. Daily retains the input and review locally. The writer proposes one literal replacement. The reviewer checks the proposal against the original and the request.
4. Review the removed and added text and choose **Create local branch…**, or opt into branch creation on a passing review before starting. By default the result waits for you. Check the branch name and commit on the completed card. Daily does not switch branches, change staged work, push, merge or deploy.
5. A missing receipt, ambiguous match or changed checkout blocks delivery. Inspect the reason before retrying. For a stale file, close the old proposal and prepare a new one. Review the code and run the relevant project checks before merging. A model review cannot establish that the project builds.

### Plan work across projects

In **Today**, enter “For Studio, write a launch note and for Northwind, draft an email.” Replace the examples with the names of folders you connected. Press **⌘ J** or choose **Ask Navigator**.

1. Check the split and the project for every task. Add, remove or edit tasks before choosing **Preview briefs**. A plan holds up to six. If one task mentions multiple known projects, separate the requests first.
2. Expand each brief to check what will leave the Mac. **Save plan** stores it locally. **My plans** lets you reopen the plan and review open tasks later. Saved tasks use a fresh preview when you start them.
3. Choose a writer and reviewer. Daily prefers verified sign-ins and remembers your last available team. Check both selections before starting. A two-task plan needs at least four starts. Allow eight if both drafts need a revision.
4. Open **Plan report** to compare results and blockers. Save a Markdown copy or use **Follow up…** on a result. A follow-up can include up to 4,096 characters from the previous result in the same project. A combined report can contain information from several projects. Check it before sharing.

**What needs me?**, **What changed?** and **What’s next?** read local state without starting a model. Try “What did we decide about Studio?” for pinned notes. These are local rules for common questions. For other requests, expect an editable plan. **What changed?** can include the last four local Git commit subjects for one connected repository. If access times out, use **Reconnect folder…** and select the original repository. Preparing a draft from these subjects still requires a separate preview.

### A single task

1. In **Today**, paste the useful part of a chat and pick a source. Daily previews the matching project and available pin count locally. Ambiguous names go to Inbox. Choose another project if needed. Use **Capture** (Cmd+Return) to save one card or **Ask Navigator** for a plan. Cmd+K searches saved work. Use the plus beside Projects for another local folder.
2. Open a card. Set an objective and acceptance criteria with Edit. Pin decisions you want other tasks in this project to use. New briefs include up to four recent pins of 800 characters each. Completed cards drop out of memory. A registered project can preview and attach a snapshot of its current handoff and recent receipts.
3. For a manual handoff, choose **Hand off…**. **Copy only** leaves the task unchanged. **Copy & track** marks it as handed off. **Copy & open** also opens ChatGPT, Claude or Grok web in your browser, or the selected folder in Grok Build / Cursor. For OMP, copy into your existing session. Paste the brief yourself. **Add result** brings a reply back for review. Daily does not scrape, sync or send messages into existing chats.
4. For an internal draft, choose Review brief & delegate. Check the information and both providers before starting. The writer and reviewer run in separate sessions and can use the same account. The reviewer must return evidence. The coordinator can request one revision. Passing drafts wait for your decision by default. Optional filing is described above.
5. Navigator in **Today** puts reviews and blockers first. Select a task to open details and press Esc to return. **Needs you** lists all reviews and failures. **Owner brief** summarizes up to eight decisions and 25 projects. It contains cross-project excerpts. Review it before copying. Old floor alerts are read-only. Resolve them in the original workspace.

### Connect agents

Click the agent in the bottom bar. **Install** opens the tool's setup guide when its CLI is missing. **Sign in** and **Set up** open a bundled launcher in Terminal, separate from your project. Keep login codes in the provider's flow.

- **Codex** runs `codex login`. Choose ChatGPT sign-in.
- **Claude Code** runs `claude auth login --claudeai`. Complete the browser prompt.
- **Grok Build** uses the browser session of `cursor-agent`. If you need to sign in, the launcher runs `cursor-agent login`. Use the same account as the desktop editor. Daily does not copy credentials between CLIs. An existing separate Grok profile is left alone.
- **OMP** opens a restricted interactive session. Enter `/login` to connect a provider and `/model` to check the selected model. Daily can verify CLI compatibility but cannot confirm the active OMP account.

Daily checks again when you return. If setup is still in progress, choose **Agents & limits → Recheck agents** when it finishes. The workspace shortcuts open ChatGPT, Claude, Grok or Cursor without copying a brief. Browser sign-in and CLI sign-in are separate.

**Check plan** means Daily could not verify the Cursor tier. **Check models** means Pro was confirmed but no supported model was available. Run `cursor-agent about` and `cursor-agent models` to compare the account, tier and catalog. The automatic route requires Pro and a standard Grok 4.7, 4.6 or 4.5 identifier. It skips Auto, explicit Fast and Max variants, and paid API fallback. Clients advertising speed overrides receive medium effort and Fast off for a base ID. Older clients can apply their own default speed. Check the provider’s usage settings. If the tier is unknown or no supported model is listed, use **Hand off… → Grok Build** in the editor. Keep additional usage off in your provider settings. The CLI cannot reliably report every overage setting. Cursor may retain session history.

### Project teams

1. Choose **Navigator**, open a project and select **Project routing**. Assign the engineering, writing, planning, reviewer, lead and advisor roles, or leave them on **Default**. The workspace start limit and backup policy apply to every project.
2. Choose **Delegate to a team…** from the project brief or a single editable assignment. Set one objective and two or three specialist questions. Check the project goal, pins and any selected excerpts for each specialist. A specialist cannot see another specialist’s answer.
3. Choose **Preview briefs**. Check each writer, reviewer and backup. **Start team** reserves two starts per specialist plus two for the lead. Two specialists need six starts, three need eight. A revision needs another two starts. A failed attempt counts. The coordinator runs one step at a time.
4. Passing specialist reports are filed after the receipts and current brief match. The lead gets the project objective, its previewed notes and at most 160 characters of each assignment plus 800 characters of its answer. Navigator keeps specialist answers out of project summaries. The final draft goes to **Needs you** unless you chose automatic filing.
5. Use **Plan report** to inspect a blocker. Fix or rerun the affected specialist and mark a verified result complete before choosing **Review lead brief**. Changed context or missing evidence stops automatic delivery. **Stop team** cancels outstanding specialist work. Restarting the app never restarts an interrupted team.

**Save team for later** is available even with zero starts left. Find saved teams under **Today → My plans**. Daily saves the objective, assignments and document choices. Reopening refreshes project sources. Review the new preview and choose accounts before starting. A failed start check preserves the saved team. A successful start replaces it with a plan report. Saving never schedules an automatic launch.

To give the next team a starting point, enable automatic filing and **Remember the filed lead result** on the team preview. Alternatively, mark a reviewed lead result complete and choose **Use lead result in future briefs…**. New worker briefs in this project include up to 600 characters from one verified lead result. A new selection replaces the prior note. **Brief & delegate** shows the excerpt and its source. **Remove from briefs** leaves the original report and previous task snapshots intact.

### Task routing

Under **Agents & limits → Task routing**, choose a preferred account for each kind of work. Local rules suggest Codex for engineering and planning and Claude Code for writing. By default the second account reviews. A single available account can fill both roles. Grok text runs require a linked CLI and an explicit preference or selection. Choose an optional advisor for management questions. The advisor cannot start tasks and its quota failures never transfer an organization summary to another provider.

Try “Fix the Studio API bug and for Alpha draft a welcome email” with your folder names. Preview briefs to see each proposed team. The first task asks for a plan based on the brief. Ordinary tasks return text. Use **Propose a file change…** to prepare a local Git branch. For an interactive desktop request, save the task and use **Hand off…**. You control which data to paste and when to return the result.

The default profile uses signed-in accounts. **Allow manual OMP selection & floor reports** makes OMP available for explicit use. Its provider settings may involve API charges. Daily never chooses it as a backup. The original SPIN app’s project agents and supervisor keep their own settings and controls.

### Check Grok Build computer use

In **Agents & limits**, select **Check Grok Build computer use…**. Leave the window open, choose **Copy prompt & open Grok Build**, then paste the prompt into a fresh chat. The prompt asks the agent to read one visible label. It contains no project brief or answer. Paste the response into Daily and choose **Check reply**. This manual check compares the returned text. It cannot certify how the agent obtained it.

If the agent reports missing permissions, look for **Grok Build Computer Use** under Privacy & Security in System Settings. Depending on macOS, the controls may be named **Device Control and Data Access** (Accessibility) and **Screen & System Audio Recording**. These allow broad access to your Mac. Only enable them for a helper you trust. If both switches are on but the agent still reports denied access, save any work, quit Grok Build fully, reopen it and repeat the check in a new chat. You can always use a manual handoff without enabling desktop control. Manual Grok Build work runs outside Daily’s CLI counter and can use provider quota.

### Recover a blocked plan

If a draft needs changes and you want to finish it yourself, open the blocked card and choose **Edit draft locally**. Check the feedback, change the text and select **Save for review**. This uses zero starts. The original draft and verdict remain in **Review history**. The correction appears separately and becomes the result for follow-ups. Check it before selecting **Mark complete**.

**Signed in** confirms the CLI account. To check your remaining allowance, choose **Check usage** under **Agents & limits**. The link opens the provider’s own usage page. Daily cannot read the balance. If the sign-in check times out, choose **Recheck**.

Choose **On a usage limit** separately for each task. The default saves progress and stops. Pick the other selected account or name a backup to allow one switch for that assignment. **Suggest the other account as backup** preselects that option on future previews with two eligible accounts. The replacement receives the original project brief and any draft or review feedback. If both roles end up on the same provider after a switch, the result stays in your review queue.

Daily places a provider on hold when a call reports a usage limit. Unaffected work continues. A changed brief, missing evidence, insufficient starts or a second limit stops the affected assignment. Check the provider usage page, then choose **Allow again after reset**. Clearing the hold does not launch work. Open **Plan report → Review remaining tasks…** to resume. Daily never purchases credits. Provider overages and automatic top-ups are controlled by your account settings.

If the writer finished and the reviewer hit a limit or was interrupted, Daily checks the draft, writer receipt and original brief before offering a review-only retry. The previous failed check stays in the history. Changed project notes or instructions require a new draft. A revision may still need the selected writer and reviewer. A missing or inconsistent receipt stops the retry.

### Resources and trust

Daily loads project names from the registry without visiting each project directory. Opening a folder or reading Git history may still require macOS approval. The app checks installed CLIs. Codex and Claude Code require their respective ChatGPT and Claude.ai sign-ins. Daily checks the selected account route again before each step. The source checkout can use its isolated OMP profile. The standalone window discovers the installed SPIN OMP or a local OMP binary. The 19.8.6 npm compatibility check below does not change the version in SPIN.app. Codex uses the ChatGPT app CLI when present and checks for ChatGPT login. Open Agents & limits to inspect versions or recheck after sign-in.

Capturing, searching and preparing a handoff do not start a model. A normal review takes two to four CLI starts. A failed call followed by a permitted switch can add one. The default limit is eight per local calendar day, including failed starts. Zero disables new model runs. The counter cannot measure tokens, provider retries, dollar charges or subscription balances. OMP can use its configured routing. Verify the model, accounts and billing before use. Daily never silently retries a failed command with a different CLI.

Only one worker runs at once. Pause stops the next step. Stop cancels the selected task. Each step times out after five minutes. Closing the window stops the coordinator. Interrupted or queued work becomes blocked on the next launch and requires an explicit restart. Internal draft sessions use a separate working directory. For Grok Build, Daily grants workspace trust only to an empty private directory it created, uses sandboxed Ask mode with tool restrictions, then removes that directory. Cursor may retain its own history. OMP and Claude disable tools. The Claude draft sessions also exclude user hooks, skills and browser tools. Codex uses its read-only sandbox. The CLIs run as the current user. Do not rely on prompts or project scoping for OS isolation. Provider configuration and account access stay with the local CLIs.

### Storage and rollback

The native window speaks JSON lines to `scripts/org daily` on a private pipe. There is no HTTP listener. Local state lives under `~/Library/Application Support/SPIN Daily`. The app locks the profile, writes daily.json atomically and keeps step receipts in org/jobs. Text is stored locally in plain form, including completed work. Keep secrets out of captures. The installed SPIN registry supplies existing repositories and floor summaries. Daily leaves the registry unchanged. Creating a reviewed local branch writes Git objects and a new branch reference in the chosen repository. The current files, index and checked-out branch stay in place. An explicit floor request writes to the installed queue.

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

### Continuous company operation

An enabled private portfolio with `continuous: true` removes the local start ceiling for that profile. Daily keeps counting attempts, returns a null limit in reports, and restores the saved personal limit when the option is removed. Pause still stops dispatch. Account limits, separate reviewers, and project holds still apply. Daily revisits the plan every minute and refreshes account availability every 15 minutes. It waits when evidence or eligible work runs out.

Launch with `--continuous` to keep the coordinator running after closing its window. Click the Dock icon to reopen. Quit stops it.
