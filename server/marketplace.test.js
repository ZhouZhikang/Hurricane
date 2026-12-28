import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInitialState, migrateState } from './seed.js';
import { createOpenMarket, fetchSkillText } from './adapters/marketplace.js';

const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('schema 6 retires Ant ToolCenter records and keeps non-legacy entries', () => {
  const old = createInitialState();
  old.schema = 6;
  old.marketplaces = [{ id: 'antmcp' }, { id: 'market-mine' }];
  old.skills = [
    { sourceId: 'antmcp', catalogId: 'antmcp:skill:old' },
    { sourceId: 'skillssh', catalogId: 'skillssh:skill:a/b/c' },
  ];
  old.skillCatalog = [{ id: 'old', sourceId: 'antmcp' }, { id: 'upload-1', sourceId: 'upload', content: '我的 Skill' }];
  old.mcpCatalog = [{ id: 'old', sourceId: 'antmcp' }];
  old.mcpServers = [{ sourceId: 'antmcp' }, { sourceId: 'host', name: 'host', generated: true, capabilityId: 'x' }];
  old.cliCatalog = [{ id: 'old', sourceId: 'antmcp' }, { id: 'mine', sourceId: 'local', name: 'mine' }];
  old.cliTools = [{ sourceId: 'antmcp' }, { sourceId: 'local', catalogId: 'mine', name: 'mine' }];
  old.knowledge.push({ id: 'keep' });

  const next = migrateState(old);
  assert.equal(next.schema, 8);
  assert.deepEqual(next.marketplaces, [{ id: 'market-mine' }]);
  assert.deepEqual(next.skills, [old.skills[1]]);
  assert.deepEqual(next.skillCatalog, [old.skillCatalog[1]]);
  assert.deepEqual(next.mcpCatalog, []);
  assert.equal(next.mcpServers.length, 1);
  assert.equal(next.mcpServers[0].sourceId, 'host');
  assert.equal(next.mcpServers[0].scope, 'global');
  assert.equal(next.mcpServers[0].ownerId, null);
  assert.deepEqual(next.cliCatalog, [old.cliCatalog[1]]);
  assert.deepEqual(next.cliTools, [{ ...old.cliTools[1], scope: 'global', ownerId: null }]);
  assert.deepEqual(next.knowledge, old.knowledge);
  assert.equal(old.skills.length, 2, 'migration must not mutate the old snapshot');
  assert.equal(migrateState(next), next);
});

test('schema 5 migrates directly to schema 8 and drops old market records', () => {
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
  assert.equal(next.schema, 8);
  assert.deepEqual(next.marketplaces.map(x => x.id), ['market-mine']);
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
  assert.equal(loadState().schema, 8);
  const copies = readdirSync(dir).filter(f => f.startsWith('company.json.backup-'));
  assert.equal(copies.length, 1);
  assert.equal(readFileSync(join(dir, copies[0]), 'utf8'), before);
});

