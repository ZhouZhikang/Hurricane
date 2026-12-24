import { useState, type CSSProperties, type FormEvent } from 'react';
import { Cable, CircleCheck, CircleDashed, Cpu, Pencil, Plus, Terminal } from 'lucide-react';
import type { AppState, Provider } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { createProvider, patchProvider, setGlobalEngine } from '../lib/api';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

export function EnginesPage({ state, actions }: PageProps) {
  const [editingProvider, setEditingProvider] = useState<Provider | 'new' | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const currentProvider = state.providers.find((provider) => provider.id === state.company.defaultProviderId);
  const configuredCount = state.providers.filter((provider) => provider.configured).length;

  const switchEngine = async (providerId: string) => {
    if (providerId === state.company.defaultProviderId) return;
    setSwitching(providerId);
    try {
      const nextState = await setGlobalEngine(providerId);
      actions.updateState(nextState);
      const nextProvider = nextState.providers.find((provider) => provider.id === providerId);
      actions.toast(`全局执行引擎已切换为 ${nextProvider?.name ?? '新引擎'}`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '切换执行引擎失败', 'error');
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="page page-engines">
      <header className="page-head">
        <div>
          <h1 className="page-title">执行引擎</h1>
          <p className="page-sub">全公司共用一个执行引擎；成员的任务都由它承接。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditingProvider('new')}>
            <Plus size={16} />
            接入新引擎
          </button>
        </div>
      </header>

      <section className="card engine-current" aria-label="当前全局执行引擎">
        <div className="engine-current-mark" style={{ '--engine-accent': currentProvider?.accent } as CSSProperties}>
          {currentProvider?.mark ?? 'E'}
        </div>
        <div className="engine-current-main">
          <span className="eyebrow">全局执行引擎</span>
          <h2>{currentProvider?.name ?? '尚未配置'}</h2>
          <p>{currentProvider?.description ?? '请在下方的引擎列表中选择一个执行引擎。'}</p>
          <div className="engine-current-specs">
            <span>模型 <strong>{currentProvider?.model ?? '—'}</strong></span>
            <span>接入方式 <strong>{currentProvider?.transport === 'api' ? '接口' : '命令行'}</strong></span>
            <span>状态 <strong>{currentProvider?.configured ? '已接入' : '未接入'}</strong></span>
          </div>
        </div>
        <div className="engine-current-side">
          <span className="runtime-pill"><span className="live-dot" /> 全局生效</span>
          <small>当前为本地模拟执行，不调用外部模型，也不保存密钥。</small>
          {currentProvider ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setEditingProvider(currentProvider)}
            >
              <Pencil size={13} />
              配置
            </button>
          ) : null}
        </div>
      </section>

      <section className="engine-section">
        <div className="engine-section-head">
          <div>
            <h2>可用引擎 <span className="count-pill">{configuredCount} / {state.providers.length} 已接入</span></h2>
            <p>选择本项目可调用的本地 Agent 运行时。切换后，所有成员立即使用新的全局引擎。</p>
          </div>
        </div>
        <div className="engine-grid">
          {state.providers.map((provider) => {
            const isCurrent = state.company.defaultProviderId === provider.id;
            return (
              <article
                className={`card engine-card ${provider.configured ? '' : 'is-unconfigured'} ${isCurrent ? 'is-current' : ''}`}
                key={provider.id}
                style={{ '--engine-accent': provider.accent } as CSSProperties}
              >
                <header className="engine-card-head">
                  <span className="engine-mark">{provider.mark}</span>
                  <div className="engine-card-title">
                    <div className="engine-name-row">
                      <h3>{provider.name}</h3>
                      {isCurrent ? <span className="engine-default">当前引擎</span> : null}
                    </div>
                    <span className="engine-vendor">{provider.vendor}</span>
                  </div>
                  <span className={`engine-status ${provider.configured ? 'is-configured' : 'is-pending'}`}>
                    {provider.configured ? <CircleCheck size={13} /> : <CircleDashed size={13} />}
                    {provider.configured ? '已接入' : '未接入'}
                  </span>
                </header>

                <p className="engine-desc">{provider.description}</p>

                <div className="engine-specs">
                  <div>
                    <span>模型</span>
                    <strong>{provider.model}</strong>
                  </div>
                  <div>
                    <span>接入方式</span>
                    <strong>{provider.transport === 'cli' ? '命令行' : '接口'}</strong>
                  </div>
                </div>

                <div className="engine-command">
                  {provider.transport === 'cli' ? <Terminal size={14} /> : <Cable size={14} />}
                  <code>{provider.transport === 'cli' ? provider.command || '—' : provider.endpoint || '—'}</code>
                </div>

                <footer className="engine-card-foot">
                  <span className="engine-adapter" title="运行时适配器">
                    <Cpu size={13} />
                    适配器 · {state.runtimeAdapters.find((item) => item.id === provider.adapter)?.label ?? provider.adapter}
                  </span>
                  <div className="engine-card-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingProvider(provider)}
                    >
                      <Pencil size={13} />
                      配置
                    </button>
                    {!provider.configured ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingProvider(provider)}
                      >
                        接入
                      </button>
                    ) : isCurrent ? (
                      <button type="button" className="btn btn-ghost btn-sm" disabled>
                        使用中
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={switching === provider.id}
                        onClick={() => void switchEngine(provider.id)}
                      >
                        {switching === provider.id ? '切换中…' : '设为全局引擎'}
                      </button>
                    )}
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      <p className="engine-footnote">
        可接入本机的 DeepSeek Harness、Claude Code、Codex 等 Agent 运行时。适配器注册入口仍位于
        <code> server/adapters/runtime.js</code>。
      </p>

      {editingProvider ? (
        <ProviderFormModal
          key={editingProvider === 'new' ? 'new-provider' : editingProvider.id}
          provider={editingProvider === 'new' ? null : editingProvider}
          onClose={() => setEditingProvider(null)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setEditingProvider(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ProviderFormModal({
  provider,
  onClose,
  onDone,
}: {
  provider: Provider | null;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const [name, setName] = useState(provider?.name ?? '');
  const [vendor, setVendor] = useState(provider?.vendor ?? '');
  const [model, setModel] = useState(provider?.model ?? '');
  const [transport, setTransport] = useState<'cli' | 'api'>(provider?.transport ?? 'cli');
  const [command, setCommand] = useState(provider?.command ?? '');
  const [endpoint, setEndpoint] = useState(provider?.endpoint ?? '');
  const [description, setDescription] = useState(provider?.description ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(provider);
  const canSubmit = name.trim().length > 0 && model.trim().length > 0 && !submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        vendor: vendor.trim() || undefined,
        model: model.trim(),
        transport,
        command: command.trim(),
        endpoint: endpoint.trim(),
        description: description.trim(),
      };
      const nextState = provider ? await patchProvider(provider.id, payload) : await createProvider(payload);
      onDone(
        nextState,
        isEdit ? `已更新 ${name.trim()} 的接入配置` : `已接入 ${name.trim()}，可在列表中设为全局引擎`,
      );
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '保存失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `配置 ${provider?.name}` : '接入新的执行引擎'}
      subtitle="执行引擎全局生效，所有成员共用。当前接入只保存运行配置，不涉及密钥。"
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="provider-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '保存中…' : isEdit ? '保存配置' : '接入引擎'}
          </button>
        </>
      }
    >
      <form id="provider-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="form-row">
          <label className="field">
            <span>引擎名称</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={48}
              placeholder="例如：Claude Code"
              autoFocus
              required
            />
          </label>
          <label className="field">
            <span>提供方</span>
            <input
              value={vendor}
              onChange={(event) => setVendor(event.target.value)}
              maxLength={48}
              placeholder="例如：Anthropic"
            />
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            <span>模型</span>
            <input
              value={model}
              onChange={(event) => setModel(event.target.value)}
              maxLength={80}
              placeholder="例如：claude-sonnet-4-5"
              required
            />
          </label>
          <div className="field">
            <span>接入方式</span>
            <div className="segment segment-wide" role="group" aria-label="接入方式">
              <button
                type="button"
                className={transport === 'cli' ? 'is-active' : ''}
                onClick={() => setTransport('cli')}
              >
                命令行
              </button>
              <button
                type="button"
                className={transport === 'api' ? 'is-active' : ''}
                onClick={() => setTransport('api')}
              >
                接口
              </button>
            </div>
            <small className="field-help">当前为本地模拟，保存后不会立即调用外部服务。</small>
          </div>
        </div>

        {transport === 'cli' ? (
          <label className="field">
            <span>启动命令</span>
            <input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              maxLength={120}
              placeholder="例如：claude -p 或 codex exec"
            />
            <small className="field-help">真实适配器会用这条命令启动本地智能体。</small>
          </label>
        ) : (
          <label className="field">
            <span>接口地址</span>
            <input
              value={endpoint}
              onChange={(event) => setEndpoint(event.target.value)}
              maxLength={240}
              placeholder="例如：https://api.deepseek.com"
            />
            <small className="field-help">真实适配器会向这个地址发起请求。</small>
          </label>
        )}

        <label className="field">
          <span>简介 <em>可选</em></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={160}
            rows={2}
            placeholder="这个引擎擅长什么？"
          />
        </label>

        <div className="form-note">
          <span>提示</span>
          <strong>全局共用，不保存密钥</strong>
          <small>一个工作区只使用一个执行引擎；需要更换时，在列表里选择一个已接入的引擎即可。</small>
        </div>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
