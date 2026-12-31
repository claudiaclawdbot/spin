<div align="center">

<img src="docs/assets/spin-cap.svg" width="152" height="152" alt="Whirlhouse propeller cap">

# Whirlhouse

**One home for your AI crew.**

Ask what changed, split a goal into project briefs and review the results together.

**[Build the Mac preview](docs/WHIRLHOUSE.md)** · **[Explore the example](docs/index.html)** · **[Previous builds](CHANGELOG.md)**

</div>

## Whirlhouse 6.2.1 preview

Pick a project and describe the change. The CEO coordinates up to two projects at once. Each worker gets a private checkout, another subscription reviews the patch and you get a local Git branch with the checks and decision attached.

With a private observation service connected, **Today** also shows why the CEO chose a task or decided to wait. Follow the counts from assignment to release review and the first full week after a verified release.

The Mac app includes OMP, Node and a split terminal. Connect your subscriptions in Agents & limits. Quit SPIN Daily before opening Whirlhouse if you use the shared inbox. [Setup, access and current limits](docs/WHIRLHOUSE.md).

The sections below describe the earlier Daily and SPIN releases, which remain available separately.

## Daily 5.0 Beta 1

SPIN Daily is a local Mac companion for people working across multiple projects and AI tools. In **Today**, Navigator puts returned work and blockers first. Review a result, delegate a task or hand it off directly from the list. Details open when you select an item. **Owner brief** summarizes decisions across projects.

Open **Navigator** to see what changed across projects. Each row leads to a dated brief, the last completed result and the next decision. **Plan next steps** prepares separate assignments for idle projects. You can save a plan without starting a model.

