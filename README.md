# Hurricane · AI Organization Workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [MIT License](LICENSE)

Hurricane is a locally hosted AI organization workbench. An organization can be a company, a department, or any other unit. It represents that organization as a tree of people: any member can have reports, and every member has the same capabilities. Send a message to any member and they can either answer directly or ask their direct reports for help. Work is delegated down the tree, executed at each level, and summarized back up.

Hurricane is not a fixed workflow engine. Every member has a role, a system prompt, Skills, and knowledge, while the whole workspace shares one global execution engine. Organization structure, tasks, capability assignments, and knowledge are stored locally and synchronized to the UI over SSE.

## Highlights

- **Tree-shaped organization** — Expandable org tree with search, add/edit, drag-and-drop reparenting, and an **Assign task** button directly on every member row. New organizations start with one ordinary member; there is no forced CEO node.
- **Traceable task chains** — Members with reports decide whether to delegate and may delegate only to their direct reports. The task center shows every assignment, owner, status, and report count, plus the input and output of each node.
- **Busy visibility** — A busy badge on the org tree can be clicked to see what that member is working on and their current task conversation.
- **Member-specific system prompts** — A multi-line "Responsibilities / System prompt" field (up to 8,000 characters) defines what a member can do, how they work, and their delivery standards and boundaries. It is provided on every task.
- **One global execution engine** — The engine is a workspace-level setting. Hurricane detects local agents at initialization; choose one "Preferred Agent" and "Model" for the whole workspace. DeepSeek Harness, Codex, Claude Code, Gemini CLI, and OpenCode can be detected; Codex and Claude Code can execute tasks in this version.
- **Capability configuration** — Skills and knowledge can be global or personal. MCP and CLI are shared by everyone. The member profile shows effective capabilities and links to Skill, MCP, CLI, and knowledge management.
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
The server only listens on the local `127.0.0.1` interface and does not expose external network entry points.

To execute real tasks, install and sign in to **Codex** or **Claude Code** on the machine running the server. You do not need to sign in just to explore the UI or build an organization. Open **Execution Engine** to inspect detection and choose the global engine and model; quota is provided by the local Agent account.

Run tests:

```bash
npm test
```

## Initial state (schema 8)

- The organization is called "未命名组织" and starts with one ordinary member, "新员工", with the title "普通员工", no reports, and no department. There is no special CEO role.
- **0** departments, goals/tasks, events, installed Skills, MCP servers, CLIs, or knowledge entries. Department counts come from non-empty department fields. No demo data is seeded in catalogs or markets either.
- Change the organization name and tagline from **Organization info** at the top of the Overview page, or call `PATCH /api/organization`.
- **Assign task** is available on every member row; the initial ordinary member can also answer directly without reports.
- Public sources are queried only when you first open a market or catalog page.
- Resetting the workspace clears members, tasks, Skills, MCP servers, CLIs, knowledge, and conversations, returning to the initial state above. You can also call `POST /api/reset`. In-progress tasks are marked as failed when the API restarts and can be resent.
- A migration creates a timestamped backup beside the data file. Schema 7 → 8 replaces company data with organization data, removes node types, turns the placeholder CEO into an ordinary member, and preserves membership, tasks, and knowledge. Schema 6 → 7 removes the old Ant ToolCenter markets, catalogs, and assignments; older schemas also drop sample markets.

## How it works

### Organization

- The org tree supports expand/collapse, search, adding and editing members, and viewing member profiles. Drag the grip handle to the left of a member onto another member to change their reporting line; moving a member to itself or a descendant is rejected.
- There is no fixed CEO node or node type. Every member looks and behaves the same way; structure comes only from the reporting line. Any member can have reports. The department field is optional and is used for grouping and overview counts, not permissions. New members inherit their manager's department when it is left blank.
- Adding a member only needs a name and title; department is optional.
- Use **Edit profile** in a member profile to maintain the employee's **Responsibilities / System prompt**. This is a multi-line field of up to 8,000 characters defining what the member can do, how they work, and their delivery standards and boundaries. It is supplied when they work on or summarize tasks; the tree and profile show a preview only.
- Members show "Busy" while planning, executing, or summarizing tasks, and "Idle" otherwise. Click a member's busy badge to open the current task conversation. Every org-tree row also has an **Assign task** button that opens the composer with that member preselected.

