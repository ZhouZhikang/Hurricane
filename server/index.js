import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { globalAssignment, uploadedSkill } from './capabilities.js';
import { attachLan } from './lan.js';
import { getDataFile, loadState, saveState } from './store.js';
import { addReport, setDepartment, syncEmployeeDepartments } from './organization.js';
import { createInitialState } from './seed.js';
import {
  createRootTask,
  failTask,
  failTaskTree,
  getNode,
  childrenOf,
  recoverInterruptedTasks,
  syncNodeStatus,
} from './orchestrator.js';
import { createAntMarket, adapterSupportsType, getMarketAdapter, listMarketAdapters } from './adapters/marketplace.js';
import { createScanner, engineView, isBuiltinAgent } from './local-agents.js';
import { runAgentTask } from './agent-tasks.js';
import { AgentError } from './adapters/agent.js';
import { syncYuqueDocument } from './adapters/yuque.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 8787;
const HOST = '127.0.0.1';
const state = loadState();
const antMarket = createAntMarket();
const scanAgents = createScanner();
let agentScan = await scanAgents();
const running = new Map();
let stateRevision = 0;

function normalizeConversationThreads(workspace) {
  const groups = new Map();
  for (const task of workspace.tasks) {
    if (task.parentId || !task.threadId) continue;
    const group = groups.get(task.threadId) ?? [];
    group.push(task);
    groups.set(task.threadId, group);
  }
  let changed = false;
  for (const roots of groups.values()) {
    if (roots.length < 2) continue;
    roots.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const root = roots[0];
    if (!root.messages?.length) {
      root.messages = roots.flatMap(task => [
        { role: 'user', content: task.brief, createdAt: task.createdAt },
        ...(task.result ? [{ role: 'assistant', content: task.result, createdAt: task.completedAt ?? task.createdAt }] : []),
      ]);
    }
    const removedIds = new Set(roots.slice(1).map(task => task.id));
    for (const task of workspace.tasks) {
      if (removedIds.has(task.id)) continue;
      if (removedIds.has(task.rootId)) {
        task.rootId = root.id;
        if (removedIds.has(task.parentId)) task.parentId = root.id;
      }
    }
    for (const event of workspace.events) {
      if (removedIds.has(event.rootId)) event.rootId = root.id;
      if (removedIds.has(event.taskId)) event.taskId = root.id;
    }
    workspace.tasks = workspace.tasks.filter(task => !removedIds.has(task.id));
    root.brief = roots.at(-1).brief;
    root.result = roots.at(-1).result;
    root.status = roots.at(-1).status;
    root.completedAt = roots.at(-1).completedAt;
    root.error = roots.at(-1).error;
    changed = true;
  }
  return changed;
}

const recovered = recoverInterruptedTasks(state);
const departmentsChanged = syncEmployeeDepartments(state.nodes);
syncNodeStatus(state);
const conversationsChanged = normalizeConversationThreads(state);
if (recovered || departmentsChanged || conversationsChanged) {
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
    skillCatalog: state.skillCatalog.map(({ content, ...metadata }) => metadata),
    ...engineView(state, agentScan),
    meta: {
      product: 'Hurricane',
      version: '0.1.0',
      demo: false,
      runtimeMode: 'agent-cli',
      serverTime: isoNow(),
      revision: stateRevision,
    },
    runtimeAdapters: [{ id: 'agent-cli', label: '本机 Agent' }],
    marketplaceAdapters: listMarketAdapters(),
  };
}

function writeEvent(res, payload) {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
  res.flush?.();
}

function broadcastFull() {
  for (const client of sseClients) writeEvent(client, { type: 'full', state: publicState() });
}

function broadcastSnapshot() {
  const payload = liveSnapshot();
  for (const client of sseClients) writeEvent(client, payload);
}

function liveSnapshot() {
  return {
    type: 'snapshot',
    revision: stateRevision,
    tasks: state.tasks,
    events: state.events,
    nodeStatus: Object.fromEntries(state.nodes.map((node) => [node.id, node.status])),
  };
}

function commitFull(req, res) {
  syncNodeStatus(state);
  saveState(state);
  stateRevision += 1;
  broadcastFull();
  res.json({ state: publicState() });
}

function commitSnapshot() {
  syncNodeStatus(state);
  saveState(state);
  stateRevision += 1;
  broadcastSnapshot();
}

