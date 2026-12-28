import test from 'node:test';
import assert from 'node:assert/strict';
import { globalAssignment, uploadedSkill } from './capabilities.js';
import { createInitialState, migrateState } from './seed.js';

test('migration coalesces personal tools by catalog ID and preserves global records and skill owners', () => {
  const old = createInitialState();
  old.schema = 7;
  const personal = { id: 'a', catalogId: 'tool', scope: 'personal', ownerId: 'ceo' };
  const shared = { ...personal, id: 'b', scope: 'global', ownerId: null };
  old.mcpServers = [personal, shared, { ...personal, id: 'c', ownerId: 'staff' }];
  old.cliTools = [personal, { ...personal, id: 'd', ownerId: 'staff' }, { ...personal, id: 'e', catalogId: 'extra' }];
  old.skills = [personal];
  const migrated = migrateState(old);
  assert.deepEqual(migrated.mcpServers, [shared]);
  assert.deepEqual(migrated.cliTools.map(tool => tool.catalogId), ['tool', 'extra']);
  assert.ok(migrated.cliTools.every(tool => tool.scope === 'global' && tool.ownerId === null));
  assert.equal(migrated.skills[0].ownerId, 'ceo');
  assert.equal(old.cliTools[0].scope, 'personal');
  assert.equal(migrateState(migrated), migrated);
});

test('new MCP and CLI assignments have no individual owner', () => {
  for (const kind of ['mcp', 'cli']) {
    const tool = globalAssignment(kind, { id: 'tool', scope: 'personal', ownerId: 'staff' });
    assert.equal(tool.catalogId, 'tool');
    assert.equal(tool.scope, 'global');
    assert.equal(tool.ownerId, null);
  }
});

test('uploaded Markdown keeps original content and derives a display name and summary', () => {
  const content = '---\r\nname: "整理周报"\r\ndescription: 工作小结\r\n---\r\n# 周报\r\n正文';
  const skill = uploadedSkill({ filename: 'SKILL.md', content });
  assert.equal(skill.name, '整理周报');
  assert.equal(skill.description, '工作小结');
  assert.equal(skill.content, content);
  assert.equal(uploadedSkill({ filename: 'draft.md', content, name: '自定义' }).name, '自定义');
  assert.equal(uploadedSkill({ filename: 'draft.md', content: '# 标题\n正文' }).name, '标题');
  assert.equal(uploadedSkill({ filename: 'draft.md', content: '正文' }).name, 'draft');
});

test('reject invalid files, binary data, empty instructions and oversized uploads', () => {
  for (const filename of ['../file.md', 'file.zip', 'file.js', '']) {
    assert.throws(() => uploadedSkill({ filename, content: 'test' }), /Markdown/);
  }
  for (const content of ['', '  ', 'a\0b', '---\nname: example\n---', '字'.repeat(90000)]) {
    assert.throws(() => uploadedSkill({ filename: 'SKILL.md', content }));
  }
});
