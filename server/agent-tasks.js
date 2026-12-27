import { AgentError, askAgent, skillInstructions } from './adapters/agent.js';
import { childrenOf, createChildTask, findTask, getNode, pushEvent, snippet } from './orchestrator.js';

const available = (items, id) => items.filter(item => item.scope === 'global' || item.ownerId === id);

function globalCapabilities(state) {
  const describe = item => ({
    name: item.name,
    description: item.description,
    catalogId: item.catalogId,
    command: item.command,
    sourceId: item.sourceId,
    scope: 'global',
    ...(item.remoteUrl ? { remoteUrl: item.remoteUrl, transportType: item.transportType } : {}),
    ...(item.requiresAuth ? { requiresAuth: true } : {}),
  });
  return {
    mcp: state.mcpServers.filter(item => item.scope === 'global').map(describe),
    cli: state.cliTools.filter(item => item.scope === 'global').map(describe),
  };
}

function taskExecutionGuidance(task, capabilities) {
  const text = `${task.title ?? ''}\n${task.brief ?? ''}`;
  const hasAntLogs = [...(capabilities.mcp ?? []), ...(capabilities.cli ?? [])]
    .some(item => /antlogs/i.test(`${item.name ?? ''} ${item.catalogId ?? ''}`));
  if (!hasAntLogs || !/trace|链路/.test(text) || !/活动/.test(text) || !/未透出|不出|没出|未返回/.test(text)) return '';
  return [
    '针对 trace 与活动未透出排查，优先使用已授权的 antlogs-cli 或 antlogs MCP 查询 Paygrowth 应用日志。',
    '优先通过应用日志配置发现接口定位 region=et15、app=paygrowth 的实际 logstore，再查询 new_operation-digest.log、strategy-access.log、paygrowth-facade.log 或 paygrowth-rpc.log。不要把无关的通用 trace_log 项目作为唯一查询来源。',
    '如果归因详情接口要求 strategyId、sceneId、startTime、endTime、version，先从 trace 日志或活动版本接口补齐可确认字段。无法补齐时说明具体缺失和查询结果，不能凭空推断原因。某个日志项目返回 READ 权限错误时，记录原始错误并继续核对 Paygrowth 应用日志是否可访问。',
    '这类活动未透出问题必须按 activityId → version → strategyId → 归因详情接口 → 按返回结果逐环节分析 → 知识增强回答的顺序执行。完成归因详情接口调用前，不得把同一 trace 下其他策略的日志现象写成当前活动的最终原因。',
  ].join('\n');
}

function selectSkills(skills, task) {
  const text = `${task.title ?? ''}\n${task.brief ?? ''}`;
  const wanted = new Set();
  if (/trace|交易|未透出|不出|不准入|策略未推荐/.test(text)) {
    wanted.add('transaction-troubleshooter');
    wanted.add('final-return-query');
  }
  if (/流量|准入率|量级|趋势/.test(text)) wanted.add('traffic-analyzer');
  if (/立减|绑卡|优惠未|优惠不/.test(text)) wanted.add('ediscount');
  if (/平台|白屏|打不开|接口超时/.test(text)) wanted.add('platform-support');
  if (/配置|发布|延期|灰度|白名单/.test(text)) wanted.add('consultation');
  if (/代码|实现|调用链|分支条件/.test(text)) wanted.add('consultation');
  if (!wanted.size) return skills;
  const selected = skills.filter(skill => {
    const name = `${skill.name ?? ''} ${skill.catalogId ?? ''}`.toLowerCase();
    return [...wanted].some(keyword => name.includes(keyword));
  });
  const enhancer = skills.filter(skill => /knowledge-answer-enhancer/i.test(`${skill.name} ${skill.catalogId}`));
  const result = [...new Map([...selected, ...enhancer].map(skill => [skill.catalogId, skill])).values()];
  return result.length ? result : skills;
}

function decision(text, reports) {
  let parsed;
  try {
    parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  } catch {
    throw new AgentError('未能解析负责人的任务安排，请重试。');
  }
  const jobs = parsed?.delegate;
  if (!Array.isArray(jobs) || typeof parsed.answer !== 'string' ||
      (!jobs.length && !parsed.answer.trim()) || jobs.length > reports.length ||
      jobs.some(job => !reports.some(node => node.id === job?.nodeId) ||
        typeof job.task !== 'string' || !job.task.trim()) ||
      new Set(jobs.map(job => job.nodeId)).size !== jobs.length) {
    throw new AgentError('负责人返回了无效的任务安排，请重新发送。');
  }
  return { answer: parsed.answer.trim(), jobs };
}

