# Hurricane · AI 组织工作台

[English](README.md) · [简体中文](README.zh-CN.md) · [MIT License](LICENSE)

Hurricane 是一个可在本地运行的 AI 组织工作台。一个组织可以是一家公司、一个部门，或任何其他单位。它把组织做成一棵树：任意成员都可以有下属，所有成员拥有相同的能力。你给任意一位成员发一条消息，成员可以直接回答，也可以请直属下属协助；任务沿着组织树逐级拆解，执行结果再逐级汇总回来。

Hurricane 不做固定的工作流编排。每位成员都有自己的职责、系统提示词、Skill 和知识，同时所有成员共用工作区的一个全局执行引擎。组织架构、任务、能力分配与知识保存在本地，并通过 SSE 实时同步到界面。

## 核心特性

- **树形组织架构**：可展开的组织树支持搜索、添加与编辑成员、拖拽调整挂靠位置，并且每一行成员都有 **「布置任务」** 按钮。新组织从一位普通成员开始，没有强制的 CEO 节点。
- **可执行的任务链**：有下属的员工会根据任务自行判断是否委派，只能派给直属下属；收到汇报后再汇总答复。任务中心展示每次委派的链路、负责人、状态和汇报数，以及每个节点的输入与输出。
- **忙碌可见**：点击组织树里的「忙碌」标记，可以直接查看这位成员正在处理什么，以及当前任务的对话内容。
- **成员专属系统提示词**：添加或编辑成员时，可以用一段最多 8000 字的多行「职责 / 系统提示词」定义这位成员能做什么、如何工作、交付标准与边界。每次处理任务时都会收到这份指令。
- **全局执行引擎**：执行引擎是工作区级配置，初始化时检测本机 Agent，之后统一选择「首选 Agent」和「运行模型」。可检测 DeepSeek Harness、Codex、Claude Code、Gemini CLI 和 OpenCode；当前版本可实际执行的是 Codex 与 Claude Code。
- **能力配置**：Skill 与知识支持全局和个人作用域；MCP 与 CLI 全员共享。成员档案会显示已生效的能力，并提供 Skill、MCP、CLI、知识管理的入口。
- **公开能力市场**：能力市场实时查询三个公开来源：Skills.sh（Skill）、官方 MCP 注册表（MCP）、Homebrew（CLI），不再依赖 Ant ToolCenter 或 `atc`。
- **知识与实时协作**：支持手工知识、Markdown 上传和语雀文档同步；任务执行状态、组织变动和对话通过 SSE 实时推送。
- **本地优先**：数据以 JSON 保存在本机，界面跟随系统浅色 / 深色外观；任务由本机登录的 Agent CLI 执行，不保存账号密钥。

## 界面预览

| 初始工作区 | 组织架构 |
| --- | --- |
| ![初始工作区总览](docs/screenshots/first-run-overview.png) | ![组织架构](docs/screenshots/first-run-org.png) |

| 任务中心 | 能力市场 |
| --- | --- |
| ![任务中心](docs/screenshots/first-run-tasks.png) | ![能力市场](docs/screenshots/first-run-markets.png) |

| 执行引擎 | 知识库 |
| --- | --- |
| ![执行引擎](docs/screenshots/first-run-engines.png) | ![知识库](docs/screenshots/first-run-knowledge.png) |

## 快速开始

需要 Node.js 22+ 与 npm。

```bash
git clone https://github.com/ZhouZhikang/Hurricane.git
cd Hurricane
npm ci
npm run dev
```

- 前端：http://127.0.0.1:5173
- API：http://127.0.0.1:8787
- 数据文件：`data/company.json`，可用 `HURRICANE_DATA_FILE` 指定

生产构建：

```bash
npm run build
npm start
```

生产模式下，Express 在 http://127.0.0.1:8787 同时提供 API 和 `dist/` 前端。
服务只监听本机 `127.0.0.1`，不暴露外部网络入口。

要在工作区里实际执行任务，需要在运行服务的机器上安装并登录 **Codex** 或 **Claude Code**。只想查看界面、搭建组织不需要登录。进入「执行引擎」可以查看检测结果、选择全局引擎与模型；模型配额由本机 Agent 的账号决定。

运行测试：

```bash
npm test
```

## 初始状态（schema 8）

