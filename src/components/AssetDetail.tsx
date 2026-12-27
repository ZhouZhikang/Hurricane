import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import type { CatalogSkill, CliCatalogItem, McpCatalogItem } from '../types';
import type { Kind } from './MarketCatalog';
import { request } from '../lib/api';
import { Modal } from './Modal';

export type Asset = (CatalogSkill | CliCatalogItem | McpCatalogItem) & { catalogId?: string };
export const assetNames = { skill: 'Skill', mcp: 'MCP', cli: 'CLI' };

interface Detail {
  description?: string;
  content?: string;
  version?: string;
  tags?: string[];
  category?: string;
  mode?: string;
  downloads?: number;
  favorites?: number;
  license?: string;
  homepage?: string;
  repositoryUrl?: string;
  remoteUrl?: string;
}

const sourceNames: Record<string, string> = {
  skillssh: 'Skills.sh',
  'mcp-registry': 'MCP 官方注册表',
  homebrew: 'Homebrew',
};

export function assetSource(item: Asset) {
  return sourceNames[item.sourceId] ?? (item.sourceId === 'upload' ? '本地上传' : '本地登记');
}

function sourceHref(item: Asset, kind: Kind) {
  const catalogId = item.catalogId ?? item.id;
  if (item.sourceId === 'skillssh' && catalogId.startsWith('skillssh:skill:')) {
    return 'https://skills.sh/' + catalogId.slice('skillssh:skill:'.length);
  }
  if (item.sourceId === 'mcp-registry') {
    return item.homepage || 'https://registry.modelcontextprotocol.io/?q=' + encodeURIComponent(item.name);
  }
  if (item.sourceId === 'homebrew') {
    return 'https://formulae.brew.sh/formula/' + encodeURIComponent(item.name) + '#formula';
  }
  if (item.sourceId === 'upload') return null;
  return kind === 'skill' && 'homepage' in item ? item.homepage || null : null;
}

export function DetailButton({ kind, item, children, className }: {
  kind: Kind; item: Asset; children?: ReactNode; className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className || 'asset-detail-link'} aria-label={`查看 ${item.name} 详情`}
        aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children ?? '查看详情'}
      </button>
      {open && <AssetDetail item={item} kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

function AssetDetail({ item, kind, onClose }: { item: Asset; kind: Kind; onClose: () => void }) {
  const href = sourceHref(item, kind);
  return (
    <Modal open size="lg" title={item.name}
      subtitle={`${assetNames[kind]} · ${assetSource(item)}`} onClose={onClose}
      headerActions={href ? (
        <a href={href} className="icon-button" target="_blank" rel="noopener noreferrer"
          title="在新标签页打开官方页面" aria-label="在新标签页打开官方页面"><ExternalLink size={16} /></a>
      ) : undefined}
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>关闭</button>}>
      <AssetSummary item={item} kind={kind} />
    </Modal>
  );
}

function AssetSummary({ item, kind }: { item: Asset; kind: Kind }) {
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const catalogId = item.catalogId ?? item.id;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request<Detail>('/api/marketplaces/detail', {
      method: 'POST', signal: controller.signal, body: JSON.stringify({ kind, catalogId }),
    }).then(data => {
      if (!controller.signal.aborted) setDetail(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '详情加载失败。');
    });
    return () => controller.abort();
  }, [kind, catalogId, attempt]);

  const version = detail?.version || item.version;
  const installs = detail?.downloads ?? item.installs;
  return (
    <div className="asset-detail">
      <dl>
        <div><dt>分类</dt><dd>{detail?.category || item.category}</dd></div>
        {version && <div><dt>版本</dt><dd>{version}</dd></div>}
        {detail?.mode && <div><dt>运行方式</dt><dd>{detail.mode}</dd></div>}
        {'tools' in item && item.tools != null && <div><dt>工具数量</dt><dd>{item.tools}</dd></div>}
        {installs != null && <div><dt>安装量</dt><dd>{installs.toLocaleString('zh-CN')}</dd></div>}
        {detail?.favorites != null && <div><dt>收藏量</dt><dd>{detail.favorites.toLocaleString('zh-CN')}</dd></div>}
        {detail?.license && <div><dt>许可证</dt><dd>{detail.license}</dd></div>}
        {detail?.remoteUrl && <div><dt>服务地址</dt><dd><span className="asset-url">{detail.remoteUrl}</span></dd></div>}
        {detail?.homepage && <div><dt>主页</dt><dd><a href={detail.homepage} target="_blank" rel="noopener noreferrer" className="asset-title-link">{detail.homepage}</a></dd></div>}
        {detail?.repositoryUrl && <div><dt>仓库</dt><dd><a href={detail.repositoryUrl} target="_blank" rel="noopener noreferrer" className="asset-title-link">{detail.repositoryUrl}</a></dd></div>}
        {!!detail?.tags?.length && <div><dt>标签</dt><dd>{detail.tags.join(' · ')}</dd></div>}
      </dl>
      {error ? <p role="alert" className="atc-error">{error} <button className="text-button" onClick={() => setAttempt(n => n + 1)}>重试</button></p>
        : !detail && <p role="status">正在加载详情…</p>}
      {('requiresAuth' in item && item.requiresAuth) || detail?.tags?.includes('需要认证') ? (
        <p role="note">该服务在官方清单中声明了认证要求；Hurricane 当前不会保存凭据，自动调用前需要在本机完成相应认证。</p>
      ) : null}
      <h3>能力说明</h3>
      <p>{detail?.description || item.description || '该条目暂无说明。'}</p>
      {'command' in item && item.command && <><h3>启动命令</h3><pre>{item.command}</pre></>}
      {detail?.content && <><h3>技能原文</h3><pre>{detail.content}</pre></>}
    </div>
  );
}