function startTask(taskId, provider) {
  const controller = new AbortController();
  const task = state.tasks.find(item => item.id === taskId);
  const eventRootId = task?.rootId ?? taskId;
  running.set(taskId, controller);
  runAgentTask(state, taskId, commitSnapshot, { provider, signal: controller.signal, eventRootId })
    .catch(error => {
      if (controller.signal.aborted) return;
      const message = error instanceof AgentError ? error.message : '执行中断，请检查执行引擎后重试。';
      if (taskId === eventRootId) failTaskTree(state, taskId, message);
      else failTask(state, taskId, message);
      commitSnapshot();
    })
    .finally(() => running.delete(taskId));
}

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// ---------- bootstrap / stream ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, demo: false, tasks: state.tasks.length, clients: sseClients.size, dataFile: getDataFile() });
});

app.get('/api/bootstrap', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ state: publicState() });
});

app.get('/api/snapshot', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(liveSnapshot());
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
  if (!req.is('application/json')) return res.status(415).json({ error: '需要 JSON 请求。' });
  const message = typeof body.message === 'string' ? body.message.trim() :
    [cleanText(body.title, 120), cleanText(body.brief, 8000)].filter(Boolean).join('\n');
  if (!message || message.length > 16000) return res.status(400).json({ error: '请输入 1 至 16000 个字符。' });
  const nodeId = cleanText(body.nodeId, 80) || state.company.ceoId;
  if (!getNode(state, nodeId)) return res.status(400).json({ error: '请选择有效的任务负责人' });
  const view = engineView(state, agentScan);
  const provider = view.providers.find(p => p.id === view.company.defaultProviderId && p.adapter === 'agent-cli');
  if (!provider) return res.status(503).json({ error: '请在执行引擎中配置可用的 Codex 或 Claude Code。' });
  if (running.size >= 4) return res.status(429).json({ error: '当前任务较多，请稍后重试。' });
  const threadId = cleanText(body.threadId, 80);
  let task;
  if (threadId) {
    const thread = state.tasks.find(t => t.id === threadId && t.nodeId === nodeId);
    if (!thread || (!thread.parentId && thread.threadId !== thread.id)) return res.status(400).json({ error: '该对话不可用，请新建对话。' });
    if (running.has(thread.id) || running.has(thread.rootId)) {
      return res.status(409).json({ error: '请等待上一条消息完成。' });
    }
    task = thread;
    if (!task.messages?.length) {
      const originalRoot = state.tasks.find(item => item.id === task.rootId);
      const originalQuestion = originalRoot?.messages?.findLast(item => item.role === 'user')?.content
        || originalRoot?.brief || task.brief;
      task.messages = [
        { role: 'user', content: originalQuestion, createdAt: task.createdAt },
        ...(task.result ? [{ role: 'assistant', content: task.result, createdAt: task.completedAt ?? task.createdAt }] : []),
      ];
    }
    if (task.result && task.messages.at(-1)?.role === 'user') {
      task.messages.push({ role: 'assistant', content: task.result, createdAt: task.completedAt ?? task.createdAt });
    }
    task.messages.push({ role: 'user', content: message, createdAt: isoNow() });
    task.brief = message;
    task.result = null;
    task.error = undefined;
    task.status = 'planning';
    task.startedAt = isoNow();
    task.completedAt = null;
    task.turnId = newId('turn');
  } else {
    const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium';
    const title = message.replace(/\s+/g, ' ').slice(0, 72);
    task = createRootTask(state, { title, brief: message, priority, nodeId });
    task.threadId = task.id;
    task.turnId = newId('turn');
    task.messages = [{ role: 'user', content: message, createdAt: task.createdAt }];
  }
  task.providerId = provider.id;
  task.model = provider.model;
  commitSnapshot();
  res.status(201).json({ state: publicState(), taskId: task.id });
  startTask(task.id, provider);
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
  const siblings = childrenOf(state, parentId);
  const hues = [22, 38, 54, 188, 206, 222, 328, 348, 276, 142];
  const node = {
    id: newId('node'),
    parentId,
    name: nameField.value,
    role: roleField.value,
    unit: unitField.value ?? '',
    avatarHue: hues[state.nodes.length % hues.length],
    order: siblings.length,
    status: 'online',
  };
  const error = addReport(state, parent, node, {
    appointment: cleanText(body.appointment),
    department: cleanText(body.department, 60),
    parentDepartment: cleanText(body.parentDepartment, 60),
  });
  if (error) return res.status(400).json({ error });
  commitFull(req, res);
});

