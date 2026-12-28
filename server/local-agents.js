import { execFile } from 'node:child_process';
import { access, readFile, readdir, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

// This list, never a provider's editable command, defines what a scan may run.
const definitions = [
  {
    id: 'deepseek-harness', name: 'DeepSeek Harness', vendor: 'DeepSeek', mark: 'DH', accent: '#00a19c',
    binary: 'dsh', command: 'dsh headless', version: /^(?:dsh\s+)?v?(\d+\.\d+\.\d+[\w.+-]*)$/i,
    bundles: ['DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'],
  },
  {
    id: 'codex', name: 'Codex', vendor: 'OpenAI', mark: 'CX', accent: '#7bd8c5',
    binary: 'codex', command: 'codex exec', version: /^codex(?:-cli)?\s+v?(\d+\.\d+\.\d+[\w.+-]*)$/i,
    bundles: [
      'Codex.app/Contents/Resources/codex',
      'ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
    ],
  },
  {
    id: 'claude', name: 'Claude Code', vendor: 'Anthropic', mark: 'C', accent: '#e7a56b',
    binary: 'claude', command: 'claude -p', version: /^(\d+\.\d+\.\d+[\w.+-]*)\s+\(Claude Code\)$/i,
  },
  {
    id: 'gemini', name: 'Gemini CLI', vendor: 'Google', mark: 'G', accent: '#b99cff',
    binary: 'gemini', command: 'gemini', version: /^(?:gemini(?: cli)?\s+)?v?(\d+\.\d+\.\d+[\w.+-]*)$/i,
  },
  {
    id: 'opencode', name: 'OpenCode', vendor: 'OpenCode', mark: 'OC', accent: '#f7a1b5',
    binary: 'opencode', command: 'opencode run', version: /^(?:opencode\s+)?v?(\d+\.\d+\.\d+[\w.+-]*)$/i,
  },
];

export function isBuiltinAgent(id) {
  return definitions.some(agent => agent.id === id);
}

export function seedProviders() {
  return definitions.map(({ id, name, vendor, mark, accent, command }) => ({
    id, name, vendor, mark, accent, command, transport: 'cli',
    model: '', endpoint: '', description: '', adapter: 'demo-runtime',
  }));
}

async function executable(file) {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

async function searchDirs({ path: envPath = process.env.PATH ?? '', home, cwd = process.cwd(),
  nodeBin = path.dirname(process.execPath), nvm = process.env.NVM_DIR || path.join(home, '.nvm'), versions }) {
  const root = path.join(nvm, 'versions/node');
  const releases = versions ?? await readdir(root).catch(() => []);
  const dirs = [
    ...envPath.split(path.delimiter), nodeBin,
    ...['.local/bin', '.dsh/bin', '.opencode/bin', '.claude/local', '.volta/bin', '.npm-global/bin']
      .map(dir => path.join(home, dir)),
    '/opt/homebrew/bin', '/usr/local/bin',
    ...releases.filter(v => /^v\d+\.\d+\.\d+$/.test(v))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map(v => path.join(root, v, 'bin')),
  ];
  // npm prepends project-local bins. Don't probe project scripts or relative PATH entries.
  return [...new Set(dirs.filter(dir => path.isAbsolute(dir)).map(dir => path.resolve(dir)))]
    .filter(dir => dir !== cwd && !dir.includes('/node_modules/') && !dir.startsWith(cwd + path.sep));
}

// Only model identifiers reach the client, never agent configuration or authentication data.
export async function codexModels(dir = process.env.CODEX_HOME || path.join(homedir(), '.codex')) {
  const [config, cache] = await Promise.all(['config.toml', 'models_cache.json'].map(name =>
    readFile(path.join(dir, name), 'utf8').catch(() => '')));
  const preferred = config.split(/^\s*\[/m)[0].match(/^\s*model\s*=\s*["']([\w][\w.-]{0,99})["']/m)?.[1];
  let slugs = [];
  try {
    slugs = JSON.parse(cache).models.filter(m => m.visibility === 'list' && m.supported_in_api !== false)
      .map(m => m.slug).filter(id => typeof id === 'string' && /^\w[\w.-]{0,99}$/.test(id));
  } catch { /* A signed-in CLI may not have cached its model list yet. */ }
  return { models: [...new Set([preferred, ...slugs].filter(Boolean))], defaultModel: preferred || '' };
}

export async function detectAgents(options = {}) {
  const { home = homedir(), platform = process.platform, canRun = executable, run = promisify(execFile) } = options;
  const dirs = await searchDirs({ ...options, home });
  const roots = platform === 'darwin' ? ['/Applications', path.join(home, 'Applications')] : [];
  const results = await Promise.all(definitions.map(async agent => {
    const files = [
      ...dirs.map(dir => path.join(dir, agent.binary)),
      ...roots.flatMap(root => (agent.bundles ?? []).map(bin => path.join(root, bin))),
    ];
    let attempts = 0;
    for (const file of files) {
      if (!(await canRun(file))) continue;
      if (++attempts > 3) break;
      try {
        const { stdout, stderr } = await run(file, ['--version'], {
          cwd: home, shell: false, timeout: 3500, maxBuffer: 16384, killSignal: 'SIGKILL',
          env: {
            HOME: home, PATH: [path.dirname(file), ...dirs].join(path.delimiter),
            LANG: process.env.LANG, TMPDIR: process.env.TMPDIR, NO_COLOR: '1',
          },
        });
        const version = [stdout, stderr].flatMap(text => (text ?? '').split(/\r?\n/))
          .map(line => agent.version.exec(line.trim())?.[1]).find(Boolean);
        if (version) return { path: file, version, source: file.includes('.app/Contents/') ? 'app' : 'cli' };
      } catch {
        // A broken symlink, obsolete Node installation or timeout must not hide another working copy.
      }
    }
    return attempts ? 'failed' : 'missing';
  }));
  const scan = { found: {}, missing: [], failed: [], checkedAt: new Date().toISOString() };
  results.forEach((result, i) => {
    const agent = definitions[i];
    if (typeof result === 'string') scan[result].push(agent.name);
    else scan.found[agent.id] = result;
  });
  if (scan.found.codex) scan.codex = await codexModels(options.codexHome);
  return scan;
}

export function createScanner(detect = detectAgents) {
  let pending;
  return () => {
    pending ??= detect().finally(() => { pending = undefined; });
    return pending;
  };
}

// Installation paths and versions are host-specific. Never persist them in company.json.
export function engineView(state, scan) {
  const installed = seedProviders().filter(p => scan.found[p.id]).map(p => {
    const modelConfig = p.id === 'codex' ? scan.codex : p.id === 'claude'
      ? { models: ['sonnet', 'opus', 'haiku'], defaultModel: 'sonnet' } : null;
    const runnable = p.id === 'codex' || p.id === 'claude';
    const models = modelConfig?.models ?? [];
    const saved = state.organization.models?.[p.id];
    const model = models.includes(saved) ? saved : modelConfig?.defaultModel || '';
    return { ...p, installation: scan.found[p.id], configured: runnable, credentialConfigured: false,
      adapter: runnable ? 'agent-cli' : 'unavailable', models, model };
  });
  const manual = state.providers.filter(p => !isBuiltinAgent(p.id)).map(p => ({
    ...p, installation: null, configured: false, credentialConfigured: false,
  }));
  const preferred = installed.find(p => p.configured && p.id === state.organization.defaultProviderId)
    ?? installed.find(p => p.configured);
  return {
    organization: { ...state.organization, defaultProviderId: preferred?.id ?? '' },
    providers: [...installed, ...manual],
    agentScan: { checkedAt: scan.checkedAt, missing: scan.missing, failed: scan.failed },
  };
}
