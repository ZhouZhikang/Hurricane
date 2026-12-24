/**
 * Marketplace adapters.
 *
 * Each external registry (Skills.sh, ClawHub, Anthropic Skills, Smithery, an
 * internal enterprise registry, ...) implements this small surface. The demo
 * uses local catalog metadata; an adapter can be upgraded to fetch a remote
 * manifest without touching the install flow or the UI.
 *
 * Adapter shape:
 *   {
 *     label, description, supports: ['skills', 'mcp'],
 *     listSkills?(marketplace, state) -> Skill[],
 *     listMcpServers?(marketplace, state) -> McpServer[],
 *     install?(item, scope, state) -> InstalledItem,
 *   }
 */

const adapterRegistry = new Map();

export function registerMarketAdapter(id, adapter) {
  if (!id) throw new Error('Marketplace adapter needs an id');
  adapterRegistry.set(id, { id, label: id, supports: [], ...adapter });
  return adapter;
}

export function listMarketAdapters() {
  return [...adapterRegistry.values()].map(({ id, label, description, supports }) => ({
    id,
    label,
    description,
    supports,
  }));
}

export function getMarketAdapter(id) {
  return adapterRegistry.get(id);
}

export function adapterSupportsType(adapter, type) {
  if (!adapter) return false;
  if (type === 'both') return true;
  return adapter.supports.includes(type);
}

function localSkillCatalog(marketplace, state) {
  return state.skillCatalog.filter((skill) => skill.sourceId === marketplace.id);
}

function localMcpCatalog(marketplace, state) {
  return state.mcpCatalog.filter((server) => server.sourceId === marketplace.id);
}

registerMarketAdapter('skills-manifest-v1', {
  label: 'Skill 清单 v1',
  description: '通用 Skill 清单：读取名称、分类、图标与安装说明。',
  supports: ['skills'],
  listSkills: localSkillCatalog,
});

registerMarketAdapter('clawhub-api', {
  label: 'ClawHub 接口',
  description: 'ClawHub Skill 目录协议，预留远程分页与版本字段。',
  supports: ['skills'],
  listSkills: localSkillCatalog,
});

registerMarketAdapter('anthropic-skills', {
  label: 'Anthropic Skill 仓库',
  description: 'GitHub 仓库形式的 Skill 来源，可按仓库和路径扩展。',
  supports: ['skills'],
  listSkills: localSkillCatalog,
});

registerMarketAdapter('mcp-registry-v1', {
  label: 'MCP 仓库 v1',
  description: '标准 MCP 服务注册协议，预留远程服务元数据。',
  supports: ['mcp'],
  listMcpServers: localMcpCatalog,
});

registerMarketAdapter('custom-json', {
  label: '自定义 JSON',
  description: '自定义清单适配器，可同时接入 Skill 与 MCP。',
  supports: ['skills', 'mcp'],
  listSkills: localSkillCatalog,
  listMcpServers: localMcpCatalog,
});
