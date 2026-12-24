import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  Boxes,
  Check,
  Globe,
  Lock,
  Plus,
  Search,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AppState, InstalledMcp, McpCatalogItem, Scope } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, ScopeBadge, SkillIcon } from '../components/ui';
import { installMcp, uninstallMcp } from '../lib/api';
import { relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

export function McpPage({ state, actions }: PageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [installItem, setInstallItem] = useState<McpCatalogItem | null>(null);

  const nodeById = useMemo(() => new Map(state.nodes.map((node) => [node.id, node])), [state.nodes]);
  const marketById = useMemo(() => new Map(state.marketplaces.map((market) => [market.id, market])), [state.marketplaces]);
  const categories = useMemo(() => Array.from(new Set(state.mcpCatalog.map((item) => item.category))), [state.mcpCatalog]);

  const q = search.trim().toLowerCase();
  const mcpCatalog = state.mcpCatalog.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    return `${item.name} ${item.description} ${item.category}`.toLowerCase().includes(q);
  });

  async function handleUninstall(server: InstalledMcp) {
    const owner = server.ownerId ? nodeById.get(server.ownerId) : null;
    const message =
      server.scope === 'global'
        ? `卸载全局 MCP 服务「${server.name}」？所有 ${state.nodes.length} 位成员都将失去这些工具。`
        : `卸载 ${owner?.name ?? '该成员'} 的个人 MCP 服务「${server.name}」？`;
    if (!window.confirm(message)) return;
    try {
      const nextState = await uninstallMcp(server.id);
      actions.updateState(nextState);
      actions.toast(`已卸载 MCP 服务「${server.name}」`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '卸载失败', 'error');
    }
  }

  return (
    <div className="page page-mcp">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            把工具，<span className="accent-serif">接给每一位成员。</span>
          </h1>
          <p className="page-sub">MCP 服务可以全局安装，也可以只交给指定成员。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/markets')}>
            <Store size={16} />
            能力市场
          </button>
        </div>
      </header>

      <div className="market-mcp-layout">
        <section className="market-mcp-section">
          <div className="panel-head market-mcp-head">
            <div>
              <h2>MCP 服务目录 <span className="count-pill">{mcpCatalog.length}</span></h2>
            </div>
            <div className="search-field search-compact">
              <Search size={15} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索 MCP 服务"
                aria-label="搜索 MCP 服务"
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索">
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </div>
          <div className="category-chips" role="group" aria-label="按 MCP 类别筛选">
            <button type="button" className={category === 'all' ? 'is-active' : ''} onClick={() => setCategory('all')}>
              全部 <span>{state.mcpCatalog.length}</span>
            </button>
            {categories.map((item) => (
              <button
                type="button"
                key={item}
                className={category === item ? 'is-active' : ''}
                onClick={() => setCategory(item)}
              >
                {item} <span>{state.mcpCatalog.filter((entry) => entry.category === item).length}</span>
              </button>
            ))}
          </div>

          {mcpCatalog.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Search}
                title={state.mcpCatalog.length === 0 ? '还没有 MCP 服务' : '没有匹配的 MCP 服务'}
                description={
                  state.mcpCatalog.length === 0
                    ? '在能力市场中接入 MCP 来源后，目录会出现在这里。'
                    : '换一个关键词，或者回到「全部」类别。'
                }
                action={
                  state.mcpCatalog.length === 0 ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => actions.navigate('/markets')}>
                      去能力市场
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setSearch('');
                        setCategory('all');
                      }}
                    >
                      清除筛选
                    </button>
                  )
                }
              />
            </div>
          ) : (
            <div className="mcp-grid">
              {mcpCatalog.map((item) => {
                const installedGlobal = state.mcpServers.some((server) => server.catalogId === item.id && server.scope === 'global');
                const personalCount = state.mcpServers.filter((server) => server.catalogId === item.id && server.scope === 'personal').length;
                const market = marketById.get(item.sourceId);
                return (
                  <article className="card mcp-card" key={item.id}>
                    <div className="mcp-card-top">
                      <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={21} /></span>
                      <span className="category-pill">{item.category}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <p className="mcp-desc">{item.description}</p>
                    <div className="mcp-card-meta">
                      <span className="mcp-tools"><Boxes size={13} /> {item.tools} 个工具</span>
                      <span className="mcp-source">
                        <span
                          className="source-mark"
                          style={{ '--source-color': market?.color ?? 'var(--blue)' } as CSSProperties}
                        >
                          {market?.mark ?? '?'}
                        </span>
                        {market?.name ?? item.sourceId}
                      </span>
                    </div>
                    <div className="mcp-card-install">
                      <div className="mcp-install-state">
                        {installedGlobal ? <span className="catalog-live"><Check size={13} /> 已全员启用</span> : <span className="catalog-muted">尚未全局安装</span>}
                        {personalCount > 0 ? <span className="catalog-personal">{personalCount} 项个人安装</span> : null}
                      </div>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInstallItem(item)}>
                        <Plus size={14} />
                        安装
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="card mcp-installed-panel">
          <div className="panel-head">
            <div>
              <h2>已安装 MCP <span className="count-pill">{state.mcpServers.length}</span></h2>
            </div>
          </div>
          {state.mcpServers.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="还没有安装 MCP"
              description="从目录里挑一个服务，连接给指定成员。"
            />
          ) : (
            <div className="mcp-installed-list">
              {state.mcpServers.map((server) => {
                const owner = server.ownerId ? nodeById.get(server.ownerId) : null;
                return (
                  <div className="mcp-installed-row" key={server.id}>
                    <span className="skill-icon"><SkillIcon name={server.icon} size={17} /></span>
                    <div className="mcp-installed-info">
                      <strong>{server.name}</strong>
                      <span>{server.tools} 个工具 · {relativeTime(server.installedAt)}</span>
                    </div>
                    <div className="mcp-installed-side">
                      <ScopeBadge scope={server.scope} />
                      <span className="mcp-owner">
                        {server.scope === 'global' ? (
                          <>
                            <Users size={12} /> 全体
                          </>
                        ) : (
                          <>
                            {owner ? <Avatar node={owner} size="xs" /> : null}
                            {owner?.name ?? '未知成员'}
                          </>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="icon-button icon-button-danger"
                      onClick={() => void handleUninstall(server)}
                      aria-label={`卸载 ${server.name}`}
                      title="卸载 MCP 服务"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {installItem ? (
        <InstallMcpModal
          item={installItem}
          state={state}
          onClose={() => setInstallItem(null)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setInstallItem(null);
          }}
        />
      ) : null}
    </div>
  );
}

function InstallMcpModal({
  item,
  state,
  onClose,
  onDone,
}: {
  item: McpCatalogItem;
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const alreadyGlobal = state.mcpServers.some((server) => server.catalogId === item.id && server.scope === 'global');
  const ownedPersonal = useMemo(
    () =>
      new Set(
        state.mcpServers
          .filter((server) => server.catalogId === item.id && server.scope === 'personal')
          .map((server) => server.ownerId),
      ),
    [state.mcpServers, item.id],
  );
  const availableNodes = state.nodes.filter((node) => !ownedPersonal.has(node.id));
  const [scope, setScope] = useState<Scope>(alreadyGlobal ? 'personal' : 'global');
  const [nodeId, setNodeId] = useState(alreadyGlobal ? (availableNodes[0]?.id ?? '') : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedNode = state.nodes.find((node) => node.id === nodeId);
  const canSubmit = !submitting && (scope === 'global' ? !alreadyGlobal : Boolean(nodeId));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await installMcp({
        catalogId: item.id,
        scope,
        nodeId: scope === 'personal' ? nodeId : undefined,
      });
      onDone(
        nextState,
        scope === 'global'
          ? `MCP 服务「${item.name}」已全局启用，全员可用`
          : `MCP 服务「${item.name}」已安装给 ${selectedNode?.name ?? '该成员'}`,
      );
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '安装失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`安装 MCP 服务「${item.name}」`}
      subtitle={item.description}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="mcp-install-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '安装中…' : '确认安装'}
          </button>
        </>
      }
    >
      <form id="mcp-install-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="install-preview">
          <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={22} /></span>
          <div>
            <strong>{item.name}</strong>
            <span>{item.category} · {item.tools} 个工具</span>
          </div>
        </div>
        <div className="scope-options" role="radiogroup" aria-label="安装范围">
          <label className={`scope-option ${scope === 'global' ? 'is-selected' : ''} ${alreadyGlobal ? 'is-disabled' : ''}`}>
            <input
              type="radio"
              name="mcp-scope"
              checked={scope === 'global'}
              onChange={() => setScope('global')}
              disabled={alreadyGlobal}
            />
            <span className="scope-option-icon"><Globe size={18} /></span>
            <span className="scope-option-copy">
              <strong>全局 MCP</strong>
              <small>全员 {state.nodes.length} 人可用</small>
            </span>
            {alreadyGlobal ? <span className="scope-option-done">已安装</span> : scope === 'global' ? <Check size={16} /> : null}
          </label>
          <label className={`scope-option ${scope === 'personal' ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="mcp-scope"
              checked={scope === 'personal'}
              onChange={() => setScope('personal')}
            />
            <span className="scope-option-icon"><Lock size={18} /></span>
            <span className="scope-option-copy">
              <strong>个人 MCP</strong>
              <small>只给指定成员</small>
            </span>
            {scope === 'personal' ? <Check size={16} /> : null}
          </label>
        </div>
        {scope === 'personal' ? (
          <label className="field">
            <span>安装给谁</span>
            <select value={nodeId} onChange={(event) => setNodeId(event.target.value)} required>
              {availableNodes.length === 0 ? <option value="">所有成员都已安装此服务</option> : null}
              {state.nodes.map((node) => (
                <option key={node.id} value={node.id} disabled={ownedPersonal.has(node.id)}>
                  {node.name} · {node.role}
                </option>
              ))}
            </select>
            {selectedNode ? (
              <small className="field-help">只有 {selectedNode.name} 可使用「{item.name}」。</small>
            ) : null}
            {availableNodes.length === 0 ? (
              <small className="field-help field-help-warning">该服务已安装给所有成员。</small>
            ) : null}
          </label>
        ) : null}
        {alreadyGlobal ? (
          <div className="form-note">
            <span>提示</span>
            <strong>该服务已全局安装</strong>
            <small>仍可为某位成员单独安装。</small>
          </div>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
