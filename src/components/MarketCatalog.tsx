import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import type { CatalogSkill, CliCatalogItem, McpCatalogItem } from '../types';
import { request } from '../lib/api';

interface Catalogs {
  mcp: McpCatalogItem;
  skill: CatalogSkill;
  cli: CliCatalogItem;
}

export type Kind = keyof Catalogs;
export const marketSourceNames: Record<Kind, string> = {
  skill: 'Skills.sh', mcp: 'MCP 官方注册表', cli: 'Homebrew',
};
type Result<T> = {
  items: T[];
  total?: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  notice?: string;
};

export function useMarket<K extends Kind>(kind: K, local: Catalogs[K][] = []) {
  const [search, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('all');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result<Catalogs[K]> | null>(null);
  const [error, setError] = useState('');
  const query = search.trim();

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await request<Result<Catalogs[K]>>('/api/marketplaces/search', {
          method: 'POST',
          body: JSON.stringify({ kind, query, page }),
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult(data);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '市场查询失败。');
      }
    }, query ? 300 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, query, page, revision]);

  function change(nextPage: number) {
    setCategory('all');
    setResult(null);
    setError('');
    setPage(nextPage);
    setRevision(n => n + 1);
  }

  function setSearch(value: string) {
    setQuery(value);
    if (value.trim() !== query) change(1);
  }

  const extras = page === 1 ? local.filter(item =>
    [item.name, item.description, item.category, 'command' in item ? item.command : '']
      .join(' ').toLowerCase().includes(query.toLowerCase())) : [];
  const items = [...extras, ...(result?.items ?? [])];
  const filtered = category === 'all' ? items : items.filter(item => item.category === category);
  return {
    kind, search, setSearch, page, change, category, setCategory, items, filtered,
    categories: [...new Set(items.map(item => item.category))],
    total: result?.total, pageSize: result?.pageSize ?? 0, localCount: extras.length,
    hasMore: result?.hasMore ?? false, notice: result?.notice ?? '',
    loading: !result && !error, error,
  };
}

export function MarketControls({ market }: { market: ReturnType<typeof useMarket> }) {
  const { loading, error, total, kind, page, pageSize, change, search, localCount, hasMore, notice } = market;
  const paged = hasMore || page > 1;
  const { categories, items, category, setCategory } = market;
  const totalPages = total !== undefined ? Math.ceil(total / pageSize) : undefined;
  return (
    <>
      <div className="atc-controls">
        <div role="status">
          <span>{marketSourceNames[kind]}</span>
          {kind === 'cli' && !search.trim() && ' · 热门公式'}
          {loading ? ' · 正在查询…' : error ? <span className="atc-error"> · {error}</span> : (
            <>
              {total !== undefined ? ` · ${total.toLocaleString()} 条结果` : ' · 可继续翻页'}
              {total !== undefined && totalPages !== undefined && ` · 第 ${page} / ${Math.max(totalPages, 1)} 页`}
              {notice && ` · ${notice}`}
            </>
          )}
          {localCount > 0 && ` · 另有 ${localCount} 项本地登记`}
        </div>
        <div className="atc-buttons">
          {paged && <>
            <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => change(page - 1)} aria-label="上一页"><ChevronLeft size={14} /></button>
            <button className="btn btn-secondary btn-sm" disabled={!hasMore} onClick={() => change(page + 1)} aria-label="下一页"><ChevronRight size={14} /></button>
          </>}
          <button className="btn btn-secondary btn-sm" disabled={loading} onClick={() => change(page)}>
            <RefreshCw size={12} />{error ? '重试' : '刷新'}
          </button>
        </div>
      </div>
      {items.length > 0 && (
        <div className="category-chips" role="group" aria-label="本页分类">
          <button type="button" className={category === 'all' ? 'is-active' : ''} onClick={() => setCategory('all')}>
            本页全部 <span>{items.length}</span>
          </button>
          {categories.map(label => (
            <button
              type="button"
              key={label}
              className={category === label ? 'is-active' : ''}
              onClick={() => setCategory(label)}
            >
              {label} <span>{items.filter(entry => entry.category === label).length}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
