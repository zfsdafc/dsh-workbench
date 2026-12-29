# DSH Workbench v0.2 — Details

A local engineering status console installed in the DeepSeek Harness web client. It is a single-user, local task and evidence console. Optional browser collaboration relies on a separate Chat Bridge service and an Edge extension, which are not part of this repository.

## Features

- Adds a **Workbench** entry to the left sidebar of DSH; the main panel contains Overview, My Status, Tasks, Handoffs, Issues and Evidence.
- Data is stored by default in `~/.dsh-workbench/database/workbench.db` (Windows: `C:\Users\<you>\.dsh-workbench\database\workbench.db`) using SQLite in WAL mode. Set `DSH_WORKBENCH_HOME` to change the data root.
- Tasks keep execution status, acceptance status and release approval separate. A process exit code of 0 does not by itself count as acceptance.
- GPT conversations can be registered, with only one active conversation at a time. A handoff package is generated on request, and the atomic switch happens only after the target conversation confirms receipt.
- If a Chat Bridge (`127.0.0.1:8765`) is running separately and the Edge extension is loaded, the workbench can show the bridge heartbeat, routes and messages; otherwise those panels simply show "not connected".
- Does not read ChatGPT quota, does not wake ChatGPT automatically, does not run commands and does not modify external files.

## Usage

- Click **Workbench** in the left sidebar of DSH.
- Use the CLI to update status, tasks and evidence (run from the repository root):

  ```powershell
  node bin\workbenchctl.mjs help
  node bin\workbenchctl.mjs seed      # create sample data on first use
  node bin\workbenchctl.mjs list
  ```

- Switching conversations: on **Handoffs**, request a switch and generate a handoff package. The active conversation changes only after the target conversation confirms receipt; a switch that was never requested or confirmed leaves the active conversation untouched.
- Run the tests: `node tests\acceptance.mjs` (uses a temporary data directory and never writes to your real data).

## Unverified Items and Limitations

- Verified only on Windows with the current DSH version; other DSH versions and operating systems are untested. DSH must reload the bundle before new host code is loaded.
- The browser bridge depends on the ChatGPT page DOM and is a prototype rather than an official API; page structure changes may break reply capture. The first load or a refresh skips existing history and captures only later new replies.
- Does not read quota and does not wake ChatGPT automatically; long-running operation, attachments and multi-account switching are not guaranteed.
- State is written externally (by an agent or a human) through the CLI/API; it is not probed automatically from processes.
- Acceptance: `tests/acceptance.mjs` contains 15 tests and all pass (generated `tests/artifacts/` are not committed).
