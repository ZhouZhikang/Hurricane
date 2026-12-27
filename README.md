# Hurricane · AI 公司工作台

Hurricane 是一个可本地运行的「AI 公司」工作台。给任意员工发消息，员工可以根据技能和知识直接回复，也可以请相关下属协助后汇总答复。组织、任务、能力分配和知识保存在本地，通过 SSE 推送到界面。能力市场实时查询公开的 Skills.sh、MCP 官方注册表和 Homebrew。

界面跟随系统的浅色或深色外观，采用工作台布局、可搜索的能力目录和卡片详情。macOS 在「系统设置 → 外观」选择「自动」后，页面会随系统昼夜切换，无需刷新。界面只保留必要的中文文案和产品 / 协议名。

## 预览

| 初始工作区：只有一位 CEO | 搭好团队后：部门人数与团队能力 |
| --- | --- |
| ![初始工作区总览](docs/screenshots/first-run-overview.png) | ![带团队的总览](docs/screenshots/overview-team.png) |

| 执行链路 | 成员的团队能力 |
| --- | --- |
| ![第一个任务完成](docs/screenshots/first-goal.png) | ![组织架构与成员能力](docs/screenshots/team-capabilities.png) |

旧版界面截图位于 [`docs/screenshots/`](docs/screenshots/)。

## 启动

```bash
cd Hurricane
npm ci
npm run dev
```

- 本机前端：http://127.0.0.1:5173
- 内网访问：复制终端中「内网访问」一行的完整链接，包含 `/open/` 和后面的随机凭证。首次打开后浏览器会跳转到首页。
- API：http://127.0.0.1:8787
- 数据文件：`data/company.json`（可通过 `HURRICANE_DATA_FILE` 指定）

生产构建：

```bash
npm run build
npm start
```

生产模式下，Express 在 http://127.0.0.1:8787 同时托管 API 与 `dist/` 前端。

### 内网访问

`npm run dev` 和构建后的 `npm start` 默认开启内网入口。每次启动都会生成新链接，重启后请从终端重新复制。开发模式使用 5173 端口，生产模式默认使用 8787 端口（可用 `PORT` 指定）。本机地址无需凭证。

程序优先使用解析到本机网卡的 Cloud IDE 域名，其他环境会选择第一个私有 IPv4 地址。没有合适地址或端口被占用时，终端会提示原因。访问设备需要能连通该内网地址及端口。

**仅在可信内网使用。** 链接使用 HTTP，持有链接的人可以查看和修改工作区，也可以使用服务所在机器的账号查询能力市场、发送模型请求和消耗额度。请勿公开分享链接或启动日志。设置环境变量 `HURRICANE_LAN=0` 可关闭内网入口，例如 `HURRICANE_LAN=0 npm run dev`。

运行测试：

```bash
npm test
```

重置工作区：点击左侧边栏底部的「重置工作区」，或调用 `POST /api/reset`。重置会清空当前的目标、成员、Skill、MCP、CLI、知识与市场配置，恢复为只有一位 CEO 的初始工作区。重置后优先使用本机检测到的 Codex，其次是 Claude Code。API 服务重启时，未完成任务会被标记为失败并提示重新发起。

## 使用公开能力市场

「能力市场」会实时查询三个公开来源，不需要安装或登录 `atc`：

