import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getDataFile, loadState, saveState } from './store.js';
import { createInitialState } from './seed.js';
import {
  SimulationCancelled,
  createRootTask,
  failTaskTree,
  getNode,
  childrenOf,
  recoverInterruptedTasks,
  simulateTask,
  syncNodeStatus,
} from './orchestrator.js';
import { adapterSupportsType, getMarketAdapter, listMarketAdapters } from './adapters/marketplace.js';
import { listRuntimes } from './adapters/runtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const envSpeed = Number(process.env.HURRICANE_SPEED);
const SPEED = Number.isFinite(envSpeed) && envSpeed > 0 ? envSpeed : 1;

const state = loadState();
let epoch = 0;

const recovered = recoverInterruptedTasks(state);
if (recovered) {
  syncNodeStatus(state);
  saveState(state);
}

const sseClients = new Set();
const isoNow = () => new Date().toISOString();
const newId = (prefix) => `${prefix}-${randomUUID().slice(0, 8)}`;
const cleanText = (value, max = 240) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const textField = (value, max, required, label) => {
  if (typeof value !== 'string') return required ? { error: `${label}不能为空` } : { value: undefined };
  const trimmed = value.trim().slice(0, max);
  if (required && !trimmed) return { error: `${label}不能为空` };
  return { value: trimmed };
};

function publicState() {
  return {
    ...state,
    meta: {
      product: 'Hurricane',
      version: '0.1.0',
      demo: false,
      runtimeMode: 'local-simulation',
      speed: SPEED,
      serverTime: isoNow(),
    },
    runtimeAdapters: listRuntimes(),
    marketplaceAdapters: listMarketAdapters(),
  };
}

function writeEvent(res, payload) {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcastFull() {
  for (const client of sseClients) writeEvent(client, { type: 'full', state: publicState() });
}

function broadcastSnapshot() {
  const payload = {
    type: 'snapshot',
    tasks: state.tasks,
    events: state.events,
    nodeStatus: Object.fromEntries(state.nodes.map((node) => [node.id, node.status])),
  };
  for (const client of sseClients) writeEvent(client, payload);
}

function commitFull(req, res) {
  syncNodeStatus(state);
  saveState(state);
  broadcastFull();
  res.json({ state: publicState() });
}

function commitSnapshot() {
  syncNodeStatus(state);
  saveState(state);
  broadcastSnapshot();
}

function startSimulation(rootTaskId) {
  const myEpoch = epoch;
  const isCancelled = () => myEpoch !== epoch;
  simulateTask(
    state,
    rootTaskId,
    () => {
      if (isCancelled()) throw new SimulationCancelled();
      commitSnapshot();
    },
    { speed: SPEED, isCancelled },
  ).catch((error) => {
    if (error instanceof SimulationCancelled) return;
    console.error('[hurricane] simulation failed:', error);
    if (isCancelled()) return;
    failTaskTree(state, rootTaskId, '执行过程出现异常，请重新发起目标。');
    commitSnapshot();
  });
}

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// ---------- bootstrap / stream ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, demo: false, tasks: state.tasks.length, clients: sseClients.size, dataFile: getDataFile() });
});

app.get('/api/bootstrap', (req, res) => {
  res.json({ state: publicState() });
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write('retry: 2000\n\n');
  sseClients.add(res);
  writeEvent(res, { type: 'full', state: publicState() });
  req.on('close', () => sseClients.delete(res));
});

// ---------- tasks ----------
app.post('/api/tasks', (req, res) => {
  const body = req.body ?? {};
  const title = cleanText(body.title, 120);
  if (!title) return res.status(400).json({ error: '请填写任务标题' });
  const assigneeId = cleanText(body.nodeId, 80) || state.company.ceoId;
  const assignee = getNode(state, assigneeId);
  if (!assignee) return res.status(400).json({ error: '请选择有效的任务负责人' });
  const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium';
  const brief = cleanText(body.brief, 600);
  const task = createRootTask(state, { title, brief, priority, nodeId: assignee.id });
  syncNodeStatus(state);
  saveState(state);
  broadcastSnapshot();
  res.status(201).json({ state: publicState(), taskId: task.id });
  startSimulation(task.id);
});

