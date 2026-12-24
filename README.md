# Hurricane · AI 公司工作台

Hurricane 是一个可本地运行的「AI 公司」工作台。CEO 下达任务后，任务沿着 **CEO → 一级部门负责人 → 子部门负责人 → 员工** 的组织树逐级拆解；员工完成后，汇报逐级向上汇总。组织、任务、Skill、MCP、CLI、知识库、执行引擎和能力市场都保存在同一份本地状态里，并通过 SSE 实时推送到界面。

界面采用深色终端工作台风格：实色面板、细边框、小圆角、等宽标签，强调色为 PETRONAS 绿（`#00A19C`）。界面只保留必要的中文文案和产品 / 协议名。

## 预览

| 初始工作区：只有一位 CEO | 搭好团队后：部门人数与团队能力 |
| --- | --- |
| ![初始工作区总览](docs/screenshots/first-run-overview.png) | ![带团队的总览](docs/screenshots/overview-team.png) |

| 执行链路 | 成员的团队能力 |
| --- | --- |
| ![第一个任务完成](docs/screenshots/first-goal.png) | ![组织架构与下属能力](docs/screenshots/team-capabilities.png) |

更多初始状态截图（组织、任务、Skill、MCP、CLI、知识、执行引擎、市场、移动端）位于 [`docs/screenshots/`](docs/screenshots/)。

## 启动

```bash
cd hurricane
npm install
npm run dev
```

- 前端：http://localhost:5173
- API：http://127.0.0.1:8787
- 数据文件：`data/company.json`（可通过 `HURRICANE_DATA_FILE` 指定）

生产构建：

```bash
npm run build
npm start
```

生产模式下，Express 在 http://127.0.0.1:8787 同时托管 API 与 `dist/` 前端。

运行测试：

```bash
npm test
```

重置工作区：点击左侧边栏底部的「重置工作区」，或调用 `POST /api/reset`。重置会清空当前的目标、成员、Skill、MCP、CLI、知识与市场配置，恢复为只有一位 CEO 的初始工作区。执行引擎回到默认的 DeepSeek Harness。API 服务重启时，未完成任务会被标记为失败并提示重新发起。

## 初始状态（schema 5）

- 公司名称为「未命名公司」，只有一位占位 CEO：`待任命的 CEO`，职位 `首席执行官`，负责范围 `全公司`。
- 公司名称与标语在 **公司总览页右上角的「公司信息」按钮** 中修改（也可调用 `PATCH /api/company`）；修改后会同步更新侧边栏和总览页标题。
- **0** 个一级部门、子部门、员工、目标任务、动态、已安装 Skill、已安装 MCP 服务、已安装 CLI、个人 / 全局知识。
- **全局执行引擎**：`company.defaultProviderId` 默认是 `deepseek-harness`（DeepSeek Harness）。预置的引擎模板还有 Claude Code、Codex、Gemini CLI、OpenCode；其中 DeepSeek Harness、Claude Code、Codex 的模板标记为已接入，Gemini CLI 和 OpenCode 待配置。同一个工作区同一时间只使用一个全局执行引擎。
- 预置 4 个能力市场连接器、12 条 Skill 目录、6 条 MCP 目录、8 条 CLI 目录；目录是平台初始化配置，没有安装给任何成员。
- 空组织时，`POST /api/tasks` 返回 400；界面上的「布置任务」会引导你先去组织架构添加成员。
- 旧 schema 3 / 4 的数据会自动迁移到 schema 5（补上 CLI、把旧 `deepseek` 引擎映射成 DeepSeek Harness、移除每个节点上的旧引擎绑定）；schema 1 / 2 的旧演示快照会被替换为干净工作区。

> **当前仍是本地模拟运行时。** 所有任务都由 `demo-runtime` 在本地生成确定性的执行过程、结果和汇报；不会实际启动本机的 DeepSeek Harness / Claude Code / Codex，也不保存 API Key、Token 或登录凭据。引擎模板里的「已接入」表示本地模拟模板可用，不代表已经探测到真实 CLI。真实适配器入口见下方「扩展点」。

## 核心模型

### 组织

