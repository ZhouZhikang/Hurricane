import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from './seed.js';
import { createRootTask, failTaskTree } from './orchestrator.js';
import { runAgentTask } from './agent-tasks.js';
import { AgentError } from './adapters/agent.js';

function setup() {
  const state = createInitialState();
  state.nodes.push(
    { id: 'sales', name: '销售', parentId: 'member-1' },
    { id: 'design', name: '设计', parentId: 'member-1' },
    { id: 'quote', name: '报价员', parentId: 'sales' },
  );
  const root = createRootTask(state, { title: '报价', brief: '三个杯子总价多少？' });
  root.threadId = root.id;
  const provider = { id: 'codex', model: 'model-a' };
  const controller = new AbortController();
  const snapshots = [];
  const run = (ask, loadSkill) => runAgentTask(state, root.id, () => snapshots.push(root.status), {
    provider, signal: controller.signal, loadSkill,
    ask: ({ prompt, decide, provider }) => ask(JSON.parse(prompt.split('\n').at(-1)), decide, provider, prompt),
  });
  return { state, root, run, controller, snapshots };
}

const plan = (answer, ...ids) => JSON.stringify({ answer, delegate: ids.map(nodeId => ({ nodeId, task: '计算三件总价' })) });

test('a manager can answer directly, with scoped instructions, knowledge and recent turns only', async () => {
  const { state, root, run } = setup();
  state.skills.push({ name: '报价', catalogId: 'upload-1', scope: 'personal', ownerId: 'member-1' });
  state.skillCatalog.push({ id: 'upload-1', content: '单价37' });
  state.knowledge.push({ scope: 'global', title: '免运费', content: '包邮' },
    { scope: 'personal', ownerId: 'quote', title: '内部说明', content: '其他员工的知识' });
  const previous = { nodeId: 'member-1', status: 'done', threadId: root.id, result: '好的', brief: '只报总价' };
  state.tasks.unshift(previous, { ...previous, threadId: 'other' }, { ...previous, status: 'failed' });
  await run((input, decide) => {
    assert.equal(decide, true);
    assert.deepEqual(input.history, [{ question: '只报总价', answer: '好的' }]);
    assert.deepEqual(input.knowledge, [{ title: '免运费', content: '包邮' }]);
    assert.equal(input.skills[0].content, '单价37');
    return plan('111元');
  });
  assert.equal(root.result, '111元');
  assert.ok(!state.tasks.some(t => t.parentId));
});

test('the assigned employee system prompt is injected before task context', async () => {
  const { state, root, run } = setup();
  root.nodeId = 'quote';
  state.nodes.find(node => node.id === 'quote').unit = '必须先核对原始数据，只能输出结论和证据。';
  let capturedPrompt = '';
  await run((_, __, ___, prompt) => {
    capturedPrompt = prompt;
    return '已按要求核对原始数据。';
  });
  assert.match(capturedPrompt, /【员工专属系统提示词开始】\n必须先核对原始数据，只能输出结论和证据。\n【员工专属系统提示词结束】/);
  assert.ok(capturedPrompt.indexOf('员工专属系统提示词开始') < capturedPrompt.indexOf('"employee"'));
});

test('delegation selects direct reports only, uses the same model and rolls real answers up each level', async () => {
  const { state, root, run, snapshots } = setup();
  state.skills.push({ scope: 'personal', ownerId: 'quote', catalogId: 'upload-1', name: '报价' });
  state.skillCatalog.push({ id: 'upload-1', content: '内部价格为37' });
  const calls = [];
  await run(({ employee, skills, answers, directReports }, decide, provider) => {
    calls.push(employee.id);
    assert.equal(provider.model, 'model-a');
    if (decide) {
      assert.equal(skills.length, 0);
      assert.doesNotMatch(JSON.stringify(directReports), /内部价格为37/);
      return plan('', employee.id === 'member-1' ? 'sales' : 'quote');
    }
    if (employee.id === 'quote') {
      assert.equal(skills[0].content, '内部价格为37');
      return '37 x 3 = 111';
    }
    assert.equal(answers.length, 1);
    return employee.name + '确认 ' + answers[0].result;
  });
  assert.deepEqual(calls, ['member-1', 'sales', 'quote', 'sales', 'member-1']);
  assert.match(root.result, /销售确认 37 x 3 = 111/);
  assert.ok(snapshots.includes('summarizing'));
  assert.equal(state.tasks.length, 3);
  assert.ok(state.tasks.every(t => t.model === 'model-a' && t.status === 'done'));
});

test('invalid, duplicate or indirect assignments never create child tasks', async () => {
  for (const output of ['bad json', plan(''), plan('', 'sales', 'sales'), plan('', 'quote'), plan('', 'member-1')]) {
    const { state, run } = setup();
    await assert.rejects(run(() => output), AgentError);
    assert.equal(state.tasks.length, 1);
  }
});

test('a market skill is read once per task and a failed download falls back to its description', async () => {
  const { state, root, run } = setup();
  const skill = { scope: 'global', sourceId: 'skillssh', catalogId: 'skillssh:skill:acme/demo', name: '市场技能', description: '报价说明' };
  state.skills.push(skill, { ...skill, scope: 'personal', ownerId: 'member-1' });
  let downloads = 0;
  await run(({ skills, employee }, decide) => {
    assert.deepEqual(skills, [{ name: '市场技能', description: '报价说明', content: '' }]);
    return decide ? plan('', 'design') : employee.name;
  }, async () => { downloads++; throw Error('offline'); });
  assert.equal(downloads, 1);
  assert.deepEqual(root.summaryOnlySkills, ['市场技能']);
});

test('a failed child fails the tree without generating a fabricated summary', async () => {
  const { state, root, run } = setup();
  await assert.rejects(run((_, decide) => {
    if (decide) return plan('', 'design');
    throw new AgentError('模型不可用');
  }), /模型不可用/);
  failTaskTree(state, root.id, '模型不可用');
  assert.ok(state.tasks.every(t => t.status === 'failed' && t.error === '模型不可用'));
  assert.equal(state.events.at(-1).kind, 'failed');
  assert.doesNotMatch(state.events.at(-1).message, /服务中断/);
});

test('a cancelled turn cannot create tasks from a late answer', async () => {
  const { state, run, controller } = setup();
  await assert.rejects(run(() => {
    controller.abort();
    return plan('', 'sales');
  }), { name: 'AbortError' });
  assert.equal(state.tasks.length, 1);
});

test('follow-up turns keep one root task and append one conversation transcript', async () => {
  const { state, root, run } = setup();
  root.nodeId = 'quote';
  root.messages = [{ role: 'user', content: '第一问', createdAt: root.createdAt }];
  root.turnId = 'turn-one';
  await run(() => '第一答');
  root.messages.push({ role: 'user', content: '第二问', createdAt: new Date().toISOString() });
  root.brief = '第二问';
  root.result = null;
  root.status = 'planning';
  root.turnId = 'turn-two';
  await run(({ history }) => {
    assert.deepEqual(history, [{ question: '第一问', answer: '第一答' }]);
    return '第二答';
  });
  assert.equal(state.tasks.filter(task => !task.parentId).length, 1);
  assert.deepEqual(root.messages.map(message => [message.role, message.content]), [
    ['user', '第一问'], ['assistant', '第一答'], ['user', '第二问'], ['assistant', '第二答'],
  ]);
});
