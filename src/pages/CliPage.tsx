import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  Check,
  Globe,
  Lock,
  Plus,
  Search,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AppState, CliCatalogItem, InstalledCli, Scope } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, ScopeBadge, SkillIcon } from '../components/ui';
import { createCliCatalog, installCli, uninstallCli } from '../lib/api';
import { relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

function cliSourceLabel(sourceId: string): string {
  return sourceId === 'local' ? '本地新增' : '内置';
}

export function CliPage({ state, actions }: PageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [installItem, setInstallItem] = useState<CliCatalogItem | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const nodeById = useMemo(() => new Map(state.nodes.map((node) => [node.id, node])), [state.nodes]);
  const categories = useMemo(() => Array.from(new Set(state.cliCatalog.map((item) => item.category))), [state.cliCatalog]);
  const q = search.trim().toLowerCase();

  const catalog = state.cliCatalog.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    return `${item.name} ${item.command} ${item.description} ${item.category}`.toLowerCase().includes(q);
  });

  async function handleUninstall(tool: InstalledCli) {
    const owner = tool.ownerId ? nodeById.get(tool.ownerId) : null;
    const message =
      tool.scope === 'global'
        ? `卸载全局 CLI「${tool.name}」？所有 ${state.nodes.length} 位成员都将失去这项工具。`
        : `卸载 ${owner?.name ?? '该成员'} 的个人 CLI「${tool.name}」？`;
    if (!window.confirm(message)) return;
    try {
      const nextState = await uninstallCli(tool.id);
      actions.updateState(nextState);
      actions.toast(`已卸载 CLI「${tool.name}」`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '卸载失败', 'error');
    }
  }

  return (
    <div className="page page-cli">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            把命令行，<span className="accent-serif">变成员工的能力。</span>
          </h1>
          <p className="page-sub">登记本地 CLI 工具，可以全局安装，也可以只交给指定成员。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Plus size={16} />
            新增 CLI
          </button>
        </div>
      </header>

      <div className="market-mcp-layout">
        <section className="market-mcp-section">
          <div className="panel-head market-mcp-head">
            <div>
              <h2>CLI 目录 <span className="count-pill">{catalog.length}</span></h2>
            </div>
            <div className="search-field search-compact">
              <Search size={15} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索 CLI 名称或命令"
                aria-label="搜索 CLI 名称或命令"
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索">
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </div>
          <div className="category-chips" role="group" aria-label="按 CLI 类别筛选">
            <button type="button" className={category === 'all' ? 'is-active' : ''} onClick={() => setCategory('all')}>
              全部 <span>{state.cliCatalog.length}</span>
            </button>
            {categories.map((item) => (
              <button
                type="button"
                key={item}
                className={category === item ? 'is-active' : ''}
                onClick={() => setCategory(item)}
              >
                {item} <span>{state.cliCatalog.filter((entry) => entry.category === item).length}</span>
              </button>
            ))}
          </div>

          {catalog.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Terminal}
                title={state.cliCatalog.length === 0 ? '还没有 CLI 工具' : '没有匹配的 CLI 工具'}
                description={
                  state.cliCatalog.length === 0
                    ? '登记一个本地命令行工具，之后可以安装给成员。'
                    : '换一个关键词，或者回到「全部」类别。'
                }
                action={
                  state.cliCatalog.length === 0 ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
                      <Plus size={14} />
                      新增 CLI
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
              {catalog.map((item) => {
                const installedGlobal = state.cliTools.some((tool) => tool.catalogId === item.id && tool.scope === 'global');
                const personalCount = state.cliTools.filter((tool) => tool.catalogId === item.id && tool.scope === 'personal').length;
                return (
                  <article className="card mcp-card cli-card" key={item.id}>
                    <div className="mcp-card-top">
                      <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={21} /></span>
                      <span className="category-pill">{item.category}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <div className="cli-command"><Terminal size={12} /><code>{item.command}</code></div>
                    <p className="mcp-desc">{item.description}</p>
                    <div className="mcp-card-meta">
                      <span className="mcp-source">
                        <span
                          className="source-mark"
                          style={{ '--source-color': item.sourceId === 'local' ? 'var(--violet)' : 'var(--blue)' } as CSSProperties}
                        >
                          {item.sourceId === 'local' ? '自' : '内'}
                        </span>
                        {cliSourceLabel(item.sourceId)}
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
              <h2>已安装 CLI <span className="count-pill">{state.cliTools.length}</span></h2>
            </div>
          </div>
          {state.cliTools.length === 0 ? (
            <EmptyState
              icon={Terminal}
              title="还没有安装 CLI"
              description="从目录里挑一个工具，安装给指定成员。"
            />
          ) : (
            <div className="mcp-installed-list">
              {state.cliTools.map((tool) => {
                const owner = tool.ownerId ? nodeById.get(tool.ownerId) : null;
                return (
                  <div className="mcp-installed-row" key={tool.id}>
                    <span className="skill-icon"><SkillIcon name={tool.icon} size={17} /></span>
                    <div className="mcp-installed-info">
                      <strong>{tool.name}</strong>
                      <span><code className="cli-inline-command">{tool.command}</code> · {relativeTime(tool.installedAt)}</span>
                    </div>
                    <div className="mcp-installed-side">
                      <ScopeBadge scope={tool.scope} />
                      <span className="mcp-owner">
                        {tool.scope === 'global' ? (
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
                      onClick={() => void handleUninstall(tool)}
                      aria-label={`卸载 ${tool.name}`}
                      title="卸载 CLI"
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

      {addOpen ? (
        <CliCatalogModal
          onClose={() => setAddOpen(false)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setAddOpen(false);
          }}
        />
      ) : null}

      {installItem ? (
        <InstallCliModal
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

function CliCatalogModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = name.trim().length > 0 && command.trim().length > 0 && !submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await createCliCatalog({
        name: name.trim(),
        command: command.trim(),
        category: category.trim() || undefined,
        description: description.trim() || undefined,
      });
      onDone(nextState, `已把「${name.trim()}」加入 CLI 目录`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '新增失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="新增 CLI"
      subtitle="登记一个本地命令行工具，之后可以按全局或指定成员安装。"
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="cli-catalog-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '登记中…' : '加入目录'}
          </button>
        </>
      }
    >
      <form id="cli-catalog-form" className="form-stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>CLI 名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="例如：ffmpeg"
            autoFocus
            required
          />
        </label>
        <label className="field">
          <span>启动命令</span>
          <input
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            maxLength={80}
            placeholder="例如：ffmpeg -i"
            required
          />
          <small className="field-help">只记录命令与说明，当前不会真的执行命令。</small>
        </label>
        <label className="field">
          <span>类别 <em>可选</em></span>
          <input
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            maxLength={20}
            placeholder="例如：研发、数据、设计"
          />
        </label>
        <label className="field">
          <span>说明 <em>可选</em></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={160}
            rows={2}
            placeholder="这个 CLI 能帮员工完成什么？"
          />
        </label>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}

function InstallCliModal({
  item,
  state,
  onClose,
  onDone,
}: {
  item: CliCatalogItem;
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const alreadyGlobal = state.cliTools.some((tool) => tool.catalogId === item.id && tool.scope === 'global');
  const ownedPersonal = useMemo(
    () =>
      new Set(
        state.cliTools
          .filter((tool) => tool.catalogId === item.id && tool.scope === 'personal')
          .map((tool) => tool.ownerId),
      ),
    [state.cliTools, item.id],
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
      const nextState = await installCli({
        catalogId: item.id,
        scope,
        nodeId: scope === 'personal' ? nodeId : undefined,
      });
      onDone(
        nextState,
        scope === 'global'
          ? `CLI「${item.name}」已全局安装，全员可用`
          : `CLI「${item.name}」已安装给 ${selectedNode?.name ?? '该成员'}`,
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
      title={`安装 CLI「${item.name}」`}
      subtitle={item.description}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="cli-install-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '安装中…' : '确认安装'}
          </button>
        </>
      }
    >
      <form id="cli-install-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="install-preview">
          <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={22} /></span>
          <div>
            <strong>{item.name}</strong>
            <span><code>{item.command}</code> · {item.category}</span>
          </div>
        </div>
        <div className="scope-options" role="radiogroup" aria-label="安装范围">
          <label className={`scope-option ${scope === 'global' ? 'is-selected' : ''} ${alreadyGlobal ? 'is-disabled' : ''}`}>
            <input
              type="radio"
              name="cli-scope"
              checked={scope === 'global'}
              onChange={() => setScope('global')}
              disabled={alreadyGlobal}
            />
            <span className="scope-option-icon"><Globe size={18} /></span>
            <span className="scope-option-copy">
              <strong>全局 CLI</strong>
              <small>全员 {state.nodes.length} 人可用</small>
            </span>
            {alreadyGlobal ? <span className="scope-option-done">已安装</span> : scope === 'global' ? <Check size={16} /> : null}
          </label>
          <label className={`scope-option ${scope === 'personal' ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="cli-scope"
              checked={scope === 'personal'}
              onChange={() => setScope('personal')}
            />
            <span className="scope-option-icon"><Lock size={18} /></span>
            <span className="scope-option-copy">
              <strong>个人 CLI</strong>
              <small>只给指定成员</small>
            </span>
            {scope === 'personal' ? <Check size={16} /> : null}
          </label>
        </div>
        {scope === 'personal' ? (
          <label className="field">
            <span>安装给谁</span>
            <select value={nodeId} onChange={(event) => setNodeId(event.target.value)} required>
              {availableNodes.length === 0 ? <option value="">所有成员都已安装此工具</option> : null}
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
              <small className="field-help field-help-warning">该工具已安装给所有成员。</small>
            ) : null}
          </label>
        ) : null}
        {alreadyGlobal ? (
          <div className="form-note">
            <span>提示</span>
            <strong>该工具已全局安装</strong>
            <small>仍可为某位成员单独安装。</small>
          </div>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
