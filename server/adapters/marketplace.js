import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const antSource = {
  id: 'antmcp',
  name: 'Ant ToolCenter',
  type: 'both',
  adapter: 'atc',
  endpoint: 'https://antmcp.alipay.com/',
  description: '通过本机 atc 查询当前账号可见的 MCP、Skill 和 CLI。',
  color: '#00a19c',
  mark: 'AT',
  status: 'configured',
};

const fail = (status, message) => Object.assign(new Error(message), { status });
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const pageSize = 12;

// Some MCP categories are JSON-encoded arrays instead of plain labels.
function categoryName(value) {
  const label = text(value, 300);
  if (!label.startsWith('[')) return label;
  try {
    const values = JSON.parse(label);
    return values.map(value => text(value, 80)).filter(Boolean).join(' / ');
  } catch {
    return label;
  }
}

// Never expose the raw ATC response (owners, download links and permissions).
function catalogItem(kind, row) {
  const code = text(kind === 'mcp' ? row?.serverCode : kind === 'skill' ? row?.userProvidedSkillId : row?.cliCode, 512);
  const name = text(kind === 'cli' ? row?.cliName : row?.name, 200) || code;
  if (!code || !name) throw fail(502, 'Ant ToolCenter 条目缺少标识，请检查 atc 版本。');
  const item = {
    id: 'antmcp:' + kind + ':' + code,
    name,
    sourceId: antSource.id,
    category: text(row.tags?.[0], 40) || (kind === 'cli' ? 'CLI' : '未分类'),
    description: text(kind === 'cli' ? row.cliDesc : row.description, 600),
    version: text(row.releaseVersionNumber ?? row.latestReleasedVersion, 64),
    icon: { mcp: 'plug', skill: 'layers', cli: 'terminal' }[kind],
  };
  if (kind === 'cli') item.command = text(row.command, 160);
  if (kind === 'mcp' && Number.isInteger(row.toolCount) && row.toolCount >= 0) item.tools = row.toolCount;
  return item;
}

export function createAntMarket(run = promisify(execFile)) {
  // Results belong to the requesting tab. Only keep a bounded lookup for assignments.
  const recent = new Map();
  let active = 0;
  async function search(input, signal) {
    const { kind, query = '', page = 1 } = input ?? {};
    if (!['mcp', 'skill', 'cli'].includes(kind) || typeof query !== 'string' ||
        query.length > 120 || /[\x00-\x1f]/.test(query) || !Number.isSafeInteger(page) ||
        page < 1 || page > 10000 || (kind === 'skill' && page !== 1)) {
      throw fail(400, '请检查目录类型、搜索词和页码。');
    }
    if (active >= 6) throw fail(429, '市场正在处理其他请求，请稍后重试。');
    const args = [kind, 'search', '--json', '--no-auto-update', '--size', String(pageSize)];
    if (kind !== 'skill') args.push('--page', String(page));
    if (kind === 'cli') args.push('--sort', 'hot');
    else args.push('--mode', 'keyword');
    // ATC CLI search requires a nonempty keyword. Never interpret it as a flag.
    args.push('--', query.trim() || (kind === 'cli' ? 'cli' : ''));

    let result;
    active++;
    try {
      const { stdout } = await run('atc', args, { signal, timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
      result = JSON.parse(stdout);
    } catch (error) {
      if (error.code === 'ENOENT') throw fail(503, '未找到 atc，请安装 Ant ToolCenter CLI 并检查服务进程的 PATH。');
      if (error.killed) throw fail(504, 'Ant ToolCenter 查询超时，请检查内网连接后重试。');
      throw fail(502, '无法查询 Ant ToolCenter，请检查内网连接和 atc 登录状态，必要时执行 atc auth login。');
    } finally {
      active--;
    }
    const rows = kind === 'cli' ? result?.cli : result?.list;
    if (result?.success === false || !Array.isArray(rows) || !Number.isSafeInteger(result.total) || result.total < 0) {
      throw fail(502, 'Ant ToolCenter 响应异常，请检查 atc 版本和登录状态。');
    }
    const items = rows.map(row => catalogItem(kind, row));
    for (const item of items) {
      recent.delete(item.id);
      recent.set(item.id, item);
      if (recent.size > 1200) recent.delete(recent.keys().next().value);
    }
    return { items, total: result.total, pageSize };
  }
  async function detail(kind, item, signal) {
    const prefix = 'antmcp:' + kind + ':';
    const id = item.catalogId ?? item.id;
    if (!['skill', 'mcp', 'cli'].includes(kind) || !id?.startsWith(prefix)) {
      throw fail(400, '无法识别能力类型。');
    }
    if (active >= 6) throw fail(429, '市场正在处理其他请求，请稍后重试。');
    // The CLI info command takes a name. MCP and Skill take their catalog codes.
    const key = kind === 'cli' ? item.name : id.slice(prefix.length);
    active++;
    try {
      const { stdout } = await run('atc', [kind, 'info', '--json', '--no-auto-update', '--', key],
        { signal, timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
      const info = JSON.parse(stdout);
      const data = kind === 'mcp' ? info.data : info;
      if (info.success === false || !data?.name) throw new Error();
      const labels = kind === 'cli' ? data.labels?.map(label => label.name) : data.tags;
      const stats = data.statistics ?? data;
      return {
        description: text(data.description, 65536),
        version: text(data.version ?? data.releasedVersion, 64),
        mode: text(data.runModeDesc ?? data.runMode, 100),
        category: categoryName(data.categoryName),
        tags: Array.isArray(labels) ? [...new Set(labels.slice(0, 24).map(label => text(label, 60)).filter(Boolean))] : [],
        downloads: Number.isSafeInteger(stats.downloadCount) ? stats.downloadCount :
          Number.isSafeInteger(stats.downloads) ? stats.downloads : undefined,
        favorites: Number.isSafeInteger(stats.favoriteCount) ? stats.favoriteCount :
          Number.isSafeInteger(stats.favorites) ? stats.favorites : undefined,
      };
    } catch {
      throw fail(502, '暂时无法读取市场详情，当前显示目录摘要。');
    } finally {
      active--;
    }
  }
  return {
    search,
    detail,
    find(kind, id) {
      if (typeof id === 'string' && id.startsWith('antmcp:' + kind + ':')) return recent.get(id);
    },
  };
}

// Additional addresses are user bookmarks only. They cannot override the trusted ATC command.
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