// ---------- org ----------
app.post('/api/nodes', (req, res) => {
  const body = req.body ?? {};
  const parentId = cleanText(body.parentId, 80);
  const parent = getNode(state, parentId);
  if (!parent) return res.status(400).json({ error: '请选择有效的上级节点' });
  const nameField = textField(body.name, 40, true, '姓名');
  if (nameField.error) return res.status(400).json({ error: nameField.error });
  const roleField = textField(body.role, 48, true, '职位');
  if (roleField.error) return res.status(400).json({ error: roleField.error });
  const unitField = textField(body.unit, 8000, false, '职责 / 系统提示词');
  const appointment = typeof body.appointment === 'string' ? body.appointment.trim() : '';
  const parentIsCeo = parent.type === 'ceo';
  const parentIsLeaf = parent.type === 'employee';
  let type;
  let department = '';
  let promotedDepartment = '';

  if (parentIsCeo) {
    const departmentField = textField(body.department, 60, true, '负责部门');
    if (departmentField.error) return res.status(400).json({ error: departmentField.error });
    type = 'dept';
    department = departmentField.value;
  } else {
    if (appointment !== 'employee' && appointment !== 'subdepartment') {
      return res.status(400).json({ error: '请选择新增成员的身份：员工或子部门负责人' });
    }
    if (appointment === 'subdepartment') {
      const departmentField = textField(body.department, 60, true, '负责子部门');
      if (departmentField.error) return res.status(400).json({ error: departmentField.error });
      type = 'lead';
      department = departmentField.value;
    } else {
      type = 'employee';
    }
  }

  if (parentIsLeaf) {
    const promotedField = textField(body.parentDepartment, 60, true, `${parent.name} 负责的子部门`);
    if (promotedField.error) return res.status(400).json({ error: promotedField.error });
    promotedDepartment = promotedField.value;
  }

  const siblings = childrenOf(state, parentId);
  const hues = [22, 38, 54, 188, 206, 222, 328, 348, 276, 142];
  const node = {
    id: newId('node'),
    parentId,
    name: nameField.value,
    role: roleField.value,
    type,
    department,
    unit: unitField.value ?? '',
    avatarHue: hues[state.nodes.length % hues.length],
    order: siblings.length,
    status: 'online',
  };
  state.nodes.push(node);
  if (parentIsLeaf) {
    // A leaf employee becomes a manager the moment they receive a report.
    parent.type = parent.parentId === state.company.ceoId ? 'dept' : 'lead';
    parent.department = promotedDepartment;
  }
  commitFull(req, res);
});

app.patch('/api/nodes/:id', (req, res) => {
  const node = getNode(state, req.params.id);
  if (!node) return res.status(404).json({ error: '节点不存在' });
  const body = req.body ?? {};
  for (const field of ['name', 'role', 'unit']) {
    if (typeof body[field] !== 'string') continue;
    const value = body[field].trim().slice(0, field === 'unit' ? 8000 : 48);
    if ((field === 'name' || field === 'role') && !value) {
      return res.status(400).json({ error: `${field === 'name' ? '姓名' : '职位'}不能为空` });
    }
    node[field] = value;
  }
  if (typeof body.department === 'string') {
    const department = body.department.trim().slice(0, 60);
    if (node.type === 'ceo') {
      if (department && department !== node.department) {
        return res.status(400).json({ error: 'CEO 的负责范围是整个公司，不能修改。' });
      }
    } else if (node.type === 'employee') {
      if (department) return res.status(400).json({ error: '一线员工不负责部门，请先通过「添加下属」将其设为负责人。' });
    } else {
      if (!department) return res.status(400).json({ error: '负责部门不能为空' });
      node.department = department;
    }
  }
  commitFull(req, res);
});

app.patch('/api/company', (req, res) => {
  const body = req.body ?? {};
  if (typeof body.name === 'string') {
    const name = body.name.trim().slice(0, 40);
    if (!name) return res.status(400).json({ error: '公司名称不能为空' });
    state.company.name = name;
  }
  if (typeof body.tagline === 'string') {
    state.company.tagline = body.tagline.trim().slice(0, 120);
  }
  commitFull(req, res);
});