app.patch('/api/nodes/:id', (req, res) => {
  const node = getNode(state, req.params.id);
  if (!node) return res.status(404).json({ error: '节点不存在' });
  const body = req.body ?? {};
  const changes = {};
  for (const field of ['name', 'role', 'unit']) {
    if (typeof body[field] !== 'string') continue;
    const value = body[field].trim().slice(0, field === 'unit' ? 8000 : 48);
    if ((field === 'name' || field === 'role') && !value) {
      return res.status(400).json({ error: `${field === 'name' ? '姓名' : '职位'}不能为空` });
    }
    changes[field] = value;
  }
  if (typeof body.department === 'string') {
    const error = setDepartment(state, node, cleanText(body.department, 60));
    if (error) return res.status(400).json({ error });
  }
  Object.assign(node, changes);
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
app.post('/api/engine/detect', async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ error: '需要 JSON 请求。' });
  agentScan = await scanAgents();
  broadcastFull();
  res.set('Cache-Control', 'no-store').json({ state: publicState() });
});

app.post('/api/engine', async (req, res) => {
  const providerId = cleanText((req.body ?? {}).providerId, 80);
  if (!isBuiltinAgent(providerId)) return res.status(400).json({ error: '请选择自动检测到的 Agent。' });
  agentScan = await scanAgents();
  if (!Object.hasOwn(agentScan.found, providerId)) {
    broadcastFull();
    return res.status(400).json({ error: '未检测到此本地 Agent，请重新检测。' });
  }
  const provider = engineView(state, agentScan).providers.find(p => p.id === providerId);
  if (provider?.adapter !== 'agent-cli') return res.status(400).json({ error: '此 Agent 暂不支持对话执行。' });
  if (req.body.model !== undefined) {
    if (!provider.models.includes(req.body.model)) return res.status(400).json({ error: '该引擎没有此模型，请重新检测。' });
    state.company.models = { ...state.company.models, [providerId]: req.body.model };
  }
  state.company.defaultProviderId = providerId;
  commitFull(req, res);
});

