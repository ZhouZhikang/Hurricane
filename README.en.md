# Hurricane · AI Company Workbench

[English](README.en.md) · [简体中文](README.md) · [MIT License](LICENSE)

Hurricane is a locally hosted AI company workbench. It represents an organization as a tree of people: a CEO, department leads, sub-department leads, and AI employees. Send a message to any employee and they can either answer directly or ask their direct reports for help. Work is delegated down the tree, executed at each level, and summarized back up.

Hurricane is not a fixed workflow engine. Every employee has a role, a system prompt, Skills, knowledge, and task context, while the whole workspace shares one global execution engine. Organization, tasks, capability assignments, and knowledge are stored locally and synchronized to the UI over SSE.

## Highlights

- **Tree-shaped organization** — Expandable org tree from the CEO through departments and employees, with search, add/edit, and task assignment for any member.
- **Traceable task chains** — Employees with reports decide whether to delegate and may delegate only to their direct reports. The task center shows every assignment, owner, status, and report count, plus the input and output of each node.
- **Employee-specific system prompts** — A multi-line "Responsibilities / System prompt" field (up to 8,000 characters) defines what a member can do, how they work, and their delivery standards and boundaries. It is provided on every task.
- **One global execution engine** — The engine is a workspace-level setting. Hurricane detects local agents at initialization; choose one "Preferred Agent" and "Model" for the whole workspace. DeepSeek Harness, Codex, Claude Code, Gemini CLI, and OpenCode can be detected; Codex and Claude Code can execute tasks in this version.
- **Capability configuration** — Skills and knowledge can be global or personal. MCP and CLI are shared by everyone. A member profile in the org chart links directly to that member's Skills, knowledge, and task composer.
- **Public capability markets** — Live queries against Skills.sh for Skills, the official MCP Registry for MCP servers, and Homebrew for CLIs. Ant ToolCenter and `atc` are no longer required.
- **Knowledge and live collaboration** — Manual notes, Markdown uploads, and Yuque document sync. Task progress, organization changes, and conversations are streamed over SSE.
- **Local-first** — Data lives in a local JSON file; the UI follows the system light/dark appearance; tasks run through locally authenticated Agent CLIs, without storing account keys in Hurricane.

## Screenshots

| Initial workspace | Organization |
| --- | --- |
| ![Initial workspace overview](docs/screenshots/first-run-overview.png) | ![Organization chart](docs/screenshots/first-run-org.png) |

| Task center | Capability markets |
| --- | --- |
| ![Task center](docs/screenshots/first-run-tasks.png) | ![Capability markets](docs/screenshots/first-run-markets.png) |

| Execution engines | Knowledge base |
| --- | --- |
| ![Execution engines](docs/screenshots/first-run-engines.png) | ![Knowledge base](docs/screenshots/first-run-knowledge.png) |

## Quick start

Requires Node.js 22+ and npm.

```bash
git clone https://github.com/ZhouZhikang/Hurricane.git
cd Hurricane
npm ci
npm run dev
```

- Frontend: http://127.0.0.1:5173
- API: http://127.0.0.1:8787
- Data file: `data/company.json` (override with `HURRICANE_DATA_FILE`)

Production build:

```bash
npm run build
npm start
```

In production, Express serves both the API and the built `dist/` frontend at http://127.0.0.1:8787.

To execute real tasks, install and sign in to **Codex** or **Claude Code** on the machine running the server. You do not need to sign in just to explore the UI or build an organization. Open **Execution Engine** to inspect detection and choose the global engine and model; quota is provided by the local Agent account.

Run tests:

```bash
npm test
```

### LAN access

`npm run dev` and `npm start` enable the LAN entry point by default. Each start generates a new URL containing `/open/` and a random credential. Development uses port 5173; production uses 8787 by default (override with `PORT`). Local addresses need no credential.

Hurricane prefers a Cloud IDE domain that resolves to a local network interface, otherwise the first private IPv4 address. **Use it only on a trusted network**: anyone holding the link can view and modify the workspace and may send model requests using the machine's accounts and quota. Do not share the link or startup logs. Set `HURRICANE_LAN=0` to disable LAN access.

## Initial state (schema 7)

