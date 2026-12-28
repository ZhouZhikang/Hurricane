import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { CircleCheck, Pencil, Plus, RefreshCw, Terminal } from 'lucide-react';
import type { AppState, Provider } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { createProvider, detectLocalAgents, patchProvider, setGlobalEngine } from '../lib/api';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

export function EnginesPage({ state, actions }: PageProps) {
  const [editingProvider, setEditingProvider] = useState<Provider | 'new' | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const { updateState } = actions;
  const { agentScan } = state;
  const installed = state.providers.filter(
    (p): p is Provider & { installation: NonNullable<Provider['installation']> } => Boolean(p.installation),
  );
  const manual = state.providers.filter(p => !p.installation);
  const currentProvider = installed.find(p => p.id === state.organization.defaultProviderId);

  const refresh = useCallback(async () => {
    setScanning(true);
    setScanError('');
    try {
      updateState(await detectLocalAgents());
    } catch (error) {
      setScanError(error instanceof Error ? error.message : '本机检测失败');
    } finally {
      setScanning(false);
    }
  }, [updateState]);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const switchEngine = async (providerId: string, model?: string) => {
    setSwitching(providerId);
    try {
      const nextState = await setGlobalEngine(providerId, model);
      actions.updateState(nextState);
      const nextProvider = nextState.providers.find((provider) => provider.id === providerId);
      actions.toast(model ? `运行模型已切换为 ${model}` : `首选 Agent 已切换为 ${nextProvider?.name ?? '新引擎'}`);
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
          <p className="page-sub">请先在服务所在机器登录 Agent。发送消息会使用该账号的模型额度。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setEditingProvider('new')}>
            <Plus size={15} /> 手动登记
          </button>
          <button type="button" className="btn btn-primary" disabled={scanning || !!switching} onClick={refresh}>
            <RefreshCw size={14} /> {scanning ? '正在检测…' : '重新检测'}
          </button>
        </div>
      </header>

      {scanError && <p className="form-error" role="alert">{scanError}，当前保留上次检测结果。</p>}
      <section className="card engine-current" aria-label="首选 Agent">
        <div className="engine-current-mark" style={{ '--engine-accent': currentProvider?.accent } as CSSProperties}>
          {currentProvider?.mark ?? <Terminal size={22} />}
        </div>
        <div className="engine-current-main">
          <span className="eyebrow">工作区首选 Agent</span>
          <h2>{currentProvider?.name ?? '未检测到本地 Agent'}</h2>
          {currentProvider?.installation ? (
            <div className="engine-current-specs">
              <span>版本 <strong>{currentProvider.installation.version}</strong></span>
              <span>命令 <strong>{currentProvider.command}</strong></span>
            </div>
          ) : (
            <p>请检查 Agent 是否安装，以及启动 Hurricane 的终端能否找到它的命令。</p>
          )}
        </div>
        <div className="engine-current-side">
          <label htmlFor="runtime-model">运行模型</label>
          <select id="runtime-model" className="select" value={currentProvider?.model ?? ''}
            disabled={scanning || !!switching || !currentProvider?.models?.length}
            onChange={event => currentProvider && void switchEngine(currentProvider.id, event.target.value)}>
            {!currentProvider?.model && <option value="" disabled>{currentProvider ? 'Agent 默认模型' : '暂无可用引擎'}</option>}
            {currentProvider?.models?.map(model => <option key={model} value={model}>{model}</option>)}
          </select>
          <small>{switching ? '正在保存…' : '应用于所有员工的新消息，运行中的任务沿用原模型。'}</small>
        </div>
      </section>

      <section className="engine-section" aria-busy={scanning}>
        <div className="engine-section-head">
          <h2>本机已安装 <span className="count-pill">{installed.length}</span></h2>
          <p role="status">
            {scanning ? '正在检测本机环境…' : `最近检测 ${new Date(agentScan.checkedAt).toLocaleTimeString('zh-CN', { hour12: false })}`}
          </p>
        </div>
        <div className="engine-grid">
          {installed.map(provider => {
            const isCurrent = currentProvider?.id === provider.id;
            const { installation } = provider;
            return (
              <article
                className={`card engine-card local-agent ${isCurrent ? 'is-current' : ''}`}
                key={provider.id}
                style={{ '--engine-accent': provider.accent } as CSSProperties}
              >
                <header className="engine-card-head">
                  <span className="engine-mark">{provider.mark}</span>
                  <div className="engine-card-title">
                    <div className="engine-name-row"><h3>{provider.name}</h3></div>
                    <span className="engine-vendor">{provider.vendor}</span>
                  </div>
                  <span className="engine-status is-configured">已检测到</span>
                </header>
                <div className="engine-specs">
                  <div><span>本机版本</span><strong>{installation.version}</strong></div>
                  <div><span>来源</span><strong>{installation.source === 'app' ? '应用内置 CLI' : '命令行'}</strong></div>
                </div>
                <div className="engine-command" title={installation.path}>
                  <Terminal size={14} />
                  <code>{installation.path.split(/(?<=\/)/).map((part, i) => (
                    <span key={i}>{part}<wbr /></span>
                  ))}</code>
                </div>
                <footer className="engine-card-foot">
                  <code>{provider.command}</code>
                  {provider.adapter !== 'agent-cli' ? (
                    <span>仅检测</span>
                  ) : isCurrent ? (
                    <span className="engine-default"><CircleCheck size={12} /> 当前首选</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={scanning || !!switching}
                      onClick={() => void switchEngine(provider.id)}
                    >
                      {switching === provider.id ? '保存中…' : '设为首选'}
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
        {agentScan.failed.length > 0 && <p className="form-error">无法确认版本或命令超时 · {agentScan.failed.join('、')}</p>}
        {agentScan.missing.length > 0 && <p className="engine-footnote">未找到命令 · {agentScan.missing.join('、')}</p>}
      </section>

      {manual.length > 0 && (
        <section className="engine-section manual-engines">
          <div className="engine-section-head">
            <h2>手动登记 <span className="count-pill">{manual.length}</span></h2>
            <p>仅保存配置，未经本机检测。</p>
          </div>
          <div className="engine-grid">
            {manual.map(provider => (
              <article className="card engine-card" key={provider.id}>
                <h3>{provider.name}</h3>
                <p className="page-sub">{provider.model} · {provider.transport === 'cli' ? '命令行' : '接口'}</p>
                <footer className="engine-card-foot">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingProvider(provider)}>
                    <Pencil size={13} /> 编辑
                  </button>
                </footer>
              </article>
            ))}
          </div>
        </section>
      )}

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
        isEdit ? `已更新 ${name.trim()} 的登记信息` : `已登记 ${name.trim()}`,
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
      title={isEdit ? `配置 ${provider?.name}` : '手动登记引擎'}
      subtitle="配置保存在本地，不会运行填写的命令或请求接口。"
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="provider-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '保存中…' : isEdit ? '保存配置' : '保存登记'}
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
            <small className="field-help">手动登记的配置不参与自动检测。</small>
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
            <small className="field-help">请勿在命令中填写密钥。</small>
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
            <small className="field-help">请勿在地址中填写密钥。</small>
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

        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
