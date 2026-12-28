import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from './seed.js';
import { addReport, reparentNode, setDepartment } from './organization.js';
import { syncNodeStatus } from './orchestrator.js';

function hire(state, parent, id, options = {}) {
  const error = addReport(state, parent, { id, name: id, parentId: parent.id }, options);
  assert.equal(error, undefined);
  return state.nodes.at(-1);
}

test('a new organization starts with one ordinary member and supports hiring without a department', () => {
  const state = createInitialState();
  assert.equal(state.schema, 8);
  assert.equal(state.nodes.length, 1);
  const member = state.nodes[0];
  assert.equal(member.parentId, null);
  assert.equal(member.name, '新员工');
  assert.equal(member.role, '普通员工');
  assert.equal(member.department, '');
  assert.equal('type' in member, false);
  assert.equal('ceoId' in state.organization, false);

  const first = hire(state, member, 'first');
  assert.equal(first.parentId, member.id);
  assert.equal(first.department, '');
  assert.equal('type' in first, false);
});

test('department inheritance is explicit: children inherit the parent unless another department is given', () => {
  const state = createInitialState();
  const manager = hire(state, state.nodes[0], 'manager', { department: '研发部' });
  const inherited = hire(state, manager, 'inherited');
  const assigned = hire(state, state.nodes[0], 'assigned', { department: '市场部' });
  assert.equal(manager.department, '研发部');
  assert.equal(inherited.department, '研发部');
  assert.equal(assigned.department, '市场部');
  assert.equal(setDepartment(manager, ''), undefined);
  assert.equal(manager.department, '');
  assert.equal(inherited.department, '研发部', 'changing a manager department must not silently rewrite members');
});

test('drag-style reparenting changes only the moved member and rejects self or descendant targets', () => {
  const state = createInitialState();
  const root = state.nodes[0];
  const manager = hire(state, root, 'manager', { department: '研发部' });
  const lead = hire(state, manager, 'lead');
  const other = hire(state, root, 'other');

  assert.equal(reparentNode(state, lead, other.id), undefined);
  assert.equal(lead.parentId, other.id);
  assert.equal(lead.order, 0);
  assert.equal(manager.parentId, root.id, 'only the moved member changes parent');

  const before = structuredClone(state);
  assert.match(reparentNode(state, other, other.id), /自己/);
  assert.match(reparentNode(state, other, lead.id), /自己|下属/);
  assert.deepEqual(state, before, 'invalid moves leave the organization unchanged');

  assert.equal(reparentNode(state, manager, null), undefined);
  assert.equal(manager.parentId, null);
});

test('busy status follows each member through overlapping tasks, completion and failure', () => {
  const state = createInitialState();
  const root = state.nodes[0];
  const member = hire(state, root, 'member');
  const planning = { nodeId: root.id, status: 'planning' };
  const first = { nodeId: member.id, status: 'queued' };
  const second = { nodeId: member.id, status: 'running' };
  state.tasks.push(planning, first);
  syncNodeStatus(state);
  assert.deepEqual([root.status, member.status], ['working', 'online']);
  planning.status = 'summarizing';
  first.status = 'running';
  state.tasks.push(second);
  syncNodeStatus(state);
  assert.deepEqual([root.status, member.status], ['working', 'working']);
  planning.status = first.status = 'done';
  syncNodeStatus(state);
  assert.deepEqual([root.status, member.status], ['online', 'working']);
  second.status = 'failed';
  syncNodeStatus(state);
  assert.deepEqual([root.status, member.status], ['online', 'online']);
});
