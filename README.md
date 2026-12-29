# DSH Workbench

**A local status, task and evidence console for DeepSeek Harness (DSH) — packaged as a single DSH Web client plugin.**

Long-running agent work gets hard to see: tasks move between sessions, "done" means different things to the executor and the reviewer, and the evidence lives in scattered files. DSH Workbench gives a project one neutral place to answer four questions:

1. **What is the agent doing right now?**
2. **Which tasks are blocked, and what is the next step?**
3. **What has actually been verified, and where is the evidence?**
4. **Which conversation is the active handoff target?**

It is domain-neutral: any software, research or operations project that uses DSH can use it. Everything is stored in a local SQLite file — no account, no network dependency and no telemetry.

> Status: **v0.2.0, early-stage experiment.** Single-user, local-only. Tested on Windows with DSH and Node 24. Interfaces and schema may change.

![Workbench overview: Harness status, projects, tasks, open issues and recent events](docs/images/overview.png)

*Overview rendered from the real `client.js` with demo seed data (static preview harness). The bridge shows "not connected" because the optional browser bridge is not running.*

## What it does

| | |
| --- | --- |
| **Overview dashboard** | Current agent phase, blocked work, open issues, project cards and a recent-event timeline. |
| **Task register with three independent axes** | `execution` (pending / in progress / blocked / done …), `acceptance` (not tested / PASS / FAIL / CONDITIONAL …) and `release` (not approved / approved / blocked). A process exit code can never silently become PASS. |
| **Evidence records** | A task can point at a file path plus a SHA-256 hash; every evidence entry is listed in its own view. Paths are references only and are never executed by the plugin. |
| **Confirmation-based conversation handoff** | Register multiple ChatGPT conversations, request a switch (which writes a Markdown handoff package), then explicitly confirm receipt. Exactly one conversation is active at a time. |
| **CLI for agents and maintainers** | A small argument-free, dependency-free command-line tool writes the same SQLite state, so a Harness agent (or you) can update status while it works. |
| **Backup / restore** | SQLite `VACUUM INTO` with an integrity check and an automatic pre-restore backup. |
| **Optional local browser bridge (not bundled)** | When a companion bridge service and Edge extension are present, the panel shows heartbeat, route and queued message status. Without them, the workbench and handoff flow still work entirely from the database. |

### Tasks view

![Task center: task cards with execution, acceptance and release badges, goals, acceptance criteria and results](docs/images/tasks.png)

*Task center, same sample data. The second task is intentionally blocked and shows a reference evidence path.*

### Evidence view

![Evidence report table with task, file path, SHA-256 and status](docs/images/evidence.png)

*Evidence and reports tab.*

## Use cases

### 1. Keep an agent's state out of the chat transcript

A Harness agent runs for hours across many turns. Before starting a new phase it writes:

```powershell
node bin\workbenchctl.mjs status --phase "tests" --doing "fixing retry logic" `
  --goal "all retry cases green" --next "rerun acceptance suite"
