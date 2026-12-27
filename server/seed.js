import { globalTools } from './capabilities.js';
import { seedProviders } from './local-agents.js';
const retiredMarkets = new Set(['skills-sh', 'clawhub', 'anthropic-skills', 'smithery', 'antmcp']);
const keep = (items = []) => items.filter(item => !retiredMarkets.has(item.sourceId) && item.sourceId !== 'builtin');

export const GLOBAL_ENGINE_ID = 'deepseek-harness';

export function migrateState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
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
    if (mcpServers === parsed.mcpServers && cliTools === parsed.cliTools) return parsed;
    return { ...parsed, mcpServers, cliTools };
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
    schema: 7,
    company: {
      name: '未命名公司',
      ceoId: 'ceo',
      defaultProviderId: GLOBAL_ENGINE_ID,
      tagline: '设置 CEO 与团队，把目标逐级拆解，把汇报逐级汇总。',
    },
    nodes: [
      {
        id: 'ceo',
        parentId: null,
        name: '待任命的 CEO',
        role: '首席执行官',
        type: 'ceo',
        department: '全公司',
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
