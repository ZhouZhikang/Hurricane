import test from 'node:test';
import assert from 'node:assert/strict';
import { detectAgents, engineView, createScanner } from './local-agents.js';
import { createInitialState } from './seed.js';

const base = {
  home: '/home/test', path: '/tools:/tools:/project/node_modules/.bin:.:relative', platform: 'darwin',
  cwd: '/project', nodeBin: '/runtime/bin', nvm: '/home/test/.nvm', versions: [],
};

test('finds app-bundled dsh and PATH Codex, probes only fixed commands once', async () => {
  const dsh = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
  const outputs = new Map([
    [dsh, '0.3.0-rc.4'],
    ['/tools/codex', 'codex-cli 0.142.5'],
    ['/Applications/Codex.app/Contents/Resources/codex', 'codex-cli 0.1.0'],
    ['/project/node_modules/.bin/claude', '2.0.0 (Claude Code)'],
  ]);
  const calls = [];
  const scan = await detectAgents({
    ...base,
    canRun: async file => outputs.has(file),
    run: async (file, args, options) => {
      calls.push(file);
      assert.deepEqual(args, ['--version']);
      assert.ok(!options.shell && options.timeout > 0);
      return { stdout: outputs.get(file) };
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(scan.found.codex.version, '0.142.5');
  assert.equal(scan.found.codex.path, '/tools/codex');
  assert.equal(scan.found['deepseek-harness'].path, dsh);
  assert.equal(scan.found['deepseek-harness'].version, '0.3.0-rc.4');
  assert.ok(scan.missing.includes('Claude Code'));
});

test('ignores broken commands and unrelated output, tries the next valid location', async () => {
  const paths = new Set(['/tools/dsh', '/tools/codex', '/home/test/.nvm/versions/node/v22.5.0/bin/codex', '/tools/claude']);
  const scan = await detectAgents({
    ...base, versions: ['v22.5.0'],
    canRun: async file => paths.has(file),
    run: async file => {
      if (file === '/tools/codex') throw new Error('timeout');
      if (file === '/tools/dsh') return { stdout: 'Distributed Shell 2.0.0' };
      if (file === '/tools/claude') return { stdout: '2.1.199 (Claude Code)' };
      return { stdout: 'codex-cli 0.100.0' };
    },
  });
  assert.equal(scan.found.codex.version, '0.100.0');
  assert.equal(scan.found.claude.version, '2.1.199');
  assert.deepEqual(scan.failed, ['DeepSeek Harness']);
  assert.equal(scan.found['deepseek-harness'], undefined);
});

test('legacy connected flags and custom commands cannot masquerade as installed agents', () => {
  const state = createInitialState();
  state.providers[0].configured = true;
  state.providers[0].credentialConfigured = true;
  state.providers.push({ id: 'prov-1', command: 'custom --run', configured: true, name: 'Manual' });
  const view = engineView(state, { found: {}, checkedAt: 'now', missing: [], failed: [] });
  assert.deepEqual(view.providers.map(p => p.id), ['prov-1']);
  assert.equal(view.providers[0].configured, false);
  assert.equal(view.organization.defaultProviderId, '');
  assert.equal(state.organization.defaultProviderId, 'deepseek-harness');
  const next = engineView(state, { found: { codex: { path: '/tools/codex', version: '1.0.0' } } });
  assert.equal(next.organization.defaultProviderId, 'codex');
  assert.equal(next.providers.find(p => p.id === 'codex').installation.version, '1.0.0');
  assert.ok(!JSON.stringify(state).includes('/tools/codex'));
});

test('concurrent requests share a probe, later refresh detects uninstall', async () => {
  let calls = 0;
  const scan = createScanner(async () => ({ found: ++calls === 1 ? { codex: {} } : {} }));
  const [first, second] = await Promise.all([scan(), scan()]);
  assert.equal(first, second);
  assert.ok(first.found.codex);
  assert.deepEqual((await scan()).found, {});
  assert.equal(calls, 2);
});

test('only listed model IDs or the configured default are exposed, and preferences stay per engine', async t => {
  const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { codexModels } = await import('./local-agents.js');
  const dir = await mkdtemp(join(tmpdir(), 'hurricane-models-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'config.toml'), 'model = "example-a"\n[profile]\nmodel = "nested"');
  await writeFile(join(dir, 'models_cache.json'), JSON.stringify({ models: [
    { slug: 'example-a', visibility: 'list' }, { slug: 'example-b', visibility: 'list' },
    { slug: '--invalid', visibility: 'list' }, { slug: 'example-c', visibility: 'hidden' },
    { slug: 'example-d', visibility: 'list', supported_in_api: false },
  ] }));
  const codex = await codexModels(dir);
  assert.deepEqual(codex, { models: ['example-a', 'example-b'], defaultModel: 'example-a' });
  const state = createInitialState();
  state.organization.models = { codex: 'example-b', claude: 'opus' };
  const scan = { codex, found: { codex: {}, claude: {}, gemini: {} } };
  const view = engineView(state, scan);
  assert.equal(view.providers.find(p => p.id === 'codex').model, 'example-b');
  assert.equal(view.providers.find(p => p.id === 'claude').model, 'opus');
  assert.equal(view.providers.find(p => p.id === 'gemini').adapter, 'unavailable');
  state.organization.models.codex = 'not-in-list';
  assert.equal(engineView(state, scan).providers.find(p => p.id === 'codex').model, 'example-a');
});
