import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, migrateState } from './seed.js';
import { createRootTask, simulateTask } from './orchestrator.js';

function addNode(state, node) {
  state.nodes.push({
    unit: '',
    department: '',
    avatarHue: 214,
    order: state.nodes.length,
    status: 'online',
    ...node,
  });
}

test('initial workspace is a clean ordinary-member scaffold with open markets and no demo entries', () => {
  const state = createInitialState();
  assert.equal(state.schema, 8);
  assert.equal(state.nodes.length, 1);
  const member = state.nodes[0];
  assert.equal(member.id, 'member-1');
  assert.equal(member.parentId, null);
  assert.equal(member.department, '');
  assert.equal(state.organization.name, '未命名组织');
  assert.equal(member.name, '新员工');
  assert.equal(member.role, '普通员工');
  assert.equal(state.tasks.length, 0);
  assert.equal(state.events.length, 0);
  assert.equal(state.skills.length, 0);
  assert.equal(state.knowledge.length, 0);
  assert.equal(state.mcpServers.length, 0);
  assert.equal(state.cliTools.length, 0);
  assert.ok(state.providers.length > 0);
  assert.ok(state.providers.every((provider) => provider.id));
  assert.equal(state.organization.defaultProviderId, 'deepseek-harness');
  assert.ok(state.providers.some((provider) => provider.id === 'deepseek-harness'));
  assert.equal('providerId' in member, false);
  assert.equal('type' in member, false);
  assert.equal('ceoId' in state.organization, false);
  assert.deepEqual([state.skillCatalog, state.mcpCatalog, state.cliCatalog], [[], [], []]);
  assert.deepEqual(state.marketplaces, []);
});

test('older seeded schemas are replaced by the clean workspace', () => {
  for (const schema of [1, 2]) {
    const oldState = createInitialState();
    oldState.schema = schema;
    oldState.nodes.push({ id: 'legacy', parentId: 'member-1', name: '旧成员', role: '旧职位', type: 'dept' });
    oldState.tasks.push({ id: 'legacy-task' });

    const migrated = migrateState(oldState);
    assert.equal(migrated.schema, 8);
    assert.equal(migrated.nodes.length, 1);
    assert.equal(migrated.nodes[0].name, '新员工');
    assert.equal(migrated.tasks.length, 0);
    assert.equal(oldState.schema, schema, 'migration must not mutate the old snapshot');
    assert.equal(oldState.nodes.length, 2);
  }
  assert.equal(migrateState({ schema: 99 }), null);
  assert.equal(migrateState(null), null);
});

test('schema 3 keeps the workspace and gains the CLI catalog', () => {
  const oldState = createInitialState();
  oldState.schema = 3;
  delete oldState.cliCatalog;
  delete oldState.cliTools;
  oldState.nodes.push({ id: 'kept-member', parentId: 'member-1', name: '保留成员', role: '产品负责人', type: 'dept' });
  oldState.tasks.push({ id: 'kept-task' });

  const migrated = migrateState(oldState);
  assert.equal(migrated.schema, 8);
  assert.equal(migrated.nodes.length, 2);
  assert.equal(migrated.tasks.length, 1);
  assert.deepEqual(migrated.cliCatalog, []);
  assert.deepEqual(migrated.cliTools, []);
  assert.equal('providerId' in migrated.nodes[1], false);
  assert.equal(oldState.schema, 3, 'migration must not mutate the old snapshot');
  assert.equal(oldState.nodes.length, 2);
  assert.equal('cliCatalog' in oldState, false);
});

