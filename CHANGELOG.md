# SPIN change history

The [Mac download](https://github.com/claudiaclawdbot/spin/releases/tag/v4.1.0-beta.5) is **4.1.0 Beta 5**. The changes below are available separately in [draft PR #4](https://github.com/claudiaclawdbot/spin/pull/4). No newer Mac installer has been published.

## Unreleased · December 22, 2026

[Source preview guide](docs/BETA.md) · [Branch](https://github.com/claudiaclawdbot/spin/tree/beta/organizational-memory) · [Architecture](docs/ARCHITECTURE.md)

### SPIN Daily 5.0 Beta 1

- **Build 50015** saves project teams under **My plans** even when you have no starts left. Reopen one to refresh sources and check the team before dispatch.

- **Build 50014** lets a project team carry one reviewed lead excerpt into later briefs. Use **Brief & delegate** to inspect or remove it. The note stays within that project.
- Propose one text edit from a project or a completed result. Two separate accounts draft and review it. Daily can commit the verified change to a new local branch while preserving the checkout and staged work.
- Recover a verified draft after a reviewer interruption. Ask Navigator to open a named project in Cursor or show it in Finder without starting a model.
- **Build 50013** fixes a Cursor workspace trust error. Grok Build text requests use a fresh, private folder with tools restricted. Daily never grants workspace trust to the project for a text run.

- **Build 50012** distinguishes a missing Cursor subscription from a missing model. Daily recognizes standard effort variants and requests medium effort with Fast off when the client supports those settings.

- **Build 50011** adds project routing preferences and two or three specialist assignments under a project lead. The lead only starts after the specialist results pass review and the receipts and scope match.
- Grok Build text routing now checks the existing `cursor-agent` login for Pro and an eligible model before dispatch. An unconfirmed plan keeps the route unavailable. Desktop control still uses a manual handoff.

- **Build 50010** suggests a separate writer and reviewer for each assignment. Choose your preferred engineering, writing, planning and advisor accounts in **Agents & limits → Task routing**.
- Daily defaults to signed-in providers. OMP is an explicit choice. Grok Build text tasks use a separate browser login through the official CLI. Computer use remains a supervised handoff.
- Authorize one switch per task on a reported usage limit. The replacement reviewer can reuse a verified draft. See provider holds and starts in **Agents & limits** and the actual provider in review history.

- **Build 50009** adds dated project briefs, on-demand document excerpts and separate proposed assignments for idle projects. Navigator distinguishes reports older than 14 days from current work.
- Share a selected passage from an approved result with another project. Preview the receiving brief before starting either worker. Optional advisor summaries now include short progress reports when selected.
- Request a fresh status from an eligible OMP project with explicit confirmation. Paused floors stay paused. Navigator checks the job outcome and receipt before displaying a returned report.

- **Build 50008** adds a Navigator overview with project goals, changes since your last check and links to the next decision. Daily watches local queue changes while open without starting a model.
- Optional **Ask for advice…** previews at most 8 KiB including instructions and the question. A signed-in advisor can recommend priorities but cannot issue assignments.
- Opt into automatic filing on a review preview. Passing internal drafts with matching evidence and current briefs move to Completed. Review failures stay visible.
- **Build 50007** lets you edit a blocked draft locally without starting another agent. The card keeps the original draft and labels the correction separately. Feedback shows the round that produced it, even if the next round was blocked.
- New briefs respect explicit format and length requirements. Output-only requests no longer ask for a separate list of assumptions or next steps.
- **Build 50006** adds **Check usage** for signed-in Claude Code and Codex accounts. A slow account check offers **Recheck**. A provider limit holds only tasks using that provider and shows the reset time when available.
- Reuse a verified writer draft after a reviewer limit. Check the preview again, then resume one task or the remaining plan. Changed briefs require a new draft.
- Defer project folder access until needed, isolate Claude text sessions from user hooks, and keep workspace shortcuts readable on narrow windows. The Grok check now explains how to recover after a Mac permission change.
- **Build 50005** adds **Ask Navigator** and local answers about blockers, activity, next steps and pinned decisions. Reconnect a project in place if Git history needs folder access.
- Split named requests into up to six editable tasks. Preview each brief, save a plan, choose a writer and reviewer, then check results in one report. Follow up within the original project or save Markdown.
- Recheck ChatGPT and Claude.ai sign-ins before each CLI step. Reject outdated previews and insufficient starting budgets before dispatching a plan.
- Added a manual Grok Build screen-reading check and a separate Grok web destination. Updated the original desktop delegate to recognize the bundled Codex CLI and unified computer use plugin. A configured route still needs a live test.
- Build 50004 moves Navigator into Today. Open task details on demand, preview the suggested project and pins while typing, then delegate or hand off from the same view.
- Added bottom-bar setup for OMP, Codex and Claude Code, an agent recheck on return, and **Copy & open** for ChatGPT, Claude, Grok and Cursor. The user still pastes the brief and controls each run.
- Updated the Mac workspace and website tour to use the cap palette. Blue marks actions, green signals returned work, yellow marks waiting and red flags blockers.
- Introduced a flat, four-color propeller cap across the Daily window, Mac icon, [product site](https://claudiaclawdbot.github.io/spin/) and beta README. The interactive example follows a task from a chat excerpt to a reviewed handoff. The original SPIN for Mac keeps its own icon and installer.
- Fixed distorted 16- and 32-pixel Finder icons in the Daily Mac build.
- Added a separate [Mac companion window](docs/BETA.md#spin-daily-on-mac) with a local inbox, project memory, search, owner brief and review queue. The existing cmux app and its registry remain separate.
- Added manual handoffs for ongoing conversations and Cursor projects, plus bounded internal drafting with explicit writer and reviewer selection. The Mac runtime can locate the Codex CLI inside the ChatGPT bundle.
- Added a daily start limit, pause and stop controls, interruption recovery and review receipts. Mac validation builds a ZIP and checks the native bridge with a temporary profile.
- The preview requires a local Node installation. Automatic chat imports, unattended code changes and a notarized public installer are outside this beta.

### Navigator memory and goals

- Navigator receives a 16 KiB page of objectives, project summaries and recent reports. It can request a specific registered project's handoff and recent receipts when a decision needs more context.
- Goals persist across sessions. Jobs can carry a goal's success criterion. A recorded review is a human or agent assessment, not independent proof of the outcome.
- File changes can wake dispatch before the regular heartbeat. The model still runs only on relevant changes or its scheduled review.
- The optional source profile pins OMP 19.8.6 and its npm dependency graph. The Mac bundle retains its earlier runtime.

### Business missions

- A business assigns delivery and QA to separate registered projects. Each business can have one active internal drafting mission.
- QA checks a specific draft. A revision request returns the findings to delivery once. A second rejection or missing evidence blocks the mission for review.
- Navigator and the local dashboard show progress. The full report includes the draft, review findings and history. Acceptance grants no authority to publish, spend or contact anyone.

### Verification and remaining work

[Runtime CI](https://github.com/claudiaclawdbot/spin/actions/runs/50868967183) passed 82 tests, including an offline two-project correction and restart scenario. It used scripted workers with the real dispatcher. [OMP checks](https://github.com/claudiaclawdbot/spin/actions/runs/50868966925) passed on Linux and macOS. Live model sessions, cmux handoffs and a rebuilt Mac package still need validation.

## Published Mac betas

| Version | Main changes |
| --- | --- |
| [4.1.0 Beta 5](docs/releases/SPIN-4.1.0-beta.5.md) | Project-root isolation, explicit job outcomes and stronger owner approval checks |
| [4.1.0 Beta 4](docs/releases/SPIN-4.1.0-beta.4.md) | Action broker and tighter fallback controls |
| [4.1.0 Beta 3](docs/releases/SPIN-4.1.0-beta.3.md) | Visual coordination across isolated project workspaces |