test('Skills.sh search maps public ids and does not send a one-character query upstream', async () => {
  const calls = [];
  const market = createOpenMarket(async (url, options) => {
    calls.push(url);
    assert.match(options.headers['user-agent'], /^Hurricane\//);
    return response({ skills: [
      { id: 'vercel-labs/skills/find-skills', source: 'vercel-labs/skills', skillId: 'find-skills', name: 'find-skills', installs: 1234 },
      { id: '' },
    ] });
  });
  const result = await market.search({ kind: 'skill', query: 'find', page: 1 });
  assert.equal(calls[0], 'https://skills.sh/api/search?q=find&limit=21');
  assert.equal(result.total, 1);
  assert.equal(result.hasMore, false);
  assert.equal(result.items[0].id, 'skillssh:skill:vercel-labs/skills/find-skills');
  assert.equal(result.items[0].sourceId, 'skillssh');
  assert.match(result.items[0].description, /1,234/);
  assert.equal(market.find('skill', result.items[0].id), result.items[0]);

  calls.length = 0;
  assert.deepEqual((await market.search({ kind: 'skill', query: 'x', page: 1 })).items, []);
  assert.equal(calls.length, 0);
  await market.search({ kind: 'skill', query: '', page: 1 });
  assert.equal(calls[0], 'https://skills.sh/api/search?q=agent&limit=21');
});

test('Skills.sh pages beyond the first page without pretending a limited batch is the whole total', async () => {
  const calls = [];
  const rows = Array.from({ length: 30 }, (_, i) => ({
    id: `acme/skills/skill-${i}`, source: 'acme/skills', skillId: `skill-${i}`,
    name: `Skill ${i}`, installs: i,
  }));
  const market = createOpenMarket(async url => {
    calls.push(url);
    const limit = Number(new URL(url).searchParams.get('limit'));
    return response({ skills: rows.slice(0, limit) });
  });
  const first = await market.search({ kind: 'skill', query: 'agent', page: 1 });
  assert.equal(calls[0], 'https://skills.sh/api/search?q=agent&limit=21');
  assert.equal(first.items.length, 20);
  assert.equal(first.hasMore, true);
  assert.equal(first.total, undefined);
  assert.equal(first.page, 1);
  assert.equal(first.pageSize, 20);
  assert.equal(first.items[0].id, 'skillssh:skill:acme/skills/skill-0');
  const second = await market.search({ kind: 'skill', query: 'agent', page: 2 });
  assert.equal(calls[1], 'https://skills.sh/api/search?q=agent&limit=41');
  assert.equal(second.items.length, 10);
  assert.equal(second.items[0].id, 'skillssh:skill:acme/skills/skill-20');
  assert.equal(second.hasMore, false);
  assert.equal(second.total, 30);
  assert.equal(second.page, 2);
});

test('MCP registry filters to active latest servers with https remotes', async () => {
  const official = { 'io.modelcontextprotocol.registry/official': { isLatest: true, status: 'active' } };
  const market = createOpenMarket(async url => {
    assert.match(url, /\?limit=100&search=github%20tools$/);
    return response({ servers: [
      { server: { name: 'acme/tools', title: 'Acme Tools', description: 'helpful', version: '1.0.0',
        remotes: [{ type: 'streamable-http', url: 'https://mcp.example.com/mcp' }] }, _meta: official },
      { server: { name: 'acme/old', remotes: [{ url: 'https://old.example.com' }] }, _meta: { ...official,
        'io.modelcontextprotocol.registry/official': { isLatest: false, status: 'active' } } },
      { server: { name: 'acme/local', remotes: [{ url: 'http://localhost:3000' }] }, _meta: official },
      { server: { name: 'acme/tools', remotes: [{ url: 'https://mcp.example.com/mcp' }] }, _meta: official },
    ] });
  });
  const { items } = await market.search({ kind: 'mcp', query: 'github tools', page: 1 });
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'mcp-registry:mcp:acme/tools');
  assert.equal(items[0].name, 'Acme Tools');
  assert.equal(items[0].remoteUrl, 'https://mcp.example.com/mcp');
  assert.equal(items[0].requiresAuth, false);
  const detail = await market.detail('mcp', items[0]);
  assert.match(detail.mode, /远程 MCP/);
  assert.equal(detail.remoteUrl, 'https://mcp.example.com/mcp');
});

test('MCP registry follows its cursor to fill later pages', async () => {
  const calls = [];
  const official = { 'io.modelcontextprotocol.registry/official': { isLatest: true, status: 'active' } };
  const row = (name, index) => ({
    server: {
      name, title: `Server ${index}`, description: 'test', version: '1.0.0',
      remotes: [{ type: 'streamable-http', url: `https://mcp${index}.example.com/mcp` }],
    },
    _meta: official,
  });
  const market = createOpenMarket(async url => {
    calls.push(url);
    const cursor = new URL(url).searchParams.get('cursor');
    if (!cursor) return response({ servers: [row('acme/one', 0)], metadata: { nextCursor: 'page-2' } });
    assert.ok(cursor === 'page-2');
    return response({ servers: Array.from({ length: 30 }, (_, i) => row(`acme/s-${i}`, i + 1)), metadata: {} });
  });
  const first = await market.search({ kind: 'mcp', query: 'alpha', page: 1 });
  assert.equal(calls.length, 2);
  assert.match(calls[0], /\?limit=100&search=alpha$/);
  assert.match(calls[1], /[?&]cursor=page-2$/);
  assert.equal(first.items.length, 20);
  assert.equal(first.hasMore, true);
  assert.equal(first.total, 31);
  const second = await market.search({ kind: 'mcp', query: 'alpha', page: 2 });
  assert.equal(second.items.length, 11);
  assert.equal(second.total, 31);
  assert.equal(second.hasMore, false);
});

test('Skills.sh detail reads SKILL.md, with frontmatter parsed into a description', async () => {
  const content = '---\nname: Deploy Helper\ndescription: Ship safely\n---\n# Deploy Helper\n\nAlways verify.';
  const market = createOpenMarket(async (url) => {
    assert.equal(url, 'https://skills.sh/api/download/acme/skills/deploy');
    return response({ files: [{ path: 'SKILL.md', contents: content }, { path: 'scripts/run.sh', contents: 'rm -rf' }] });
  });
  const item = { sourceId: 'skillssh', catalogId: 'skillssh:skill:acme/skills/deploy', name: 'Deploy', description: 'old' };
  const detail = await market.detail('skill', item);
  assert.equal(detail.description, 'Ship safely');
  assert.equal(detail.content, content);
  assert.equal(detail.mode, 'SKILL.md 指令');
  assert.equal(await fetchSkillText('acme/skills/deploy', undefined, async () => response({ files: [{ path: 'SKILL.md', contents: content }] })), content);
  assert.equal(await fetchSkillText('not a valid id', undefined, async () => { throw Error('must not fetch'); }), '');
});

