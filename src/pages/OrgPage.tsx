import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BookOpenText,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plug,
  Plus,
  Search,
  Sparkles,
  SquareTerminal,
  X,
} from 'lucide-react';
import type { AppState, OrgNode, Task, TaskStatus } from '../types';
import type { AppActions } from '../lib/actions';
import { MemberSkills } from '../components/MemberSkills';
import { KnowledgeComposer } from './KnowledgePage';
import { OrgTree } from '../components/OrgTree';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, MarkdownText, MemberStatus } from '../components/ui';
import { buildOrgIndex, collectSubtreeIds, countOrgMatches, departmentGroups } from '../lib/org';
import { getEffectiveCapabilities } from '../lib/capabilities';
import { createNode, patchNode, reparentNode as reparentNodeApi } from '../lib/api';
import { isActiveStatus, summarizeDuty, taskStatusMeta } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

type NodeFormInput = {
  name: string;
  role: string;
  unit: string;
  department: string;
};

function rootMemberOf(state: AppState): OrgNode | undefined {
  return state.nodes.find((node) => !node.parentId) ?? state.nodes[0];
}

export function OrgPage({ state, actions }: PageProps) {
  const index = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const rootMember = rootMemberOf(state);
  const [selectedId, setSelectedId] = useState(rootMember?.id ?? '');
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fallbackId = rootMember?.id ?? '';
  useEffect(() => {
    if (!state.nodes.some((node) => node.id === selectedId)) setSelectedId(fallbackId);
  }, [state.nodes, fallbackId, selectedId]);

  const selected = index.byId.get(selectedId) ?? index.byId.get(fallbackId) ?? state.nodes[0];
  const parent = selected ? index.parentOf(selected.id) : undefined;
  const directChildren = selected ? index.childrenOf(selected.id) : [];
  const departments = useMemo(() => departmentGroups(state.nodes), [state.nodes]);
  const workingCount = state.nodes.filter((node) => node.status === 'working').length;
  const matchCount = countOrgMatches(state.nodes, search);
  const busyNode = busyId ? index.byId.get(busyId) : undefined;

  if (!selected) {
    return (
      <div className="page">
        <EmptyState title="组织里还没有成员" description="请刷新页面或重置工作区后再试。" />
      </div>
    );
  }

  const caps = getEffectiveCapabilities(state, selected.id);
  const descendantIds = collectSubtreeIds(index, selected.id).filter((id) => id !== selected.id);
  const descendants = descendantIds.map((id) => index.byId.get(id)).filter((node): node is OrgNode => Boolean(node));
  const activeTaskCount = state.tasks.filter((task) => task.nodeId === selected.id && isActiveStatus(task.status)).length;
  const selectedDutyFull = selected.unit || '还没有填写职责 / 系统提示词';
  const selectedDuty = summarizeDuty(selectedDutyFull, '', 96);
  const personalCount = (items: { scope: 'global' | 'personal'; ownerId: string | null }[]) =>
    items.filter((item) => item.scope === 'personal' && item.ownerId === selected.id).length;
  const capabilityEntries = [
    { label: 'Skill', count: caps.skills.length, personal: personalCount(caps.skills), path: null, Icon: Sparkles },
    { label: 'MCP', count: caps.mcp.length, personal: 0, path: '/mcp', Icon: Plug },
    { label: 'CLI', count: caps.cli.length, personal: 0, path: '/cli', Icon: SquareTerminal },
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

  const submitNodeForm = async (mode: 'add' | 'edit', input: NodeFormInput) => {
    if (mode === 'edit') {
      const nextState = await patchNode(selected.id, input);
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
      actions.toast(`${created.name} 已加入组织`);
    }
  };

  const reparent = async (childId: string, parentId: string) => {
    try {
      const nextState = await reparentNodeApi(childId, parentId);
      actions.updateState(nextState);
      const child = nextState.nodes.find((node) => node.id === childId);
      const boss = nextState.nodes.find((node) => node.id === parentId);
      setCollapsed((previous) => {
        const next = new Set(previous);
        next.delete(parentId);
        return next;
      });
      actions.toast(`${child?.name ?? '成员'} 已挂靠到 ${boss?.name ?? '新上级'} 下`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '调整挂靠失败，请重试。', 'error');
    }
  };

  return (
    <div className="page page-org">
      <header className="page-head">
        <div>
          <h1 className="page-title">组织架构</h1>
          <p className="page-sub">所有成员共用一套成员能力。拖动成员左侧的手柄，可以调整他在组织里的挂靠位置。</p>
        </div>
      </header>

      <div className="org-layout">
        <section className="card tree-panel">
          <div className="tree-card-head">
            <div>
              <span className="eyebrow">组织树</span>
              <h2>{state.organization.name}</h2>
            </div>
            <div className="tree-card-stats">
              <span><strong>{state.nodes.length}</strong> 成员</span>
              <span><strong>{departments.length}</strong> 部门</span>
              <span><strong>{workingCount}</strong> 忙碌</span>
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
            {search.trim() ? `${matchCount} 位成员匹配「${search.trim()}」` : '拖动手柄调整挂靠，点击成员查看详情'}
          </div>

          <OrgTree
            nodes={state.nodes}
            selectedId={selected.id}
            query={search}
            collapsedIds={collapsed}
            onSelect={setSelectedId}
            onToggle={toggleNode}
            onAssign={(id) => actions.openGoal({ nodeId: id })}
            onReparent={reparent}
            onShowBusy={setBusyId}
          />
        </section>

        <aside className="card inspector" aria-label="成员详情">
          <div className="inspector-top">
            <span className="eyebrow">成员档案</span>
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
              <span className="unit-line">
                <span className="unit-label">部门</span>
                {selected.department || '未设置'}
              </span>
            </div>
          </div>

          <div className="inspector-statusline" aria-live="polite">
            <MemberStatus
              status={selected.status}
              onClick={selected.status === 'working' ? () => setBusyId(selected.id) : undefined}
              label={selected.status === 'working' ? `查看 ${selected.name} 在做什么` : undefined}
            />
            {parent ? <span className="report-target">汇报给 {parent.name}</span> : null}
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
          onClose={() => setEditOpen(false)}
          onSubmit={(input) => submitNodeForm('edit', input)}
        />
      ) : null}
      {busyNode ? <BusyDialog node={busyNode} state={state} onClose={() => setBusyId(null)} /> : null}
    </div>
  );
}