// ---------- execution engine (workspace-wide) ----------
app.post('/api/engine', (req, res) => {
  const providerId = cleanText((req.body ?? {}).providerId, 80);
  const provider = state.providers.find((item) => item.id === providerId);
  if (!provider) return res.status(400).json({ error: '执行引擎不存在' });
  state.company.defaultProviderId = provider.id;
  commitFull(req, res);
});

// ---------- skills ----------
app.post('/api/skills/install', (req, res) => {
  const body = req.body ?? {};
  const scope = body.scope === 'personal' ? 'personal' : body.scope === 'global' ? 'global' : null;
  if (!scope) return res.status(400).json({ error: '请选择安装范围' });
  const item = state.skillCatalog.find((skill) => skill.id === cleanText(body.catalogId, 80));
  if (!item) return res.status(404).json({ error: 'Skill 目录中不存在该 Skill' });
  const ownerId = scope === 'personal' ? cleanText(body.nodeId, 80) : null;
  if (scope === 'personal') {
    if (!getNode(state, ownerId)) return res.status(400).json({ error: '请选择要安装 Skill 的员工' });
  }
  if (state.skills.some((skill) => skill.catalogId === item.id && skill.scope === scope && (skill.ownerId ?? null) === ownerId)) {
    return res.status(409).json({ error: scope === 'global' ? '该 Skill 已全局安装' : '该 Skill 已安装给这位员工' });
  }
  state.skills.push({
    id: newId('inst'),
    catalogId: item.id,
    name: item.name,
    category: item.category,
    description: item.description,
    icon: item.icon,
    sourceId: item.sourceId,
    scope,
    ownerId,
    installedAt: isoNow(),
  });
  commitFull(req, res);
});

app.delete('/api/skills/:id', (req, res) => {
  const index = state.skills.findIndex((skill) => skill.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: '安装记录不存在' });
  state.skills.splice(index, 1);
  commitFull(req, res);
});

// ---------- knowledge ----------
app.post('/api/knowledge', (req, res) => {
  const body = req.body ?? {};
  const titleField = textField(body.title, 100, true, '知识标题');
  if (titleField.error) return res.status(400).json({ error: titleField.error });
  const contentField = textField(body.content, 12000, true, '知识内容');
  if (contentField.error) return res.status(400).json({ error: contentField.error });
  const scope = body.scope === 'personal' ? 'personal' : body.scope === 'global' ? 'global' : null;
  if (!scope) return res.status(400).json({ error: '请选择可见范围' });
  const ownerId = scope === 'personal' ? cleanText(body.nodeId, 80) : null;
  if (scope === 'personal' && !getNode(state, ownerId)) {
    return res.status(400).json({ error: '请选择知识归属的员工' });
  }
  const tagSource = Array.isArray(body.tags) ? body.tags : String(body.tags ?? '').split(/[,，]/);
  const tags = tagSource.map((tag) => cleanText(tag, 20)).filter(Boolean).slice(0, 6);
  const content = contentField.value;
  state.knowledge.push({
    id: newId('kb'),
    title: titleField.value,
    type: 'note',
    scope,
    ownerId,
    summary:
      cleanText(body.summary, 180) ||
      `${content.replace(/\s+/g, ' ').slice(0, 72)}${content.replace(/\s+/g, ' ').length > 72 ? '…' : ''}`,
    content,
    tags,
    tokens: Math.max(20, Math.ceil(content.length / 1.6)),
    updatedAt: isoNow(),
  });
  commitFull(req, res);
});

app.delete('/api/knowledge/:id', (req, res) => {
  const index = state.knowledge.findIndex((doc) => doc.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: '知识条目不存在' });
  state.knowledge.splice(index, 1);
  commitFull(req, res);
});