```

Open **DSH → Workbench → Overview** and the current phase, the goal and the next step are visible at a glance — independent of which conversation is currently on screen.

### 2. Separate "I ran it" from "it passed"

When an agent finishes a change, the task card carries three badges that cannot overwrite each other:

- `execution: done` — the agent stopped working;
- `acceptance: not_tested` — nobody has independently checked it;
- `release: not_approved` — it is not cleared to ship.

The reviewer later records `acceptance: pass` and attaches the report path and hash. This makes "a run finished with exit code 0" visibly different from "the work was accepted".

### 3. Hand over a long-running project to another conversation

1. Register the next ChatGPT conversation (title + link).
2. Press **Request switch** — the workbench writes `handoffs/handoff-….md` with the current status, tasks and blockers, and marks that conversation pending.
3. Paste the handoff into the target conversation.
4. Only after it confirms receipt, press **Confirm receipt and switch**.

Exactly one conversation is active, and switching never re-runs or rewrites task work.

## Install as a DSH plugin

Requirements:

- DeepSeek Harness with the Web client (this is a DSH bundle; it is not a standalone app).
- Node.js **>= 22.12** (uses the built-in `node:sqlite`; there are no npm runtime dependencies).
- Only Windows has been tested. The default data directory is `~/.dsh-workbench`; set `DSH_WORKBENCH_HOME` to use another directory.

Steps:

1. Clone or copy this repository to a local folder, e.g. `D:\tools\dsh-workbench`.
2. In DSH's plugin manager (or profile `package.json`), install it as a **local bundle** pointing at that folder. The package is named `dsh-workbench` and exports `.`, `./client`, `./locale/*.json` and `./icon`.
3. Make sure the bundle is listed in the profile's `dsh.profile.bundles`, then reload or restart DSH. A **Workbench** entry appears in the sidebar.
4. Optional: create demo data and print the state:

   ```powershell
   $env:DSH_WORKBENCH_HOME = "$env:USERPROFILE\.dsh-workbench"
   node bin\workbenchctl.mjs seed
   node bin\workbenchctl.mjs list
   ```

The plugin starts no external process. It reads and writes only the local data directory (SQLite database, handoffs, backups). When the optional bridge is present it talks to a companion service on `127.0.0.1:8765`; it stores no ChatGPT credentials and does not read account quota or settings.

## CLI quick reference

Run from the repository root after setting `DSH_WORKBENCH_HOME` if you want a non-default data directory.

```text
node bin\workbenchctl.mjs seed
node bin\workbenchctl.mjs list
node bin\workbenchctl.mjs status --phase <phase> --doing <what the agent is doing> --goal <goal> --blocker <blocker> --jobs <background jobs> --next <next step>
node bin\workbenchctl.mjs conv-add --title <title> --url <https://chatgpt.com/c/...> --notes <note>
node bin\workbenchctl.mjs switch <conversation-id>      # writes a handoff package, sets pending confirmation
node bin\workbenchctl.mjs confirm <conversation-id>     # only valid for the pending target
node bin\workbenchctl.mjs archive <conversation-id>
node bin\workbenchctl.mjs task-update WB-001 --execution done --acceptance conditional --release not_approved --result "summary" --evidence-path <path> --evidence-sha <sha256>
node bin\workbenchctl.mjs evidence-add E-001 WB-001 "Evidence title" "path\to\file"
node bin\workbenchctl.mjs backup
node bin\workbenchctl.mjs restore "$env:USERPROFILE\.dsh-workbench\backups\workbench-<stamp>.db"
```

Allowed values:

- execution: `pending` / `in_progress` / `paused` / `blocked` / `done` / `cancelled`
- acceptance: `not_tested` / `pass` / `fail` / `conditional` / `blocked` / `unknown`
- release approval: `not_approved` / `approved` / `blocked`

The same fields can be written through the plugin's local API (`/dsh-workbench/api/state`, `/status`, `/tasks`, `/conversations`, …) inside the authenticated DSH Web session.

## How it works

```text
DSH Web (React)
   │  client.js  → main panel + sidebar entry
   ▼
DSH host (index.js)
   │  /dsh-workbench/api/*  (state, status, tasks, conversations, bridge)
   ▼
lib/store.mjs ──► ~/.dsh-workbench/database/workbench.db   (SQLite, WAL)
                    ├─ handoffs/*.md   (generated handoff packages)
                    └─ backups/*.db    (VACUUM INTO snapshots)
```

| File | Role |
| --- | --- |
| `index.js` | DSH host plugin. Injects `webServer` and registers `/dsh-workbench` API routes (health/state/status/conversations/tasks/bridge/send). |
| `client.js` | DSH Web client plugin. Registers the `main` view and the `sidebar.panellist` entry using React from DSH's client module loader. |
| `lib/store.mjs` | SQLite schema and migrations, state machines, Markdown handoff generation, bridge snapshots, event log, backup/restore. |
| `bin/workbenchctl.mjs` | CLI for an agent or maintainer to write status, tasks, evidence and to back up/restore. |
| `package.json`, `cordis.patch.yml` | DSH bundle manifest and loader patch. |
| `locale/*.json`, `icon.svg` | Plugin metadata and sidebar icon. |
| `docs/DETAIL.md` | Longer design notes. |

Tables: `projects`, `tasks`, `conversations`, `handoffs`, `issues`, `evidence`, `events`, `harness_status`, plus `bridge_routes` and `bridge_messages` when the optional bridge is used. SQLite is the single source of truth; Markdown handoffs and evidence files are archival artifacts.

API routes are served under the DSH web server and scoped to the authenticated DSH session. They never expose arbitrary file contents.

## Tests

```powershell
node tests\acceptance.mjs
```

The suite creates a temporary data directory (it never touches your real data) and exercises the CLI as separate processes: seeding, conversation registration, switch request/confirm validation, atomic active-route switch, archiving rules, legacy schema migration, task state validation, evidence hashing, backup → modify → restore, persistence across restarts, and bridge message snapshots. **15/15 checks pass** on Node 24 with the DSH runtime used for development.

There is no CI configuration yet; the test is a single dependency-free script (Node >= 22.12).

## Limitations and security notes

- Single user, local only. No multi-user auth, encryption at rest, or network-exposure hardening. Do not expose DSH to an untrusted network and treat this console as a security boundary.
- The optional browser bridge is a prototype based on browser DOM automation, not an official API; it works with an already-open ChatGPT page and its selectors may break when that page changes. It is **not part of this repository**.
- Evidence records are references and hashes only. A recorded SHA-256 is not a signature and does not prove who produced the evidence.
- The UI, CLI messages, handoff packages and documentation are in English. The data model and API are language-neutral.
- This project is not affiliated with or endorsed by OpenAI, GitHub or DeepSeek. "ChatGPT", "DeepSeek" and "Harness" are trademarks of their respective owners.

## License

MIT — see [LICENSE](LICENSE).