- 组织名为「未命名组织」，从一位普通成员「新员工」开始，职位「普通员工」，没有下属，也没有部门。没有特殊的 CEO 角色。
- **0** 个部门、目标 / 任务、动态、已安装 Skill、MCP、CLI 或知识。部门数来自成员非空的部门字段。目录和市场也不预置演示数据。
- 组织名称与标语在「组织总览」顶部的 **「组织信息」** 中修改，也可调用 `PATCH /api/organization`。
- 每一行成员都可以「布置任务」；初始普通成员没有下属时也会直接回答。
- 首次打开市场或目录页面时才会查询公开来源。
- 重置工作区会清空成员、任务、Skill、MCP、CLI、知识和对话，恢复上述初始状态；也可调用 `POST /api/reset`。API 服务重启时，未完成任务会被标记为失败并提示重新发起。
- 数据迁移会先在原数据文件旁生成带时间戳的备份。schema 7 → 8 会把 company 数据换成 organization，移除节点类型，把占位 CEO 改成普通成员，并保留成员关系、任务和知识。schema 6 → 7 会移除旧 Ant ToolCenter 的市场、目录与分配记录，更早的 schema 也会移除示例市场。

## 工作方式

### 组织与成员

- 组织树支持展开 / 收起、搜索、添加 / 编辑成员和查看成员档案。
- 拖拽成员左侧的手柄并放到另一位成员上，即可调整汇报关系；把成员挂到自己或自己的后代上会被拒绝。
- 没有固定的 CEO 节点或节点类型。每位成员看起来、用起来都一样，层级只来自汇报关系。任意成员都可以有下属。部门字段是可选的，用于分组和统计，不决定权限。添加成员时如果不填部门，就继承直属上级的部门。
- 添加成员时只需填写姓名和职位，部门可选。
- 在成员档案中点击 **「编辑资料」** 可维护员工专属的 **「职责 / 系统提示词」**。这是最多 8000 字的多行文本，用来定义该成员能做什么、工作方式、交付标准和边界。员工处理任务与汇总时会收到这份说明；组织树和档案中只显示摘要。
- 成员在拆解、执行或汇总任务时显示「忙碌」，其余时间显示「空闲」。点击成员旁的忙碌标记即可查看当前任务的对话。组织树每一行都有 **「布置任务」** 按钮，会打开已预选该成员的任务对话框。

### 能力与分配

| 能力 | 作用域 | 来源与管理 |
| --- | --- | --- |
| **Skill** | 全局或个人 | 从 Skills.sh 查询，上传 Markdown，或使用本地目录。全局 Skill 全员可用，个人 Skill 只对指定成员生效。 |
| **MCP** | 全局 | 从官方 MCP 注册表查询；在 MCP 页添加或移除，全员共享。 |
| **CLI** | 全局 | 从 Homebrew 查询高频工程 CLI，或手动登记。全员共享。 |
| **知识** | 全局或个人 | 手工输入、上传 Markdown，或同步语雀文档。全局知识全员可见，个人知识只对指定成员生效。 |

- 在组织架构中选中成员，右侧「能力配置」会显示已生效的 Skill、MCP、CLI 和知识，并提供管理入口。个人 Skill、知识分配与删除不会影响其他成员。
- MCP 和 CLI 按工作区全局生效；成员档案不提供个人 MCP / CLI 分配。
- 上传的 Skill 原文存在工作区，单文件最大 256 KB；Skills.sh 的 Skill 只读取文本，不执行其中脚本，也不改变本机环境。
- 任务执行时，系统会把适用 Skill 的说明（总量 48000 字符、单项最多 16000 字符）、最近 10 条知识（每条最多 6000 字符）和当前任务上下文交给模型。未全局添加或未匹配到本机配置的能力不会注入。
- 「已配置」视图可以查看全局和个人 Skill 并移除个人分配；移除分配后上传的 Skill 仍可从目录复用。

### 任务、委派与汇报

- 点击任意组织树成员行上的 **「布置任务」**（或顶部的按钮），选择任意成员并直接输入消息。Enter 发送，Shift + Enter 换行。
- 发送消息后会创建一条任务并打开对话。同一对话只保留一个根任务，后续消息追加到同一个任务中；对话中支持追问与查看协作进度。关闭弹窗后任务继续在后台执行，可以从「任务中心」重新打开。
- 模型最多携带本次对话最近 6 轮已完成问答，每条问题 / 回答各取前 4000 字符。任务和子任务沿用发送时选择的全局引擎与模型。
- **自动委派**：有下属的员工会在规划阶段收到其直属下属的姓名、职位、职责和可用 Skill 名称，可以决定是否需要协助以及请谁协助。系统只允许把任务派给直属下属，并校验目标任务和子任务内容。
- **执行链路**：任务中心左栏列出所有任务（运行中优先）以及运行中任务数和正在做事的成员数；中间是执行链路树，显示谁把哪项任务交给了谁、每个节点的状态和汇报数；右侧显示所选节点的 **输入信息**、**输出信息**、上级链路和收到的下属汇报。详情区顶部的链路条可以回看祖先节点。
- 子任务直接继承上级指派的说明作为自己的输入；负责人编写子任务时应把必要背景写进去。收到下属汇报后，负责人会再发起一次汇总请求，形成对上一层的答复。
- 最多同时运行 4 个主任务，同一对话一次处理一条消息。任务失败或中断会在任务中心显示原因。