// ---------- providers ----------
app.post('/api/providers', (req, res) => {
  const body = req.body ?? {};
  const nameField = textField(body.name, 48, true, '引擎名称');
  if (nameField.error) return res.status(400).json({ error: nameField.error });
  const transport = body.transport === 'api' ? 'api' : 'cli';
  const name = nameField.value;
  const palette = ['#ffb86b', '#8fe3b0', '#a8b8ff', '#ff9f8a', '#d4a6ff', '#7fe3dd'];
  const provider = {
    id: newId('prov'),
    name,
    vendor: cleanText(body.vendor, 48) || 'Custom',
    model: cleanText(body.model, 80) || 'default',
    transport,
    command: cleanText(body.command, 120) || (transport === 'cli' ? `${name.toLowerCase().replace(/\s+/g, '-')} run` : ''),
    endpoint: cleanText(body.endpoint, 240),
    description: cleanText(body.description, 160) || '自定义接入的 Agent 运行时。',
    accent: palette[state.providers.length % palette.length],
    mark: name.slice(0, 2).toUpperCase(),
    configured: true,
    credentialConfigured: true,
    adapter: 'demo-runtime',
  };
  state.providers.push(provider);
  commitFull(req, res);
});

app.patch('/api/providers/:id', (req, res) => {
  const provider = state.providers.find((item) => item.id === req.params.id);
  if (!provider) return res.status(404).json({ error: '执行引擎不存在' });
  const body = req.body ?? {};
  for (const [field, max] of [['name', 48], ['vendor', 48], ['model', 80], ['command', 120], ['endpoint', 240], ['description', 160]]) {
    if (typeof body[field] !== 'string') continue;
    const value = body[field].trim().slice(0, max);
    if ((field === 'name' || field === 'model') && !value) continue;
    provider[field] = value;
  }
  if (body.transport === 'cli' || body.transport === 'api') provider.transport = body.transport;
  // The demo stores no credentials. Connecting only binds the provider to the
  // sandbox runtime; a real adapter would validate and store a secret here.
  provider.configured = true;
  provider.credentialConfigured = true;
  provider.adapter = 'demo-runtime';
  commitFull(req, res);
});

// ---------- marketplaces ----------
app.post('/api/marketplaces', (req, res) => {
  const body = req.body ?? {};
  const nameField = textField(body.name, 60, true, '市场名称');
  if (nameField.error) return res.status(400).json({ error: nameField.error });
  const endpointField = textField(body.endpoint, 300, true, '市场地址');
  if (endpointField.error) return res.status(400).json({ error: endpointField.error });
  const type = ['skills', 'mcp', 'both'].includes(body.type) ? body.type : 'skills';
  const adapter = getMarketAdapter(cleanText(body.adapter, 80));
  if (!adapter) return res.status(400).json({ error: '未知的市场适配器' });
  if (!adapterSupportsType(adapter, type)) {
    return res.status(400).json({ error: '该适配器不支持所选的 marketplace 类型' });
  }
  if (state.marketplaces.some((marketplace) => marketplace.name === nameField.value)) {
    return res.status(409).json({ error: '已存在同名市场' });
  }
  const palette = ['#ffb86b', '#8fe3b0', '#a8b8ff', '#ff9f8a', '#d4a6ff', '#7fe3dd'];
  state.marketplaces.push({
    id: newId('market'),
    name: nameField.value,
    type,
    adapter: adapter.id,
    endpoint: endpointField.value,
    description: cleanText(body.description, 180) || adapter.description,
    color: palette[state.marketplaces.length % palette.length],
    mark: nameField.value.slice(0, 2).toUpperCase(),
    status: 'configured',
    addedAt: isoNow(),
  });
  commitFull(req, res);
});

// ---------- MCP ----------
app.post('/api/mcp/install', (req, res) => {
  const body = req.body ?? {};
  const scope = body.scope === 'personal' ? 'personal' : body.scope === 'global' ? 'global' : null;
  if (!scope) return res.status(400).json({ error: '请选择安装范围' });
  const item = state.mcpCatalog.find((server) => server.id === cleanText(body.catalogId, 80));
  if (!item) return res.status(404).json({ error: 'MCP 目录中不存在该服务' });
  const ownerId = scope === 'personal' ? cleanText(body.nodeId, 80) : null;
  if (scope === 'personal' && !getNode(state, ownerId)) {
    return res.status(400).json({ error: '请选择要安装 MCP 的员工' });
  }
  if (state.mcpServers.some((server) => server.catalogId === item.id && server.scope === scope && (server.ownerId ?? null) === ownerId)) {
    return res.status(409).json({ error: scope === 'global' ? '该 MCP 已全局安装' : '该 MCP 已安装给这位员工' });
  }
  state.mcpServers.push({
    id: newId('mcp-inst'),
    catalogId: item.id,
    name: item.name,
    category: item.category,
    icon: item.icon,
    sourceId: item.sourceId,
    description: item.description,
    tools: item.tools,
    scope,
    ownerId,
    installedAt: isoNow(),
  });
  commitFull(req, res);
});