function instructions(decide, summary) {
  const rules = [
    '你是 Hurricane 员工。按你的职位、职责、适用技能和知识完成用户的任务。直接给出具体、真实、有用的回答，使用用户的语言。',
    '员工专属系统提示词来自组织架构中的员工资料，是当前员工的工作约束和行为要求。必须优先遵守其中的职责、流程、输出格式和边界，并把它应用到当前任务及后续汇总中。',
    '已安装 Skill 是执行协议，不是背景资料。先选择与当前任务最匹配的 Skill，再严格按正文中的顺序、调用契约、停止条件和最终输出规范执行。Skill 要求的接口、MCP 或 CLI 调用没有完成前，不得直接给出最终结论。每一步都要以真实返回结果为依据，完成后再进行下一步。',
    '你可以使用系统提供的全局 MCP 和 CLI 能力完成实际查询或操作。只使用任务上下文中列出的能力，优先调用与问题直接相关的能力。调用后根据真实返回结果作答，不能根据技能说明猜测结果，也不能声称完成了没有成功返回证据的操作。',
    '不要调用未列出的 MCP、CLI、网络服务或外部命令，不要通过任意脚本绕过能力范围。遇到未授权、登录失效、网络失败或参数不足时，明确说明实际错误和缺失信息。',
  ];
  if (summary) rules.push('根据下属实际汇报，检查差异并综合回答当前任务。直接给出最终答复，不要返回委派 JSON。');
  else if (decide) rules.push(
    '能自己处理就直接回答。需要下属的专长或用户要求委派时，只选相关直属下属，明确给出具体工作和必要背景。不得整组机械分发。',
    '只输出 JSON。直接回答格式 {"answer":"完整答复","delegate":[]}。委派格式 {"answer":"","delegate":[{"nodeId":"直属下属的 id","task":"具体子任务"}]}。');
  else rules.push('没有可委派的下属。请直接作答，给出实际成果。');
  return rules.join('\n');
}