### 全局执行引擎

执行引擎是工作区级配置，所有员工共用同一个「首选 Agent」和「运行模型」。

- 启动服务、进入「执行引擎」、点击「重新检测」或切换首选时，服务端会检查 `PATH`、常用安装目录、NVM 版本目录，以及 macOS 应用包内置的 CLI（例如 DeepSeek Harness 应用内置的 `dsh`）。
- 可检测：**DeepSeek Harness、Codex、Claude Code、Gemini CLI、OpenCode**。当前版本可以实际调用的引擎是 **Codex** 和 **Claude Code**；其余引擎仅显示检测结果，留作后续扩展。
- **Codex**：可以调用工作区中全局安装的 MCP 和 CLI。任务在临时目录中运行，只注入工作区里已添加且与本机配置匹配的能力。
- **Claude Code**：以纯文本方式运行，不启用本机工具，因此不会实际调用 MCP 或 CLI；仍会收到员工提示词、Skill 与知识上下文。
- 重置后优先选择检测通过的 Codex，其次 Claude Code；没有可用项时显示「未检测到」，不覆盖已有偏好。Claude Code 提供 sonnet、opus、haiku，Codex 展示本机配置中可见的模型。
- 「手动登记」只保存配置，不执行表单中的命令、也不请求其 API；扫描信息只存在内存中。修改启动环境的 `PATH` 后请从新终端重启服务。

### 公开能力市场

「能力市场」实时查询三个公开来源，不需要安装或登录 `atc`：

