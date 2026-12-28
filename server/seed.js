import { globalTools } from './capabilities.js';
import { seedProviders } from './local-agents.js';
const retiredMarkets = new Set(['skills-sh', 'clawhub', 'anthropic-skills', 'smithery', 'antmcp']);
const keep = (items = []) => items.filter(item => !retiredMarkets.has(item.sourceId) && item.sourceId !== 'builtin');

export const GLOBAL_ENGINE_ID = 'deepseek-harness';

export function migrateState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.schema === 8) return parsed;
  if (parsed.schema === 6) {
    return migrateState({
      ...parsed,
      schema: 7,
      marketplaces: (parsed.marketplaces ?? []).filter(m => !retiredMarkets.has(m.id)),
      skillCatalog: keep(parsed.skillCatalog),
      skills: keep(parsed.skills),
      mcpCatalog: keep(parsed.mcpCatalog),
      mcpServers: keep(parsed.mcpServers),
      cliCatalog: keep(parsed.cliCatalog),
      cliTools: keep(parsed.cliTools),
    });
  }
  if (parsed.schema === 7) {
    const mcpServers = globalTools(parsed.mcpServers ?? []);
    const cliTools = globalTools(parsed.cliTools ?? []);
    const current = mcpServers === parsed.mcpServers && cliTools === parsed.cliTools
      ? parsed
      : { ...parsed, mcpServers, cliTools };
    const old = current.company ?? {};
    const nodes = (current.nodes ?? []).map((node) => {
      const { type, ...member } = node;
      return {
        ...member,
        department: node.department === '全公司' ? '' : (node.department ?? ''),
        unit: node.unit ?? '',
      };
    });
    if (nodes.length === 1 && nodes[0].name === '待任命的 CEO') {
      nodes[0] = {
        ...nodes[0],
        name: '新员工',
        role: '普通员工',
        department: '',
      };
    }
    const organization = {
      name: old.name === '未命名公司' ? '未命名组织' : (old.name ?? '未命名组织'),
      defaultProviderId: old.defaultProviderId === 'deepseek' ? GLOBAL_ENGINE_ID : (old.defaultProviderId ?? GLOBAL_ENGINE_ID),
      tagline: old.tagline === '设置 CEO 与团队，把目标逐级拆解，把汇报逐级汇总。'
        ? '设置成员与部门，把任务逐级拆解，把汇报逐级汇总。'
        : (old.tagline ?? ''),
      ...(old.models ? { models: old.models } : {}),
    };
    const { company: _retiredCompany, ...rest } = current;
    return { ...rest, schema: 8, organization, nodes };
  }
  if (parsed.schema === 5) {
    const custom = (parsed.marketplaces ?? []).filter(m => !retiredMarkets.has(m.id));
    return migrateState({
      ...parsed,
      schema: 7,
      marketplaces: custom,
      skillCatalog: keep(parsed.skillCatalog),
      skills: keep(parsed.skills),
      mcpCatalog: keep(parsed.mcpCatalog),
      mcpServers: keep(parsed.mcpServers),
      cliCatalog: keep(parsed.cliCatalog),
      cliTools: keep(parsed.cliTools),
    });
  }
  if (parsed.schema === 3 || parsed.schema === 4) {
    const providers = (Array.isArray(parsed.providers) ? parsed.providers : []).map((provider) =>
      provider.id === 'deepseek'
        ? {
            ...provider,
            id: GLOBAL_ENGINE_ID,
            name: 'DeepSeek Harness',
            vendor: 'DeepSeek',
            model: 'deepseek-harness',
            transport: 'cli',
            command: 'dsh',
            endpoint: '',
            description: '本机接入的 DeepSeek Harness 执行引擎。',
            mark: 'DH',
            accent: '#00a19c',
          }
        : provider,
    );
    const oldEngine = parsed.company?.defaultProviderId;
    const defaultProviderId = oldEngine === 'deepseek' ? GLOBAL_ENGINE_ID : oldEngine;
    return migrateState({
      ...parsed,
      schema: 5,
      providers,
      company: { ...parsed.company, defaultProviderId },
      nodes: (Array.isArray(parsed.nodes) ? parsed.nodes : []).map((node) => {
        const { providerId: _retiredProvider, ...rest } = node;
        return rest;
      }),
    });
  }
  if (parsed.schema === 1 || parsed.schema === 2) return createInitialState();
  return null;
}

export function createInitialState() {
  return {
    schema: 8,
    organization: {
      name: '未命名组织',
      defaultProviderId: GLOBAL_ENGINE_ID,
      tagline: '设置成员与部门，把任务逐级拆解，把汇报逐级汇总。',
    },
    nodes: [
      {
        id: 'member-1',
        parentId: null,
        name: '新员工',
        role: '普通员工',
        department: '',
        unit: '',
        avatarHue: 214,
        order: 0,
        status: 'online',
      },
    ],
    providers: seedProviders(),
    skillCatalog: [],
    skills: [],
    knowledge: [],
    marketplaces: [],
    mcpCatalog: [],
    mcpServers: [],
    cliCatalog: [],
    cliTools: [],
    tasks: [],
    events: [],
  };
}