- The company is called "未命名公司" and has one placeholder CEO, "待任命的 CEO", with the title "首席执行官" and responsibility for "全公司".
- **0** departments, sub-departments, employees, goals/tasks, events, installed Skills, MCP servers, CLIs, or knowledge entries. No demo data is seeded in catalogs or markets either.
- Change the company name and tagline from the **Company info** button at the top right of the Overview page, or call `PATCH /api/company`.
- **Assign task** works from any member; the initial CEO can also answer directly without reports.
- Public sources are queried only when you first open a market or catalog page.
- Resetting the workspace clears members, tasks, Skills, MCP servers, CLIs, knowledge, and conversations, returning to the initial state above. You can also call `POST /api/reset`. In-progress tasks are marked as failed when the API restarts and can be resent.
- A migration creates a timestamped backup beside the data file. Schema 6 → 7 removes the old Ant ToolCenter markets, catalogs, and assignments; older schemas also drop sample markets. Members, tasks, and knowledge are preserved where possible.

## How it works

### Organization

- The org tree supports expand/collapse, search, adding and editing members, and viewing member profiles.
- The CEO is responsible for the whole company; leads manage their department or sub-department; employees without reports have no department responsibility. The CEO's direct reports are first-level department leads; their reports are sub-department leads.
- When adding an employee you only need a name and title. The first time a regular employee gets a report, you must give that employee a department; new employees are placed under their manager's department.
- Use **Edit profile** in a member profile to maintain the employee's **Responsibilities / System prompt**. This is a multi-line field of up to 8,000 characters defining what the member can do, how they work, and their delivery standards and boundaries. It is supplied when they work on or summarize tasks; the tree and profile show a preview only.
- Members show "Busy" while planning, executing, or summarizing tasks, and "Idle" otherwise.

### Capabilities and assignments

| Capability | Scope | Source / management |
| --- | --- | --- |
| **Skill** | Global or personal | Search Skills.sh, upload Markdown, or use a local catalog entry. Global Skills are available to everyone; personal Skills only to the selected member. |
| **MCP** | Global | Query the official MCP Registry; add or remove on the MCP page. Shared by everyone. |
| **CLI** | Global | Query popular engineering CLIs from Homebrew, or register one manually. Shared by everyone. |
| **Knowledge** | Global or personal | Write a note, upload Markdown, or sync a Yuque document. Global knowledge is visible to everyone; personal knowledge only to the selected member. |

- Select a member in the org chart; the **Capabilities** panel on the right links to that member's **Skill / Knowledge** settings. They can also be managed from the dedicated pages. Personal Skill and knowledge assignments are independent per member.
- MCP and CLI are workspace-wide; member profiles do not offer personal MCP/CLI assignments.
- Uploaded Skill text is stored in the workspace (one file up to 256 KB). Skills.sh Skill text is read without executing embedded scripts or changing the local environment.
- During a task, Hurricane passes relevant Skill instructions (up to 48,000 characters total, 16,000 per Skill), the 10 most recent knowledge entries (up to 6,000 characters each), and current task context to the model. Capabilities that are not globally installed or not available locally are not injected.
- The **Configured** view lists global and personal Skills and lets you remove personal assignments. Removing an assignment keeps an uploaded Skill available in the catalog.

### Tasks, delegation, and reporting

- Click **Assign task**, choose any member, and type a message. Enter sends; Shift + Enter adds a newline. You can also start from an org chart member profile.
- Sending a message creates a task and opens a conversation. A conversation has one root task; follow-up messages append to it. You can ask follow-up questions and watch collaboration progress. Closing the dialog does not stop the task; reopen it from the task center.
- The model receives up to the last 6 completed question/answer turns in the conversation, with 4,000 characters per question or answer. Tasks and subtasks use the global engine and model selected when the message was sent.
- **Automatic delegation** — An employee with reports receives the names, titles, responsibilities, and available Skill names of their direct reports during planning, and may decide whether and whom to ask for help. The system only allows delegation to direct reports and validates the target and task text.
- **Execution chain** — The task center's left column lists all tasks (running first), the number of active tasks, and the number of members currently working. The center shows an execution tree: who assigned which task to whom, each node's status, and its report count. The right panel shows the selected node's **input**, **output**, ancestor chain, and the reports received from direct reports. A chain bar at the top of the detail area lets you jump back to ancestor nodes.
- A subtask's assigned instruction becomes that member's input; the delegating manager should include any necessary background in it. After receiving reports, the manager makes another model call to synthesize the answer for the level above.
- At most 4 root tasks run at once; one conversation processes one message at a time. Failures or interruptions show their reason in the task center.