- **Skill — [Skills.sh](https://skills.sh/)**：公开社区 Skill 目录。支持关键词搜索，留空时展示热门 `agent` Skills，每页 20 条，并可持续翻页；打开详情会读取该 Skill 的 `SKILL.md` 原文。
- **MCP — [官方 MCP 注册表](https://registry.modelcontextprotocol.io/)**：只展示 `active` 且 `isLatest` 的远程服务条目。结果按注册表游标持续翻页，每页 20 条。安装的是远程地址引用。
- **CLI — [Homebrew](https://formulae.brew.sh/)**：默认展示一组高频工程 CLI（git、gh、jq、ripgrep 等），每页 20 条，也支持搜索任意公式并查看简介与版本。

分页栏会在来源提供总数时显示总数（目前是 Homebrew），并在来源支持时继续加载下一页（Skills.sh、MCP）。

查询结果只缓存在服务内存中（最近 1200 条，用于分配时按 ID 核验），不写入工作区；服务重启或条目失效后，请刷新目录再分配。查询带超时、短暂重试与错误脱敏。Skills.sh 和 Homebrew 需要能访问外网；失败会显示原因与重试入口。如果单个 Homebrew 公式暂时超时，页面仍会展示其余结果，并提示稍后刷新，不再让整页失败。

「分配」只记录成员与目录条目的关系，**不等于安装或执行**：不下载或执行 Skill 脚本，不修改本机 MCP 配置，也不运行 `brew install`。任务执行时再由 Hurricane 按需获取 Skill 正文，并只向 Codex 开放已全局添加且本机可用的 MCP / CLI。

「登记其他市场」只是本地书签，仅保存地址，不读取远程目录。

### 知识库

- 支持全局和个人知识，包含新建、阅读、搜索与删除。
- 手工知识支持直接上传 Markdown；语雀知识支持按地址同步文档，公开文档可直接读取，私有文档使用一次性 Token。
- 知识在任务中按所有权提供给员工；全局知识全员可用，个人知识只对指定成员生效。

### 本地数据与实时同步

- 状态保存在 `data/company.json`，采用原子写入；文件损坏时会先备份。
- `/api/stream` 通过 SSE 推送状态与任务快照，前端实时更新任务进度、组织变化与对话。
- 界面跟随系统的浅色 / 深色外观，字体资源随项目本地打包，不依赖 CDN。

## 扩展点

### 1. 执行引擎

`server/local-agents.js` 管理支持的命令、检测规则和模型列表；`server/adapters/agent.js` 负责模型调用。`server/agent-tasks.js` 组装员工上下文、校验委派对象并汇总下属结果。若要接入新的可执行 Agent，需要扩展这两处的检测、调用参数和上下文处理。

### 2. 能力市场

`server/adapters/marketplace.js` 用 `fetch` 查询公开目录：

- Skills.sh：`https://skills.sh/api/search` 与 `/api/download/...`
- 官方 MCP 注册表：`https://registry.modelcontextprotocol.io/v0/servers`
- Homebrew：`https://formulae.brew.sh/api/formula/...`

查询结果会转换成统一的目录字段。要添加新的市场来源，需要在该适配器中新增数据源及字段转换。

### 3. 登记新的 CLI

在 CLI 页点击「新增 CLI」，或调用 `POST /api/cli/catalog`：

```json
{ "name": "ffmpeg", "command": "ffmpeg -i", "category": "媒体", "description": "处理音视频文件" }
```

登记后 CLI 会出现在目录中，并对全员生效。任务需要时，模型可以调用本机 `PATH` 中已登记的 CLI；找不到可执行文件时会返回不可用，不能假称调用成功。

## 主要接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/bootstrap` | 全量状态（schema 8） |
| GET | `/api/stream` | SSE 实时状态 / 任务快照 |
| POST | `/api/marketplaces/search` | 查询公开目录，示例 `{"kind":"mcp","query":"github","page":1}`，`kind` 可选 `mcp`、`skill`、`cli` |
| POST | `/api/marketplaces/detail` | 按 `{ kind, catalogId }` 查询详情 |
| POST | `/api/reset` | 重置到干净工作区 |
| POST | `/api/nodes` | 添加成员 |
| PATCH | `/api/nodes/:id` | 编辑成员与职责 / 提示词 |
| PATCH | `/api/nodes/:id/parent` | 把成员挂到另一位成员下（`{ parentId }`；传 `null` 成为根节点） |
| PATCH | `/api/organization` | 修改组织名称与标语 |
| POST | `/api/tasks` | 发送 `{ message, nodeId?, threadId? }`；缺省负责人为第一个根成员，`threadId` 可继续该成员的对话上下文 |
| POST | `/api/engine/detect` | 重新检测本机 Agent，返回工作区状态 |
| POST | `/api/engine` | 保存全局首选 Agent 和运行模型 `{ providerId, model? }` |
| POST | `/api/providers` | 接入 / 配置手动登记的引擎模板 |
| POST | `/api/skills/install` | 全局或个人分配 Skill |
| POST | `/api/skills/upload` | 上传并分配 Skill，传入 `{ nodeId, filename, content, name? }` |
| POST | `/api/knowledge` | 新增手工知识或语雀知识 |
| POST | `/api/knowledge/:id/sync` | 重新同步语雀知识 |
| POST | `/api/mcp/install` · `/api/cli/install` | 传入 `{ catalogId }`，为全员添加 MCP 或 CLI |
| POST | `/api/cli/catalog` | 登记自定义 CLI |

其余接口（成员删除、知识、市场、卸载等）见 `server/index.js`。

## 项目结构

```text
hurricane/
├─ server/
│  ├─ index.js             Express API、SSE、静态托管
│  ├─ local-agents.js      本机 Agent 检测、版本校验、首选项解析
│  ├─ orchestrator.js      任务记录、状态、thread 与中断恢复
│  ├─ agent-tasks.js       员工提示词、上下文、按需委派与结果汇总
│  ├─ capabilities.js      全局能力汇总与安装记录
│  ├─ organization.js      成员创建、部门字段与挂靠校验
│  ├─ seed.js              干净初始化（schema 8）、迁移与目录预设
│  ├─ store.js             本地 JSON 持久化（原子写入 + 损坏备份）
│  └─ adapters/
│     ├─ agent.js          模型调用与 Skill 文档
│     ├─ marketplace.js    Skills.sh / MCP Registry / Homebrew
│     └─ yuque.js          语雀文档同步
├─ src/
│  ├─ App.tsx              哈希路由、侧边栏、SSE 与全局状态
│  ├─ pages/               总览、组织、任务、Skill、MCP、CLI、知识、引擎、市场
│  ├─ components/          Modal、GoalComposer、OrgTree、EventFeed 等
│  ├─ lib/                 API 封装、格式化、组织树索引、能力计算
│  ├─ styles.css           基础布局与组件样式
│  ├─ terminal.css         工作台与深色主题
│  ├─ light.css            系统浅色外观
│  └─ workbench.css        新版工作台布局
└─ data/company.json       运行期数据
```

## 验证

- `npm test` 使用独立测试数据，覆盖引擎检测、本地 Agent、目录转换、市场查询与安装、组织与迁移、员工回答、委派校验、汇总、追问和语雀同步等。
- `npm run build` 执行 TypeScript 检查和 Vite 生产构建。
- 测试实际模型时，建议使用独立的 `HURRICANE_DATA_FILE` 与端口，避免修改正在使用的工作区。

## 许可证

本项目以 **MIT** 许可证开源，详见 [LICENSE](LICENSE)。

Copyright (c) 2026 Hurricane contributors.