test('uploaded Skill detail stays local and does not call an upstream', async () => {
  let called = false;
  const market = createOpenMarket(async () => { called = true; return response({}); });
  const detail = await market.detail('skill', { sourceId: 'upload', id: 'upload-1', description: '本地说明', content: '# 本地' });
  assert.equal(detail.content, '# 本地');
  assert.equal(called, false);
});

test('Homebrew query resolves a formula, caches it and maps public fields', async () => {
  let calls = 0;
  const formula = {
    name: 'jq', desc: 'JSON processor', versions: { stable: '1.8.2' }, license: 'MIT',
    homepage: 'https://jqlang.github.io/jq/', executables: ['jq'], analytics: { install_on_request: { '365d': { jq: 999 } } },
  };
  const market = createOpenMarket(async (url) => {
    calls++;
    assert.equal(url, 'https://formulae.brew.sh/api/formula/jq.json');
    return response(formula);
  });
  const first = await market.search({ kind: 'cli', query: 'jq', page: 1 });
  assert.equal(first.items.length, 1);
  assert.deepEqual({
    id: first.items[0].id, command: first.items[0].command, version: first.items[0].version,
    installs: first.items[0].installs, license: first.items[0].license,
  }, { id: 'homebrew:cli:jq', command: 'jq', version: '1.8.2', installs: 999, license: 'MIT' });
  await market.search({ kind: 'cli', query: 'jq', page: 1 });
  assert.equal(calls, 1);
  const detail = await market.detail('cli', first.items[0]);
  assert.equal(detail.version, '1.8.2');
  assert.match(detail.mode, /命令行 · jq/);
  assert.equal(calls, 1);
});

test('Homebrew hot list exposes more than one page of CLI tools', async () => {
  const market = createOpenMarket(async url => {
    const name = decodeURIComponent(url.split('/').pop().replace(/\.json$/, ''));
    return response({
      name, desc: `${name} tool`, versions: { stable: '1.0.0' }, executables: [name],
    });
  });
  const first = await market.search({ kind: 'cli', query: '', page: 1 });
  assert.equal(first.pageSize, 20);
  assert.equal(first.items.length, 20);
  assert.equal(first.total, 48);
  assert.equal(first.hasMore, true);
  const second = await market.search({ kind: 'cli', query: '', page: 2 });
  assert.equal(second.items.length, 20);
  assert.equal(second.hasMore, true);
  const third = await market.search({ kind: 'cli', query: '', page: 3 });
  assert.equal(third.items.length, 8);
  assert.equal(third.hasMore, false);
  assert.equal(new Set([...first.items, ...second.items, ...third.items].map(item => item.id)).size, 48);
  assert.equal((await market.search({ kind: 'cli', query: '', page: 4 })).items.length, 0);
});

test('Homebrew skips a temporarily unavailable formula and explains the partial page', async () => {
  const market = createOpenMarket(async url => {
    const name = decodeURIComponent(url.split('/').pop().replace(/\.json$/, ''));
    if (name === 'git') throw new TypeError('fetch failed');
    return response({ name, desc: `${name} tool`, versions: { stable: '1.0.0' }, executables: [name] });
  });
  const page = await market.search({ kind: 'cli', query: '', page: 1 });
  assert.equal(page.items.length, 19);
  assert.equal(page.total, 48);
  assert.equal(page.hasMore, true);
  assert.match(page.notice, /1 个 Homebrew 公式暂时不可用/);
});

test('invalid requests are rejected and upstream errors stay friendly', async () => {
  const market = createOpenMarket(async () => response({ skills: [] }));
  for (const args of [{ kind: 'other' }, { kind: 'cli', page: 0 }, { kind: 'mcp', query: ['a'] }, { kind: 'skill', page: 10001 }]) {
    await assert.rejects(market.search(args), { status: 400 });
  }
  const broken = createOpenMarket(async () => response({ nope: true }));
  await assert.rejects(broken.search({ kind: 'skill', query: 'test', page: 1 }),
    error => error.status === 502 && /Skills\.sh/.test(error.message));
  const missing = createOpenMarket(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(missing.search({ kind: 'skill', query: 'test', page: 1 }),
    error => error.status === 502 && /无法连接 Skills\.sh/.test(error.message));
});

test('details validate both kind and source id', async () => {
  const market = createOpenMarket(async () => { throw Error('must not fetch'); });
  await assert.rejects(market.detail('mcp', { sourceId: 'skillssh', catalogId: 'skillssh:skill:a/b/c' }), { status: 400 });
  await assert.rejects(market.detail('skill', { sourceId: 'skillssh', catalogId: 'skillssh:skill:../bad' }), { status: 400 });
  await assert.rejects(market.detail('unknown', {}), { status: 400 });
});