app.delete('/api/mcp/:id', (req, res) => {
  const index = state.mcpServers.findIndex((server) => server.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'MCP 安装记录不存在' });
  state.mcpServers.splice(index, 1);
  commitFull(req, res);
});

// ---------- CLI ----------
app.post('/api/cli/catalog', (req, res) => {
  const body = req.body ?? {};
  const nameField = textField(body.name, 40, true, 'CLI 名称');
  if (nameField.error) return res.status(400).json({ error: nameField.error });
  const commandField = textField(body.command, 80, true, '启动命令');
  if (commandField.error) return res.status(400).json({ error: commandField.error });
  if (state.cliCatalog.some((item) => item.name.toLowerCase() === nameField.value.toLowerCase())) {
    return res.status(409).json({ error: 'CLI 目录中已存在同名工具' });
  }
  if (state.cliCatalog.some((item) => item.command === commandField.value)) {
    return res.status(409).json({ error: '该命令已在 CLI 目录中' });
  }
  state.cliCatalog.push({
    id: newId('cli'),
    name: nameField.value,
    category: textField(body.category, 20, false, 'CLI 类别').value || '自定义',
    icon: 'terminal',
    sourceId: 'local',
    command: commandField.value,
    description: cleanText(body.description, 160) || '本地登记的 CLI 工具。',
  });
  commitFull(req, res);
});

app.post('/api/cli/install', (req, res) => {
  const body = req.body ?? {};
  const scope = body.scope === 'personal' ? 'personal' : body.scope === 'global' ? 'global' : null;
  if (!scope) return res.status(400).json({ error: '请选择安装范围' });
  const item = state.cliCatalog.find((tool) => tool.id === cleanText(body.catalogId, 80));
  if (!item) return res.status(404).json({ error: 'CLI 目录中不存在该工具' });
  const ownerId = scope === 'personal' ? cleanText(body.nodeId, 80) : null;
  if (scope === 'personal' && !getNode(state, ownerId)) {
    return res.status(400).json({ error: '请选择要安装 CLI 的成员' });
  }
  if (
    state.cliTools.some(
      (tool) => tool.catalogId === item.id && tool.scope === scope && (tool.ownerId ?? null) === ownerId,
    )
  ) {
    return res.status(409).json({ error: scope === 'global' ? '该 CLI 已全局安装' : '该 CLI 已安装给这位成员' });
  }
  state.cliTools.push({
    ...item,
    id: newId('cli-inst'),
    catalogId: item.id,
    scope,
    ownerId,
    installedAt: isoNow(),
  });
  commitFull(req, res);
});

app.delete('/api/cli/:id', (req, res) => {
  const index = state.cliTools.findIndex((tool) => tool.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'CLI 安装记录不存在' });
  state.cliTools.splice(index, 1);
  commitFull(req, res);
});

// ---------- reset ----------
app.post('/api/reset', (req, res) => {
  epoch += 1;
  const fresh = createInitialState();
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  syncNodeStatus(state);
  saveState(state);
  broadcastFull();
  res.json({ state: publicState() });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- static web build (production / local preview) ----------
const webDist = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(path.join(webDist, 'index.html'))) {
  app.use(express.static(webDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !req.accepts('html')) return next();
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error?.status || 500;
  console.error('[hurricane] request failed:', error);
  res.status(status).json({ error: status === 400 ? '请求内容格式有误' : '服务器内部错误' });
});

const heartbeat = setInterval(() => {
  for (const client of sseClients) {
    if (!client.writableEnded) client.write(': ping\n\n');
  }
}, 20000);
heartbeat.unref();

const server = app.listen(PORT, HOST, () => {
  console.log(`[hurricane] API ready on http://${HOST}:${PORT} (data: ${getDataFile()})`);
});

server.on('error', (error) => {
  console.error('[hurricane] server error:', error.message);
  process.exitCode = 1;
});
