import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInitialState, migrateState } from './seed.js';
import { createAntMarket } from './adapters/marketplace.js';

test('schema 5 retires only demo sources and their assignments, keeping user data', () => {
  const old = createInitialState();
  old.schema = 5;
  old.marketplaces = [{ id: 'smithery' }, { id: 'skills-sh' }, { id: 'market-mine' }];
  old.skills = [{ sourceId: 'skills-sh' }];
  old.skillCatalog = [{ sourceId: 'clawhub' }];
  old.mcpCatalog = [{ sourceId: 'smithery' }];
  old.mcpServers = [{ sourceId: 'smithery' }];
  old.cliCatalog = [{ sourceId: 'builtin' }, { sourceId: 'local', id: 'mine' }];
  old.cliTools = [{ sourceId: 'local', catalogId: 'mine' }, { sourceId: 'builtin' }];
  old.knowledge.push({ id: 'keep' });
  const next = migrateState(old);
  assert.deepEqual(next.marketplaces.map(x => x.id), ['antmcp', 'market-mine']);
  assert.deepEqual([next.skills, next.skillCatalog, next.mcpServers, next.mcpCatalog], [[], [], [], []]);
  assert.deepEqual(next.cliCatalog, [old.cliCatalog[1]]);
  assert.deepEqual(next.cliTools, [{ ...old.cliTools[0], scope: 'global', ownerId: null }]);
  assert.deepEqual(next.knowledge, old.knowledge);
  assert.equal(old.mcpServers.length, 1);
  assert.equal(migrateState(next), next);
});

test('market migration backs up the original file once before saving', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hurricane-test-'));
  const oldPath = process.env.HURRICANE_DATA_FILE;
  const file = join(dir, 'company.json');
  t.after(() => {
    if (oldPath === undefined) delete process.env.HURRICANE_DATA_FILE;
    else process.env.HURRICANE_DATA_FILE = oldPath;
    rmSync(dir, { recursive: true });
  });
  process.env.HURRICANE_DATA_FILE = file;
  const { loadState } = await import('./store.js');
  const before = JSON.stringify({ ...createInitialState(), schema: 5, cliTools: [{ sourceId: 'builtin' }] });
  writeFileSync(file, before);
  assert.deepEqual(loadState().cliTools, []);
  assert.equal(loadState().schema, 6);
  const copies = readdirSync(dir).filter(f => f.startsWith('company.json.backup-'));
  assert.equal(copies.length, 1);
  assert.equal(readFileSync(join(dir, copies[0]), 'utf8'), before);
});

test('queries use fixed commands, preserve literal keywords and expose only catalog fields', async () => {
  const market = createAntMarket(async (file, args, options) => {
    assert.equal(file, 'atc');
    assert.ok(!options.shell);
    assert.deepEqual(args.slice(0, 2), ['mcp', 'search']);
    assert.deepEqual(args.slice(-2), ['--', '--env test; ls']);
    assert.equal(args[args.indexOf('--page') + 1], '2');
    return { stdout: JSON.stringify({ total: 13, list: [
      { name: 'Docs', serverCode: 'docs', tags: ['Office'], owner: 'private' },
    ] }) };
  });
  const { items, total } = await market.search({ kind: 'mcp', query: '--env test; ls', page: 2 });
  assert.equal(total, 13);
  assert.equal(items[0].category, 'Office');
  assert.ok(!('owner' in items[0]));
  assert.ok(!('tools' in items[0]));
  assert.deepEqual(market.find('mcp', items[0].id), items[0]);
  assert.equal(market.find('skill', items[0].id), undefined);
  assert.equal(market.find('mcp', 'unknown'), undefined);
});

test('Skill and CLI use ATC identifiers, not names or download URLs', async () => {
  const market = createAntMarket(async (_, args) => ({ stdout: JSON.stringify(args[0] === 'skill'
    ? { total: 1, list: [{ userProvidedSkillId: 'doc-one', name: 'Document', officeDownloadUrl: 'secret' }] }
    : { total: 1, cli: [{ cliCode: 'ant.cli.docs', cliName: 'docs', cliDesc: 'Find docs' }] }) }));
  const skill = await market.search({ kind: 'skill' });
  assert.equal(skill.items[0].id, 'antmcp:skill:doc-one');
  assert.ok(!JSON.stringify(skill).includes('secret'));
  const cli = await market.search({ kind: 'cli' });
  assert.equal(cli.items[0].id, 'antmcp:cli:ant.cli.docs');
  assert.equal(cli.items[0].description, 'Find docs');
});

test('empty results stay empty, errors never return demos or raw credentials', async () => {
  const market = createAntMarket(async () => ({ stdout: '{"list":[],"total":0}' }));
  assert.deepEqual((await market.search({ kind: 'mcp' })).items, []);
  for (const args of [{ kind: 'other' }, { kind: 'cli', page: 0 }, { kind: 'skill', page: 2 }, { kind: 'mcp', query: ['a'] }]) {
    await assert.rejects(market.search(args), {status: 400});
  }
  for (const stdout of ['<html>SSO</html>', '{"success":false,"error":"secret"}', '{"list":[{}],"total":1}']) {
    const failing = createAntMarket(async () => ({ stdout }));
    await assert.rejects(failing.search({ kind: 'mcp' }), e => e.status === 502 && !e.message.includes('secret'));
  }
  const missing = createAntMarket(async () => { throw Object.assign(new Error(), { code: 'ENOENT' }); });
  await assert.rejects(missing.search({ kind: 'mcp' }), /atc/);
});

test('details use trusted names for CLI, catalog codes for MCP and Skill, and return display fields only', async () => {
  const market = createAntMarket(async (file, args) => {
    assert.equal(file, 'atc');
    const kind = args[0];
    assert.deepEqual(args.slice(1), ['info', '--json', '--no-auto-update', '--', kind === 'cli' ? 'docs' : 'code']);
    const data = { name: 'docs', description: 'a'.repeat(900), owner: 'private', endpoints: ['private'],
      categoryName: '["工程","协作"]', statistics: { downloadCount: 20 }, tags: ['配套', '配套'],
      labels: [{ name: '官方' }], runModeDesc: 'Remote', version: 'v2' };
    return { stdout: JSON.stringify(kind === 'mcp' ? { data, permission: 'private' } : data) };
  });
  for (const kind of ['mcp', 'skill', 'cli']) {
    const item = { id: 'installation', catalogId: 'antmcp:' + kind + ':code', name: 'docs' };
    const detail = await market.detail(kind, item);
    assert.equal(detail.description.length, 900);
    assert.equal(detail.category, '工程 / 协作');
    assert.equal(detail.downloads, 20);
    assert.deepEqual(detail.tags, [kind === 'cli' ? '官方' : '配套']);
    assert.ok(!JSON.stringify(detail).includes('private'));
  }
  await assert.rejects(market.detail('mcp', { id: 'antmcp:skill:code' }), { status: 400 });
});

test('detail errors keep raw responses private', async () => {
  const market = createAntMarket(async () => ({ stdout: '{"success":false,"error":"secret"}' }));
  await assert.rejects(market.detail('skill', { id: 'antmcp:skill:docs' }),
    error => error.status === 502 && !error.message.includes('secret'));
});
