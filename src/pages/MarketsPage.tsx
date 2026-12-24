import { useState, type CSSProperties, type FormEvent } from 'react';
import { Boxes, Code2, Plus, Store } from 'lucide-react';
import type { AppState, MarketplaceType } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { EmptyState } from '../components/ui';
import { createMarketplace } from '../lib/api';
import { relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

const MARKET_TYPE_LABEL: Record<MarketplaceType, string> = {
  skills: 'Skill 市场',
  mcp: 'MCP 市场',
  both: '综合市场',
};

function supportLabel(support: string): string {
  if (support === 'skills') return 'Skill';
  if (support === 'mcp') return 'MCP';
  return support;
}

export function MarketsPage({ state, actions }: PageProps) {
  const [addMarketOpen, setAddMarketOpen] = useState(false);

  const skillMarketCount = state.marketplaces.filter((market) => market.type !== 'mcp').length;
  const mcpMarketCount = state.marketplaces.filter((market) => market.type !== 'skills').length;

  return (
    <div className="page page-markets">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            把外部能力，<span className="accent-serif">接成自己的组织能力。</span>
          </h1>
          <p className="page-sub">Skill 和 MCP 可以来自不同市场，接入只需增加对应的适配器。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/skills')}>
            <Store size={16} />
            Skill 目录
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/mcp')}>
            <Boxes size={16} />
            MCP 目录
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setAddMarketOpen(true)}>
            <Plus size={16} />
            接入新市场
          </button>
        </div>
      </header>

      <section className="market-section">
        <div className="section-heading">
          <div>
            <h2>已连接的市场 <span className="count-pill">{state.marketplaces.length}</span></h2>
          </div>
          <p className="section-heading-note">{skillMarketCount} 个 Skill 来源 · {mcpMarketCount} 个 MCP 来源</p>
        </div>

        {state.marketplaces.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={Boxes}
              title="还没有连接任何市场"
              description="接入一个 Skill 或 MCP 市场。"
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddMarketOpen(true)}>
                  <Plus size={14} />
                  接入新市场
                </button>
              }
            />
          </div>
        ) : (
          <div className="market-grid">
            {state.marketplaces.map((market) => {
              const skillCount = state.skillCatalog.filter((item) => item.sourceId === market.id).length;
              const mcpCount = state.mcpCatalog.filter((item) => item.sourceId === market.id).length;
              const marketAdapter = state.marketplaceAdapters.find((adapter) => adapter.id === market.adapter);
              return (
                <article
                  className="card market-card"
                  key={market.id}
                  style={{ '--market-color': market.color } as CSSProperties}
                >
                  <div className="market-card-top">
                    <span className="market-mark">{market.mark}</span>
                    <div className="market-card-tags">
                      <span className={`market-type market-type-${market.type}`}>{MARKET_TYPE_LABEL[market.type]}</span>
                      <span className={`market-status ${market.status === 'connected' ? 'is-connected' : ''}`}>
                        <span className="status-dot" />
                        {market.status === 'connected' ? '已连接' : '已登记'}
                      </span>
                    </div>
                  </div>
                  <h3>{market.name}</h3>
                  <p className="market-desc">{market.description}</p>
                  <div className="market-adapter-row">
                    <Code2 size={13} />
                    <span>{marketAdapter?.label ?? market.adapter}</span>
                  </div>
                  <div className="market-card-foot">
                    <div className="market-counts">
                      {market.type !== 'mcp' ? <span>{skillCount} 个 Skill</span> : null}
                      {market.type !== 'skills' ? <span>{mcpCount} 个 MCP</span> : null}
                      {skillCount === 0 && mcpCount === 0 ? <span className="market-counts-empty">等待同步目录</span> : null}
                    </div>
                    <span className="market-added">{relativeTime(market.addedAt)}接入</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card market-adapters-card">
        <div className="panel-head">
          <div>
            <h2>市场适配器 <span className="count-pill">{state.marketplaceAdapters.length}</span></h2>
          </div>
          <span className="catalog-source-count">由适配器读取目录</span>
        </div>
        <div className="market-adapter-grid">
          {state.marketplaceAdapters.map((adapter) => (
            <div className="market-adapter-item" key={adapter.id}>
              <div className="market-adapter-item-head">
                <span className="market-adapter-icon"><Code2 size={16} /></span>
                <div>
                  <strong>{adapter.label}</strong>
                </div>
              </div>
              <p>{adapter.description}</p>
              <div className="market-adapter-supports">
                {adapter.supports.map((support) => (
                  <span key={support} className="adapter-support">
                    {supportLabel(support)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="market-extension-note">
          <Code2 size={15} />
          <span>
            扩展方式：在 <code>server/adapters/marketplace.js</code> 中实现对应适配器即可。
          </span>
        </div>
      </section>

      {addMarketOpen ? (
        <MarketplaceFormModal
          state={state}
          onClose={() => setAddMarketOpen(false)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setAddMarketOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function MarketplaceFormModal({
  state,
  onClose,
  onDone,
}: {
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<MarketplaceType>('skills');
  const [adapterId, setAdapterId] = useState(state.marketplaceAdapters.find((adapter) => adapter.supports.includes('skills'))?.id ?? '');
  const [endpoint, setEndpoint] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compatibleAdapters = state.marketplaceAdapters.filter((adapter) => type === 'both' || adapter.supports.includes(type));
  const effectiveAdapter = compatibleAdapters.some((adapter) => adapter.id === adapterId)
    ? adapterId
    : (compatibleAdapters[0]?.id ?? '');
  const adapterMeta = state.marketplaceAdapters.find((adapter) => adapter.id === effectiveAdapter);
  const canSubmit = name.trim().length > 0 && endpoint.trim().length > 0 && Boolean(effectiveAdapter) && !submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await createMarketplace({
        name: name.trim(),
        type,
        adapter: effectiveAdapter,
        endpoint: endpoint.trim(),
        description: description.trim() || undefined,
      });
      onDone(
        nextState,
        `已登记「${name.trim()}」，适配器为 ${adapterMeta?.label ?? effectiveAdapter}`,
      );
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '接入失败，请检查配置后重试。');
    } finally {
      setSubmitting(false);
    }
  }

  function pickType(nextType: MarketplaceType) {
    setType(nextType);
    const candidates = state.marketplaceAdapters.filter((adapter) => nextType === 'both' || adapter.supports.includes(nextType));
    if (!candidates.some((adapter) => adapter.id === adapterId)) {
      setAdapterId(candidates[0]?.id ?? '');
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="接入新的市场"
      subtitle="登记一个 Skill 或 MCP 来源。"
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="marketplace-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '登记中…' : '登记市场'}
          </button>
        </>
      }
    >
      <form id="marketplace-form" className="form-stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>市场名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder="例如：内部 Skill 市场"
            autoFocus
            required
          />
        </label>
        <fieldset className="field field-reset">
          <legend>市场类型</legend>
          <div className="segment segment-wide market-type-picker" role="group" aria-label="市场类型">
            {([
              ['skills', 'Skill 市场'],
              ['mcp', 'MCP 市场'],
              ['both', '综合市场'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={type === value ? 'is-active' : ''}
                onClick={() => pickType(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>适配器</span>
          <select
            value={effectiveAdapter}
            onChange={(event) => setAdapterId(event.target.value)}
            required
          >
            {compatibleAdapters.length === 0 ? <option value="">没有兼容的适配器</option> : null}
            {compatibleAdapters.map((adapter) => (
              <option key={adapter.id} value={adapter.id}>
                {adapter.label}（{adapter.supports.map(supportLabel).join(' + ')}）
              </option>
            ))}
          </select>
          {adapterMeta ? <small className="field-help">{adapterMeta.description}</small> : null}
        </label>
        <label className="field">
          <span>市场地址</span>
          <input
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
            maxLength={300}
            placeholder="https://example.com/api/catalog"
            required
          />
          <small className="field-help">当前只读取本地目录，不会请求这个地址。</small>
        </label>
        <label className="field">
          <span>简介 <em>可选</em></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={180}
            rows={2}
            placeholder="这个市场主要提供什么 Skill 或 MCP？"
          />
        </label>
        <div className="form-note">
          <span>提示</span>
          <strong>新市场需要适配器读取目录</strong>
          <small>当前只登记来源。</small>
        </div>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
