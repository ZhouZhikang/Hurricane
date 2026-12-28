import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Link,
  Lock,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AppState, KnowledgeDoc, Scope } from '../types';
import type { AppActions } from '../lib/actions';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, ScopeBadge } from '../components/ui';
import { createKnowledge, deleteKnowledge, syncKnowledge } from '../lib/api';
import { fullTime, relativeTime } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

type ScopeFilter = Scope | 'all';

export function KnowledgePage({ state, actions }: PageProps) {
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [activeDoc, setActiveDoc] = useState<KnowledgeDoc | null>(null);

  const nodeById = useMemo(() => new Map(state.nodes.map((node) => [node.id, node])), [state.nodes]);
  const globalDocs = state.knowledge.filter((doc) => doc.scope === 'global');
  const personalDocs = state.knowledge.filter((doc) => doc.scope === 'personal');
  const personalOwners = new Set(personalDocs.map((doc) => doc.ownerId).filter(Boolean));
  const totalTokens = state.knowledge.reduce((sum, doc) => sum + doc.tokens, 0);
  const allTags = useMemo(
    () => Array.from(new Set(state.knowledge.flatMap((doc) => doc.tags))),
    [state.knowledge],
  );

  const q = search.trim().toLowerCase();
  const docs = state.knowledge
    .filter((doc) => scopeFilter === 'all' || doc.scope === scopeFilter)
    .filter((doc) => tagFilter === 'all' || doc.tags.includes(tagFilter))
    .filter((doc) => {
      if (!q) return true;
      return `${doc.title} ${doc.summary} ${doc.content} ${doc.tags.join(' ')}`.toLowerCase().includes(q);
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  async function handleDelete(doc: KnowledgeDoc) {
    const owner = doc.ownerId ? nodeById.get(doc.ownerId) : null;
    const message =
      doc.scope === 'global'
        ? `删除全局知识「${doc.title}」？所有 ${state.nodes.length} 位成员都将无法再检索这条知识。`
        : `删除 ${owner?.name ?? '该成员'} 的个人知识「${doc.title}」？`;
    if (!window.confirm(message)) return;
    try {
      const nextState = await deleteKnowledge(doc.id);
      actions.updateState(nextState);
      actions.toast(`已删除「${doc.title}」`);
      if (activeDoc?.id === doc.id) setActiveDoc(null);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '删除失败', 'error');
    }
  }

  return (
    <div className="page page-knowledge">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            知识在流动，<span className="accent-serif">边界也在。</span>
          </h1>
          <p className="page-sub">全局知识全员共享，个人知识只给指定成员。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => setComposerOpen(true)}>
            <Plus size={16} />
            新增知识
          </button>
        </div>
      </header>

      <section className="knowledge-summary">
        <div className="knowledge-summary-card knowledge-summary-all">
          <span className="knowledge-summary-icon"><BookOpen size={20} /></span>
          <div>
            <span className="eyebrow">全部知识</span>
            <strong>{state.knowledge.length}</strong>
            <small>约 {totalTokens.toLocaleString('zh-CN')} 字</small>
          </div>
        </div>
        <div className="knowledge-summary-card knowledge-summary-global">
          <span className="knowledge-summary-icon"><Globe size={20} /></span>
          <div>
            <span className="eyebrow">全局知识</span>
            <strong>{globalDocs.length}</strong>
            <small>覆盖 {state.nodes.length} 位成员</small>
          </div>
          <div className="knowledge-summary-avatars" aria-hidden="true">
            {state.nodes.slice(0, 4).map((node) => (
              <Avatar key={node.id} node={node} size="xs" />
            ))}
            {state.nodes.length > 4 ? <span className="avatar-more">+{state.nodes.length - 4}</span> : null}
          </div>
        </div>
        <div className="knowledge-summary-card knowledge-summary-personal">
          <span className="knowledge-summary-icon"><Lock size={20} /></span>
          <div>
            <span className="eyebrow">个人知识</span>
            <strong>{personalDocs.length}</strong>
            <small>属于 {personalOwners.size} 位成员</small>
          </div>
        </div>
      </section>

      <section className="card knowledge-panel">
        <div className="panel-head">
          <div>
            <h2>知识库 <span className="count-pill">{state.knowledge.length}</span></h2>
          </div>
          <div className="panel-head-actions knowledge-tools">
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
                placeholder="搜索知识"
                aria-label="搜索知识库"
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索">
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="category-chips knowledge-tag-chips" role="group" aria-label="按标签筛选">
          <button type="button" className={tagFilter === 'all' ? 'is-active' : ''} onClick={() => setTagFilter('all')}>
            全部 <span>{state.knowledge.length}</span>
          </button>
          {allTags.map((tag) => (
            <button
              type="button"
              key={tag}
              className={tagFilter === tag ? 'is-active' : ''}
              onClick={() => setTagFilter(tag)}
            >
              #{tag} <span>{state.knowledge.filter((doc) => doc.tags.includes(tag)).length}</span>
            </button>
          ))}
        </div>

        {docs.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title={state.knowledge.length === 0 ? '知识库还是空的' : '没有符合条件的知识'}
            description={
              state.knowledge.length === 0
                ? '写下第一条知识，让团队有可复用的上下文。'
                : '换个关键词或筛选条件。'
            }
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (state.knowledge.length === 0) {
                    setComposerOpen(true);
                  } else {
                    setScopeFilter('all');
                    setTagFilter('all');
                    setSearch('');
                  }
                }}
              >
                {state.knowledge.length === 0 ? '新增知识' : '清除筛选'}
              </button>
            }
          />
        ) : (
          <div className="knowledge-grid">
            {docs.map((doc) => {
              const owner = doc.ownerId ? nodeById.get(doc.ownerId) : null;
              return (
                <article className="knowledge-card" key={doc.id}>
                  <div className="knowledge-card-top">
                    <span className="knowledge-card-icon"><FileText size={18} /></span>
                    <div className="knowledge-card-badges">
                      <ScopeBadge scope={doc.scope} />
                      <span className="knowledge-type">{doc.source === 'yuque' ? '语雀文档' : doc.type === 'doc' ? '文档' : '笔记'}</span>
                    </div>
                  </div>
                  <h3>{doc.title}</h3>
                  <p className="knowledge-card-summary">{doc.summary}</p>
                  <div className="knowledge-tags">
                    {doc.tags.map((tag) => (
                      <span key={tag}>#{tag}</span>
                    ))}
                  </div>
                  <div className="knowledge-card-foot">
                    <span className="knowledge-owner">
                      {doc.scope === 'global' ? (
                        <>
                          <Users size={13} />
                          全体成员
                        </>
                      ) : (
                        <>
                          {owner ? <Avatar node={owner} size="xs" /> : null}
                          {owner?.name ?? '未知成员'}
                        </>
                      )}
                    </span>
                    <span className="knowledge-meta">{doc.tokens.toLocaleString('zh-CN')} 字 · {relativeTime(doc.updatedAt)}</span>
                    <button type="button" className="text-button knowledge-read" onClick={() => setActiveDoc(doc)}>
                      阅读 <ArrowUpRight size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {composerOpen ? (
        <KnowledgeComposer
          state={state}
          onClose={() => setComposerOpen(false)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setComposerOpen(false);
          }}
        />
      ) : null}

      {activeDoc ? (
        <KnowledgeReader
          doc={state.knowledge.find((doc) => doc.id === activeDoc.id) ?? activeDoc}
          state={state}
          onClose={() => setActiveDoc(null)}
          onDelete={() => void handleDelete(state.knowledge.find((doc) => doc.id === activeDoc.id) ?? activeDoc)}
          onSynced={(nextState) => actions.updateState(nextState)}
        />
      ) : null}
    </div>
  );
}

export function KnowledgeComposer({
  state,
  onClose,
  onDone,
  initialNodeId,
  defaultScope = 'global',
}: {
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
  initialNodeId?: string;
  defaultScope?: Scope;
}) {
  const [source, setSource] = useState<'manual' | 'yuque'>('manual');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<Scope>(defaultScope);
  const [nodeId, setNodeId] = useState(
    initialNodeId ?? state.nodes.find((node) => !node.parentId)?.id ?? state.nodes[0]?.id ?? '',
  );
  const [sourceUrl, setSourceUrl] = useState('');
  const [yuqueToken, setYuqueToken] = useState('');
  const [fileName, setFileName] = useState('');
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedNode = state.nodes.find((node) => node.id === nodeId);
  const memberOptions = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    if (!query) return state.nodes;
    const fuzzyMatch = (text: string) => {
      if (text.includes(query)) return true;
      let cursor = 0;
      for (const character of query) {
        cursor = text.indexOf(character, cursor);
        if (cursor === -1) return false;
        cursor += 1;
      }
      return true;
    };
    return state.nodes.filter((node) => fuzzyMatch(`${node.name} ${node.role} ${node.department} ${node.unit}`.toLowerCase()));
  }, [memberQuery, state.nodes]);
  const memberPickerRef = useRef<HTMLDivElement>(null);
  const memberKeyboardInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!memberPickerOpen) return;
    memberKeyboardInput.current?.focus();
    const close = (event: MouseEvent) => {
      if (!memberPickerRef.current?.contains(event.target as Node)) {
        setMemberPickerOpen(false);
        setMemberQuery('');
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [memberPickerOpen]);

  function handleMemberPickerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape') {
      setMemberPickerOpen(false);
      setMemberQuery('');
      return;
    }
    if (event.key === 'Enter' || event.key === 'ArrowDown' || event.key === ' ') {
      event.preventDefault();
      setMemberPickerOpen(true);
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setMemberPickerOpen(true);
      setMemberQuery((current) => current + event.key);
    }
  }
  const canSubmit = (source === 'yuque' ? sourceUrl.trim().length > 0 : title.trim().length > 0 && content.trim().length > 0)
    && (scope === 'global' || Boolean(nodeId)) && !submitting;

  function handleMarkdownUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.md$/i.test(file.name)) {
      setError('请选择 .md 格式的 Markdown 文件。');
      return;
    }
    if (file.size > 256 * 1024) {
      setError('Markdown 文件不能超过 256 KB。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const markdown = String(reader.result ?? '').replace(/^\uFEFF/, '').trim();
      if (!markdown) {
        setError('Markdown 文件内容不能为空。');
        return;
      }
      const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
      setContent(markdown);
      setTitle((current) => current.trim() || heading || file.name.replace(/\.md$/i, ''));
      setFileName(file.name);
      setError(null);
    };
    reader.onerror = () => setError('读取 Markdown 文件失败，请重试。');
    reader.readAsText(file, 'utf-8');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await createKnowledge({
        title: title.trim(),
        content: source === 'manual' ? content.trim() : undefined,
        scope,
        nodeId: scope === 'personal' ? nodeId : undefined,
        source,
        sourceUrl: source === 'yuque' ? sourceUrl.trim() : undefined,
        yuqueToken: source === 'yuque' ? yuqueToken.trim() : undefined,
      });
      const target = scope === 'global' ? '全局知识' : `${selectedNode?.name ?? '该成员'} 的个人知识`;
      onDone(nextState, source === 'yuque' ? `已同步语雀文档到${target}` : `已写入${target}`);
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
      title={source === 'yuque' ? '配置语雀文档' : '新增知识'}
      subtitle={source === 'yuque' ? '同步语雀文档正文，作为员工可检索的知识。' : '写下可复用的结论、规范或背景。'}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="knowledge-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '保存中…' : '保存知识'}
          </button>
        </>
      }
    >
      <form id="knowledge-form" className="form-stack" onSubmit={handleSubmit}>
        <fieldset className="field field-reset">
          <legend>知识来源</legend>
          <div className="scope-options" role="radiogroup" aria-label="知识来源">
            <label className={`scope-option ${source === 'manual' ? 'is-selected' : ''}`}>
              <input type="radio" name="knowledge-source" checked={source === 'manual'} onChange={() => setSource('manual')} />
              <span className="scope-option-icon"><FileText size={18} /></span>
              <span className="scope-option-copy"><strong>手工录入</strong><small>直接保存正文</small></span>
            </label>
            <label className={`scope-option ${source === 'yuque' ? 'is-selected' : ''}`}>
              <input type="radio" name="knowledge-source" checked={source === 'yuque'} onChange={() => setSource('yuque')} />
              <span className="scope-option-icon"><Link size={18} /></span>
              <span className="scope-option-copy"><strong>语雀文档</strong><small>按地址同步正文</small></span>
            </label>
          </div>
        </fieldset>
        {source === 'yuque' ? (
          <>
            <label className="field">
              <span>语雀文档地址</span>
              <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} maxLength={500}
                placeholder="https://www.yuque.com/团队/知识库/文档" required />
              <small className="field-help">支持公开文档。私有文档可填写本次同步使用的 Token，Token 不会保存。</small>
            </label>
            <label className="field">
              <span>语雀 Token <em>可选</em></span>
              <input type="password" value={yuqueToken} onChange={(event) => setYuqueToken(event.target.value)} maxLength={500}
                placeholder="仅用于本次读取私有文档" autoComplete="off" />
            </label>
          </>
        ) : null}
        {source === 'manual' ? <label className="field">
          <span>标题</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={100}
            placeholder="例如：新用户首次激活的判定标准"
            autoFocus
            required
          />
        </label> : null}
        {source === 'manual' ? <label className="field">
          <span>正文</span>
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={256000}
            rows={8}
            placeholder="写下结论、依据和使用方式。空一行可以分段。"
            required
          />
          <div className="knowledge-markdown-upload">
            <label className="btn btn-secondary btn-sm">
              <input ref={fileInput} type="file" accept=".md,text/markdown" onChange={handleMarkdownUpload} />
              上传 Markdown
            </label>
            <small className="field-help">
              {fileName ? `已载入 ${fileName}` : '支持 UTF-8 Markdown，最大 256 KB。'}
              {` · ${content.length.toLocaleString('zh-CN')} 字符`}
            </small>
          </div>
        </label> : null}
        <fieldset className="field field-reset">
          <legend>谁能看到这条知识</legend>
          <div className="scope-options" role="radiogroup" aria-label="知识作用域">
            <label className={`scope-option ${scope === 'global' ? 'is-selected' : ''}`}>
              <input type="radio" name="knowledge-scope" checked={scope === 'global'} onChange={() => setScope('global')} />
              <span className="scope-option-icon"><Globe size={18} /></span>
              <span className="scope-option-copy">
                <strong>全局知识</strong>
                <small>全员 {state.nodes.length} 人可用</small>
              </span>
            </label>
            <label className={`scope-option ${scope === 'personal' ? 'is-selected' : ''}`}>
              <input type="radio" name="knowledge-scope" checked={scope === 'personal'} onChange={() => setScope('personal')} />
              <span className="scope-option-icon"><Lock size={18} /></span>
              <span className="scope-option-copy">
                <strong>个人知识</strong>
                <small>只给指定成员</small>
              </span>
            </label>
          </div>
        </fieldset>
        {scope === 'personal' ? (
          <label className="field">
            <span>归属成员</span>
            <div className="knowledge-member-picker" ref={memberPickerRef}>
              <button
                type="button"
                className="knowledge-member-select"
                aria-label="归属成员"
                aria-haspopup="listbox"
                aria-expanded={memberPickerOpen}
                onClick={() => setMemberPickerOpen((open) => !open)}
                onKeyDown={handleMemberPickerKeyDown}
              >
                <span>{memberQuery ? `搜索：${memberQuery}` : selectedNode ? `${selectedNode.name} · ${selectedNode.role}` : '请选择成员'}</span>
                <ChevronDown size={15} />
              </button>
              {memberPickerOpen ? (
                <div className="knowledge-member-options" role="listbox" aria-label="归属成员选项">
                  <input
                    ref={memberKeyboardInput}
                    className="knowledge-member-keyboard"
                    value={memberQuery}
                    onChange={(event) => setMemberQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        setMemberPickerOpen(false);
                        setMemberQuery('');
                      }
                    }}
                    aria-label="输入关键词筛选归属成员"
                    autoComplete="off"
                  />
                  {memberOptions.length > 0 ? memberOptions.map((node) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={node.id === nodeId}
                      className={node.id === nodeId ? 'is-selected' : ''}
                      key={node.id}
                      onClick={() => {
                        setNodeId(node.id);
                        setMemberPickerOpen(false);
                        setMemberQuery('');
                      }}
                    >
                      <strong>{node.name}</strong>
                      <small>{node.role}{node.department ? ` · ${node.department}` : ''}</small>
                    </button>
                  )) : <span className="knowledge-member-empty">没有匹配的成员</span>}
                </div>
              ) : null}
            </div>
            {selectedNode ? <small className="field-help">只有 {selectedNode.name} 可见。</small> : null}
          </label>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}