test('schema 4 keeps the workspace and migrates runtime binding to a global setting', () => {
  const oldState = createInitialState();
  oldState.schema = 4;
  oldState.organization = {
    name: '未命名公司',
    defaultProviderId: 'deepseek',
    tagline: '设置 CEO 与团队，把目标逐级拆解，把汇报逐级汇总。',
  };
  oldState.providers = oldState.providers.map((provider) =>
    provider.id === 'deepseek-harness'
      ? {
          ...provider,
          id: 'deepseek',
          name: 'DeepSeek',
          model: 'deepseek-chat',
          transport: 'api',
          command: '',
          endpoint: 'https://api.deepseek.com',
          mark: 'DS',
        }
      : provider,
  );
  oldState.nodes[0].providerId = 'deepseek';
  oldState.nodes.push({
    id: 'kept-member',
    parentId: 'member-1',
    name: '保留成员',
    role: '产品负责人',
    type: 'dept',
    department: '产品部',
    unit: '',
    providerId: 'claude',
    avatarHue: 214,
    order: 1,
    status: 'online',
  });
  oldState.tasks.push({ id: 'kept-task' });

  const migrated = migrateState(oldState);
  assert.equal(migrated.schema, 8);
  assert.equal(migrated.organization.defaultProviderId, 'deepseek-harness');
  assert.ok(migrated.providers.some((provider) => provider.id === 'deepseek-harness'));
  assert.ok(migrated.providers.every((provider) => provider.id !== 'deepseek'));
  assert.equal(migrated.nodes.length, 2);
  assert.equal(migrated.tasks.length, 1);
  assert.equal('providerId' in migrated.nodes[0], false);
  assert.equal('providerId' in migrated.nodes[1], false);
  assert.equal(oldState.schema, 4, 'migration must not mutate the old snapshot');
  assert.equal(oldState.nodes[0].providerId, 'deepseek');
});

test('a goal fans out through a manager chain and rolls reports back to the CEO', async () => {
  const state = createInitialState();
  addNode(state, { id: 'dept-product', parentId: 'member-1', name: '周予安', role: '产品负责人', type: 'dept', department: '产品部', unit: '定义产品价值' });
  addNode(state, { id: 'lead-delivery', parentId: 'dept-product', name: '陈墨', role: '体验设计组长', type: 'lead', department: '体验设计组', unit: '交付体验方案' });
  addNode(state, { id: 'emp-builder', parentId: 'lead-delivery', name: '白露', role: '视觉设计师', type: 'employee', department: '', unit: '完成视觉与交互交付' });

  const root = createRootTask(state, {
    title: '从零搭建第一个产品版本',
    brief: '验证从 CEO 到一线员工的任务拆解与逐级汇总链路。',
    priority: 'high',
  });

  let snapshots = 0;
  await simulateTask(state, root.id, () => {
    snapshots += 1;
  }, { speed: 0.02 });

  const tree = state.tasks.filter((task) => task.rootId === root.id);
  assert.equal(tree.length, 4);
  assert.equal(tree.length, state.tasks.length);
  assert.ok(tree.every((task) => task.status === 'done'));
  assert.ok(tree.every((task) => typeof task.result === 'string' && task.result.length > 20));
  assert.equal(snapshots > 10, true);

  const rootTask = tree.find((task) => task.id === root.id);
  assert.equal(rootTask.status, 'done');
  assert.equal(rootTask.parentId, null);
  assert.match(rootTask.result, /最终汇总（1 份汇报）/);
  assert.match(rootTask.result, /已完成交叉校验/);

  const deptTask = tree.find((task) => task.nodeId === 'dept-product');
  assert.match(deptTask.result, /汇总（1 份汇报）/);

  const rootEvents = state.events.filter((event) => event.rootId === root.id);
  assert.ok(rootEvents.some((event) => event.kind === 'assign'));
  assert.ok(rootEvents.some((event) => event.kind === 'delegate'));
  assert.ok(rootEvents.some((event) => event.kind === 'report'));
  assert.ok(rootEvents.some((event) => event.kind === 'summary'));
  assert.ok(rootEvents.some((event) => event.kind === 'complete'));
});