- **CEO**：负责人是整个公司，不归属某个部门。
- **一级部门负责人**：CEO 的直属下属，必须填写负责的部门，例如 `产品部`。
- **子部门负责人**：管理者的下属，可以继续设自己的子部门和下属。
- **员工**：叶子成员，不负责部门；给员工添加第一个下属时，该员工会自动转为子部门负责人。
- 组织树支持展开 / 收起、搜索、添加 / 编辑成员。
- 成员资料的 **「职责 / 系统提示词」** 是多行文本字段，最多 8000 字，可以用多段文字定义这位成员能做什么、如何工作、交付标准与边界。组织树和成员档案只显示摘要；下达子任务时完整提示词会进入该成员的输入信息，不会变成长任务标题。

### 团队能力与任务下达

- 在组织架构里点击任意成员，右侧会显示该成员的 **能力配置** 入口（Skill / MCP / CLI / 知识）和 **布置任务** 按钮；任务对话框会自动预选当前成员，所以 CEO、管理者、普通员工都可以直接接到任务。
- 若成员下面有人，右侧还会列出全部下属的 **下属能力**：每个人的可用 Skill、MCP、CLI 标签和可用数量，便于管理者判断谁适合承接什么。
- 能力有三类安装范围：**全局**（全员可用）和 **个人**（只作用于指定成员）。Skill / MCP / CLI 在各自的目录中安装；知识库同样区分全局 / 个人。

### 任务与执行链路

- 任务可以下达给任意成员。该成员若有下属，任务会按照组织树继续向下拆解；叶子员工自己完成。
- 任务中心左栏显示所有任务（运行中优先），并显示当前运行中的任务数量、正在做事的成员数量。
- 中间是这条任务的 **执行链路树**：谁把哪项任务分给了谁、谁负责、当前在哪一层、每个节点状态与汇报数。
- 点击链路中的任一节点，右侧显示该节点的 **输入信息**（该成员收到的任务输入）、**输出信息**（执行结果）、上级链路与收到的下属汇报。
- 给下属拆分任务时，输入会带上上级任务标题与根任务上下文，并补充该成员自己的职责和向上汇报人。
- 任务中心详情区顶部有从根负责人到当前负责人的链路条，可以点击回看祖先节点。

### 全局执行引擎

- 执行引擎只在工作区配置一次：`POST /api/engine` 传入 `{ providerId }` 切换全局引擎，或 `POST /api/providers` 接入 / 配置引擎模板。
- 执行引擎页显示当前全局引擎、可用模板与「设为全局引擎」操作；成员档案中不再单独设置引擎。
- 当前仍是模拟运行时；切换引擎只影响后续任务读取到的 `provider` 元数据与展示。

## 已实现的能力

- **组织架构**：树形组织图、搜索、成员详情、能力入口、下属能力、给任意成员布置任务。
- **任务**：任意成员接单、逐级拆解、并行执行、逐级汇报、完整任务树、链路、输入输出详情、失败恢复。
- **Skill**：全局 / 个人安装与卸载；可搜索、按分类筛选的目录；预留 Skill 市场适配器。
- **MCP**：独立目录、全局 / 个人安装与卸载；预留 MCP 市场适配器。
- **CLI**：预置 8 个常用 CLI 工具并可登记自定义 CLI；全局 / 个人安装与卸载；只记录命令与安装关系，不执行命令。
- **知识库**：全局 / 个人知识，新建、阅读、搜索、标签筛选、删除。
- **能力市场**：4 个市场连接器，可接入新市场；市场适配器注册表可扩展。
- **实时状态**：SSE 推送完整状态和任务快照。

## 三个扩展点

### 1. 接入真实的 AI 执行引擎

在 `server/adapters/runtime.js` 注册一个与 `demo-runtime` 同形的执行器：

```js
registerRuntime('claude-code', {
  async execute({ node, task, provider, goalTitle, kind, draft }) {
    // 在这里调用真实的 CLI 或 API；kind 为 'summary' 时 draft 是已整理的汇报
    const text = await runClaudeCode({ node, task, provider, goalTitle });
    return {
      text,
      meta: { runtime: 'claude-code', provider: provider.id, model: provider.model, simulated: false },
    };
  },
});
```

然后把对应引擎模板的 `adapter` 改为 `claude-code`。编排、任务中心和输入 / 输出结构不需要改。

### 2. 接入新的 Skill / MCP 市场

在 `server/adapters/marketplace.js` 注册一个市场适配器：

