import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from './seed.js';
import { addReport, setDepartment, syncEmployeeDepartments } from './organization.js';
import { syncNodeStatus } from './orchestrator.js';

function hire(state, parent, id, options = {}) {
  const error = addReport(state, parent, { id, name: id, parentId: parent.id }, options);
  assert.equal(error, undefined);
  return state.nodes.at(-1);
}

test('CEO can hire directly and the first report requires a department for the manager', () => {
  const state = createInitialState();
  const manager = hire(state, state.nodes[0], 'manager');
  assert.equal(manager.type, 'employee');
  assert.equal(manager.department, '');
  const before = structuredClone(state);
  assert.match(addReport(state, manager, { id: 'bad', parentId: manager.id }, {}), /部门/);
  assert.deepEqual(state, before);
  const first = hire(state, manager, 'first', { parentDepartment: '研发部' });
  const second = hire(state, manager, 'second', { appointment: 'employee', department: '其他部' });
  assert.equal(manager.type, 'dept');
  assert.deepEqual([manager, first, second].map(n => n.department), ['研发部', '研发部', '研发部']);
  assert.match(setDepartment(state, manager, ''), /下属/);
  assert.equal(manager.department, '研发部');
});

test('inherited membership does not grant a department to manage, and renames respect subteams', () => {
  const state = createInitialState();
  const manager = hire(state, state.nodes[0], 'manager', { department: '研发部' });
  const lead = hire(state, manager, 'lead');
  const other = hire(state, manager, 'other');
  assert.match(addReport(state, lead, { id: 'bad', parentId: lead.id }, {}), /部门/);
  const member = hire(state, lead, 'member', { parentDepartment: '测试组' });
  assert.equal(lead.type, 'lead');
  assert.equal(setDepartment(state, manager, '技术部'), undefined);
  assert.equal(other.department, '技术部');
  assert.equal(lead.department, '测试组');
  assert.equal(member.department, '测试组');
  member.department = '';
  assert.equal(syncEmployeeDepartments(state.nodes), true);
  assert.equal(member.department, '测试组');
  assert.equal(syncEmployeeDepartments(state.nodes), false);
});

test('a department can be assigned before hiring, or cleared while there are no reports', () => {
  const state = createInitialState();
  const manager = hire(state, state.nodes[0], 'manager');
  assert.equal(setDepartment(state, manager, '产品部'), undefined);
  assert.equal(manager.type, 'dept');
  const lead = hire(state, manager, 'lead', { appointment: 'subdepartment', department: '设计组' });
  assert.equal(lead.type, 'lead');
  assert.equal(setDepartment(state, lead, ''), undefined);
  assert.equal(lead.type, 'employee');
  assert.equal(lead.department, '产品部');
});

test('busy status follows each member through overlapping tasks, completion and failure', () => {
  const state = createInitialState();
  const ceo = state.nodes[0];
  const member = hire(state, ceo, 'member');
  const planning = { nodeId: ceo.id, status: 'planning' };
  const first = { nodeId: member.id, status: 'queued' };
  const second = { nodeId: member.id, status: 'running' };
  state.tasks.push(planning, first);
  syncNodeStatus(state);
  assert.deepEqual([ceo.status, member.status], ['working', 'online']);
  planning.status = 'summarizing';
  first.status = 'running';
  state.tasks.push(second);
  syncNodeStatus(state);
  assert.deepEqual([ceo.status, member.status], ['working', 'working']);
  planning.status = first.status = 'done';
  syncNodeStatus(state);
  assert.deepEqual([ceo.status, member.status], ['online', 'working']);
  second.status = 'failed';
  syncNodeStatus(state);
  assert.deepEqual([ceo.status, member.status], ['online', 'online']);
});