### Global execution engine

The execution engine is a workspace-level setting: all employees share one preferred Agent and one model.

- At startup, when opening **Execution Engine**, when clicking **Detect again**, or when changing the preferred engine, the server checks `PATH`, common install locations, NVM version directories, and CLIs bundled inside macOS applications (for example `dsh` inside DeepSeek Harness).
- Detectable agents are **DeepSeek Harness, Codex, Claude Code, Gemini CLI, and OpenCode**. In this version, **Codex** and **Claude Code** can actually execute tasks; the others are detected only and leave room for future extension.
- **Codex** can use MCP servers and CLIs installed globally in the workspace. Tasks run in a temporary directory, with only the workspace capabilities that are installed and available locally injected.
- **Claude Code** runs in plain-text mode with local tools disabled, so it does not call MCP or CLI. It still receives the employee prompt, Skills, and knowledge context.
- After a reset, Hurricane prefers a detected Codex, then Claude Code; if none is available it shows "Not detected" without overwriting the saved preference. Claude Code offers sonnet, opus, and haiku; Codex lists models visible in the local configuration.
- **Manual registration** only stores configuration; it neither executes the command in the form nor requests its API. Detection information lives only in memory. After changing the launching environment's `PATH`, restart the server from a new terminal.

### Public capability markets

The **Capabilities Market** queries three public sources live and no longer needs Ant ToolCenter or `atc`:

