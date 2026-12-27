import { useState } from 'react';
import { Check, Layers, Plug, Plus, Search, SquareTerminal, Trash2, X } from 'lucide-react';
import type { AppState, CatalogSkill, InstalledCli, InstalledMcp, InstalledSkill, Scope } from '../types';
import type { AppActions } from '../lib/actions';
import { uninstallCli, uninstallMcp, uninstallSkill } from '../lib/api';
import { relativeTime } from '../lib/format';
import { DetailButton, assetNames, assetSource, type Asset } from '../components/AssetDetail';
import { GlobalToolAction } from '../components/GlobalToolAction';
import { MarketControls, useMarket, type Kind } from '../components/MarketCatalog';
import { CliCatalogModal } from '../components/CliCatalogModal';
import { InstallSkillModal } from '../components/InstallSkillModal';
import { EmptyState } from '../components/ui';

type Installed = InstalledSkill | InstalledMcp | InstalledCli;
const icons = { skill: Layers, mcp: Plug, cli: SquareTerminal };
const uninstall = { skill: uninstallSkill, mcp: uninstallMcp, cli: uninstallCli };

export function AssetsPage({ kind, state, actions }: { kind: Kind; state: AppState; actions: AppActions }) {
  const [assigned, setAssigned] = useState(false);
  const [scope, setScope] = useState<Scope | 'all'>('all');
  const [query, setQuery] = useState('');
  const [addingCli, setAddingCli] = useState(false);
  const [skill, setSkill] = useState<CatalogSkill | null>(null);
  const local = { skill: state.skillCatalog, mcp: state.mcpCatalog, cli: state.cliCatalog }[kind];
  const installed: Installed[] = { skill: state.skills, mcp: state.mcpServers, cli: state.cliTools }[kind];
  const market = useMarket(kind, local);
  const Icon = icons[kind];
  const name = assetNames[kind];
  const search = assigned ? query : market.search;
  const setSearch = assigned ? setQuery : market.setSearch;
  const owner = (item: Installed) => item.scope === 'global' ? '全员共享' :
    state.nodes.find(node => node.id === item.ownerId)?.name ?? '个人';
  const items: Asset[] = assigned ? installed.filter(item =>
    (scope === 'all' || scope === item.scope) &&
    [item.name, item.description, item.category, 'command' in item ? item.command : '', owner(item)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase())) : market.filtered;

  async function remove(item: Installed) {
    const target = item.scope === 'global' ? '所有成员' : owner(item);
    if (!window.confirm(`确认从${target}移除「${item.name}」？`)) return;
    try {
      actions.updateState(await uninstall[kind](item.id));
      actions.toast(`已移除「${item.name}」`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '移除失败', 'error');
    }
  }

  return (
    <div className={`page assets assets-${kind}`}>
      <header className="asset-toolbar">
        <h1 className="asset-heading">{name} {kind === 'skill' ? '技能' : kind === 'mcp' ? '服务' : '工具'}</h1>
        <div className="search-field">
          <Search size={17} />
          <input value={search} maxLength={120} onChange={event => setSearch(event.target.value)}
            placeholder={`搜索${assigned ? '已添加的' : ''} ${name}`} aria-label={`搜索 ${name}`} />
          {search && <button className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索"><X size={15} /></button>}
        </div>
        {kind === 'cli' && <button className="btn btn-primary" onClick={() => setAddingCli(true)}><Plus size={16} />新增 CLI</button>}
      </header>
      <div className="asset-tabs" role="group" aria-label={`${name} 视图`}>
        <button aria-pressed={!assigned} onClick={() => setAssigned(false)}><Icon size={17} />全部目录</button>
        <button aria-pressed={assigned} onClick={() => setAssigned(true)}><Check size={17} />已添加 <span>{installed.length}</span></button>
        <span>{kind === 'skill' ? '可分配给全员或指定成员' : '添加后全员共享，新成员自动继承'}</span>
      </div>
      {assigned ? (
        kind === 'skill' && <div className="category-chips" role="group" aria-label="按作用域筛选">
          {([['all','全部'], ['global','全局'], ['personal','个人']] as const).map(([value, label]) => (
            <button key={value} className={scope === value ? 'is-active' : ''} onClick={() => setScope(value)}>
              {label} <span>{installed.filter(row => value === 'all' || row.scope === value).length}</span>
            </button>
          ))}
        </div>
      ) : <MarketControls market={market} />}
      {!items.length && (assigned || (!market.loading && !market.error)) && (
        <EmptyState icon={Search} title={assigned && !installed.length ? `还没有添加 ${name}` : '没有匹配的条目'}
          description={assigned && !installed.length ? '可从全部目录中添加。' : '请调整关键词或分类。'} />
      )}
      <div className="asset-grid">
        {items.map(item => {
          const record = assigned ? installed.find(row => row.id === item.id) : undefined;
          const matches = installed.filter(row => row.catalogId === item.id);
          const shared = matches.some(row => row.scope === 'global');
          return (
            <article className="asset-card" key={item.id}>
              <header>
                <span className="asset-icon"><Icon size={18} /></span>
                <h2 title={item.name}>{item.name}</h2>
                {(record || matches.length > 0) && <span className="asset-state">
                  {record ? owner(record) : shared ? '全员共享' : `已分配 ${matches.length} 人`}
                </span>}
              </header>
              <div className="asset-meta">
                <span>{assetSource(item)}</span>
                {item.version && <span>{item.version}</span>}
                {'tools' in item && item.tools != null && <span>{item.tools} 个工具</span>}
                {record && <span>{relativeTime(record.installedAt)}</span>}
              </div>
              <p>{item.description || ('command' in item && item.command) || '暂无说明'}</p>
              <footer>
                <span className="asset-category">{item.category}</span>
                <DetailButton item={item} kind={kind} />
                {record ? (
                  <button className="icon-button icon-button-danger" onClick={() => remove(record)}
                    aria-label={`移除 ${item.name}`} title="移除"><Trash2 size={16} /></button>
                ) : kind === 'skill' ? (
                  <button className="btn btn-secondary btn-sm" onClick={() => setSkill(item)}><Plus size={14} />分配</button>
                ) : <GlobalToolAction kind={kind} item={item} installed={shared} actions={actions} />}
              </footer>
            </article>
          );
        })}
      </div>
      {addingCli && <CliCatalogModal onClose={() => setAddingCli(false)} onDone={(next, message) => {
        actions.updateState(next);
        actions.toast(message);
        setQuery('');
        market.setSearch('');
        market.change(1);
        setAddingCli(false);
      }} />}
      {skill && <InstallSkillModal item={skill} state={state} onClose={() => setSkill(null)} onDone={(next, message) => {
        actions.updateState(next);
        actions.toast(message);
        setSkill(null);
      }} />}
    </div>
  );
}
