# Whirlhouse for Mac

Whirlhouse combines the project inbox from SPIN Daily with split project workspaces. The propeller hat marks the new app. This is a local source preview for macOS 14 or later. Install Node.js 22 or newer and Apple’s command line tools. Quit SPIN Daily before opening it.

```sh
bash scripts/build-daily.sh --whirlhouse --test
open dist/Whirlhouse.app
```

The app uses a local ad hoc signature. Building it leaves the previous app bundles intact. Whirlhouse and Daily share the same local profile, lock, project registrations, work history and pause setting. For rollback, finish or stop active work, quit Whirlhouse and open Daily. Never open both on the same queue.

## Start small

1. Connect a folder with **+**. Write one task in Today. **Save note** stays local.
2. Open **Agents & limits** and check the connected accounts. Sign into Codex with ChatGPT or Claude Code with Claude.ai. Check any extra usage settings with your provider.
3. Choose **Ask or plan**. Inspect the project, selected text and team before you start. Specialist results feed the project lead. Open **Navigator** for pending decisions and review history.
4. For code, choose a committed file. The queue proposes a single replacement for review. A reviewed local branch leaves the checked-out files alone. Publishing and deployments require a separate release process.

## Work alongside an agent

With the original SPIN app installed, choose **Workspaces** and a project. Open a terminal or select an interactive agent. The second pane shows recent commits. Reopen a workspace to return to it. The terminal window uses SPIN’s original title bar. Interactive agents can access project files and tools under their own permissions. End a session in its terminal. Pausing the queue does not close interactive sessions.

For an existing task, choose **Hand off**, a project terminal and **Copy & open**. Paste the reviewed brief yourself. Use **Add result** to bring back evidence or blockers. Review any selected commit summaries before attaching them. Whirlhouse does not read terminal transcripts.

**Workspaces → Check access** uses a signed Codex installation with Computer Use. It covers the project list and asks Codex to read a fresh challenge in this window. It costs one model start. The check does not authorize other desktop actions.

## How routing works

Connect OMP through **Agents & limits** with ChatGPT. Whirlhouse keeps that login in its own private OMP profile. Codex assignments prefer the connected OMP route. If it cannot start, a signed-in direct Codex installation can take over. Both use the same subscription. Usage limits apply to both. A different account must review a file change. Grok Build stays out of automated assignments unless the plan explicitly confirms included usage.

A configured portfolio can rank enrolled assignments. **Run once** in Today lets a paused queue check one assignment, skip unnecessary work or return a reviewed proposal. The permission ends with that assignment or when the app closes. **Resume queue** enables background processing of eligible work. Waiting for a different subscription to reset is sometimes necessary. The queue does not invent new release permissions.

The profile remains under Application Support in SPIN Daily. The app reads SPIN’s project registry. It does not start the old dispatcher. Keep secrets out of notes, drafts and handoffs.