// ---------- skills ----------
app.post('/api/skills/upload', (req, res) => {
  const body = req.body ?? {};
  const ownerId = cleanText(body.nodeId, 80);
  if (!getNode(state, ownerId)) return res.status(400).json({ error: '请选择要添加技能的成员。' });
  let upload;
  try {
    upload = uploadedSkill(body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const existing = state.skillCatalog.find(item => item.sourceId === 'upload' && item.name === upload.name);
  if (existing && existing.content !== upload.content) {
    return res.status(409).json({ error: '已存在同名技能，内容不同。请修改技能名称后重新上传。' });
  }
  if (existing && state.skills.some(skill => skill.catalogId === existing.id &&
    (skill.scope === 'global' || skill.ownerId === ownerId))) {
    return res.status(409).json({ error: '该成员已经拥有此技能。' });
  }
  if (!existing) state.skillCatalog.push(upload);
  assignSkill(existing ?? upload, 'personal', ownerId);
  commitFull(req, res);
});

app.post('/api/skills/install', (req, res) => {
  const body = req.body ?? {};
  const scope = body.scope === 'personal' ? 'personal' : body.scope === 'global' ? 'global' : null;
  if (!scope) return res.status(400).json({ error: '请选择分配范围' });
  const item = antMarket.find('skill', body.catalogId) ?? state.skillCatalog.find(entry => entry.id === body.catalogId);
  if (!item) return res.status(404).json({ error: 'Skill 条目不可用，请刷新目录后重试。' });
  const ownerId = scope === 'personal' ? cleanText(body.nodeId, 80) : null;
  if (scope === 'personal') {
    if (!getNode(state, ownerId)) return res.status(400).json({ error: '请选择要分配 Skill 的员工' });
  }
  if (state.skills.some((skill) => skill.catalogId === item.id && skill.scope === scope && (skill.ownerId ?? null) === ownerId)) {
    return res.status(409).json({ error: scope === 'global' ? '该 Skill 已全局分配' : '该 Skill 已分配给这位员工' });
  }
  assignSkill(item, scope, ownerId);
  commitFull(req, res);
});

function assignSkill(item, scope, ownerId) {
  state.skills.push({
    id: newId('inst'),
    catalogId: item.id,
    name: item.name,
    category: item.category,
    description: item.description,
    icon: item.icon,
    sourceId: item.sourceId,
    version: item.version,
    scope,
    ownerId,
    installedAt: isoNow(),
  });
}

app.delete('/api/skills/:id', (req, res) => {
  const index = state.skills.findIndex((skill) => skill.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: '分配记录不存在' });
  state.skills.splice(index, 1);
  commitFull(req, res);
});

// ---------- knowledge ----------
app.post('/api/knowledge', async (req, res) => {
  const body = req.body ?? {};
  const source = body.source === 'yuque' ? 'yuque' : 'manual';
  let titleField = textField(body.title, 100, source === 'manual', '知识标题');
  if (titleField.error) return res.status(400).json({ error: titleField.error });
  let contentField = textField(body.content, 256000, source === 'manual', '知识内容');
  if (contentField.error) return res.status(400).json({ error: contentField.error });
  let sourceUrl = '';
  let syncedAt = null;
  if (source === 'yuque') {
    const sourceUrlField = textField(body.sourceUrl, 500, true, '语雀文档地址');
    if (sourceUrlField.error) return res.status(400).json({ error: sourceUrlField.error });
    try {
      const synced = await syncYuqueDocument({
        url: sourceUrlField.value,
        token: cleanText(body.yuqueToken, 500),
      });
      sourceUrl = synced.sourceUrl;
      titleField = { value: titleField.value || synced.title };
      contentField = { value: synced.content };
      if (!body.summary && synced.summary) body.summary = synced.summary;
      syncedAt = isoNow();
    } catch (error) {
      return res.status(error.status || 502).json({ error: error.message || '语雀文档同步失败，请重试。' });
    }
  }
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
    type: source === 'yuque' ? 'doc' : 'note',
    source,
    sourceUrl: sourceUrl || undefined,
    syncedAt: syncedAt || undefined,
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

app.post('/api/knowledge/:id/sync', async (req, res) => {
  const doc = state.knowledge.find((item) => item.id === req.params.id);
  if (!doc) return res.status(404).json({ error: '知识条目不存在' });
  if (doc.source !== 'yuque' || !doc.sourceUrl) {
    return res.status(400).json({ error: '只有语雀文档可以同步。' });
  }
  try {
    const synced = await syncYuqueDocument({
      url: doc.sourceUrl,
      token: cleanText(req.body?.yuqueToken, 500),
    });
    doc.title = synced.title || doc.title;
    doc.content = synced.content;
    doc.summary = synced.summary || `${synced.content.replace(/\s+/g, ' ').slice(0, 72)}${synced.content.replace(/\s+/g, ' ').length > 72 ? '…' : ''}`;
    doc.tokens = Math.max(20, Math.ceil(doc.content.length / 1.6));
    doc.updatedAt = isoNow();
    doc.syncedAt = isoNow();
    commitFull(req, res);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message || '语雀文档同步失败，请重试。' });
  }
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
    description: cleanText(body.description, 160) || '手动登记的 Agent 配置。',
    accent: palette[state.providers.length % palette.length],
    mark: name.slice(0, 2).toUpperCase(),
    configured: false,
    credentialConfigured: false,
    adapter: 'demo-runtime',
  };
  state.providers.push(provider);
  commitFull(req, res);
});

app.patch('/api/providers/:id', (req, res) => {
  const provider = state.providers.find((item) => item.id === req.params.id);
  if (!provider) return res.status(404).json({ error: '执行引擎不存在' });
  const body = req.body ?? {};
  if (isBuiltinAgent(provider.id)) {
    return res.status(400).json({ error: '自动发现的 Agent 使用本机配置。' });
  }
  for (const [field, max] of [['name', 48], ['vendor', 48], ['model', 80], ['command', 120], ['endpoint', 240], ['description', 160]]) {
    if (typeof body[field] !== 'string') continue;
    const value = body[field].trim().slice(0, max);
    if ((field === 'name' || field === 'model') && !value) continue;
    provider[field] = value;
  }
  if (body.transport === 'cli' || body.transport === 'api') provider.transport = body.transport;
  provider.configured = false;
  provider.credentialConfigured = false;
  provider.adapter = 'demo-runtime';
  commitFull(req, res);
});

