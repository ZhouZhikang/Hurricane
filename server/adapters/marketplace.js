const pageSize = 12;

const sources = {
  skill: {
    id: 'skillssh', name: 'Skills.sh', endpoint: 'https://skills.sh',
    description: 'Skills.sh 是 Vercel 维护的开放 Skill 目录，按安装量发现社区能力。',
  },
  mcp: {
    id: 'mcp-registry', name: 'MCP 官方注册表', endpoint: 'https://registry.modelcontextprotocol.io',
    description: 'Model Context Protocol 官方注册表，提供经过元数据校验的远程 MCP 服务。',
  },
  cli: {
    id: 'homebrew', name: 'Homebrew', endpoint: 'https://formulae.brew.sh',
    description: 'Homebrew 官方公式 API，按名称查询开源命令行工具。',
  },
};

export const marketSources = sources;

// A small curated set keeps the CLI landing page useful without downloading the
// 30+ MB Homebrew formula index. Search still resolves any exact formula name.
const hotCli = [
  ['git', '版本控制'], ['gh', '版本控制'], ['lazygit', '版本控制'],
  ['jq', '文本处理'], ['ripgrep', '文本处理'], ['fd', '文本处理'], ['bat', '文本处理'],
  ['fzf', '效率'], ['tmux', '效率'], ['zoxide', '效率'], ['starship', '终端'],
  ['wget', '网络'], ['curl', '网络'], ['tree', '文件'], ['eza', '文件'],
  ['tldr', '文档'], ['glow', '文档'], ['hyperfine', '效率'], ['uv', '开发'], ['bottom', '系统'],
];
const hotCliNames = hotCli.map(([name]) => name);

const fail = (status, message) => Object.assign(new Error(message), { status });
const text = (value, max) => typeof value === 'string'
  ? value.replace(/\u0000/g, '').trim().slice(0, max)
  : '';

function finiteNumber(value) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

function withTimeout(signal, timeoutMs = 15000) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function getJson(fetchImpl) {
  return async function get(url, label, signal, timeoutMs = 15000) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response;
      try {
        response = await fetchImpl(url, {
          headers: { accept: 'application/json', 'user-agent': 'Hurricane/0.1 open-market' },
          signal: withTimeout(signal, timeoutMs),
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
        lastError = fail(timedOut ? 504 : 502,
          timedOut ? `${label} 响应超时，请稍后重试。` : `无法连接 ${label}，请检查网络后重试。`);
        if (attempt === 0) continue;
        throw lastError;
      }
      if (!response.ok) {
        if (response.status === 404) throw fail(404, `${label} 没有这个条目。`);
        if (response.status === 429) throw fail(429, `${label} 请求过于频繁，请稍后重试。`);
        throw fail(502, `${label} 暂时不可用（HTTP ${response.status}）。`);
      }
      try {
        return await response.json();
      } catch {
        throw fail(502, `${label} 返回了无法识别的数据。`);
      }
    }
    throw lastError;
  };
}

function prefix(kind) {
  return sources[kind].id + ':' + kind + ':';
}

function sourceOfKind(kind) {
  return sources[kind].id;
}

// Only whitelisted public fields cross the server boundary. Raw upstream
// responses (including private repository data or tokens) stay here.
function skillFromSearch(row) {
  const id = text(row?.id, 300);
  if (!id) return null;
  const source = text(row?.source, 200) || id.split('/').slice(0, 2).join('/');
  const installs = finiteNumber(row?.installs);
  const name = text(row?.name, 200) || text(row?.skillId, 200) || id;
  return {
    id: prefix('skill') + id,
    name,
    sourceId: sourceOfKind('skill'),
    category: '社区 Skill',
    description: (source ? `来自 ${source}` : '来自 Skills.sh') +
      (installs !== undefined ? ` · ${installs.toLocaleString('zh-CN')} 次安装` : ''),
    icon: 'layers',
    ...(installs !== undefined ? { installs } : {}),
  };
}

