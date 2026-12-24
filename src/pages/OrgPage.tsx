import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BookOpenText,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plug,
  Plus,
  Search,
  Send,
  Sparkles,
  SquareTerminal,
  Users,
  X,
} from 'lucide-react';
import type { AppState, OrgNode } from '../types';
import type { AppActions } from '../lib/actions';
import { OrgTree } from '../components/OrgTree';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState } from '../components/ui';
import { buildOrgIndex, collectSubtreeIds, countOrgMatches, treeTypeCounts } from '../lib/org';
import { capabilityLabels, capabilityTotal, getEffectiveCapabilities } from '../lib/capabilities';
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

function departmentFieldHint(isEdit: boolean, editingType: OrgNode['type'] | undefined, parentIsCeo: boolean): string {
  if (isEdit) {
    return editingType === 'lead'
      ? '子部门归属当前上级，可继续加下属。'
      : '一级部门向 CEO 汇报，可继续设子部门。';
  }
  return parentIsCeo
    ? '该成员将担任一级部门负责人。'
    : '新子部门归当前负责人管理。';
}

export function OrgPage({ state, actions }: PageProps) {
  const index = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const [selectedId, setSelectedId] = useState(state.company.ceoId);
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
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
  const activeTaskCount = state.tasks.filter((task) => task.nodeId === selected.id && isActiveStatus(task.status)).length;
  const selectedDutyFull =
    selected.unit ||
    (isSelectedCeo ? '负责整个公司的组织与经营' : isSelectedLeaf ? '完成上级安排的交付工作' : `负责${selected.department}的团队与交付`);
  const selectedDuty = summarizeDuty(selectedDutyFull, '', 96);
  const selectedScope = isSelectedCeo ? '全公司' : isSelectedLeaf ? '不负责部门' : selected.department || '待设部门';
  const personalCount = (items: { scope: 'global' | 'personal'; ownerId: string | null }[]) =>
    items.filter((item) => item.scope === 'personal' && item.ownerId === selected.id).length;
  const capabilityEntries = [
    { label: 'Skill', count: caps.skills.length, personal: personalCount(caps.skills), path: '/skills', Icon: Sparkles },
    { label: 'MCP', count: caps.mcp.length, personal: personalCount(caps.mcp), path: '/mcp', Icon: Plug },
    { label: 'CLI', count: caps.cli.length, personal: personalCount(caps.cli), path: '/cli', Icon: SquareTerminal },
    { label: '知识', count: caps.knowledge.length, personal: personalCount(caps.knowledge), path: '/knowledge', Icon: BookOpenText },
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
          ? `${created.name} 已加入 ${selected.name} 的团队`
          : `${created.name} 已就任${nodeTypeLabel[created.type]}，负责${created.department}`,
      );
    }
  };

  return (
    <div className="page page-org">
      <header className="page-head">
        <div>
          <h1 className="page-title">
            谁在负责，<span className="accent-serif">一目了然。</span>
          </h1>
          <p className="page-sub">CEO 负责公司，管理者负责部门，只有员工不负责部门。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-primary" onClick={() => actions.openGoal()}>
            <Send size={16} />
            布置任务
          </button>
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

          <footer className="tree-footer">
            <span><span className="legend-dot legend-lime" /> 在线成员</span>
            <span><span className="legend-dot legend-working" /> 正在执行任务</span>
          </footer>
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
              <span className="unit-line"><span className="unit-label">负责</span>{selectedScope}</span>
            </div>
          </div>

          <div className="inspector-statusline">
            <span className={`status-badge ${selected.status === 'working' ? 'tone-lime' : 'tone-neutral'}`}>
              <span className="status-dot" />
              {selected.status === 'working' ? '正在执行任务' : '在线待命'}
            </span>
            <span className="status-sep" />
            <span className="reporting">
              {parent ? (
                <button type="button" className="reporting-link" onClick={() => setSelectedId(parent.id)}>
                  汇报给 <Avatar node={parent} size="xs" /> {parent.name}
                </button>
              ) : (
                '直接向创始人汇报'
              )}
            </span>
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
              <span className="helper-text">全局共享 · 个人专属</span>
            </div>
            <div className="capability-links">
              {capabilityEntries.map(({ label, count, personal, path, Icon }) => (
                <button
                  type="button"
                  key={label}
                  className="capability-link"
                  onClick={() => actions.navigate(path)}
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

          {descendants.length > 0 ? (
            <section className="inspector-section team-ability-section">
              <div className="section-heading">
                <div>
                  <h3>下属能力 <span className="count-pill">{descendants.length}</span></h3>
                </div>
                <button type="button" className="text-button" onClick={() => setAddOpen(true)}>
                  添加下属 <Plus size={14} />
                </button>
              </div>
              <p className="helper-text">按 Skill、MCP、CLI 快速判断谁能承接任务。</p>
              <div className="team-ability-list">
                {descendants.map((member) => {
                  const memberCaps = getEffectiveCapabilities(state, member.id);
                  const labels = capabilityLabels(memberCaps);
                  return (
                    <button
                      type="button"
                      key={member.id}
                      className="team-ability-row"
                      onClick={() => setSelectedId(member.id)}
                    >
                      <Avatar node={member} size="xs" />
                      <span className="team-ability-main">
                        <strong>{member.name}<small>{member.role}</small></strong>
                        <span className="team-ability-tags">
                          {labels.length > 0 ? labels.slice(0, 4).map((label, labelIndex) => (
                            <span className="team-ability-tag" key={`${member.id}-${label}-${labelIndex}`}>{label}</span>
                          )) : <span className="team-ability-tag is-empty">暂无工具</span>}
                          {labels.length > 4 ? <span className="team-ability-more">+{labels.length - 4}</span> : null}
                        </span>
                      </span>
                      <span className="team-ability-total" title="可用能力总数">{capabilityTotal(memberCaps)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

        </aside>
      </div>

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
  onClose,
  onSubmit,
}: {
  mode: 'add' | 'edit';
  parent?: OrgNode;
  initial?: OrgNode;
  onClose: () => void;
  onSubmit: (input: NodeFormInput) => Promise<void>;
}) {
  const [name, setName] = useState(mode === 'edit' && initial ? initial.name : '');
  const [role, setRole] = useState(mode === 'edit' && initial ? initial.role : '');
  const [department, setDepartment] = useState(mode === 'edit' && initial ? initial.department : '');
  const [unit, setUnit] = useState(mode === 'edit' && initial ? initial.unit : '');
  const [appointment, setAppointment] = useState<'employee' | 'subdepartment'>('employee');
  const [parentDepartment, setParentDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editingNode = mode === 'edit' ? initial : undefined;
  const isEdit = Boolean(editingNode);
  const parentIsCeo = !isEdit && parent?.type === 'ceo';
  const parentIsLeaf = !isEdit && parent?.type === 'employee';
  const parentIsManager = Boolean(parent && !parentIsCeo && parent.type !== 'employee');
  const showDepartmentField = isEdit
    ? editingNode?.type === 'dept' || editingNode?.type === 'lead'
    : parentIsCeo || (parentIsManager && appointment === 'subdepartment');
  const departmentFieldLabel = isEdit
    ? editingNode?.type === 'lead'
      ? '负责子部门'
      : '负责部门'
    : parentIsCeo
      ? '负责部门'
      : '负责子部门';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !role.trim()) {
      setError('请填写成员姓名和职位。');
      return;
    }
    if (!isEdit && parentIsCeo && !department.trim()) {
      setError('请填写这位部门负责人管理的部门名称。');
      return;
    }
    if (!isEdit && parentIsManager && appointment === 'subdepartment' && !department.trim()) {
      setError('请填写新子部门的名称。');
      return;
    }
    if (!isEdit && parentIsLeaf && !parentDepartment.trim()) {
      setError(`请填写 ${parent?.name ?? '这位成员'} 负责的子部门名称。`);
      return;
    }
    if (isEdit && showDepartmentField && !department.trim()) {
      setError('负责部门不能为空。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const payload: NodeFormInput = { name: name.trim(), role: role.trim(), unit: unit.trim() };
      if (isEdit) {
        if (showDepartmentField) payload.department = department.trim();
      } else if (parentIsCeo) {
        payload.department = department.trim();
      } else if (parent) {
        payload.appointment = appointment;
        if (appointment === 'subdepartment') payload.department = department.trim();
        if (parentIsLeaf) payload.parentDepartment = parentDepartment.trim();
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
        isEdit
          ? '修改成员资料，不会影响历史任务与汇报。'
          : parentIsCeo
            ? '每位直属下属负责一个一级部门，部门下可继续拆分。'
            : parentIsLeaf
              ? `添加后，${parent?.name} 将转为管理者，负责下面的子部门。`
              : '新增一位员工，或设置一位子部门负责人。'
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
              autoFocus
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
        {!isEdit && parentIsCeo ? (
          <div className="form-note">
            <span>组织规则</span>
            <strong>直属下属即一级部门负责人</strong>
            <small>一人对应一个部门，部门可继续拆分子部门。</small>
          </div>
        ) : null}
        {!isEdit && parentIsManager ? (
          <div className="field">
            <span>新增身份</span>
            <div className="scope-options" role="radiogroup" aria-label="新增成员身份">
              <label className={`scope-option ${appointment === 'employee' ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="appointment"
                  value="employee"
                  checked={appointment === 'employee'}
                  onChange={() => setAppointment('employee')}
                />
                <span className="scope-option-icon"><Users size={18} /></span>
                <span className="scope-option-copy">
                  <strong>员工</strong>
                  <small>不负责部门</small>
                </span>
                {appointment === 'employee' ? <Check size={16} /> : null}
              </label>
              <label className={`scope-option ${appointment === 'subdepartment' ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="appointment"
                  value="subdepartment"
                  checked={appointment === 'subdepartment'}
                  onChange={() => setAppointment('subdepartment')}
                />
                <span className="scope-option-icon"><Building2 size={18} /></span>
                <span className="scope-option-copy">
                  <strong>子部门负责人</strong>
                  <small>负责新子部门，可继续设下属</small>
                </span>
                {appointment === 'subdepartment' ? <Check size={16} /> : null}
              </label>
            </div>
          </div>
        ) : null}
        {!isEdit && parentIsLeaf ? (
          <>
            <div className="form-note">
              <span>负责人变更</span>
              <strong>{parent?.name} 将转为管理者</strong>
              <small>添加后，这位成员会负责下面的子部门。</small>
            </div>
            <label className="field">
              <span>{parent?.name} 负责的子部门 <small>必填</small></span>
              <input
                type="text"
                value={parentDepartment}
                onChange={(event) => setParentDepartment(event.target.value)}
                placeholder="例如：视觉设计组"
                maxLength={40}
              />
            </label>
          </>
        ) : null}
        {showDepartmentField ? (
          <label className="field">
            <span>{departmentFieldLabel} <small>必填</small></span>
            <input
              type="text"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              placeholder={departmentFieldLabel === '负责部门' ? '例如：商业化部' : '例如：视觉设计组'}
              maxLength={40}
            />
            <small className="field-help">
              {departmentFieldHint(isEdit, editingNode?.type, parentIsCeo)}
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
              可作为这位成员的职责说明与系统提示词：定义他能做什么、如何拆解任务、交付标准与边界。内容会随任务传给下属。
            </small>
            <small className="prompt-count">{unit.length.toLocaleString('zh-CN')} / 8,000</small>
          </div>
        </label>
        {editingNode ? (
          <div className="form-note">
            <span>成员类型</span>
            <strong>{editingNode ? nodeTypeLabel[editingNode.type] : ''}</strong>
            <small>
              {editingNode.type === 'ceo'
                ? 'CEO 负责公司，不单独设部门。'
                : editingNode.type === 'employee'
                  ? '员工不负责部门；添加下属后会转为负责人。'
                  : '可直接修改负责部门。'}
            </small>
          </div>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