- **Skill — [Skills.sh](https://skills.sh/)**: a public community Skill directory. Keyword search; when the query is empty it shows popular `agent` Skills, 12 per page. Opening a detail view reads the original `SKILL.md`.
- **MCP — [official MCP Registry](https://registry.modelcontextprotocol.io/)**: only `active` and `isLatest` remote servers are shown. Installation records a reference to the remote address.
- **CLI — [Homebrew](https://formulae.brew.sh/)**: a curated set of popular engineering CLIs (git, gh, jq, ripgrep, and more), with formula search, descriptions, and versions.

Query results are cached only in server memory (up to 1,200 recent entries for validating assignments by ID) and are not written to the workspace. After a restart or entry expiry, refresh the catalog before assigning. Queries have timeouts, short retries, and sanitized errors. Skills.sh and Homebrew require internet access; failures show the reason and a retry button.

**Assigning is a workspace record, not installation or execution**: Hurricane does not download or run Skill scripts, change local MCP configuration, or run `brew install`. At task time it fetches the Skill text as needed and exposes globally installed, locally available MCP/CLI capabilities to Codex only.

Registering an "other market" is a local bookmark: only the URL is stored, and no remote catalog is read.

### Knowledge base

- Global and personal knowledge with create, read, search, and delete.
- Manual notes support Markdown uploads; Yuque sources can be synced by URL. Public documents can be read directly; private documents use a one-time token.
- Knowledge is provided to employees according to ownership: global knowledge to everyone, personal knowledge only to its member.

### Local data and live sync

- State lives in `data/company.json` with atomic writes; corrupted files are backed up first.
- `/api/stream` pushes full state and task snapshots over SSE, so task progress, organization changes, and conversations update live.
- The UI supports the system light/dark appearance and uses local fonts without relying on a CDN.

## Extension points

### 1. Execution engines

`server/local-agents.js` defines supported commands, detection rules, and model lists; `server/adapters/agent.js` performs the calls. `server/agent-tasks.js` assembles employee context, validates delegation, and summarizes reports. Supporting a new executable Agent requires extending detection, invocation arguments, and context handling in those places.

### 2. Capability markets

`server/adapters/marketplace.js` queries public catalogs with `fetch`:

- Skills.sh: `https://skills.sh/api/search` and `/api/download/...`
- Official MCP Registry: `https://registry.modelcontextprotocol.io/v0/servers`
- Homebrew: `https://formulae.brew.sh/api/formula/...`

Results are normalized to a shared catalog shape. Adding another source means adding a source adapter and its field mapping here.

### 3. Registering a new CLI

Click **New CLI** on the CLI page or call `POST /api/cli/catalog`:

```json
{ "name": "ffmpeg", "command": "ffmpeg -i", "category": "Media", "description": "Process audio and video files" }
```

The CLI appears in the catalog and is available to everyone. During tasks, a model may invoke registered CLIs found on the local `PATH`; if the executable is missing, Hurricane reports it as unavailable rather than pretending the call succeeded.

## Main API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/bootstrap` | Full state (schema 7) |
| GET | `/api/stream` | SSE state and task snapshots |
| POST | `/api/marketplaces/search` | Query public catalogs, e.g. `{"kind":"mcp","query":"github","page":1}`; `kind` is `mcp`, `skill`, or `cli` |
| POST | `/api/marketplaces/detail` | Fetch detail by `{ kind, catalogId }` |
| POST | `/api/reset` | Reset to a clean workspace |
| POST | `/api/nodes` | Add a member |
| PATCH | `/api/nodes/:id` | Edit a member and their responsibilities / prompt |
| PATCH | `/api/company` | Update company name and tagline |
| POST | `/api/tasks` | Send `{ message, nodeId?, threadId? }`; defaults to the CEO, and `threadId` continues that employee's conversation |
| POST | `/api/engine/detect` | Re-scan local Agents and return workspace state |
| POST | `/api/engine` | Save the global preferred Agent and model, `{ providerId, model? }` |
| POST | `/api/providers` | Register or configure a manual engine template |
| POST | `/api/skills/install` | Assign a Skill globally or personally |
| POST | `/api/skills/upload` | Upload and assign a Skill, `{ nodeId, filename, content, name? }` |
| POST | `/api/knowledge` | Add a manual or Yuque knowledge entry |
| POST | `/api/knowledge/:id/sync` | Re-sync a Yuque document |
| POST | `/api/mcp/install` · `/api/cli/install` | Add an MCP server or CLI for everyone, `{ catalogId }` |
| POST | `/api/cli/catalog` | Register a custom CLI |

See `server/index.js` for the remaining endpoints (member removal, knowledge, markets, uninstall, and so on).

## Project structure

```text
hurricane/
├─ server/
│  ├─ index.js             Express API, SSE, static hosting
│  ├─ local-agents.js      Local Agent detection, version checks, preference resolution
│  ├─ orchestrator.js      Tasks, status, threads, interruption recovery
│  ├─ agent-tasks.js       Employee prompts, context, delegation, summaries
│  ├─ capabilities.js      Effective global capabilities and assignments
│  ├─ seed.js              Clean initialization (schema 7), migrations, catalog presets
│  ├─ store.js             Local JSON persistence (atomic writes, corrupt-file backup)
│  └─ adapters/
│     ├─ agent.js          Model calls and Skill documents
│     ├─ marketplace.js    Skills.sh / MCP Registry / Homebrew
│     └─ yuque.js          Yuque document sync
├─ src/
│  ├─ App.tsx              Hash routing, sidebar, SSE, global state
│  ├─ pages/               Overview, org, tasks, Skill, MCP, CLI, knowledge, engines, markets
│  ├─ components/          Modal, GoalComposer, OrgTree, EventFeed, and other UI
│  ├─ lib/                 API wrapper, formatting, org index, capability calculations
│  ├─ styles.css           Base layout and components
│  ├─ terminal.css         Workbench and dark theme
│  ├─ light.css            System light appearance
│  └─ workbench.css        New workbench layout
└─ data/company.json       Runtime data
```

## Validation

- `npm test` uses isolated test data and covers engine detection, local Agents, catalog mapping, market queries and installs, organization and migrations, direct employee answers, delegation validation, summaries, follow-ups, and Yuque sync.
- `npm run build` runs the TypeScript check and Vite production build.
- When testing real models, use a separate `HURRICANE_DATA_FILE` and port so you do not modify the workspace in use.

## License

Hurricane is released under the **MIT License**. See [LICENSE](LICENSE).

Copyright (c) 2026 Hurricane contributors.
