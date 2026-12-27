import { randomUUID } from 'node:crypto';
import { composeDemoOutput, getRuntime } from './adapters/runtime.js';

export const ACTIVE_STATUSES = new Set(['queued', 'planning', 'running', 'summarizing']);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const iso = (value = new Date()) =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const rid = (prefix) => `${prefix}-${randomUUID().slice(0, 8)}`;

export class SimulationCancelled extends Error {
  constructor() {
    super('Simulation cancelled');
    this.name = 'SimulationCancelled';
  }
}

export function getNode(state, id) {
  return state.nodes.find((node) => node.id === id);
}

export function findTask(state, id) {
  return state.tasks.find((task) => task.id === id);
}

export function childrenOf(state, nodeId) {
  return state.nodes
    .filter((node) => node.parentId === nodeId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function syncNodeStatus(state) {
  const activeNodes = new Set(
    state.tasks
      .filter((task) => task.status !== 'queued' && ACTIVE_STATUSES.has(task.status))
      .map((task) => task.nodeId),
  );
  for (const node of state.nodes) {
    node.status = activeNodes.has(node.id) ? 'working' : 'online';
  }
}

export function snippet(text, max = 74) {
  const compact = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  const firstSentence = (compact.match(/^.*?[。！？]/) || [compact])[0];
  if (firstSentence.length <= max) return firstSentence;
  return `${firstSentence.slice(0, max).trimEnd()}…`;
}

export function pushEvent(state, { kind, actorId = null, targetId = null, taskId = null, rootId = null, message }, at = new Date()) {
  const event = {
    id: rid('evt'),
    kind,
    actorId,
    targetId,
    taskId,
    rootId,
    message,
    at: iso(at),
  };
  state.events.push(event);
  if (state.events.length > 800) {
    state.events.splice(0, state.events.length - 800);
  }
  return event;
}

function dutyPreview(node, limit = 28) {
  const normalized = (node.unit || '').replace(/\s+/g, ' ').replace(/^#{1,6}\s+/, '').trim();
  if (!normalized) return '';
  return normalized.length > limit ? `${normalized.slice(0, limit - 1).trimEnd()}…` : normalized;
}

function childTaskTitle(node) {
  return dutyPreview(node) || `推进${node.role}相关工作`;
}

export function createRootTask(state, { title, brief = '', priority = 'medium', nodeId = state.company.ceoId }) {
  const assignee = getNode(state, nodeId) ?? getNode(state, state.company.ceoId);
  if (!assignee) throw new Error('No assignee available');
  const id = rid('task');
  const createdAt = iso();
  const task = {
    id,
    parentId: null,
    rootId: id,
    nodeId: assignee.id,
    title: title.trim(),
    brief:
      brief.trim() ||
      `围绕「${title.trim()}」完成从策略、设计、工程到增长的全链路交付，并逐级向上汇总结果。`,
    priority,
    status: 'planning',
    depth: 0,
    order: 0,
    createdAt,
    startedAt: createdAt,
    completedAt: null,
    result: null,
  };
  state.tasks.push(task);
  pushEvent(state, {
    kind: 'assign',
    targetId: assignee.id,
    taskId: id,
    rootId: id,
    message: `为 ${assignee.name} 布置任务「${task.title}」`,
  });
  return task;
}

function delegationBrief(parentTask, node, parentNode, contextBrief = parentTask.brief) {
  const context = contextBrief.trim();
  const handoff = `上级任务「${parentTask.title}」${context ? `\n${context}` : ''}`;
  const duty = node.unit?.trim() || node.role;
  return `${handoff}\n\n你的职责与工作指令：\n${duty}\n\n完成后向 ${parentNode?.name ?? '上级'} 汇报。`;
}

export function createChildTask(state, parentTask, node, at = new Date()) {
  const parentNode = getNode(state, parentTask.nodeId);
  const task = {
    id: rid('task'),
    parentId: parentTask.id,
    rootId: parentTask.rootId,
    nodeId: node.id,
    title: childTaskTitle(node),
    brief: delegationBrief(parentTask, node, parentNode, state.tasks.find((task) => task.id === parentTask.rootId)?.brief),
    priority: parentTask.priority,
    status: 'queued',
    depth: parentTask.depth + 1,
    order: node.order ?? 0,
    createdAt: iso(at),
    startedAt: null,
    completedAt: null,
    result: null,
  };
  state.tasks.push(task);
  return task;
}

const MANAGER_TAKEAWAYS = {
  ceo: (goalTitle) =>
    `综合判断：「${goalTitle}」已完成全链路验证，建议进入执行与复盘阶段，并保持“任务可追溯、汇报有结论”的节奏。`,
  'dept-product': () => '产品侧结论：体验路径与用户价值假设均已对齐，可进入发布评审。',
  'dept-tech': () => '技术侧结论：编排、知识检索与前端体验均已验证，具备联调与试点条件。',
  'dept-growth': () => '增长侧结论：内容资产与渠道实验已形成组合拳，可与发布节奏同步推进。',
  'lead-design': () => '设计侧最终交付了可落地的视觉与交互规范，关键流程已具备评审条件。',
  'lead-research': () => '研究侧确认了需求优先级与主要阻力，建议将验证结论纳入下一轮迭代。',
  'lead-platform': () => '平台侧已完成编排与后端能力闭环，具备联调条件。',
  'lead-frontend': () => '前端侧完成界面交付与实时链路接入，体验验收通过。',
  'lead-content': () => '内容侧完成发布资产与品牌表达统一，可直接进入发布队列。',
  'lead-channel': () => '增长侧形成可执行的实验与渠道策略，等待与产品发布节奏对齐。',
};

export function buildManagerResult(state, task) {
  const node = getNode(state, task.nodeId);
  const rootTask = findTask(state, task.rootId);
  const goalTitle = rootTask?.title ?? task.title;
  const children = state.tasks
    .filter((child) => child.parentId === task.id)
    .sort((a, b) => a.order - b.order);
  const bullets = children.map((child) => {
    const childNode = getNode(state, child.nodeId);
    // A manager's report ends with its bottom-line takeaway; a leaf report is
    // one paragraph. Quote the actionable part, not the nested headings.
    const paragraphs = String(child.result ?? '').split(/\n{2,}/);
    const bottomLine = paragraphs[paragraphs.length - 1].trim();
    return `- ${childNode.name}（${childNode.role}）：${snippet(bottomLine, 78)}`;
  });
  const heading = task.parentId === null ? `最终汇总（${children.length} 份汇报）` : `${node.role}汇总（${children.length} 份汇报）`;
  const takeaway =
    MANAGER_TAKEAWAYS[node.id]?.(goalTitle) ??
    `已完成交叉校验，并将下属汇报合并为可执行的结论。`;
  return `${heading}\n${bullets.join('\n')}\n\n${takeaway}`;
}

function globalProvider(state) {
  const provider =
    state.providers.find((item) => item.id === state.company.defaultProviderId) ??
    state.providers.find((item) => item.configured) ??
    state.providers[0];
  if (!provider) throw new Error('尚未配置全局执行引擎');
  return provider;
}

/**
 * Runs a goal down the org tree, one level at a time, then folds the reports
 * back up. Progress is persisted through onChange after every mutation.
 */
export async function simulateTask(state, rootTaskId, onChange = () => {}, opts = {}) {
  const speed = opts.speed ?? 1;
  const isCancelled = opts.isCancelled ?? (() => false);
  const rootTask = findTask(state, rootTaskId);
  if (!rootTask) throw new Error(`Task not found: ${rootTaskId}`);
  const goalTitle = rootTask.title;

  const wait = async (ms) => {
    await delay(Math.max(1, Math.round(ms * speed)));
    if (isCancelled()) throw new SimulationCancelled();
  };

  const runNode = async (nodeId, taskId) => {
    if (isCancelled()) throw new SimulationCancelled();
    const node = getNode(state, nodeId);
    const task = findTask(state, taskId);
    if (!node || !task) throw new Error('Task node disappeared');
    const children = childrenOf(state, nodeId);

    if (children.length) {
      if (task.status !== 'planning') {
        task.status = 'planning';
        task.startedAt = iso();
        onChange();
      }
      await wait(nodeId === state.company.ceoId ? 720 : 520);

      const childTasks = children.map((child) => createChildTask(state, task, child));
      task.status = 'running';
      pushEvent(state, {
        kind: 'delegate',
        actorId: node.id,
        targetId: node.parentId,
        taskId: task.id,
        rootId: task.rootId,
        message: `${node.name} 拆解「${task.title}」，下派 ${children.length} 项任务：${children.map((child) => child.name).join('、')}`,
      });
      onChange();

      await Promise.all(childTasks.map((childTask) => runNode(childTask.nodeId, childTask.id)));

      task.status = 'summarizing';
      onChange();
      await wait(node.type === 'ceo' ? 900 : node.type === 'dept' ? 760 : 640);

      const provider = opts.provider ?? globalProvider(state);
      const runtime = getRuntime(provider);
      const result = await runtime.execute({
        node,
        task,
        provider,
        goalTitle,
        kind: 'summary',
        draft: buildManagerResult(state, task),
      });
      if (isCancelled()) throw new SimulationCancelled();

      task.result = result.text;
      task.status = 'done';
      task.completedAt = iso();
      if (task.parentId === null) {
        pushEvent(state, {
          kind: 'complete',
          actorId: node.id,
          taskId: task.id,
          rootId: task.rootId,
          message:
            node.id === state.company.ceoId
              ? `${node.name} 已完成最终汇总：「${goalTitle}」全部完成。`
              : `${node.name} 向任务发起人提交结果：「${goalTitle}」全部完成。`,
        });
      } else {
        const parentNode = getNode(state, node.parentId);
        pushEvent(state, {
          kind: 'summary',
          actorId: node.id,
          targetId: node.parentId,
          taskId: task.id,
          rootId: task.rootId,
          message: `${node.name} 汇总 ${children.length} 份汇报，向 ${parentNode?.name ?? '上级'} 汇报：${snippet(task.result, 66)}`,
        });
      }
      onChange();
      return;
    }

    task.status = 'running';
    task.startedAt = iso();
    onChange();
    await wait(1200 + (node.order ?? 0) * 140);

    const provider = opts.provider ?? globalProvider(state);
    const runtime = getRuntime(provider);
    const result = await runtime.execute({
      node,
      task,
      provider,
      goalTitle,
      kind: 'leaf',
      draft: composeDemoOutput({ node, goalTitle }),
    });
    if (isCancelled()) throw new SimulationCancelled();

    task.result = result.text;
    task.status = 'done';
    task.completedAt = iso();
    if (task.parentId === null) {
      pushEvent(state, {
        kind: 'complete',
        actorId: node.id,
        taskId: task.id,
        rootId: task.rootId,
        message: `${node.name} 完成任务「${task.title}」，向发起人提交结果：${snippet(task.result, 66)}`,
      });
    } else {
      const parentNode = getNode(state, node.parentId);
      pushEvent(state, {
        kind: 'report',
        actorId: node.id,
        targetId: node.parentId,
        taskId: task.id,
        rootId: task.rootId,
        message: `${node.name} 完成「${task.title}」，向 ${parentNode?.name ?? '上级'} 汇报：${snippet(task.result, 66)}`,
      });
    }
    onChange();
  };

  await runNode(rootTask.nodeId, rootTask.id);
}

export function failTaskTree(state, rootTaskId, reason) {
  const now = iso();
  let changed = false;
  for (const task of state.tasks) {
    if (task.rootId !== rootTaskId || !ACTIVE_STATUSES.has(task.status)) continue;
    task.status = 'failed';
    task.completedAt = now;
    task.error = reason;
    task.result = task.result || `执行中断：${reason}`;
    changed = true;
  }
  if (changed) {
    const rootTask = findTask(state, rootTaskId);
    pushEvent(state, {
      kind: 'failed',
      targetId: rootTask?.nodeId ?? state.company.ceoId,
      taskId: rootTaskId,
      rootId: rootTaskId,
      message: `任务「${rootTask?.title ?? '未命名目标'}」未完成：${reason}`,
    });
  }
  return changed;
}

export function failTask(state, taskId, reason) {
  const start = findTask(state, taskId);
  if (!start) return false;
  const ids = new Set([taskId]);
  let changed = false;
  for (const task of state.tasks) {
    if (task.parentId && ids.has(task.parentId)) ids.add(task.id);
  }
  const now = iso();
  for (const task of state.tasks) {
    if (!ids.has(task.id) || !ACTIVE_STATUSES.has(task.status)) continue;
    task.status = 'failed';
    task.completedAt = now;
    task.error = reason;
    task.result = task.result || `执行中断：${reason}`;
    changed = true;
  }
  if (changed) {
    pushEvent(state, {
      kind: 'failed', actorId: start.nodeId, targetId: start.parentId ? getNode(state, start.parentId)?.id ?? null : null,
      taskId, rootId: start.rootId, message: `${getNode(state, start.nodeId)?.name ?? '员工'} 的对话未完成：${reason}`,
    });
  }
  return changed;
}

export function recoverInterruptedTasks(state) {
  const rootIds = new Set(
    state.tasks.filter((task) => ACTIVE_STATUSES.has(task.status)).map((task) => task.rootId),
  );
  let changed = false;
  for (const rootId of rootIds) {
    changed = failTaskTree(state, rootId, '服务重启，任务执行中断，请重新发起。') || changed;
  }
  return changed;
}

/**
 * Builds a completed goal for the seed data without any timers. The task tree
 * and events are deterministic so the first paint already tells a story.
 */
export function appendSeedGoal(state, { idPrefix, title, brief, priority, createdAt, completedAt }) {
  const ceo = getNode(state, state.company.ceoId);
  const rootId = `${idPrefix}--ceo`;
  const rootTask = {
    id: rootId,
    parentId: null,
    rootId,
    nodeId: ceo.id,
    title,
    brief,
    priority,
    status: 'done',
    depth: 0,
    order: 0,
    createdAt,
    startedAt: createdAt,
    completedAt,
    result: null,
  };
  state.tasks.push(rootTask);
  const taskByNode = new Map([[ceo.id, rootTask]]);

  const build = (nodeId, parentTask) => {
    const parentNode = getNode(state, nodeId);
    const children = childrenOf(state, nodeId);
    const childTasks = children.map((child) => {
      const childTask = {
        id: `${idPrefix}--${child.id}`,
        parentId: parentTask.id,
        rootId,
        nodeId: child.id,
        title: childTaskTitle(child),
        brief: delegationBrief(parentTask, child, parentNode, brief),
        priority,
        status: 'done',
        depth: parentTask.depth + 1,
        order: child.order ?? 0,
        createdAt,
        startedAt: createdAt,
        completedAt,
        result: null,
      };
      state.tasks.push(childTask);
      taskByNode.set(child.id, childTask);
      return childTask;
    });
    for (const childTask of childTasks) build(childTask.nodeId, childTask);
    if (childTasks.length === 0) {
      parentTask.result = composeDemoOutput({ node: parentNode, goalTitle: title });
    } else {
      parentTask.result = buildManagerResult(state, parentTask);
    }
  };
  build(ceo.id, rootTask);

  const drafts = [
    {
      kind: 'assign',
      targetId: ceo.id,
      taskId: rootId,
      message: `CEO ${ceo.name} 收到目标「${title}」`,
    },
  ];

  const preOrder = (nodeId) => {
    const node = getNode(state, nodeId);
    const task = taskByNode.get(nodeId);
    const children = childrenOf(state, nodeId);
    if (!children.length) return;
    drafts.push({
      kind: 'delegate',
      actorId: node.id,
      targetId: node.parentId,
      taskId: task.id,
      message: `${node.name} 拆解「${task.title}」，下派 ${children.length} 项任务：${children.map((child) => child.name).join('、')}`,
    });
    for (const child of children) preOrder(child.id);
  };
  preOrder(ceo.id);

  const leafReports = (nodeId) => {
    const node = getNode(state, nodeId);
    const task = taskByNode.get(nodeId);
    const children = childrenOf(state, nodeId);
    if (!children.length) {
      const parentNode = getNode(state, node.parentId);
      drafts.push({
        kind: 'report',
        actorId: node.id,
        targetId: node.parentId,
        taskId: task.id,
        message: `${node.name} 完成「${task.title}」，向 ${parentNode?.name ?? '上级'} 汇报：${snippet(task.result, 70)}`,
      });
      return;
    }
    for (const child of children) leafReports(child.id);
  };
  leafReports(ceo.id);

  const postOrder = (nodeId) => {
    const node = getNode(state, nodeId);
    const task = taskByNode.get(nodeId);
    const children = childrenOf(state, nodeId);
    for (const child of children) postOrder(child.id);
    if (nodeId !== ceo.id && children.length) {
      const parentNode = getNode(state, node.parentId);
      drafts.push({
        kind: 'summary',
        actorId: node.id,
        targetId: node.parentId,
        taskId: task.id,
        message: `${node.name} 汇总 ${children.length} 份汇报，向 ${parentNode?.name ?? '上级'} 汇报：${snippet(task.result, 64)}`,
      });
    }
  };
  postOrder(ceo.id);

  drafts.push({
    kind: 'complete',
    actorId: ceo.id,
    taskId: rootId,
    message: `${ceo.name} 已完成最终汇总：「${title}」全部完成。`,
  });

  const start = new Date(createdAt).getTime();
  const end = new Date(completedAt).getTime();
  drafts.forEach((draft, index) => {
    const at = start + Math.round(((index + 0.5) / drafts.length) * (end - start));
    pushEvent(state, { ...draft, rootId }, new Date(at));
  });
}