- **Skill**：[Skills.sh](https://skills.sh/) 的公开社区目录。输入关键词搜索（留空时展示热门 `agent` Skills），每页 12 条；详情会读取该 Skill 的 `SKILL.md`。
- **MCP**：[官方 MCP 注册表](https://registry.modelcontextprotocol.io/) 的远程服务器，只显示 `active` 且 `isLatest` 的条目。这里安装的是远程地址引用。
- **CLI**：[Homebrew](https://formulae.brew.sh/) 的公式目录。默认展示一组高频工程 CLI（git、gh、jq、ripgrep 等），也可以直接搜索其他公式并查看简介和版本。

「分配」会在工作区记录成员与目录条目的关系，不下载或执行 Skill 脚本，不修改本机 MCP 配置，也不执行 `brew install`。任务执行时，Hurricane 只向员工开放已全局添加的 MCP 和 CLI，并按需从 Skills.sh 获取 Skill 正文。MCP 和 CLI 全员共享，Skill 仍可全局或个人分配。查询失败会显示错误和重试入口，其他手动登记的市场只保存地址。

网络查询结果不写入工作区，也不通过 SSE 广播。服务端只在内存中暂存最近 1200 个条目，供分配时按 ID 核验；服务重启或条目失效后，请刷新目录再分配。查询有超时、短暂重试和错误脱敏；Skills.sh 与 Homebrew 都需要能访问外网。

## 初始状态（schema 7）

- 公司名称为「未命名公司」，只有一位占位 CEO：`待任命的 CEO`，职位 `首席执行官`，负责范围 `全公司`。
- 公司名称与标语在 **公司总览页右上角的「公司信息」按钮** 中修改（也可调用 `PATCH /api/company`）；修改后会同步更新侧边栏和总览页标题。
- **0** 个一级部门、子部门、员工、目标任务、动态、已安装 Skill、已安装 MCP 服务、已安装 CLI、个人 / 全局知识。
- **首选 Agent** 优先使用已保存且本机检测通过的选择，否则按 Codex、Claude Code 的顺序选取首个检测成功的命令。其他内置引擎仅支持检测。没有匹配项时显示「未检测到」，不覆盖原偏好。
- 初始目录没有示例数据。进入市场或目录页面才会发起查询。
- 迁移会先在原数据文件旁生成带时间戳的备份。schema 6 → 7 会移除旧的 Ant ToolCenter 市场、目录和分配记录；更早的 schema 还会移除示例市场。成员、任务和知识尽量保留，schema 1 和 2 的旧演示快照仍会替换为干净工作区。

## 发送任务

1. 在运行服务的机器上安装并登录 Codex 或 Claude Code。进入「执行引擎」，选择首选 Agent，在「运行模型」下拉框中选择模型。Codex 列出本机配置的模型及本地缓存中可见的模型，Claude Code 提供 sonnet、opus、haiku。实际可用性取决于登录状态、账号权限和模型服务。
2. 点击「布置任务」，选择员工并直接输入消息。Enter 发送，Shift + Enter 换行。也可以从「组织架构」选中员工后发起对话。
3. 在同一个对话框查看协作进度、答复并追问。关闭弹窗后任务会继续执行，可以从「任务中心」重新打开对话。任务详情中可以选择任意已完成或失败的员工，直接与该员工继续对话，员工会保留原任务上下文。同一个发起人对话只保存一个根任务，后续消息会追加到该任务的对话记录中。模型最多携带本次对话最近 6 轮已完成的问答，每条问题和回答各取前 4000 个字符。
4. 模型偏好按引擎保存，对工作区所有员工生效。任务和子任务沿用发送时选择的引擎及模型。最多同时运行 4 个主任务，同一对话一次处理一条消息。

发送消息会将任务、相关人员资料、技能说明、知识和必要的对话记录交给所选模型服务处理，可能产生费用。一次委派可能涉及多次模型调用。模型请求超时为 120 秒。请确认数据适合发送给对应服务。

员工可使用全局和个人技能。上传的 Markdown 从本地目录读取；Skills.sh 的 Skill 在任务执行时按需获取 `SKILL.md`，只读取文本，不执行其中脚本，也不安装到本机。每位员工的技能正文共用 48000 字符，每项最多 16000 字符。读取失败时会显示仅使用简介的提示。知识取最近 10 条，每条最多 6000 字符。任务执行时，员工可调用全局添加的 MCP 和 CLI，模型提示词会要求依据真实调用结果回答。未全局添加或未实际匹配到本机配置的能力不会注入任务。

## 核心模型

### 组织

- 添加员工时只需填写姓名和职位。CEO 可以直接带员工，也可以在新增或编辑成员时指定其负责的部门。
- 首次为普通员工添加下属时，需要先填写该员工负责的部门。CEO 的直属员工成为一级部门负责人，部门内的员工成为子部门负责人。
- 新员工自动归属直属上级负责的部门。上级部门更名后，直属员工的归属同步更新，已有子部门保留自己的名称。
- CEO 和员工在拆解、执行或汇总任务时显示「忙碌」，其他时间显示「空闲」。
- 组织树支持展开 / 收起、搜索、添加 / 编辑成员。
- 成员资料的 **「职责 / 系统提示词」** 是多行文本字段，最多 8000 字，可以用多段文字定义这位成员能做什么、如何工作、交付标准与边界。组织树和成员档案只显示摘要；员工处理任务时会收到自己的职责说明。

### 团队能力与任务下达

- 在组织架构里点击任意成员，右侧会显示该成员的 **能力配置** 入口（Skill / 知识）和 **布置任务** 按钮。点击「知识」会直接打开该成员的个人知识配置，并自动预选当前成员。
- MCP 和 CLI 只支持全员共享。点击「添加」后，当前和以后加入的成员都能看到这项能力。移除会对全员生效。旧工作区里的个人记录会自动合并为全局记录，按目录 ID 去重，迁移前会自动备份。
- 在「组织架构」中选中成员，点击「添加技能」或「Skill」。可搜索 Skills.sh 和本地目录，也可以直接上传 UTF-8 编码的 `SKILL.md` 或其他 `.md` 文件，单文件最大 256 KB。上传后原文存入工作区，技能分配给当前成员。若名称与已有上传技能相同但内容不同，请填写新名称。
- 「已配置」可查看全局和个人技能、移除个人技能。移除分配后，上传的技能仍可从目录复用。Skill 页面保留全局和个人分配，知识的范围也保持不变。

### 任务与执行链路

- 任务可以下达给任意成员。有下属的员工自行决定是否需要协助。每次只能指派给直属下属，收到汇报后再生成最终答复。
- 任务中心左栏显示所有任务（运行中优先），并显示当前运行中的任务数量、正在做事的成员数量。
- 中间是这条任务的 **执行链路树**：谁把哪项任务分给了谁、谁负责、当前在哪一层、每个节点状态与汇报数。
- 点击链路中的任一节点，右侧显示该节点的 **输入信息**（该成员收到的任务输入）、**输出信息**（执行结果）、上级链路与收到的下属汇报。
- 下属收到具体子任务和上级提供的背景，按照自己的角色、技能和知识处理。
- 任务中心详情区顶部有从根负责人到当前负责人的链路条，可以点击回看祖先节点。

### 自动检测本地 Agent

启动服务、进入「执行引擎」、点击「重新检测」或切换首选时，服务端会检查已知 Agent 的 CLI。搜索范围包括服务进程的 `PATH`、常用安装目录、NVM 版本目录和 macOS 的系统及用户应用目录。DeepSeek Harness 支持应用内置的 `Contents/Resources/runtime/cli/bin/dsh`，无需为此修改 shell 配置。

- 检测结果显示名称、CLI 版本、来源和可执行文件路径。同一工具的多个副本只显示第一个通过版本检查的副本。
- 无法找到可执行文件与版本查询失败会分别提示。安装或卸载后可点击「重新检测」。若修改了启动环境的 `PATH`，请从新终端重启服务。
- 检测信息只在内存里保存。手动登记的配置单独展示，扫描不会执行表单中的命令或请求 API 地址。请勿在表单中填写密钥。

## 已实现的能力

- **组织架构**：树形组织图、搜索、成员详情、成员能力入口、给任意成员布置任务。
- **任务**：对话与追问、按需委派、逐级汇报、任务树、输入输出详情和失败提示。
- **Skill、MCP 和 CLI** 支持远程搜索和按页筛选。Skill 可按人分配或全员共享，MCP 和 CLI 统一全员共享。
- **知识库**：全局 / 个人知识，新建、阅读、搜索、删除。手工知识支持直接上传 Markdown 文件，语雀知识支持按地址同步文档，公开文档直接读取，私有文档可使用一次性 Token。
- **能力市场** 聚合 Skills.sh（Skill）、官方 MCP 注册表（MCP）和 Homebrew（CLI）三个公开目录。
- **实时状态**：SSE 推送完整状态和任务快照。

## 三个扩展点

### 1. 执行引擎

`server/local-agents.js` 管理受支持的命令和模型列表。`server/adapters/agent.js` 通过检测到的可执行文件调用指定模型，消息从标准输入传递。`server/agent-tasks.js` 按员工组装上下文、验证委派对象并根据下属结果发起汇总请求。手动登记的引擎只保存配置。

### 2. 市场查询

`server/adapters/marketplace.js` 用 `fetch` 查询三个公开 HTTP 接口：Skills.sh 的 `https://skills.sh/api/search` 和 `/api/download/...`、官方 MCP 注册表的 `https://registry.modelcontextprotocol.io/v0/servers`、Homebrew 的 `https://formulae.brew.sh/api/formula/...`。结果按统一目录字段转换并做字段过滤；详情使用内存中的最近查询缓存。关键词会独立放入 URL 查询参数，网络错误会带超时重试，返回内容不写入工作区。

在 Skill、MCP、CLI 的「全部目录」和「已添加」视图中，点击卡片查看说明、来源及可用的版本和标签。市场条目通过 `/api/marketplaces/detail` 按需加载详情，也可打开来源页面。上传的技能支持查看 Markdown 原文，本地 CLI 显示登记的命令。

### 3. 登记新的 CLI

在 CLI 页点击「新增 CLI」，或调用 `POST /api/cli/catalog`：

```json
{ "name": "ffmpeg", "command": "ffmpeg -i", "category": "媒体", "description": "处理音视频文件" }
```

登记后会出现在 CLI 目录并自动分配给全员。任务需要时，模型可以调用已在本机 PATH 中找到的登记 CLI。找不到对应可执行文件时会返回能力不可用，不能假称调用成功。

## 主要接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/bootstrap` | 全量状态（schema 7） |
| GET | `/api/stream` | SSE 实时推送 |
| POST | `/api/marketplaces/search` | 查询公开目录，示例 `{"kind":"mcp","query":"github","page":1}`，类型可选 `mcp`、`skill`、`cli` |
| POST | `/api/marketplaces/detail` | 按 `{ kind, catalogId }` 查询最近搜索、本地登记或已添加的条目 |
| POST | `/api/reset` | 重置到干净工作区 |
| POST | `/api/nodes` | 添加成员 |
| PATCH | `/api/nodes/:id` | 编辑成员 |
| POST | `/api/tasks` | 发送 `{ message, nodeId?, threadId? }`，缺省负责人为 CEO。`threadId` 可传根任务或任意员工任务 ID，继续对应员工的上下文 |
| POST | `/api/engine/detect` | 传入空 JSON 对象，重新检测并返回工作区状态 |
| POST | `/api/engine` | 保存首选 Agent 和运行模型 `{ providerId, model? }` |
| POST | `/api/providers` | 接入 / 配置执行引擎模板 |
| POST | `/api/skills/install` | 全局或个人分配技能 |
| POST | `/api/skills/upload` | 上传并分配技能，传入 `{ nodeId, filename, content, name? }` |
| POST | `/api/knowledge` | 新增手工知识或语雀知识，语雀传入 `{ source: "yuque", sourceUrl, yuqueToken?, scope, nodeId? }` |
| POST | `/api/knowledge/:id/sync` | 重新同步语雀知识，可传入本次使用的 `{ yuqueToken? }` |
| POST | `/api/mcp/install` · `/api/cli/install` | 传入 `{ catalogId }` 为全员添加，不接受个人分配 |
| POST | `/api/cli/catalog` | 登记自定义 CLI |

其余能力接口（知识、市场、卸载等）见 `server/index.js`。

## 代码结构

```
hurricane/
├─ server/
│  ├─ index.js              Express API、SSE、静态托管
│  ├─ local-agents.js       本机 Agent 发现、版本校验和首选项解析
│  ├─ orchestrator.js       任务记录、状态和中断恢复
│  ├─ agent-tasks.js        员工上下文、按需委派和结果汇总
│  ├─ seed.js               干净初始化（schema 7）、迁移与目录预设
│  ├─ store.js              本地 JSON 持久化（原子写入 + 损坏备份）
│  └─ adapters/
│     ├─ agent.js           模型调用和技能文档读取
│     └─ marketplace.js     Skills.sh / MCP Registry / Homebrew 查询与结果转换
├─ src/
│  ├─ App.tsx               哈希路由、侧边栏、SSE 连接与全局状态
│  ├─ pages/                总览、组织、任务、Skill、MCP、CLI、知识、引擎、市场
│  ├─ components/           Modal、GoalComposer、OrgTree、EventFeed、UI 组件
│  ├─ lib/                  API 封装、格式化、组织树索引、能力计算
│  ├─ styles.css            基础布局与组件样式
│  ├─ terminal.css          终端布局与深色主题
│  └─ light.css             系统浅色外观适配
└─ data/company.json        运行期数据
```

## 验证

- `npm test` 使用独立测试数据，覆盖引擎检测、模型列表、目录转换、错误处理、工作区迁移、员工直接回答、委派校验、汇总和追问。
- `npm run build` 执行 TypeScript 检查和 Vite 构建。
- 需要测试实际模型时，设置独立的 `HURRICANE_DATA_FILE` 和端口，避免修改正在使用的工作区。
