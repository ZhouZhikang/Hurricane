import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BookOpenText,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppState, OrgNode } from '../types';
import type { AppActions } from '../lib/actions';
import { MemberSkills } from '../components/MemberSkills';
import { KnowledgeComposer } from './KnowledgePage';
import { OrgTree } from '../components/OrgTree';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, MemberStatus } from '../components/ui';
import { buildOrgIndex, collectSubtreeIds, countOrgMatches, treeTypeCounts } from '../lib/org';
import { getEffectiveCapabilities } from '../lib/capabilities';
import { createNode, patchNode } from '../lib/api';
import { isActiveStatus, nodeTypeLabel, summarizeDuty } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

type NodeFormInput = {
  name: string;
  role: string;
  unit: string;
  department?: string;
  appointment?: 'employee' | 'subdepartment';
  parentDepartment?: string;
};

export function OrgPage({ state, actions }: PageProps) {
  const index = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const [selectedId, setSelectedId] = useState(state.company.ceoId);
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    if (!state.nodes.some((node) => node.id === selectedId)) setSelectedId(state.company.ceoId);
  }, [state.nodes, state.company.ceoId, selectedId]);

  const selected = index.byId.get(selectedId) ?? index.byId.get(state.company.ceoId) ?? state.nodes[0];
  const parent = selected ? index.parentOf(selected.id) : undefined;
  const directChildren = selected ? index.childrenOf(selected.id) : [];
  const stats = treeTypeCounts(state.nodes);
  const matchCount = countOrgMatches(state.nodes, search);

  if (!selected) {
    return (
      <div className="page">
        <EmptyState title="组织里还没有成员" description="请刷新页面或重置工作区后再试。" />
      </div>
    );
  }

  const isSelectedCeo = selected.type === 'ceo';
  const isSelectedLeaf = selected.type === 'employee';
  const caps = getEffectiveCapabilities(state, selected.id);
  const descendantIds = collectSubtreeIds(index, selected.id).filter((id) => id !== selected.id);
  const descendants = descendantIds.map((id) => index.byId.get(id)).filter((node): node is OrgNode => Boolean(node));
  const activeTaskCount = state.tasks.filter((task) => task.nodeId === selected.id && task.status !== 'queued' && isActiveStatus(task.status)).length;
  const selectedDutyFull =
    selected.unit ||
    (isSelectedCeo ? '负责整个公司的组织与经营' : isSelectedLeaf ? '完成上级安排的交付工作' : `负责${selected.department}的团队与交付`);
  const selectedDuty = summarizeDuty(selectedDutyFull, '', 96);
  const selectedScope = isSelectedCeo ? '全公司' : selected.department;
  const personalCount = (items: { scope: 'global' | 'personal'; ownerId: string | null }[]) =>
    items.filter((item) => item.scope === 'personal' && item.ownerId === selected.id).length;
  const capabilityEntries = [
    { label: 'Skill', count: caps.skills.length, personal: personalCount(caps.skills), path: null, Icon: Sparkles },
    { label: '知识', count: caps.knowledge.length, personal: personalCount(caps.knowledge), path: null, Icon: BookOpenText },
  ];

  const collapseAll = () => setCollapsed(new Set(state.nodes.map((node) => node.id)));
  const expandAll = () => setCollapsed(new Set());
  const toggleNode = (id: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submitNodeForm = async (
    mode: 'add' | 'edit',
    input: NodeFormInput,
  ) => {
    if (mode === 'edit') {
      const patch: Record<string, string> = {
        name: input.name,
        role: input.role,
        unit: input.unit,
      };
      if (input.department !== undefined) patch.department = input.department;
      const nextState = await patchNode(selected.id, patch);
      actions.updateState(nextState);
      actions.toast('成员信息已更新');
      return;
    }
    const knownIds = new Set(state.nodes.map((node) => node.id));
    const nextState = await createNode({ parentId: selected.id, ...input });
    const created = nextState.nodes.find((node) => !knownIds.has(node.id));
    actions.updateState(nextState);
    if (created) {
      setSelectedId(created.id);
      setCollapsed((previous) => {
        const next = new Set(previous);
        next.delete(selected.id);
        return next;
      });
      actions.toast(
        created.type === 'employee'
          ? `${created.name} 已加入${created.department || '团队'}`
          : `${created.name} 已就任${nodeTypeLabel[created.type]}，负责${created.department}`,
      );
    }
  };

  return (
    <div className="page page-org">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            组织架构
          </h1>
          <p className="page-sub">添加员工时部门可留空，首次为该员工添加下属时再设置。</p>
        </div>
      </header>

      <div className="org-layout">
        <section className="card tree-panel">
          <div className="tree-card-head">
            <div>
              <span className="eyebrow">组织树</span>
              <h2>{state.company.name}</h2>
            </div>
            <div className="tree-card-stats">
              <span><strong>{stats.total}</strong> 成员</span>
              <span><strong>{stats.departments}</strong> 部门</span>
              <span><strong>{stats.subdepartments}</strong> 子部门</span>
              <span><strong>{stats.employees}</strong> 员工</span>
            </div>
          </div>

          <div className="tree-toolbar">
            <div className="search-field">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索成员、职位、部门或职责"
                aria-label="搜索组织架构"
              />
              {search ? (
                <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label="清空搜索">
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <div className="tree-controls">
              <button type="button" className="btn btn-ghost btn-sm" onClick={expandAll}>
                <ChevronDown size={15} />
                全部展开
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={collapseAll}>
                <ChevronUp size={15} />
                全部收起
              </button>
            </div>
          </div>
          <div className="tree-caption">
            {search.trim() ? `${matchCount} 位成员匹配「${search.trim()}」` : '点击成员查看详情'}
          </div>

          <OrgTree
            nodes={state.nodes}
            selectedId={selected.id}
            query={search}
            collapsedIds={collapsed}
            onSelect={setSelectedId}
            onToggle={toggleNode}
          />
        </section>

        <aside className="card inspector" aria-label="成员详情">
          <div className="inspector-top">
            <span className="eyebrow">成员档案</span>
            <span className={`type-chip type-${selected.type}`}>{nodeTypeLabel[selected.type]}</span>
          </div>

          <div className="inspector-identity">
            <Avatar node={selected} size="xl" />
            <div className="inspector-name">
              <h2>{selected.name}</h2>
              <p>{selected.role}</p>
              <span className="unit-line" title={selectedDutyFull}>
                <span className="unit-label">职责</span>
                <span className="unit-text">{selectedDuty}</span>
              </span>
              {selected.type === 'lead' && parent?.department ? (
                <span className="unit-line"><span className="unit-label">所属</span>{parent.department}</span>
              ) : null}
              {selectedScope ? (
                <span className="unit-line"><span className="unit-label">{isSelectedLeaf ? '所属' : '负责'}</span>{selectedScope}</span>
              ) : null}
            </div>
          </div>

          <div className="inspector-statusline" aria-live="polite">
            <MemberStatus status={selected.status} />
          </div>

          <div className="inspector-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditOpen(true)}>
              <Pencil size={14} />
              编辑资料
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)}>
              <Plus size={15} />
              添加下属
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => actions.openGoal({ nodeId: selected.id })}
            >
              <Send size={14} />
              布置任务
            </button>
          </div>

          <div className="stat-triple">
            <div>
              <strong>{directChildren.length}</strong>
              <span>直属下属</span>
            </div>
            <div>
              <strong>{descendants.length}</strong>
              <span>团队规模</span>
            </div>
            <div>
              <strong>{activeTaskCount}</strong>
              <span>执行中任务</span>
            </div>
          </div>

          <section className="inspector-section capability-section">
            <div className="section-heading">
              <div>
                <h3>能力配置</h3>
              </div>
              <button type="button" className="text-button" onClick={() => setSkillsOpen(true)}>
                添加技能 <Plus size={14} />
              </button>
            </div>
            <div className="capability-links">
              {capabilityEntries.map(({ label, count, personal, path, Icon }) => (
                <button
                  type="button"
                  key={label}
                  className="capability-link"
                    onClick={() => path ? actions.navigate(path) : label === '知识' ? setKnowledgeOpen(true) : setSkillsOpen(true)}
                >
                  <span className="capability-link-icon"><Icon size={15} /></span>
                  <span className="capability-link-main">
                    <strong>{label}</strong>
                    <small>
                      {count > 0
                        ? `${count} 项可用${personal > 0 ? ` · 个人 ${personal}` : ''}`
                        : '尚未配置'}
                    </small>
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
          </section>

        </aside>
      </div>

      {skillsOpen && (
        <MemberSkills key={selected.id} state={state} node={selected} actions={actions} onClose={() => setSkillsOpen(false)} />
      )}
      {knowledgeOpen ? (
        <KnowledgeComposer
          key={selected.id}
          state={state}
          initialNodeId={selected.id}
          defaultScope="personal"
          onClose={() => setKnowledgeOpen(false)}
          onDone={(nextState, message) => {
            actions.updateState(nextState);
            actions.toast(message);
            setKnowledgeOpen(false);
          }}
        />
      ) : null}
      {addOpen ? (
        <NodeFormModal
          mode="add"
          parent={selected}
          onClose={() => setAddOpen(false)}
          onSubmit={(input) => submitNodeForm('add', input)}
        />
      ) : null}
      {editOpen ? (
        <NodeFormModal
          mode="edit"
          initial={selected}
          parent={parent}
          hasReports={directChildren.length > 0}
          onClose={() => setEditOpen(false)}
          onSubmit={(input) => submitNodeForm('edit', input)}
        />
      ) : null}
    </div>
  );
}

function NodeFormModal({
  mode,
  parent,
  initial,
  hasReports = false,
  onClose,
  onSubmit,
}: {
  mode: 'add' | 'edit';
  parent?: OrgNode;
  initial?: OrgNode;
  hasReports?: boolean;
  onClose: () => void;
  onSubmit: (input: NodeFormInput) => Promise<void>;
}) {
  const [name, setName] = useState(mode === 'edit' && initial ? initial.name : '');
  const [role, setRole] = useState(mode === 'edit' && initial ? initial.role : '');
  const originalDepartment = initial && initial.type !== 'employee' ? initial.department : '';
  const [department, setDepartment] = useState(originalDepartment);
  const [unit, setUnit] = useState(mode === 'edit' && initial ? initial.unit : '');
  const [parentDepartment, setParentDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editingNode = mode === 'edit' ? initial : undefined;
  const isEdit = Boolean(editingNode);
  const needsParentDepartment = !isEdit && parent?.type === 'employee';
  const showDepartmentField = !needsParentDepartment && editingNode?.type !== 'ceo';
  const departmentFieldLabel = parent?.type === 'ceo' ? '负责部门' : '负责子部门';
  const inherited = parent?.type === 'dept' || parent?.type === 'lead' ? parent.department : '';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !role.trim()) {
      setError('请填写成员姓名和职位。');
      return;
    }
    if (needsParentDepartment && !parentDepartment.trim()) {
      setError(`请先填写 ${parent.name} 负责的部门。`);
      return;
    }
    if (showDepartmentField && hasReports && !department.trim()) {
      setError('已有下属，不能清空负责部门。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload: NodeFormInput = { name: name.trim(), role: role.trim(), unit: unit.trim() };
      if (needsParentDepartment) payload.parentDepartment = parentDepartment.trim();
      if (showDepartmentField && department.trim() !== originalDepartment) {
        payload.department = department.trim();
        if (!isEdit && parent?.type !== 'ceo') payload.appointment = 'subdepartment';
      }
      await onSubmit(payload);
      onClose();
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
      title={editingNode ? '编辑成员资料' : `添加下属${parent ? `到 ${parent.name}` : ''}`}
      subtitle={
        needsParentDepartment
          ? `先为 ${parent.name} 设置负责的部门，新员工将自动加入该部门。`
          : inherited
            ? `所属部门为「${inherited}」，由上级决定。`
            : isEdit
              ? '修改成员资料，不会影响历史任务。'
              : '员工直属 CEO，首次带下属时再设置部门即可。'
      }
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="node-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? '保存中…' : isEdit ? '保存修改' : '添加到团队'}
          </button>
        </>
      }
    >
      <form id="node-form" className="form-stack" onSubmit={handleSubmit}>
        {needsParentDepartment ? (
          <label className="field">
            <span>{parent.name} 负责的{parent.department ? '子部门' : '部门'} <small>必填</small></span>
            <input
              type="text"
              value={parentDepartment}
              onChange={(event) => setParentDepartment(event.target.value)}
              placeholder={parent.department ? '例如：视觉设计组' : '例如：产品部'}
              maxLength={60}
              required
              autoFocus
            />
            {parent.department ? <small className="field-help">新子部门归属「{parent.department}」。</small> : null}
          </label>
        ) : null}
        <div className="form-row">
          <label className="field">
            <span>姓名</span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：沈知白"
              maxLength={24}
              required
              autoFocus={!needsParentDepartment}
            />
          </label>
          <label className="field">
            <span>职位</span>
            <input
              type="text"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              placeholder="例如：增长负责人"
              maxLength={30}
              required
            />
          </label>
        </div>
        {showDepartmentField ? (
          <label className="field">
            <span>{departmentFieldLabel} <small>{hasReports ? '必填' : '可选'}</small></span>
            <input
              type="text"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              placeholder={departmentFieldLabel === '负责部门' ? '例如：商业化部' : '例如：视觉设计组'}
              maxLength={60}
              required={hasReports}
            />
            <small className="field-help">
              {hasReports ? '更名后，直属员工的所属部门将同步更新。' : '填写后，该成员将担任负责人。普通员工留空即可。'}
            </small>
          </label>
        ) : null}
        <label className="field prompt-field">
          <span>职责 / 系统提示词 <small>可选</small></span>
          <textarea
            className="prompt-textarea"
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
            placeholder="写下这位成员是谁、能做什么、如何工作与交付。例如：你是 Hurricane 的产品设计师，负责把需求转成清晰可实现的界面方案；先澄清场景，再给出信息架构、关键流程和可验收的交付说明。"
            maxLength={8000}
            rows={8}
          />
          <div className="prompt-meta">
            <small className="field-help">
              可作为这位成员的职责说明与系统提示词：定义他能做什么、如何拆解任务、交付标准与边界。员工处理任务时会参考这些内容。
            </small>
            <small className="prompt-count">{unit.length.toLocaleString('zh-CN')} / 8,000</small>
          </div>
        </label>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