Choose **Brief & delegate** to add up to two project documents to an assignment. To share a finding across projects, select one passage from an approved result. The receiving agent gets its own project notes and the passage you selected. [How to delegate with context](docs/BETA.md#brief-and-delegate).

Use **Delegate to a team…** to give two or three specialists separate briefs. A project lead combines their reviewed findings. You can remember up to 600 characters from the lead for future briefs in that project. Short on starts? Choose **Save team for later** and reopen it under **My plans**.

**Propose a file change…** turns a small, scoped request into a reviewed change on a new local Git branch. You select the file and see what the two accounts will receive. Daily leaves the checkout and staged edits alone. [How local changes work](docs/BETA.md#review-a-file-change).

Optional **Ask for advice…** previews the exact prompt, capped at 8 KiB. Progress summaries and completed result excerpts are opt-in. The advisor has no dispatch authority.

For routine internal drafts, check **Let Navigator file passing internal drafts** before starting a review. Verified results move to **Completed**. Review failures and manual replies stay visible. You can reopen the result and inspect the evidence. [How Navigator manages context](docs/BETA.md#manage-by-exception).

The original **SPIN for Mac** remains the OMP and cmux workspace. Each project has its own agent, context, job queue, handoffs and receipts. Navigator coordinates across those projects. The original runtime handles approvals and provider fallback. Daily can read registered projects and selected reports while keeping its own inbox and queue separate.

| When you want to… | In Daily |
| --- | --- |
| Check in without starting a model | Choose **What needs me?**, **What changed?** or **What’s next?**. Pick a project to see its recent local commits. |
| Keep an idea from a long chat | Paste an excerpt or import a text file. Check the suggested project and pin count, then press **⌘ Return**. |
| Stop repeating decisions | Pin a note to its project. A new brief can include four recent pins, up to 800 characters each. |
| Continue in another tool | Choose **Hand off…** and **Copy & open**. Paste the brief in ChatGPT, Claude, Grok or Cursor. Use **Add result** when the reply is ready. |
| Delegate across projects | Use **Ask Navigator** (⌘ J) to preview separate project briefs. **Save plan** keeps them local. Choose your writer and reviewer, then start reviews when ready. |
| Open a project | Ask Navigator to “Open Studio in Cursor” or “Show Studio in Finder” using the exact project name. These commands use zero agent starts. |
| Build on a result | **My plans** groups the results. Use **Follow up…** to carry the previous draft into another task for the same project. |
| Pick up tomorrow | Search with **⌘ K**, review **Needs you** or open the owner brief. |

Try “For Studio, draft a launch note and for Northwind, outline a welcome email” with your own connected project names. Check each assignment under **Preview briefs**. Navigator recognizes common questions and project names locally. You can edit its suggestions before any agent starts.

Daily imports only what you select. It does not sync chat histories. Capturing, searching and preparing a handoff use no model calls.

## Get SPIN Daily

**macOS 14.0 or later** · **Node.js 22+** in `/usr/local/bin` or `/opt/homebrew/bin`

- **Mac build** · Sign in to GitHub, open a successful [beta workflow run](https://github.com/claudiaclawdbot/spin/actions/workflows/beta-omp.yml?query=branch%3Abeta%2Forganizational-memory) and download **SPIN-Daily-macOS** under Artifacts. Builds expire after seven days.
- **Source build** · With Apple's command line tools installed, run the following in a new directory.

```sh
git clone --single-branch --branch beta/organizational-memory https://github.com/claudiaclawdbot/spin.git spin-daily &&
cd spin-daily &&
bash scripts/build-daily.sh --test &&
open 'dist/SPIN Daily.app'
```

This development build is ad-hoc signed and not Apple-notarized. Verify the checksum before opening a download. You can keep Daily alongside the original app. See the [setup and rollback guide](docs/BETA.md#spin-daily-on-mac) and [draft pull request](https://github.com/claudiaclawdbot/spin/pull/4).

### Delegate to a project team

Open **Navigator**, select a project and choose **Project routing** to override the workspace defaults. Choose **Delegate to a team** to split an objective into two or three specialist briefs. Each specialist gets a separate review. The project lead receives short verified reports and returns one reviewed draft. A blocked assignment surfaces in **Needs you**. Two specialists and one lead use at least six starts.

### Agents, limits and privacy

Sign in through the provider’s CLI. Daily looks for ChatGPT in Codex and Claude.ai in Claude Code. Grok Build text tasks use `cursor-agent` when it reports a browser login, Pro tier and a supported Grok model. Check the provider’s extra usage settings before starting. [Account setup and limits](docs/BETA.md#connect-agents).

Open **Agents & limits → Task routing** to choose a preferred writer for engineering, writing and planning. You can also choose a reviewer and optional Navigator advisor. Local rules suggest a team for each brief before you start. OMP stays off in Daily until you explicitly allow it. The original SPIN floors have their own provider configuration.

For a read-only desktop check, open **Agents & limits → Check Grok Build computer use…**. Daily copies a test prompt and opens the desktop app. Paste it in a new chat and return the observed label to Daily. Grok web is a separate manual handoff.

**On a usage limit** defaults to stopping with progress saved. You can authorize a single switch to another signed-in account per task. A verified draft goes straight to the replacement reviewer. Check remaining capacity with the provider and clear the hold in **Agents & limits** after a reset. Daily cannot cap provider overages.

A full draft and review normally takes two to four starts per task. The default is eight starts per local day, including failures. Set zero for manual handoffs only. This limit cannot cap tokens or charges. Interrupted work requires an explicit restart.

Daily stores plain files in `~/Library/Application Support/SPIN Daily`. Keep credentials out of notes. Inspect each brief before sharing it. Project scoping organizes context and does not isolate system permissions.

## Download SPIN For Mac

[SPIN for Mac 4.1.0 Beta 5](https://github.com/claudiaclawdbot/spin/releases/tag/v4.1.0-beta.5) is the original AI agent command center for Mac. It has a separate [installer and checksum guide](docs/INSTALL_MACOS.md). It requires Apple silicon, macOS 14.0 or later and an OMP provider account. This build is also ad-hoc signed and not Apple-notarized.

SPIN for Mac packages a SPIN-branded [cmux](https://github.com/manaflow-ai/cmux) workspace, [oh-my-pi](https://omp.sh) and the SPIN runtime. Use it for persistent project floors and supervised jobs.

<details>
<summary>See the original workspace and its operating controls</summary>

![SPIN 4.1 project floor and live board](docs/assets/spin-public-beta-demo.gif)

[Watch the video](docs/assets/spin-public-beta-demo.mp4) · [Release notes](docs/releases/SPIN-4.1.0-beta.5.md)

[![Mac bundle validation](https://github.com/claudiaclawdbot/spin/actions/workflows/macos-app.yml/badge.svg)](https://github.com/claudiaclawdbot/spin/actions/workflows/macos-app.yml)

## What Is Included

| Component | Purpose |
|---|---|
| **SPIN.app** | Native product shell, onboarding, health checks, updates, and workspace launch |
| **cmux-derived workspace** | Project tabs, terminals, boards, and socket control |
| **OMP/Pi** | Agent sessions, model selection, provider authentication, retry, and fallback |
| **SPIN runtime** | Project registry, delegation, approvals, queues, receipts, and supervision |

## Navigator And Project Workspaces

The Navigator stays above the project workspaces and owns cross-project state.
It can create projects, route work, refine handoffs, monitor execution, and
surface decisions that need attention.

Every project workspace has its own:

- repository and working directory;
- OMP session and model context;
- queue, status, and live board;
- handoff, inbox, and receipt history.

That separation keeps project-specific instructions and implementation details
from leaking into unrelated work.

## Model And Provider Routing

OMP is the primary agent and provider engine. SPIN writes a runtime overlay for:

- `modelRoles` for default, small, slow, planning, and task work;
- `modelProviderOrder` across authenticated providers;
- `retry.fallbackChains` for quota, rate, server, and network failures.

Configured lanes may include OpenAI Codex, Anthropic, OpenRouter, Gemini, or
local runtimes. Direct vendor CLIs are an outer fallback when OMP is unavailable,
times out, or fails before a session can start. They are not the primary
project-workspace path.

## Computer Use

When Codex Computer Use is installed, SPIN can delegate bounded desktop work to
the signed Codex CLI. Codex owns its supported plugin wrapper and native service
trust chain. SPIN keeps this integration explicit and testable:

```bash
spin doctor
spin computer-use probe
```

`spin doctor` reports configuration state. `spin computer-use probe` performs a
read-only live check before the desktop lane is treated as ready.

## Local Control And Approvals

SPIN runs with the permissions of the current macOS or Linux account. It is not
an operating-system sandbox. Provider credentials remain in OMP or the
provider's normal CLI configuration and should never be committed to a project.

The default action policy denies four categories of action:

1. External communication, including email, messages, forms, and public posts.
2. New spending, purchases, wallet transactions, or paid API usage.
3. Production deployment or release actions.
4. Protected branch pushes and protected repositories.

Local, reversible work can continue without interrupting the operator. For the
four categories above, `spin action` only runs exact commands and targets that
the owner enabled in `org/ACTION_POLICY.json`, and only under a short-lived,
one-shot owner lease. Execution rechecks the pinned executable, working
directory, and target, then passes only explicitly allowlisted environment
variables. Otherwise it records a structured request. Broker events and
receipts remain in local runtime state. This is a user-space control, not a
substitute for OS-level credential isolation.

## App Updates

SPIN verifies downloaded release artifacts before replacing app-owned code:

```bash
spin app-updates --check --candidate ~/Downloads/SPIN-<version>-macos-arm64.dmg
spin app-updates --install --yes --allow-test-builds \
  --candidate ~/Downloads/SPIN-<version>-macos-arm64.dmg
```

The updater checks compatibility metadata, preserves local runtime state,
creates a backup, and writes rollback metadata. The current beta does not fetch
or install releases automatically; download the candidate DMG first.

</details>

## Documentation

- [Daily beta and organizational memory](docs/BETA.md)
- [Change history](CHANGELOG.md)

- [Install SPIN for Mac](docs/INSTALL_MACOS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [App bundle and release verification](docs/APP_BUNDLE.md)
- [Security policy](SECURITY.md)
- [Upgrade and rollback](docs/UPGRADING.md)
- [Product roadmap](docs/ROADMAP.md)
- [macOS release process](docs/RELEASING_MACOS.md)

## Source And CLI Setup

<details>
<summary>Original SPIN runtime, commands and repository layout</summary>


The source lane supports Linux, headless operation, automation, debugging, app
development, and recovery. It is not required for the standard Mac install.

Requirements:

- macOS or Linux
- `bash` and `node`
- `omp`, or a supported direct fallback CLI on `PATH`
- `cmux` for the visual workspace outside the packaged Mac app

Install from source:

```bash
git clone https://github.com/claudiaclawdbot/spin.git ~/spin
cd ~/spin
./install.sh

spin init
spin
```

Bootstrap installer:

```bash
curl -fsSL https://raw.githubusercontent.com/claudiaclawdbot/spin/main/spin-bootstrap.sh | bash
```

Review remote scripts before running them. An offline single-file installer is
also available as [`spin-offline.sh`](spin-offline.sh).

### Source Updates

```bash
spin update --check
spin update --dry-run
spin update
spin version
```

The updater refuses to run over local edits or active project jobs, backs up
runtime state, fast-forwards the checkout, applies migrations, runs
`spin doctor`, and restores supervision.

### CLI Commands

```text
spin                 show projects, approvals, blockers, and recent activity
spin watch           open the live terminal dashboard
spin web             open the local browser control panel
spin approve "<x>"   approve a queued action
spin decline "<x>"   decline or hold a queued action
spin ask "<q>"       send an asynchronous request to the Navigator
spin delegate --wait <project> "<task>"
spin action status | check | request | execute
spin start | stop    start or pause the Navigator loop
spin up | down       launch or close project workspaces and services
spin service status  verify driver, board, and workspace supervision
spin doctor          run the system health check
```

The `org` CLI is the validated state-change interface used by agents and
automation:

```text
org queue-job <project> <type> "<description>" [--max-runtime SEC] [--resource-class normal|heavy]
org acknowledge-job <job-id> [--note "..."]
org set-handoff <project>
org set-state <project> --status S --next "..."
org escalate "<item>"
org process-approval <selection> <approve|decline|ask> --note "..."
org receipt
org inbox <project> "<message>"
org show
```

Every state-changing command validates input, acquires a lock, writes
atomically, and preserves append-only history where history matters.
Acknowledging a blocked or failed job removes it from the current attention
count while retaining the job and its result in queue history.

## Architecture

SPIN is intentionally composed from small, inspectable layers:

| Layer | Responsibility |
|---|---|
| SPIN for Mac / `spin` CLI | Product entry point and control surface |
| Navigator | Portfolio priorities, routing, approvals, and supervision |
| Project workspaces | One OMP orchestrator and context per repository |
| Workers | Bounded agent invocations for individual jobs |
| File-backed runtime | Queues, state, handoffs, inboxes, and receipts |

The runtime does not require a database or message broker. Shared state lives in
plain files under the SPIN runtime and changes through checked CLI operations.

Key reliability controls include duplicate-loop prevention, change-gated model
calls, provider benching, retry and fallback policy, job timeouts, append-only
receipts, and an explicit stop control.

## Repository Layout

```text
app/                  Daily window, Mac app shell, cmux configuration and bundle templates
agent/                OMP/Pi-derived agent runtime home
assets/branding/      SPIN product assets
docs/                 product, architecture, security, and release documentation
install.sh            source checkout installer
scripts/              runtime, health, update, release, and org CLIs
org/                  seed state for source installs and app runtimes
runtime/              runtime migration notes
```

</details>

## Acknowledgments

SPIN builds on [oh-my-pi](https://omp.sh),
[cmux](https://github.com/manaflow-ai/cmux),
[Ghostty](https://ghostty.org),
[OpenAI Codex](https://github.com/openai/codex),
[Claude Code](https://claude.com/claude-code),
[Gemini CLI](https://github.com/google-gemini/gemini-cli),
[Ollama](https://ollama.com), and [OpenRouter](https://openrouter.ai).

## License

SPIN source in this repository is available under the [MIT License](LICENSE).
Bundled and upstream components retain their own licenses and notices. Public
Mac release assets include the corresponding source required for the bundled
cmux-derived component.