// ---------- marketplaces ----------
app.post('/api/marketplaces/antmcp/search', async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ error: '需要 JSON 请求。' });
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  try {
    const result = await antMarket.search(req.body, controller.signal);
    res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    if (!res.destroyed) res.status(error.status || 502).json({ error: error.status ? error.message : '市场查询失败。' });
  }
});

app.post('/api/marketplaces/detail', async (req, res) => {
  const { kind, catalogId } = req.body ?? {};
  const collections = {
    skill: [state.skillCatalog, state.skills],
    mcp: [state.mcpCatalog, state.mcpServers],
    cli: [state.cliCatalog, state.cliTools],
  };
  if (!Object.hasOwn(collections, kind) || typeof catalogId !== 'string') {
    return res.status(400).json({ error: '请选择有效的目录条目。' });
  }
  const [catalog, installed] = collections[kind];
  const item = antMarket.find(kind, catalogId) ?? catalog.find(row => row.id === catalogId)
    ?? installed.find(row => row.catalogId === catalogId);
  if (!item) return res.status(404).json({ error: '条目已过期，请刷新目录。' });
  res.set('Cache-Control', 'no-store');
  if (item.sourceId !== 'antmcp') {
    return res.json({ description: item.description, content: item.sourceId === 'upload' ? item.content : undefined });
  }
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  try {
    res.json(await antMarket.detail(kind, item, controller.signal));
  } catch (error) {
    if (!res.destroyed) res.status(error.status || 502).json({ error: error.status ? error.message : '无法读取详情。' });
  }
});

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

// ---------- Shared MCP and CLI ----------
function installGlobal(kind, catalog, installed, req, res) {
  const body = req.body ?? {};
  if ((body.scope !== undefined && body.scope !== 'global') || body.nodeId != null || body.ownerId != null) {
    return res.status(400).json({ error: 'MCP 和 CLI 仅支持全员共享，请刷新页面后重试。' });
  }
  if (installed.some(tool => tool.catalogId === body.catalogId)) {
    return res.status(409).json({ error: '已添加到全员共享。' });
  }
  const item = antMarket.find(kind, body.catalogId) ?? catalog.find(entry => entry.id === body.catalogId);
  if (!item) return res.status(404).json({ error: '条目不可用，请刷新目录后重试。' });
  installed.push(globalAssignment(kind, item));
  commitFull(req, res);
}

app.post('/api/mcp/install', (req, res) => {
  installGlobal('mcp', state.mcpCatalog, state.mcpServers, req, res);
});

app.delete('/api/mcp/:id', (req, res) => {
  const index = state.mcpServers.findIndex((server) => server.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'MCP 分配记录不存在' });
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
  const item = {
    id: newId('cli'),
    name: nameField.value,
    category: textField(body.category, 20, false, 'CLI 类别').value || '自定义',
    icon: 'terminal',
    sourceId: 'local',
    command: commandField.value,
    description: cleanText(body.description, 160) || '本地登记的 CLI 工具。',
  };
  state.cliCatalog.push(item);
  state.cliTools.push(globalAssignment('cli', item));
  commitFull(req, res);
});

app.post('/api/cli/install', (req, res) => {
  installGlobal('cli', state.cliCatalog, state.cliTools, req, res);
});

app.delete('/api/cli/:id', (req, res) => {
  const index = state.cliTools.findIndex((tool) => tool.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'CLI 分配记录不存在' });
  state.cliTools.splice(index, 1);
  commitFull(req, res);
});

// ---------- reset ----------
app.post('/api/reset', (req, res) => {
  for (const controller of running.values()) controller.abort();
  running.clear();
  const fresh = createInitialState();
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  syncNodeStatus(state);
  saveState(state);
  stateRevision += 1;
  broadcastFull();
  res.json({ state: publicState() });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- static web build (production / local preview) ----------
const webDist = path.resolve(__dirname, '..', 'dist');
const apiOnly = process.argv.includes('--api-only');
const serveWeb = !apiOnly && fs.existsSync(path.join(webDist, 'index.html'));
if (serveWeb) {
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

if (serveWeb) {
  attachLan(server);
} else if (!apiOnly) {
  console.warn('[hurricane] 缺少前端构建，仅启动本机 API。请先运行 npm run build 再运行 npm start。');
}

server.on('error', (error) => {
  console.error('[hurricane] server error:', error.message);
  process.exitCode = 1;
});
