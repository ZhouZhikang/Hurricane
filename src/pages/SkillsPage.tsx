import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  Check,
  Globe,
  Lock,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AppState, CatalogSkill, InstalledSkill, OrgNode, Scope } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, ScopeBadge, SkillIcon } from '../components/ui';
import { installSkill, uninstallSkill } from '../lib/api';
import { relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

type ScopeFilter = Scope | 'all';

export function SkillsPage({ state, actions }: PageProps) {
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [installItem, setInstallItem] = useState<CatalogSkill | null>(null);

  const nodeById = useMemo(() => new Map(state.nodes.map((node) => [node.id, node])), [state.nodes]);
  const marketById = useMemo(() => new Map(state.marketplaces.map((market) => [market.id, market])), [state.marketplaces]);
  const categories = useMemo(() => Array.from(new Set(state.skillCatalog.map((item) => item.category))), [state.skillCatalog]);

  const globalSkills = state.skills.filter((skill) => skill.scope === 'global');
  const personalSkills = state.skills.filter((skill) => skill.scope === 'personal');
  const personalOwners = useMemo(() => {
    const ids = Array.from(new Set(personalSkills.map((skill) => skill.ownerId).filter(Boolean))) as string[];
    return ids.map((id) => nodeById.get(id)).filter(Boolean) as OrgNode[];
  }, [personalSkills, nodeById]);

  const q = search.trim().toLowerCase();
  const installed = [...state.skills]
    .filter((skill) => scopeFilter === 'all' || skill.scope === scopeFilter)
    .filter((skill) => {
      if (!q) return true;
      return `${skill.name} ${skill.description} ${skill.category}`.toLowerCase().includes(q);
    })
    .sort((a, b) => (a.scope === b.scope ? 0 : a.scope === 'global' ? -1 : 1));

  const catalog = state.skillCatalog.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    return `${item.name} ${item.description} ${item.category}`.toLowerCase().includes(q);
  });

  async function handleUninstall(skill: InstalledSkill) {
    const owner = skill.ownerId ? nodeById.get(skill.ownerId) : null;
    const message =
      skill.scope === 'global'
        ? `卸载全局 Skill「${skill.name}」？所有 ${state.nodes.length} 位成员都将失去这项能力。`
        : `卸载 ${owner?.name ?? '该成员'} 的个人 Skill「${skill.name}」？`;
    if (!window.confirm(message)) return;
    try {
      const nextState = await uninstallSkill(skill.id);
      actions.updateState(nextState);
      actions.toast(`已卸载「${skill.name}」`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '卸载失败', 'error');
    }
  }

  return (
    <div className="page page-skills">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            共享能力，也保留<span className="accent-serif">独门武器。</span>
          </h1>
          <p className="page-sub">全局 Skill 全员可用，个人 Skill 只给指定成员。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/markets')}>
            <Store size={16} />
            Skill 市场
          </button>
        </div>
      </header>

      <section className="scope-cards" aria-label="Skill 作用域">
        <div className="scope-card scope-card-global">
          <div className="scope-card-top">
            <span className="scope-card-icon"><Globe size={22} /></span>
          </div>
          <div className="scope-card-copy">
            <h2>全局 Skill</h2>
            <p>安装一次，全员可用。</p>
          </div>
          <div className="scope-card-stats">
            <div>
              <strong>{globalSkills.length}</strong>
              <span>项已安装</span>
            </div>
            <div className="scope-avatar-stack" aria-hidden="true">
              {state.nodes.slice(0, 5).map((node) => (
                <Avatar key={node.id} node={node} size="xs" />
              ))}
              {state.nodes.length > 5 ? <span className="avatar-more">+{state.nodes.length - 5}</span> : null}
            </div>
          </div>
          <div className="scope-card-foot">
            <Users size={14} />
            覆盖 {state.nodes.length} 位成员
          </div>
        </div>

        <div className="scope-card scope-card-personal">
          <div className="scope-card-top">
            <span className="scope-card-icon"><Lock size={22} /></span>
          </div>
          <div className="scope-card-copy">
            <h2>个人 Skill</h2>
            <p>只给指定成员，其他人不可见。</p>
          </div>
          <div className="scope-card-stats">
            <div>
              <strong>{personalSkills.length}</strong>
              <span>项已安装</span>
            </div>
            <div className="scope-avatar-stack" aria-hidden="true">
              {personalOwners.slice(0, 5).map((node) => (
                <Avatar key={node.id} node={node} size="xs" />
              ))}
              {personalOwners.length > 5 ? <span className="avatar-more">+{personalOwners.length - 5}</span> : null}
            </div>
          </div>
          <div className="scope-card-foot">
            <Lock size={14} />
            {personalOwners.length} 位成员
          </div>
        </div>
      </section>

      <section className="card installed-panel">
        <div className="panel-head">
          <div>
            <h2>已安装 <span className="count-pill">{state.skills.length}</span></h2>
          </div>
          <div className="panel-head-actions installed-tools">
            <div className="segment" role="group" aria-label="按作用域筛选">
              {([
                ['all', '全部'],
                ['global', '全局'],
                ['personal', '个人'],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={scopeFilter === value ? 'is-active' : ''}
                  onClick={() => setScopeFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="search-field search-compact">
              <Search size={15} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索 Skill"
                aria-label="搜索 Skill"
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索">
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {installed.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={state.skills.length === 0 ? '还没有安装 Skill' : '没有符合条件的已安装 Skill'}
            description={
              state.skills.length === 0
                ? '从下方挑一个，全局或指定成员都可以。'
                : '调整筛选，或从目录安装一个。'
            }
          />
        ) : (
          <div className="installed-list">
            {installed.map((skill) => {
              const owner = skill.ownerId ? nodeById.get(skill.ownerId) : null;
              return (
                <div className="installed-row" key={skill.id}>
                  <span className="skill-icon"><SkillIcon name={skill.icon} size={18} /></span>
                  <div className="installed-info">
                    <strong>{skill.name}</strong>
                    <p>{skill.description}</p>
                  </div>
                  <span className="category-pill">{skill.category}</span>
                  <span className="installed-owner">
                    {skill.scope === 'global' ? (
                      <>
                        <span className="owner-global-icon"><Users size={14} /></span>
                        全体成员
                      </>
                    ) : (
                      <>
                        {owner ? <Avatar node={owner} size="xs" /> : null}
                        {owner?.name ?? '未知成员'}
                      </>
                    )}
                  </span>
                  <ScopeBadge scope={skill.scope} />
                  <span className="installed-time">{relativeTime(skill.installedAt)}</span>
                  <button
                    type="button"
                    className="icon-button icon-button-danger"
                    onClick={() => void handleUninstall(skill)}
                    aria-label={`卸载 ${skill.name}`}
                    title="卸载 Skill"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="catalog-section">
        <div className="panel-head">
          <div>
            <h2>Skill 目录 <span className="count-pill">{catalog.length}</span></h2>
          </div>
          <span className="catalog-source-count">
            来自 {new Set(state.skillCatalog.map((item) => item.sourceId)).size} 个市场
          </span>
        </div>

        <div className="category-chips" role="group" aria-label="按类别筛选">
          <button
            type="button"
            className={category === 'all' ? 'is-active' : ''}
            onClick={() => setCategory('all')}
          >
            全部 <span>{state.skillCatalog.length}</span>
          </button>
          {categories.map((item) => (
            <button
              type="button"
              key={item}
              className={category === item ? 'is-active' : ''}
              onClick={() => setCategory(item)}
            >
              {item} <span>{state.skillCatalog.filter((entry) => entry.category === item).length}</span>
            </button>
          ))}
        </div>

        {catalog.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={Search}
              title="没有匹配的 Skill"
              description="换一个关键词，或者切回「全部」类别。"
              action={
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
              }
            />
          </div>
        ) : (
          <div className="catalog-grid">
            {catalog.map((item) => {
              const installedGlobal = state.skills.some((skill) => skill.catalogId === item.id && skill.scope === 'global');
              const personalCount = state.skills.filter((skill) => skill.catalogId === item.id && skill.scope === 'personal').length;
              const market = marketById.get(item.sourceId);
              return (
                <article className={`catalog-card ${installedGlobal ? 'is-installed' : ''}`} key={item.id}>
                  <div className="catalog-card-top">
                    <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={21} /></span>
                    <span className="category-pill">{item.category}</span>
                  </div>
                  <h3>{item.name}</h3>
                  <p className="catalog-desc">{item.description}</p>
                  <div className="catalog-card-stats">
                    {installedGlobal ? (
                      <span className="catalog-live"><Check size={13} /> 全员可用</span>
                    ) : (
                      <span className="catalog-muted">尚未全局安装</span>
                    )}
                    {personalCount > 0 ? <span className="catalog-personal">{personalCount} 项个人安装</span> : null}
                  </div>
                  <div className="catalog-card-foot">
                    <span className="catalog-source">
                      <span
                        className="source-mark"
                        style={{ '--source-color': market?.color ?? '#c9f56a' } as CSSProperties}
                      >
                        {market?.mark ?? '?'}
                      </span>
                      {market?.name ?? item.sourceId}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setInstallItem(item)}
                    >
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

      {installItem ? (
        <InstallSkillModal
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

function InstallSkillModal({
  item,
  state,
  onClose,
  onDone,
}: {
  item: CatalogSkill;
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const alreadyGlobal = state.skills.some((skill) => skill.catalogId === item.id && skill.scope === 'global');
  const ownedPersonal = useMemo(
    () =>
      new Set(
        state.skills
          .filter((skill) => skill.catalogId === item.id && skill.scope === 'personal')
          .map((skill) => skill.ownerId),
      ),
    [state.skills, item.id],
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
      const nextState = await installSkill({
        catalogId: item.id,
        scope,
        nodeId: scope === 'personal' ? nodeId : undefined,
      });
      const message =
        scope === 'global'
          ? `「${item.name}」已全局安装，全员可用`
          : `「${item.name}」已安装给 ${selectedNode?.name ?? '该成员'}`;
      onDone(nextState, message);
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
      title={`安装「${item.name}」`}
      subtitle={item.description}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="skill-install-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '安装中…' : '确认安装'}
          </button>
        </>
      }
    >
      <form id="skill-install-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="install-preview">
          <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={22} /></span>
          <div>
            <strong>{item.name}</strong>
            <span>{item.category} · {item.description}</span>
          </div>
        </div>
        <div className="scope-options" role="radiogroup" aria-label="安装范围">
          <label className={`scope-option ${scope === 'global' ? 'is-selected' : ''} ${alreadyGlobal ? 'is-disabled' : ''}`}>
            <input
              type="radio"
              name="skill-scope"
              checked={scope === 'global'}
              onChange={() => setScope('global')}
              disabled={alreadyGlobal}
            />
            <span className="scope-option-icon"><Globe size={18} /></span>
            <span className="scope-option-copy">
              <strong>全局 Skill</strong>
              <small>全员 {state.nodes.length} 人可用</small>
            </span>
            {alreadyGlobal ? <span className="scope-option-done">已安装</span> : scope === 'global' ? <Check size={16} /> : null}
          </label>
          <label className={`scope-option ${scope === 'personal' ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="skill-scope"
              checked={scope === 'personal'}
              onChange={() => setScope('personal')}
            />
            <span className="scope-option-icon"><Lock size={18} /></span>
            <span className="scope-option-copy">
              <strong>个人 Skill</strong>
              <small>只给指定成员</small>
            </span>
            {scope === 'personal' ? <Check size={16} /> : null}
          </label>
        </div>
        {scope === 'personal' ? (
          <label className="field">
            <span>安装给谁</span>
            <select value={nodeId} onChange={(event) => setNodeId(event.target.value)} required>
              {availableNodes.length === 0 ? <option value="">所有成员都已安装此 Skill</option> : null}
              {state.nodes.map((node) => (
                <option key={node.id} value={node.id} disabled={ownedPersonal.has(node.id)}>
                  {node.name} · {node.role}
                </option>
              ))}
            </select>
            {selectedNode ? (
              <small className="field-help">只有 {selectedNode.name} 可用「{item.name}」。</small>
            ) : null}
            {availableNodes.length === 0 ? (
              <small className="field-help field-help-warning">该 Skill 已安装给所有成员。</small>
            ) : null}
          </label>
        ) : null}
        {alreadyGlobal ? (
          <div className="form-note">
            <span>提示</span>
            <strong>该 Skill 已全局安装</strong>
            <small>仍可为某位成员单独安装。</small>
          </div>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