export async function runAgentTask(state, taskId, onChange, {
  provider, signal, ask = askAgent, loadSkill = skillInstructions, eventRootId = taskId,
}) {
  const root = findTask(state, taskId);
  const messages = root.messages ?? [];
  const currentMessageIndex = messages.findLastIndex(message => message.role === 'user');
  const history = [];
  if (messages.length > 0) {
    for (let index = 0; index < currentMessageIndex; index += 1) {
      const question = messages[index];
      const answer = messages[index + 1];
      if (question?.role === 'user' && answer?.role === 'assistant') {
        history.push({ question: question.content.slice(0, 4000), answer: answer.content.slice(0, 4000) });
        index += 1;
      }
    }
  } else {
    // Compatibility for tasks created before conversations were stored on the root task.
    state.tasks.filter(t => !t.parentId && t.id !== root.id && t.threadId === root.threadId &&
      t.nodeId === root.nodeId && t.status === 'done').slice(-6)
      .forEach(task => history.push({ question: task.brief.slice(0, 4000), answer: task.result.slice(0, 4000) }));
  }
  history.splice(0, Math.max(0, history.length - 6));
  const documents = new Map();
  function skillsOf(node) {
    const assigned = available(state.skills, node.id);
    return [...new Map(assigned.map(skill => [skill.catalogId, skill])).values()];
  }
  const profile = node => ({
    id: node.id, name: node.name, role: node.role, department: node.department, responsibilities: node.unit,
  });
  const reportProfile = node => ({
    ...profile(node),
    skills: skillsOf(node).map(s => ({ name: s.name, description: s.description })),
    team: childrenOf(state, node.id).map(child => ({
      name: child.name, role: child.role, skills: skillsOf(child).map(s => s.name),
    })),
  });

  async function readInstructions(skill) {
    const uploaded = state.skillCatalog.find(item => item.id === skill.catalogId)?.content;
    if (uploaded) return uploaded;
    if (skill.sourceId !== 'skillssh' || !skill.catalogId?.startsWith('skillssh:skill:')) return '';
    if (!documents.has(skill.catalogId)) {
      const content = await loadSkill(skill, signal).catch(() => '');
      signal.throwIfAborted();
      documents.set(skill.catalogId, content);
    }
    return documents.get(skill.catalogId);
  }

  async function skillContext(node, task) {
    const skills = selectSkills(skillsOf(node), task);
    // Share the context budget across skills so a large document cannot crowd out later skills.
    const limit = Math.min(16000, Math.floor(48000 / Math.max(1, skills.length)));
    const result = [];
    for (let i = 0; i < skills.length; i += 3) {
      signal.throwIfAborted();
      const batch = skills.slice(i, i + 3);
      const bodies = await Promise.all(batch.map(readInstructions));
      for (const [index, skill] of batch.entries()) {
        const content = bodies[index].slice(0, limit);
        if (!content) (task.summaryOnlySkills ??= []).push(skill.name);
        result.push({ name: skill.name, description: skill.description, content });
      }
    }
    return result;
  }

  async function run(task) {
    signal.throwIfAborted();
    const node = getNode(state, task.nodeId);
    const reports = childrenOf(state, node.id);
    task.providerId = provider.id;
    task.model = provider.model;
    task.startedAt ??= new Date().toISOString();
    task.status = reports.length ? 'planning' : 'running';
    onChange();
    const context = {
      employee: profile(node),
      skills: await skillContext(node, task),
      capabilities: globalCapabilities(state),
      knowledge: available(state.knowledge, node.id).map(doc => ({ title: doc.title, content: doc.content.slice(0, 6000) })).slice(-10),
      history: task.parentId ? [] : history,
      task: task.brief,
    };
    async function request(answers) {
      signal.throwIfAborted();
      const decide = !answers && reports.length > 0;
      const guidance = taskExecutionGuidance(task, context.capabilities);
      const employeePrompt = node.unit?.trim() || '未配置额外的员工系统提示词。请依据职位、技能、知识和任务要求完成工作。';
      const prompt = [
        instructions(decide, !!answers),
        '【员工专属系统提示词开始】',
        employeePrompt,
        '【员工专属系统提示词结束】',
        guidance,
        JSON.stringify({
        ...context, directReports: decide ? reports.map(reportProfile) : [], answers,
        }),
      ].filter(Boolean).join('\n');
      const output = await ask({ provider, prompt, decide, signal, capabilities: context.capabilities });
      signal.throwIfAborted();
      if (!output?.trim()) throw new AgentError('模型未返回内容，请重试。');
      return output.trim();
    }

    const initial = await request();
    const { answer, jobs } = reports.length ? decision(initial, reports) : { answer: initial, jobs: [] };
    if (jobs.length) {
      task.status = 'running';
      const children = jobs.map(job => {
        const child = getNode(state, job.nodeId);
        const subtask = createChildTask(state, task, child);
        subtask.turnId = task.turnId;
        subtask.title = snippet(job.task, 72);
        subtask.brief = job.task.trim();
        pushEvent(state, { kind: 'delegate', actorId: node.id, targetId: child.id, taskId: subtask.id,
          rootId: eventRootId, message: `${node.name} 请 ${child.name} 协助：${subtask.title}` });
        return subtask;
      });
      onChange();
      // Keep the number of simultaneous model calls bounded even for deep teams.
      for (const child of children) await run(child);
      signal.throwIfAborted();
      task.status = 'summarizing';
      onChange();
      task.result = await request(children.map(child => ({
        name: getNode(state, child.nodeId).name, task: child.brief, result: child.result,
      })));
    } else {
      task.result = answer;
    }
    task.status = 'done';
    task.completedAt = new Date().toISOString();
    if (!task.parentId || task.messages?.length) {
      task.messages ??= [];
      task.messages.push({ role: 'assistant', content: task.result, createdAt: task.completedAt });
    }
    pushEvent(state, { kind: !task.parentId ? 'complete' : jobs.length ? 'summary' : 'report',
      actorId: node.id, targetId: task.parentId ? node.parentId : null, taskId: task.id,
      rootId: eventRootId, message: `${node.name} 已${jobs.length ? '汇总汇报' : '回答'}：${snippet(task.result)}` });
    onChange();
  }
  await run(root);
}