test('a task can be assigned to a department manager and run a chain below them', async () => {
  const state = createInitialState();
  addNode(state, { id: 'dept-product', parentId: 'member-1', name: '周予安', role: '产品负责人', type: 'dept', department: '产品部', unit: '定义产品价值' });
  addNode(state, { id: 'emp-builder', parentId: 'dept-product', name: '白露', role: '产品设计师', type: 'employee', department: '', unit: '完成交互与视觉交付' });

  const root = createRootTask(state, {
    title: '把新想法变成可评审的原型',
    brief: '给产品负责人的任务输入：拆解为可交付的设计稿。',
    nodeId: 'dept-product',
  });

  await simulateTask(state, root.id, () => {}, { speed: 0.02 });
  const tree = state.tasks.filter((task) => task.rootId === root.id);
  assert.equal(tree.length, 2);
  assert.equal(tree.find((task) => task.id === root.id).nodeId, 'dept-product');
  assert.equal(tree.some((task) => task.nodeId === 'member-1'), false);
  assert.ok(tree.every((task) => task.status === 'done'));
  assert.ok(tree.every((task) => typeof task.result === 'string' && task.result.length > 20));
  assert.ok(state.events.some((event) => event.rootId === root.id && event.kind === 'complete'));
});

test('a leaf member can receive a task directly and finish it themselves', async () => {
  const state = createInitialState();
  addNode(state, { id: 'emp-solo', parentId: 'member-1', name: '独立成员', role: '研究员', type: 'employee', department: '', unit: '完成资料研究' });

  const root = createRootTask(state, {
    title: '整理一份研究备忘',
    brief: '直接交给这位成员的任务输入。',
    nodeId: 'emp-solo',
  });

  await simulateTask(state, root.id, () => {}, { speed: 0.02 });
  const tree = state.tasks.filter((task) => task.rootId === root.id);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].nodeId, 'emp-solo');
  assert.equal(tree[0].status, 'done');
  assert.ok(tree[0].result.includes('研究') || tree[0].result.length > 20);
  assert.ok(state.events.some((event) => event.rootId === root.id && event.kind === 'complete'));
});

test('a long responsibility prompt reaches the child brief while its task title stays short', async () => {
  const state = createInitialState();
  addNode(state, { id: 'dept-product', parentId: 'member-1', name: '产品负责人', role: '产品负责人', type: 'dept', department: '产品部', unit: '统筹产品方向' });
  const prompt = [
    '你是 Hurricane 的资深品牌设计师，负责把抽象的需求转成清晰、可落地的视觉与体验方案。',
    '工作方式：先确认目标用户与成功标准，再给出信息架构、关键流程、设计取舍与验收说明。',
    '边界：不要代替产品负责人决定需求范围；涉及工程实现时，先与工程负责人确认约束。',
    '交付：给出设计说明、状态清单和可验证的验收标准。',
    '参考：' + '把品牌语言转为可执行的界面规则，'.repeat(20),
  ].join('\n');
  addNode(state, { id: 'emp-designer', parentId: 'dept-product', name: '品牌设计师', role: '品牌设计师', type: 'employee', unit: prompt });

  const root = createRootTask(state, { title: '品牌焕新', brief: '根任务输入：为公司建立新的品牌体验。', nodeId: 'dept-product' });
  await simulateTask(state, root.id, () => {}, { speed: 0.02 });

  const child = state.tasks.find((task) => task.nodeId === 'emp-designer');
  assert.ok(child, 'child task should be created for the designer');
  assert.ok(child.title.length <= 30, `task title should be compact, got ${child.title.length} chars`);
  assert.ok(child.brief.includes('你是谁') === false);
  assert.ok(child.brief.includes('资深品牌设计师'));
  assert.ok(child.brief.includes('工作方式：先确认目标用户与成功标准'));
  assert.ok(child.brief.includes('边界：不要代替产品负责人决定需求范围'));
  assert.ok(child.brief.includes('完成后向 产品负责人 汇报'));
});
