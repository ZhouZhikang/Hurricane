import { DetailButton } from './AssetDetail';
import { useState, type FormEvent } from 'react';
import { Check, FileText, Plus, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import type { AppState, CatalogSkill, InstalledSkill, OrgNode } from '../types';
import type { AppActions } from '../lib/actions';
import { installSkill, uninstallSkill, uploadSkill } from '../lib/api';
import { getEffectiveCapabilities } from '../lib/capabilities';
import { Modal } from './Modal';
import { useMarket } from './MarketCatalog';
import { ScopeBadge } from './ui';
import './MemberSkills.css';

interface Props {
  state: AppState;
  node: OrgNode;
  actions: AppActions;
  onClose: () => void;
}

type Tab = 'market' | 'upload' | 'assigned';

export function MemberSkills({ state, node, actions, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('market');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const skills = getEffectiveCapabilities(state, node.id).skills;

  function switchTab(next: Tab) {
    setError('');
    setTab(next);
  }

  async function save(change: () => Promise<AppState>, message: string) {
    setBusy(true);
    setError('');
    try {
      actions.updateState(await change());
      actions.toast(message);
      if (tab === 'upload') switchTab('assigned');
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  function add(item: CatalogSkill) {
    return save(() => installSkill({ catalogId: item.id, scope: 'personal', nodeId: node.id }),
      `已为 ${node.name} 添加「${item.name}」`);
  }

  function remove(skill: InstalledSkill) {
    if (window.confirm(`移除 ${node.name} 的「${skill.name}」？`)) {
      void save(() => uninstallSkill(skill.id), `已移除「${skill.name}」`);
    }
  }

  return (
    <Modal open onClose={onClose} title={`配置技能 · ${node.name}`}
      subtitle="添加的技能仅分配给当前成员。全局技能由全员共享。"
      footer={<button type="button" className="btn btn-primary" onClick={onClose} disabled={busy}>完成</button>}>
      <div className="member-skills">
        <div className="member-skill-tabs" role="group" aria-label="技能配置">
          <button type="button" disabled={busy} aria-pressed={tab === 'market'} onClick={() => switchTab('market')}>
            <Search size={14} />技能市场
          </button>
          <button type="button" disabled={busy} aria-pressed={tab === 'upload'} onClick={() => switchTab('upload')}>
            <Upload size={14} />上传技能
          </button>
          <button type="button" disabled={busy} aria-pressed={tab === 'assigned'} onClick={() => switchTab('assigned')}>
            已配置 {skills.length}
          </button>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {tab === 'market' && <SkillSearch local={state.skillCatalog} skills={skills} busy={busy} add={add} />}
        {tab === 'upload' && <SkillUpload busy={busy} onUpload={(file, name) => save(async () => {
          if (file.size > 256 * 1024) throw new Error('技能文件不能超过 256 KB。');
          let content: string;
          try {
            content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
          } catch {
            throw new Error('无法读取文件，请选择 UTF-8 编码的 Markdown 文件。');
          }
          return uploadSkill({ nodeId: node.id, filename: file.name, name, content });
        }, `已为 ${node.name} 上传并添加技能`)} />}
        {tab === 'assigned' && (
          <div className="member-skill-list">
            {skills.length === 0 && <p className="member-skill-note">暂无技能，可从市场添加或上传文件。</p>}
            {skills.map(skill => (
              <div key={skill.id} className="member-skill-row">
                <SkillSummary item={skill} />
                <ScopeBadge scope={skill.scope} />
                {skill.scope === 'personal' && (
                  <button type="button" className="icon-button icon-button-danger" disabled={busy}
                    aria-label={`移除 ${skill.name}`} onClick={() => remove(skill)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

function SkillSummary({ item }: { item: CatalogSkill }) {
  return (
    <>
      <span className="skill-icon">{item.sourceId === 'upload' ? <FileText size={16} /> : <Sparkles size={16} />}</span>
      <div className="member-skill-summary">
        <DetailButton item={item} kind="skill" className="asset-title-link">{item.name}</DetailButton>
        <p title={item.description}>{item.category} · {item.description || '暂无说明'}</p>
      </div>
    </>
  );
}

function SkillSearch({ local, skills, busy, add }: {
  local: CatalogSkill[];
  skills: InstalledSkill[];
  busy: boolean;
  add: (item: CatalogSkill) => void;
}) {
  const market = useMarket('skill', local);
  return (
    <>
      <div className="search-field">
        <Search size={15} />
        <input aria-label="搜索技能市场" placeholder="搜索 Skills.sh 和本地技能" maxLength={120}
          value={market.search} onChange={event => market.setSearch(event.target.value)} />
      </div>
      <div className="member-skill-note" role="status">
        {market.loading ? '正在查询技能市场…' : market.error ? (
          <>{market.error} <button type="button" className="text-button" onClick={() => market.change(1)}>重试</button></>
        ) : market.items.length ? '显示本地匹配项和 Skills.sh 前 12 条结果，可输入关键词缩小范围。' : '没有匹配的技能，试试其他关键词。'}
      </div>
      <div className="member-skill-list">
        {market.items.map(item => {
          const assigned = skills.find(skill => skill.catalogId === item.id);
          return (
            <div key={item.id} className="member-skill-row">
              <SkillSummary item={item} />
              {assigned ? (
                <span className="catalog-live"><Check size={13} />{assigned.scope === 'global' ? '全局共享' : '已添加'}</span>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => add(item)}>
                  <Plus size={13} />添加
                </button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function SkillUpload({ busy, onUpload }: { busy: boolean; onUpload: (file: File, name: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (file && !busy) onUpload(file, name.trim());
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label className="member-skill-file">
        <Upload size={22} />
        <strong>{file?.name ?? '选择 SKILL.md 或其他 Markdown 文件'}</strong>
        <span>UTF-8 编码 · 最大 256 KB</span>
        <input type="file" accept=".md" aria-label="选择技能文件" required disabled={busy}
          onChange={event => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <label className="field">
        <span>技能名称 <em>可选</em></span>
        <input value={name} onChange={event => setName(event.target.value)} maxLength={100}
          placeholder="自动读取文件中的名称、标题或文件名" />
      </label>
      <p className="member-skill-note">文件会保存在工作区的技能目录，其他成员可复用。请勿上传密钥等敏感信息。</p>
      <button type="submit" disabled={!file || busy} className="btn btn-primary">
        <Upload size={14} />{busy ? '上传中…' : '上传并添加'}
      </button>
    </form>
  );
}
