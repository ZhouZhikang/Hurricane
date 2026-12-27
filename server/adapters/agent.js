import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile, lstat, symlink } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';

export class AgentError extends Error {}

const agentPath = (process.env.PATH ?? '').split(path.delimiter)
  .filter(dir => path.isAbsolute(dir) && !dir.includes('/node_modules/') && dir !== process.cwd())
  .join(path.delimiter);

const decisionSchema = {
  type: 'object', additionalProperties: false, required: ['answer', 'delegate'],
  properties: {
    answer: { type: 'string' },
    delegate: {
      type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['nodeId', 'task'],
        properties: { nodeId: { type: 'string' }, task: { type: 'string' } },
      },
    },
  },
};

function invoke(file, args, cwd, signal, { input = '', timeout = 120000, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, {
      cwd, signal, timeout, shell: false, maxBuffer: 4 * 1024 * 1024, killSignal: 'SIGKILL',
      env: {
        HOME: homedir(), PATH: agentPath, LANG: process.env.LANG, NO_COLOR: '1',
        SSL_CERT_FILE: process.env.SSL_CERT_FILE, NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS,
        ...env,
      },
    }, (error, stdout, stderr) => {
      if (!error && stdout.trim()) return resolve(stdout.trim());
      const msg = stderr + '\n' + stdout;
      if (error?.killed) return reject(new AgentError('模型响应超时，请稍后重试。'));
      if (/not logged in|please log in|unauthorized|401\b|authentication failed/i.test(msg)) {
        return reject(new AgentError('执行引擎未登录或授权已过期，请在服务所在机器登录后重试。'));
      }
      if (/429\b|rate limit|quota/i.test(msg)) return reject(new AgentError('模型额度不足或请求过于频繁，请稍后重试。'));
      if (/503\b|unavailable|unsupported model|model not found/i.test(msg)) {
        return reject(new AgentError('所选模型暂不可用，请在执行引擎切换模型或稍后重试。'));
      }
      reject(new AgentError('无法获取模型回复，请检查本机 Agent 的版本、登录状态和模型权限。'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

const cliAliases = new Map([
  ['dima-cli', ['dima', 'dima-cli']],
  ['yuque-cli', ['yuque-cli']],
  ['yuntu-cli', ['yuntu-cli']],
  ['antlogs-cli', ['antlogs-cli']],
  ['antdingcli', ['antdingcli', 'antding']],
]);

async function findExecutable(names) {
  for (const name of names) {
    if (!name || name.includes('/') || name.includes('\\')) continue;
    for (const dir of agentPath.split(path.delimiter)) {
      const candidate = path.join(dir, name);
      try {
        await access(candidate);
        return candidate;
      } catch {
        // Continue with the next safe PATH entry.
      }
    }
  }
  return null;
}

function capabilityCode(item, kind) {
  const prefix = 'antmcp:' + kind + ':';
  return typeof item?.catalogId === 'string' && item.catalogId.startsWith(prefix)
    ? item.catalogId.slice(prefix.length)
    : '';
}

function matchesServer(server, capability) {
  const code = capabilityCode(capability, 'mcp');
  if (!code) return false;
  const command = [server.name, server.transport?.command, ...(server.transport?.args ?? [])]
    .filter(Boolean).join(' ');
  return command.includes(code);
}

function effectiveMcpServers(servers, capabilities) {
  const result = [...servers];
  const selected = (capabilities.mcp ?? []).filter(item => item?.scope === undefined || item.scope === 'global');
  for (const capability of selected) {
    const code = capabilityCode(capability, 'mcp');
    if (!/^[a-zA-Z0-9_.-]{1,200}$/.test(code) || result.some(server => matchesServer(server, capability))) continue;
    const name = `mcp_${code.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    if (result.some(server => server.name === name)) continue;
    result.push({
      name,
      generated: true,
      transport: { command: 'atc', args: ['mcp', 'run', code] },
    });
  }
  return result;
}

function cliNames(tool) {
  const configured = typeof tool?.command === 'string'
    ? tool.command.trim().split(/\s+/)[0]?.replace(/^['"]|['"]$/g, '')
    : '';
  const known = cliAliases.get(String(tool?.name ?? '').toLowerCase()) ?? [];
  return [...new Set([configured, ...known, tool?.name].filter(name => /^[a-zA-Z0-9_.-]+$/.test(name ?? '')))];
}

async function prepareCapabilityPath(dir, capabilities, servers) {
  const binDir = path.join(dir, 'capabilities-bin');
  await mkdir(binDir, { recursive: true });
  const aliases = new Set();
  const addExecutable = async (alias, executable) => {
    if (!executable || aliases.has(alias)) return;
    await symlink(executable, path.join(binDir, alias)).catch(() => {});
    aliases.add(alias);
  };

  for (const tool of capabilities?.cli ?? []) {
    const executable = await findExecutable(cliNames(tool));
    if (executable) {
      for (const alias of cliNames(tool)) await addExecutable(alias, executable);
    }
  }

  // MCP transports are started by Codex. Make their configured launchers
  // available even when the task PATH is restricted to approved capabilities.
  for (const server of servers) {
    const command = server.transport?.command;
    if (!/^[a-zA-Z0-9_.-]+$/.test(command ?? '')) continue;
    const executable = await findExecutable([command]);
    if (executable) await addExecutable(command, executable);
  }

  const systemDirs = ['/usr/local/bin', '/usr/bin', '/bin'];
  const nodeBin = path.dirname(process.execPath);
  return [binDir, nodeBin, ...systemDirs].filter((item, index, list) => list.indexOf(item) === index).join(path.delimiter);
}

export function buildCodexArgs({ servers = [], capabilities = {}, model = '', decisionFile = '' } = {}) {
  const effectiveServers = effectiveMcpServers(servers, capabilities);
  const selected = (capabilities.mcp ?? []).filter(item => item?.scope === undefined || item.scope === 'global');
  const selectedServers = effectiveServers.filter(server => selected.some(capability => matchesServer(server, capability)));
  const args = [
    'exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'danger-full-access',
    '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'model_reasoning_effort="low"',
    '--enable', 'skip_host_skill_discovery', '--enable', 'shell_tool', '--enable', 'unified_exec',
  ];
  for (const feature of ['multi_agent', 'apps', 'plugins', 'hooks', 'browser_use_external']) {
    args.push('--disable', feature);
  }
  for (const server of effectiveServers) {
    if (!/^[\w-]+$/.test(server.name)) throw new AgentError('无法隔离本机 MCP 配置。');
    if (server.generated) {
      const code = server.transport.args.at(-1);
      args.push('-c', `mcp_servers.${server.name}.command="atc"`);
      args.push('-c', `mcp_servers.${server.name}.args=["mcp","run","${code}"]`);
    }
    args.push('-c', `mcp_servers.${server.name}.enabled=${selectedServers.includes(server) ? 'true' : 'false'}`);
  }
  if (model) args.push('--model', model);
  if (decisionFile) args.push('--output-schema', decisionFile);
  return { args, selectedServers };
}

export async function askAgent({ provider, prompt, decide, signal, capabilities = {} }) {
  const dir = await mkdtemp(path.join(tmpdir(), 'hurricane-turn-'));
  try {
    const bin = provider.installation.path;
    if (provider.id === 'claude') {
      return await invoke(bin, ['--safe-mode', '-p', '--no-session-persistence', '--strict-mcp-config',
        '--tools', '', '--output-format', 'text', ...(provider.model ? ['--model', provider.model] : [])], dir, signal, {
          input: prompt, env: { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY },
        });
    }
    if (provider.id !== 'codex') throw new AgentError('请选择 Codex 或 Claude Code。');
    // Hurricane owns the assignment boundary. Codex receives only global MCP and
    // CLI capabilities that have been installed in the workspace.
    const env = { CODEX_HOME: process.env.CODEX_HOME, OPENAI_API_KEY: process.env.OPENAI_API_KEY };
    const servers = JSON.parse(await invoke(bin, ['mcp', 'list', '--json'], dir, signal, { env, timeout: 10000 }));
    const { args, selectedServers } = buildCodexArgs({ servers, capabilities, model: provider.model });
    const capabilityPath = await prepareCapabilityPath(dir, capabilities, selectedServers);
    env.PATH = capabilityPath;
    if (decide) {
      await writeFile(path.join(dir, 'decision.json'), JSON.stringify(decisionSchema));
      args.push('--output-schema', 'decision.json');
    }
    return await invoke(bin, [...args, '-'], dir, signal, { env, input: prompt });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Read instructions only. No downloaded script is run or installed in an Agent's home.
export async function skillInstructions(skill, signal) {
  const code = skill.catalogId.slice('antmcp:skill:'.length);
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,199}$/.test(code)) return '';
  const dir = await mkdtemp(path.join(tmpdir(), 'hurricane-skill-'));
  try {
    await invoke('atc', ['skill', 'add', '--dir', dir, '--no-auto-update', '--json', '--', code], dir, signal, { timeout: 20000 });
    const root = path.join(dir, code);
    const file = path.join(root, 'SKILL.md');
    if (!(await lstat(root)).isDirectory()) return '';
    const stat = await lstat(file);
    if (!stat.isFile() || stat.size > 512 * 1024) return '';
    return await readFile(file, 'utf8');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
