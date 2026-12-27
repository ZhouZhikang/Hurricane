import { DetailButton } from '../components/AssetDetail';
import { useState, type FormEvent } from 'react';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import type { AppState, MarketplaceType } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { marketSourceNames, useMarket, type Kind } from '../components/MarketCatalog';
import { createMarketplace } from '../lib/api';
import { relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

const labels = { mcp: 'MCP 服务', skill: 'Skill', cli: 'CLI' };

function CatalogPreview({ kind, actions }: { kind: Kind; actions: AppActions }) {
  const { items, error, loading, total, hasMore, change } = useMarket(kind);
  const label = labels[kind];
  return (
    <article className="card market-card atc-preview">
      <div className="market-card-top">
        <div><h2>{label}</h2><p className="atc-source">{marketSourceNames[kind]}</p></div>
        <button className="icon-button" disabled={loading} onClick={() => change(1)} aria-label={`刷新 ${label}`}>
          <RefreshCw size={14} />
        </button>
      </div>
      <div role="status">
        {loading ? '正在读取目录…' : error ? <span className="atc-error">{error}</span> : total !== undefined ? (
          <div className="atc-total">
            <strong>{total?.toLocaleString()}</strong>
            条结果 · 公开目录
          </div>
        ) : (
          <div className="atc-total">
            <strong>公开目录</strong>
            {hasMore ? ' · 可继续浏览' : ''}
          </div>
        )}
      </div>
      <ul>
        {items.slice(0, 5).map(item => (
          <li key={item.id} title={item.description}>
            <DetailButton item={item} kind={kind} className="asset-title-link">{item.name}</DetailButton>
            <span>{item.description || item.category}</span>
          </li>
        ))}
      </ul>
      <div className="market-card-foot">
        <button className="btn btn-secondary btn-sm" onClick={() => actions.navigate(kind === 'skill' ? '/skills' : '/' + kind)}>
          浏览{label}目录 <ArrowRight size={13} />
        </button>
        {error && <button className="btn btn-ghost btn-sm" onClick={() => change(1)}>重试</button>}
      </div>
    </article>
  );
}

function supportLabel(support: string): string {
  if (support === 'skills') return 'Skill';
  if (support === 'mcp') return 'MCP';
  return support;
}

export function MarketsPage({ state, actions }: PageProps) {
  const [addMarketOpen, setAddMarketOpen] = useState(false);

  const bookmarks = state.marketplaces;

  return (
    <div className="page page-markets">
      <header className="page-head">
        <div>
          <h1 className="page-title">能力市场</h1>
          <p className="page-sub">
            Skill 来自 <a href="https://skills.sh/" target="_blank" rel="noopener noreferrer">Skills.sh</a>，MCP 来自 <a href="https://registry.modelcontextprotocol.io/" target="_blank" rel="noopener noreferrer">官方 MCP 注册表</a>，CLI 来自 <a href="https://formulae.brew.sh/" target="_blank" rel="noopener noreferrer">Homebrew</a>。
          </p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setAddMarketOpen(true)}>
            <Plus size={15} /> 登记其他市场
          </button>
        </div>
      </header>
      <section className="market-grid atc-grid" aria-label="开源能力目录">
        <CatalogPreview kind="mcp" actions={actions} />
        <CatalogPreview kind="skill" actions={actions} />
        <CatalogPreview kind="cli" actions={actions} />
      </section>
      <p className="page-sub">分配仅在 Hurricane 中记录归属。Skill 正文在任务执行时从 Skills.sh 获取，MCP 引用官方注册表中的远程地址，CLI 为 Homebrew 公式。</p>
      {bookmarks.length > 0 && (
        <section className="market-section">
          <div className="section-heading"><h2>其他市场 · 仅登记地址</h2></div>
          <div className="market-grid">
            {bookmarks.map(item => (
              <article key={item.id} className="card market-card">
                <h3>{item.name}</h3>
                <p className="market-desc">{item.endpoint}</p>
                <span className="market-added">{relativeTime(item.addedAt)}登记</span>
              </article>
            ))}
          </div>
        </section>
      )}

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
      title="登记其他市场"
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
          <small className="field-help">仅保存地址，不会自动同步这个市场。</small>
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
