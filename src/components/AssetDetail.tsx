import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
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
}

export function assetSource(item: Asset) {
  if (item.sourceId === 'antmcp') return 'Ant ToolCenter';
  return item.sourceId === 'upload' ? '本地上传' : '本地登记';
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
  const catalogId = item.catalogId ?? item.id;
  const remote = item.sourceId === 'antmcp';
  const code = catalogId.slice(('antmcp:' + kind + ':').length);
  const href = kind === 'cli'
    ? `https://antcli.alipay.com/marketplace/?name=${encodeURIComponent(item.name)}&tab=all&from=atc`
    : `https://antmcp.alipay.com/atc/${kind}/detail/${encodeURIComponent(code)}`;

  const [summary, setSummary] = useState(!remote);
  const [revision, setRevision] = useState(0);

  return (
    <Modal open size={remote ? 'xl' : 'lg'} title={item.name}
      subtitle={`${assetNames[kind]} · ${assetSource(item)}`} onClose={onClose}
      headerActions={remote && (
        <div className="asset-view-actions">
          <div className="segment" role="group" aria-label="详情视图">
            <button type="button" className={!summary ? 'is-active' : ''} aria-pressed={!summary}
              onClick={() => setSummary(false)}>完整详情</button>
            <button type="button" className={summary ? 'is-active' : ''} aria-pressed={summary}
              onClick={() => setSummary(true)}>基本信息</button>
          </div>
          {!summary && <button type="button" className="icon-button" title="重新加载详情" aria-label="重新加载详情"
            onClick={() => setRevision(n => n + 1)}><RefreshCw size={16} /></button>}
          <a href={href} className="icon-button" target="_blank" rel="noopener noreferrer"
            title="在新标签页打开官方详情" aria-label="在新标签页打开官方详情"><ExternalLink size={16} /></a>
        </div>
      )}
      footer={!remote && <button type="button" className="btn btn-primary" onClick={onClose}>关闭</button>}>
      {remote && (
        <div className="asset-embedded" hidden={summary}>
          <OfficialDetail key={revision} href={href} name={item.name} />
        </div>
      )}
      {summary && <AssetSummary item={item} kind={kind} code={remote ? code : ''} />}
    </Modal>
  );
}

function OfficialDetail({ href, name }: { href: string; name: string }) {
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <>
      {loading && <div className="asset-loading" role="status">
        {slow ? '加载时间较长，可切换到「基本信息」或重新加载。' : '正在加载完整详情…'}
      </div>}
      <iframe title={`${name} 完整详情`} src={href} referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin" onLoad={() => setLoading(false)} />
    </>
  );
}

function AssetSummary({ item, kind, code }: { item: Asset; kind: Kind; code: string }) {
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
  return (
    <div className="asset-detail">
      <dl>
        <div><dt>分类</dt><dd>{detail?.category || item.category}</dd></div>
        {code && <div><dt>标识</dt><dd>{code}</dd></div>}
        {version && <div><dt>版本</dt><dd>{version}</dd></div>}
        {detail?.mode && <div><dt>运行方式</dt><dd>{detail.mode}</dd></div>}
        {'tools' in item && item.tools != null && <div><dt>工具数量</dt><dd>{item.tools}</dd></div>}
        {detail?.downloads != null && <div><dt>下载量</dt><dd>{detail.downloads.toLocaleString()}</dd></div>}
        {detail?.favorites != null && <div><dt>收藏量</dt><dd>{detail.favorites.toLocaleString()}</dd></div>}
        {!!detail?.tags?.length && <div><dt>标签</dt><dd>{detail.tags.join(' · ')}</dd></div>}
      </dl>
      {error ? <p role="alert" className="atc-error">{error} <button className="text-button" onClick={() => setAttempt(n => n + 1)}>重试</button></p>
        : !detail && <p role="status">正在加载详情…</p>}
      <h3>能力说明</h3>
      <p>{detail?.description || item.description || '该条目暂无说明。'}</p>
      {'command' in item && item.command && <><h3>启动命令</h3><pre>{item.command}</pre></>}
      {detail?.content && <><h3>技能原文</h3><pre>{detail.content}</pre></>}
    </div>
  );
}