function BusyDialog({ node, state, onClose }: { node: OrgNode; state: AppState; onClose: () => void }) {
  const tasks = state.tasks
    .filter((task) => task.nodeId === node.id && isActiveStatus(task.status))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <Modal
      open
      onClose={onClose}
      title={`${node.name} 正在做什么`}
      subtitle="这里是成员当前忙碌任务的对话与输入信息。"
      size="lg"
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>关闭</button>}
    >
      {tasks.length === 0 ? (
        <p className="busy-empty">这位成员当前没有进行中的任务。</p>
      ) : (
        <div className="busy-tasks">
          {tasks.map((task) => (
            <BusyTask key={task.id} task={task} node={node} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function BusyTask({ task, node }: { task: Task; node: OrgNode }) {
  const messages = task.messages?.length
    ? task.messages
    : [
        { role: 'user' as const, content: task.brief, createdAt: task.createdAt },
        ...(task.result ? [{ role: 'assistant' as const, content: task.result, createdAt: task.completedAt ?? task.createdAt }] : []),
      ];

  return (
    <section className="busy-task">
      <div className="busy-task-head">
        <span className={`status-badge tone-${taskStatusMeta[task.status as TaskStatus].tone}`}>
          {taskStatusMeta[task.status as TaskStatus].label}
        </span>
        <strong>{task.title}</strong>
      </div>
      <div className="busy-thread">
        {messages.map((message, index) => message.role === 'user' ? (
          <div className="chat-question" key={`${message.createdAt}-${index}`}>{message.content}</div>
        ) : (
          <div className="chat-reply" key={`${message.createdAt}-${index}`}>
            <Avatar node={node} size="sm" />
            <div>
              <strong>{node.name}</strong>
              <MarkdownText text={message.content} className="chat-answer" />
            </div>
          </div>
        ))}
        {isActiveStatus(task.status) ? (
          <div className="busy-progress">正在处理这条任务，完成后结果会回到这里。</div>
        ) : null}
      </div>
    </section>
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
  const [name, setName] = useState(initial?.name ?? '');
  const [role, setRole] = useState(initial?.role ?? '');
  const [department, setDepartment] = useState(initial?.department ?? parent?.department ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = mode === 'edit';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !role.trim()) {
      setError('请填写成员姓名和职位。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        name: name.trim(),
        role: role.trim(),
        department: department.trim(),
        unit: unit.trim(),
      });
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
      title={isEdit ? '编辑成员资料' : `添加成员${parent ? `到 ${parent.name} 下` : ''}`}
      subtitle={
        isEdit
          ? '所有员工都使用同一套成员能力，可以在这里修改所属部门与系统提示词。'
          : '新成员会成为当前成员的下属，所属部门可留空。'
      }
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="node-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? '保存中…' : isEdit ? '保存修改' : '添加成员'}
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
        <label className="field">
          <span>部门 <small>可选</small></span>
          <input
            type="text"
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
            placeholder="例如：商业化部"
            maxLength={60}
          />
          <small className="field-help">只用于组织架构里的部门归类，不会限制成员的职责。</small>
        </label>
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