function KnowledgeReader({
  doc,
  state,
  onClose,
  onDelete,
  onSynced,
}: {
  doc: KnowledgeDoc;
  state: AppState;
  onClose: () => void;
  onDelete: () => void;
  onSynced: (nextState: AppState) => void;
}) {
  const owner = doc.ownerId ? state.nodes.find((node) => node.id === doc.ownerId) : null;
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  async function handleSync() {
    if (!doc.sourceUrl || syncing) return;
    const token = window.prompt('如果文档是私有的，请输入语雀 Token。公开文档可直接点击确定。');
    if (token === null) return;
    setSyncing(true);
    setSyncError('');
    try {
      onSynced(await syncKnowledge(doc.id, token.trim() || undefined));
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : '同步失败，请重试。');
    } finally {
      setSyncing(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={doc.title}
      subtitle={doc.summary}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost btn-danger-text" onClick={onDelete}>
            <Trash2 size={15} />
            删除
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="knowledge-reader-meta">
        <ScopeBadge scope={doc.scope} />
        {doc.source === 'yuque' ? <span className="knowledge-source-badge">语雀文档</span> : null}
        <span className="knowledge-reader-owner">
          {doc.scope === 'global' ? (
            <>
              <Users size={14} /> 全员可见
            </>
          ) : (
            <>
              {owner ? <Avatar node={owner} size="xs" /> : null}
              {owner?.name ?? '未知成员'} 可见
            </>
          )}
        </span>
        <span className="knowledge-reader-sep" />
        <span>{doc.tokens.toLocaleString('zh-CN')} 字</span>
        <span className="knowledge-reader-sep" />
        <span title={fullTime(doc.updatedAt)}>更新于 {relativeTime(doc.updatedAt)}</span>
      </div>
      <div className="knowledge-reader-tags">
        {doc.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </div>
      {doc.sourceUrl ? (
        <div className="knowledge-source-line">
          <Link size={14} />
          <a href={doc.sourceUrl} target="_blank" rel="noreferrer">打开语雀原文</a>
          <button type="button" className="text-button" onClick={() => void handleSync()} disabled={syncing}>
            {syncing ? '同步中…' : '重新同步'}
          </button>
        </div>
      ) : null}
      {syncError ? <div className="form-error" role="alert">{syncError}</div> : null}
      <div className="doc-content">
        {doc.content.split(/\n{2,}/).map((paragraph, index) => (
          <p key={`${doc.id}-${index}`}>{paragraph}</p>
        ))}
      </div>
    </Modal>
  );
}