```js
registerMarketAdapter('my-market', {
  label: 'My Market',
  description: '从我的市场读取 Skill 与 MCP 目录',
  supports: ['skills', 'mcp'],
  async listSkills() { /* 返回与本地 catalog 同形的数据 */ },
  async listMcpServers() { /* 同上 */ },
});
```

之后在市场页「接入新市场」选择该适配器即可。当前远程目录读取仍是本地示例数据。

### 3. 登记新的 CLI

在 CLI 页点击「新增 CLI」，或调用 `POST /api/cli/catalog`：

```json
{ "name": "ffmpeg", "command": "ffmpeg -i", "category": "媒体", "description": "处理音视频文件" }
```

登记后会出现在 CLI 目录，可继续全局安装或安装给某个成员。CLI 的实际执行不在当前 Demo 范围内。

## 主要接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/bootstrap` | 全量状态（schema 5） |
| GET | `/api/events` | SSE 实时推送 |
| POST | `/api/reset` | 重置到干净工作区 |
| POST | `/api/nodes` | 添加成员 |
| PATCH | `/api/nodes/:id` | 编辑成员 |
| POST | `/api/tasks` | 下达任务，`{ title, brief, priority, nodeId? }`；`nodeId` 可为任意成员，缺省为 CEO |
| POST | `/api/engine` | 切换全局引擎，`{ providerId }` |
| POST | `/api/providers` | 接入 / 配置执行引擎模板 |
| POST | `/api/skills/install` · `/api/mcp/install` · `/api/cli/install` | 全局 / 个人安装能力 |
| POST | `/api/cli/catalog` | 登记自定义 CLI |

其余能力接口（知识、市场、卸载等）见 `server/index.js`。

## 代码结构

```
hurricane/
├─ server/
│  ├─ index.js              Express API、SSE、静态托管
│  ├─ orchestrator.js       目标拆解、子任务输入、逐级执行、汇报汇总
│  ├─ seed.js               干净初始化（schema 5）、迁移与目录预设
│  ├─ store.js              本地 JSON 持久化（原子写入 + 损坏备份）
│  └─ adapters/
│     ├─ runtime.js         执行引擎适配器注册表（默认 demo-runtime）
│     └─ marketplace.js     Skill / MCP 市场适配器注册表
├─ src/
│  ├─ App.tsx               哈希路由、侧边栏、SSE 连接与全局状态
│  ├─ pages/                总览、组织、任务、Skill、MCP、CLI、知识、引擎、市场
│  ├─ components/           Modal、GoalComposer、OrgTree、EventFeed、UI 组件
│  ├─ lib/                  API 封装、格式化、组织树索引、能力计算
│  ├─ styles.css            基础布局与组件样式
│  └─ terminal.css          深色终端风皮肤
└─ data/company.json        运行期数据（当前已重置为初始状态）
```

## 验证记录

- `npm test`：8 / 8 通过（干净工作区、旧 schema 重置、schema 3/4→5 迁移、CEO 链式拆解与汇报、给部门负责人下任务、给叶子员工直接布置任务、长职责提示词进入子任务输入且标题保持简短）。
- `npm run build`：TypeScript 检查与 Vite 构建通过。
- Playwright 端到端（本机 Chrome）：
  - 干净工作区总览只有 1 位 CEO、0 部门 / 任务；默认全局引擎是 DeepSeek Harness。
  - 搭建 `产品部 → 体验设计组 → 交互设计师` 与直属员工，给部门安装全局 Skill、给设计负责人安装个人 MCP / CLI，组织页能列出 3 位下属的全部能力标签。
  - 从部门负责人的右侧「布置任务」预选当前成员，下达任务后 4 个节点全部完成；点击末级员工能看到 `陈溪 → 白弦 → 许愿` 的完整链路、任务输入与结果输出。
  - 执行引擎页切换 Codex 再切回 DeepSeek Harness，API 的 `company.defaultProviderId` 同步变化。
  - 所有页面在 1440 / 390 宽度下无横向溢出。
- 当前工作区已重置为干净初始化状态。

> 数据文件会随操作变化。`npm test` 使用独立的 fixture，不会改动当前工作区；浏览器 / API 流程结束后请调用 `POST /api/reset` 或点击「重置工作区」。