function skillFromDownload(item, data) {
  const files = Array.isArray(data?.files) ? data.files : [];
  const file = files.find(entry => typeof entry?.path === 'string' &&
    (entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md')));
  if (!file || typeof file.contents !== 'string' || !file.contents.trim()) return null;
  const content = file.contents;
  const front = content.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  const meta = front?.[1] ?? '';
  const field = (key) => text(meta.match(new RegExp('^' + key + ':[ \\t]*(.+)$', 'm'))?.[1], 600)
    .replace(/^(['"])(.*)\1$/, '$2');
  const description = field('description') ||
    content.replace(/^---[\s\S]*?\n---\s*/, '').replace(/^#\s+.*\r?\n?/m, '').trim().split(/\r?\n/)[0] ||
    item.description;
  return {
    description: text(description, 65536),
    content: content.length > 180000
      ? content.slice(0, 180000) + '\n\n…（已截断，完整原文将在执行任务时读取）'
      : content,
    category: '社区 Skill',
    tags: ['Skills.sh'],
    downloads: finiteNumber(item.installs),
    mode: 'SKILL.md 指令',
  };
}

function mcpFromSearch(row) {
  const server = row?.server ?? row;
  const official = row?._meta?.['io.modelcontextprotocol.registry/official'];
  if (official && (official.isLatest === false || (official.status && official.status !== 'active'))) return null;
  const name = text(server?.name, 300);
  if (!name || !Array.isArray(server?.remotes)) return null;
  const remote = server.remotes.find(entry => entry && typeof entry.url === 'string' && entry.url.startsWith('https://'));
  if (!remote) return null;
  const remoteUrl = text(remote.url, 1000);
  if (!remoteUrl) return null;
  return {
    id: prefix('mcp') + name,
    name: text(server.title, 200) || name,
    sourceId: sourceOfKind('mcp'),
    category: '远程 MCP',
    description: text(server.description, 600) || '来自 MCP 官方注册表的远程 MCP 服务。',
    icon: 'plug',
    version: text(server.version, 64),
    remoteUrl,
    transportType: text(remote.type, 40) || 'streamable-http',
    homepage: text(server.websiteUrl, 500) || undefined,
    repositoryUrl: text(server.repository?.url, 500) || undefined,
    requiresAuth: Array.isArray(remote.headers) && remote.headers.some(header => header?.isSecret),
  };
}

function homebrewFromFormula(data, category = 'CLI') {
  if (!data || typeof data.name !== 'string' || !data.name) return null;
  const name = data.name;
  const analytics = data.analytics?.install_on_request?.['365d'];
  const installs = finiteNumber(analytics?.[name]);
  return {
    id: prefix('cli') + name,
    name,
    sourceId: sourceOfKind('cli'),
    category,
    description: text(data.desc, 600) || 'Homebrew 上的命令行工具。',
    icon: 'terminal',
    version: text(data.versions?.stable, 64),
    command: text(data.executables?.[0], 160) || name,
    license: text(data.license, 80) || undefined,
    homepage: text(data.homepage, 500) || undefined,
    ...(installs !== undefined ? { installs } : {}),
  };
}

export function createOpenMarket(fetchImpl = globalThis.fetch) {
  const get = getJson(fetchImpl);
  const recent = new Map();
  const formulaCache = new Map();

  function remember(items) {
    for (const item of items) {
      recent.delete(item.id);
      recent.set(item.id, item);
      if (recent.size > 1200) recent.delete(recent.keys().next().value);
    }
  }

  async function searchSkills(query, signal) {
    const q = query.trim();
    if (q.length === 1) return [];
    const data = await get('https://skills.sh/api/search?q=' + encodeURIComponent(q || 'agent') + '&limit=' + pageSize,
      'Skills.sh', signal);
    if (!Array.isArray(data?.skills)) throw fail(502, 'Skills.sh 返回了无法识别的数据。');
    return data.skills.map(skillFromSearch).filter(Boolean);
  }

  async function searchMcp(query, signal) {
    const url = 'https://registry.modelcontextprotocol.io/v0/servers?limit=100' +
      (query.trim() ? '&search=' + encodeURIComponent(query.trim()) : '');
    const data = await get(url, 'MCP 官方注册表', signal);
    if (!Array.isArray(data?.servers)) throw fail(502, 'MCP 官方注册表返回了无法识别的数据。');
    const seen = new Set();
    return data.servers.map(mcpFromSearch).filter(item => {
      if (!item || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }).slice(0, pageSize);
  }

  async function getFormula(name, signal) {
    const key = name.toLowerCase();
    if (!/^[a-z0-9][a-z0-9@+_.-]{0,99}$/.test(key)) return null;
    const cached = formulaCache.get(key);
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.value;
    try {
      const data = await get('https://formulae.brew.sh/api/formula/' + encodeURIComponent(key) + '.json', 'Homebrew', signal);
      formulaCache.set(key, { at: Date.now(), value: data });
      return data;
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
  }

  async function searchCli(query, signal) {
    const q = query.trim().toLowerCase();
    let names;
    if (q) {
      names = hotCliNames.filter(name => name.includes(q));
      if (/^[a-z0-9][a-z0-9@+_.-]{0,99}$/.test(q) && !names.includes(q)) names.unshift(q);
      names = names.slice(0, pageSize);
    } else {
      names = hotCli.slice(0, pageSize).map(([name]) => name);
    }
    const category = new Map(hotCli);
    const results = await mapLimit(names, 4, async name => {
      try { return await getFormula(name, signal); } catch (error) { if (error?.status === 404) return null; throw error; }
    });
    return results.map(data => homebrewFromFormula(data, category.get(data?.name) ?? 'CLI')).filter(Boolean);
  }

  async function search(input, signal) {
    const { kind, query = '', page = 1 } = input ?? {};
    if (!['mcp', 'skill', 'cli'].includes(kind) || typeof query !== 'string' ||
        query.length > 120 || /[\x00-\x1f]/.test(query) || !Number.isSafeInteger(page) ||
        page < 1 || page > 10000) {
      throw fail(400, '请检查目录类型、搜索词和页码。');
    }
    // The public catalogs are small and the UI asks for a fixed top-N list.
    // Page is validated for API compatibility; pagination is intentionally not exposed yet.
    const items = kind === 'skill'
      ? await searchSkills(query, signal)
      : kind === 'mcp' ? await searchMcp(query, signal) : await searchCli(query, signal);
    remember(items);
    return { items, total: items.length, pageSize };
  }

  async function detail(kind, item, signal) {
    if (!['skill', 'mcp', 'cli'].includes(kind)) throw fail(400, '无法识别能力类型。');
    const source = sourceOfKind(kind);
    if (item?.sourceId === 'upload') {
      return { description: item.description, content: item.content, category: item.category };
    }
    if (item?.sourceId !== source) throw fail(400, '无法识别能力来源。');
    const id = item.catalogId ?? item.id ?? '';
    if (typeof id !== 'string' || !id.startsWith(prefix(kind))) throw fail(400, '无法识别能力条目。');

    if (kind === 'skill') {
      const skillId = id.slice(prefix(kind).length);
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(skillId)) {
        throw fail(400, '无法识别 Skill 条目。');
      }
      const data = await get('https://skills.sh/api/download/' + skillId.split('/').map(encodeURIComponent).join('/'),
        'Skills.sh', signal, 20000);
      const result = skillFromDownload(item, data);
      if (!result) throw fail(502, 'Skills.sh 详情中没有找到 SKILL.md。');
      return result;
    }

    if (kind === 'mcp') {
      return {
        description: item.description,
        version: item.version,
        category: item.category,
        mode: `远程 MCP · ${item.transportType || 'streamable-http'}`,
        remoteUrl: item.remoteUrl,
        homepage: item.homepage,
        repositoryUrl: item.repositoryUrl,
        tags: ['MCP 官方注册表', ...(item.requiresAuth ? ['需要认证'] : [])],
      };
    }

    const formula = await getFormula(id.slice(prefix(kind).length), signal);
    if (!formula) throw fail(404, 'Homebrew 中没有这个 CLI 公式。');
    const base = homebrewFromFormula(formula, item.category) || item;
    return {
      description: base.description,
      version: base.version,
      category: base.category,
      mode: base.command ? `命令行 · ${base.command}` : '命令行',
      tags: ['Homebrew', ...(base.license ? [base.license] : [])],
      downloads: base.installs,
      homepage: base.homepage,
    };
  }

  return {
    search,
    detail,
    find(kind, id) {
      if (['skill', 'mcp', 'cli'].includes(kind) && typeof id === 'string' &&
          id.startsWith(prefix(kind))) return recent.get(id);
    },
  };
}

// Used by the runtime to read a Skills.sh skill's instructions without asking
// the model to download or execute arbitrary files.
export async function fetchSkillText(skillId, signal, fetchImpl = globalThis.fetch) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(skillId ?? '')) return '';
  const get = getJson(fetchImpl);
  const data = await get('https://skills.sh/api/download/' + skillId.split('/').map(encodeURIComponent).join('/'),
    'Skills.sh', signal, 20000);
  const file = (Array.isArray(data?.files) ? data.files : []).find(entry =>
    typeof entry?.path === 'string' && (entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md')));
  return typeof file?.contents === 'string' && file.contents.trim() ? file.contents : '';
}

// Additional addresses are user bookmarks only. They cannot override the trusted open catalogs.
const manual = {
  id: 'manual', label: '仅登记地址', description: '保存在本地，不读取远程目录。', supports: ['skills', 'mcp'],
};

export function listMarketAdapters() {
  return [manual];
}

export function getMarketAdapter(id) {
  return id === manual.id ? manual : undefined;
}

export function adapterSupportsType(adapter, type) {
  return type === 'both' ? adapter.supports.length === 2 : adapter.supports.includes(type);
}