### Capabilities and assignments

| Capability | Scope | Source / management |
| --- | --- | --- |
| **Skill** | Global or personal | Search Skills.sh, upload Markdown, or use a local catalog entry. Global Skills are available to everyone; personal Skills only to the selected member. |
| **MCP** | Global | Query the official MCP Registry; add or remove on the MCP page. Shared by everyone. |
| **CLI** | Global | Query popular engineering CLIs from Homebrew, or register one manually. Shared by everyone. |
| **Knowledge** | Global or personal | Write a note, upload Markdown, or sync a Yuque document. Global knowledge is visible to everyone; personal knowledge only to the selected member. |

- Select a member in the org chart; the **Capabilities** panel on the right shows effective Skills, MCP servers, CLIs, and knowledge, and links to their management pages. Personal Skill and knowledge assignments are independent per member.
- MCP and CLI are workspace-wide; member profiles do not offer personal MCP/CLI assignments.
- Uploaded Skill text is stored in the workspace (one file up to 256 KB). Skills.sh Skill text is read without executing embedded scripts or changing the local environment.
- During a task, Hurricane passes relevant Skill instructions (up to 48,000 characters total, 16,000 per Skill), the 10 most recent knowledge entries (up to 6,000 characters each), and current task context to the model. Capabilities that are not globally installed or not available locally are not injected.
- The **Configured** view lists global and personal Skills and lets you remove personal assignments. Removing an assignment keeps an uploaded Skill available in the catalog.

### Tasks, delegation, and reporting

- Click **Assign task** on any org-tree member row (or in the top bar), choose any member, and type a message. Enter sends; Shift + Enter adds a newline.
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

- **Skill — [Skills.sh](https://skills.sh/)**: a public community Skill directory. Keyword search; when the query is empty it shows popular `agent` Skills, 20 per page, with further pages while the source has results. Opening a detail view reads the original `SKILL.md`.
- **MCP — [official MCP Registry](https://registry.modelcontextprotocol.io/)**: only `active` and `isLatest` remote servers are shown. Results follow the registry cursor across 20-item pages. Installation records a reference to the remote address.
- **CLI — [Homebrew](https://formulae.brew.sh/)**: a curated set of popular engineering CLIs (git, gh, jq, ripgrep, and more), 20 per page, with formula search, descriptions, and versions.

The pagination bar shows a total when the source exposes one (currently Homebrew) and continues to fetch next pages where the source supports it (Skills.sh and MCP).

Query results are cached only in server memory (up to 1,200 recent entries for validating assignments by ID) and are not written to the workspace. After a restart or entry expiry, refresh the catalog before assigning. Queries have timeouts, short retries, and sanitized errors. Skills.sh and Homebrew require internet access; failures show the reason and a retry button. If an individual Homebrew formula temporarily times out, the rest of the page is still shown with an inline notice instead of failing the whole page.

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
| GET | `/api/bootstrap` | Full state (schema 8) |
| GET | `/api/stream` | SSE state and task snapshots |
| POST | `/api/marketplaces/search` | Query public catalogs, e.g. `{"kind":"mcp","query":"github","page":1}`; `kind` is `mcp`, `skill`, or `cli` |
| POST | `/api/marketplaces/detail` | Fetch detail by `{ kind, catalogId }` |
| POST | `/api/reset` | Reset to a clean workspace |
| POST | `/api/nodes` | Add a member |
| PATCH | `/api/nodes/:id` | Edit a member and their responsibilities / prompt |
| PATCH | `/api/nodes/:id/parent` | Move a member under another member (`{ parentId }`; `null` makes them a root) |
| PATCH | `/api/organization` | Update organization name and tagline |
| POST | `/api/tasks` | Send `{ message, nodeId?, threadId? }`; defaults to the first root member, and `threadId` continues that member's conversation |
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
│  ├─ organization.js      Member creation, department fields, reparenting validation
│  ├─ seed.js              Clean initialization (schema 8), migrations, catalog presets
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
