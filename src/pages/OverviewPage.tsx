import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, ArrowUpRight, Building2, ListTodo, Send, Target, Users } from 'lucide-react';
import type { AppState, Task } from '../types';
import type { AppActions } from '../lib/actions';
import { Avatar, EmptyState, ProgressBar, TaskStatusBadge } from '../components/ui';
import { OrganizationModal } from '../components/OrganizationModal';
import { buildOrgIndex, departmentGroups } from '../lib/org';
import { isActiveStatus } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
}

function rootProgress(tasks: Task[], root: Task): { percent: number; complete: number; total: number } {
  const all = tasks.filter((task) => task.rootId === root.id);
  const total = all.length;
  const complete = all.filter((task) => task.status === 'done').length;
  if (root.status === 'done') return { percent: 100, complete: total, total };
  return { percent: total === 0 ? 0 : (complete / total) * 100, complete, total };
}

export function OverviewPage({ state, actions }: PageProps) {
  const [organizationOpen, setOrganizationOpen] = useState(false);
  const org = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const rootTasks = useMemo(
    () =>
      state.tasks
        .filter((task) => !task.parentId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.tasks],
  );
  const activeRoots = rootTasks.filter((task) => isActiveStatus(task.status));
  const departments = departmentGroups(state.nodes);
  const rootMember = state.nodes.find((node) => !node.parentId) ?? state.nodes[0];
  const workingCount = state.nodes.filter((node) => node.status === 'working').length;
  const engine = state.providers.find((provider) => provider.id === state.organization.defaultProviderId);

  if (!rootMember) return null;

  return (
    <div className="page page-overview page-overview-simple">
      <header className="page-head">
        <div>
          <h1 className="page-title">{state.organization.name}</h1>
          <p className="page-sub">{state.organization.tagline || '把目标交给团队，逐级拆解，按时汇报。'}</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setOrganizationOpen(true)}>
            <Building2 size={15} />
            组织信息
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/org')}>
            <Users size={15} />
            组织架构
          </button>
        </div>
      </header>

      <section className="card ov-intro" aria-label="组织简介">
        <div className="ov-intro-copy">
          <span className="eyebrow">组织简介</span>
          <h2>一个由 AI 成员组成的组织。</h2>
          <p>
            成员可以直接处理任务，也可以请下属协作；任务从根成员逐级拆解，完成后逐级汇总。
          </p>
        </div>
        <dl className="ov-meta">
          <div>
            <dt>首选 Agent</dt>
            <dd>{engine?.name ?? '未检测到'}</dd>
          </div>
          <div>
            <dt>部门</dt>
            <dd>{departments.length} 个</dd>
          </div>
          <div>
            <dt>成员总数</dt>
            <dd>{state.nodes.length} 人</dd>
          </div>
        </dl>
      </section>

      <section className="stat-grid ov-stat-grid" aria-label="组织概况">
        <div className="card stat-card stat-blue">
          <div className="stat-card-top">
            <span className="stat-icon"><Building2 size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">部门</span>
          </div>
          <strong className="stat-value">{departments.length}</strong>
          <span className="stat-sub">按成员所属部门统计</span>
        </div>
        <div className="card stat-card stat-lime">
          <div className="stat-card-top">
            <span className="stat-icon"><Users size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">成员</span>
          </div>
          <strong className="stat-value">{state.nodes.length}</strong>
          <span className="stat-sub">
            {workingCount > 0 ? `${workingCount} 位忙碌 · ${state.nodes.length - workingCount} 位空闲` : '全员空闲'}
          </span>
        </div>
        <div className="card stat-card stat-amber">
          <div className="stat-card-top">
            <span className="stat-icon"><Target size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">运行中任务</span>
          </div>
          <strong className="stat-value">{activeRoots.length}</strong>
          <span className="stat-sub">{activeRoots.length > 0 ? '正在处理任务' : '全员空闲'}</span>
        </div>
      </section>

      <section className="card ov-section">
        <div className="panel-head">
          <div>
            <h2>部门</h2>
            <p className="ov-section-sub">按成员资料里的部门字段统计。</p>
          </div>
          <button type="button" className="text-button" onClick={() => actions.navigate('/org')}>
            查看组织架构 <ArrowUpRight size={14} />
          </button>
        </div>
        {departments.length === 0 ? (
          <div className="ov-empty">
            <EmptyState
              icon={Building2}
              title="还没有部门"
              description="编辑成员资料，填写部门字段即可把成员归到部门。"
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => actions.navigate('/org')}>
                  <Users size={15} />
                  去组织架构
                </button>
              }
            />
          </div>
        ) : (
          <div className="ov-dept-grid">
            {departments.map(({ name, members }) => (
              <button
                type="button"
                className="ov-dept-card"
                key={name}
                onClick={() => actions.navigate('/org')}
              >
                <span className="ov-dept-head">
                  <Avatar node={members[0]} size="md" />
                  <span>
                    <strong>{name}</strong>
                    <small>{members[0].name} 等 {members.length} 位成员</small>
                  </span>
                </span>
                <span className="ov-dept-count">
                  <strong>{members.length}</strong>
                  <span>位成员</span>
                </span>
                <span className="ov-dept-foot">
                  {members.slice(0, 4).map((member) => member.name).join('、')}
                  {members.length > 4 ? ' …' : ''}
                </span>
                <ArrowRight size={14} className="ov-dept-arrow" />
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card ov-section">
        <div className="panel-head">
          <div>
            <h2>正在运行的任务</h2>
            <p className="ov-section-sub">从负责人到执行成员的任务链路，点击查看详情。</p>
          </div>
          <button type="button" className="text-button" onClick={() => actions.navigate('/tasks')}>
            全部任务 <ArrowUpRight size={14} />
          </button>
        </div>
        {activeRoots.length === 0 ? (
          <div className="ov-empty">
            <EmptyState
              icon={ListTodo}
              title="没有正在运行的任务"
              description="给员工发消息，查看回复和协作记录。"
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => actions.openGoal()}>
                  <Send size={15} />
                  布置任务
                </button>
              }
            />
          </div>
        ) : (
          <div className="ov-task-list">
            {activeRoots.slice(0, 6).map((root) => {
              const progress = rootProgress(state.tasks, root);
              const owner = org.byId.get(root.nodeId) ?? rootMember;
              return (
                <button
                  type="button"
                  key={root.id}
                  className="ov-task-row"
                  onClick={() => actions.navigate(`/tasks/${root.id}`)}
                >
                  <span className="ov-task-main">
                    <span className="ov-task-title">
                      <strong>{root.title}</strong>
                      <TaskStatusBadge status={root.status} />
                    </span>
                    <span className="ov-task-owner">
                      <Avatar node={owner} size="xs" />
                      {owner.name} · {owner.role}
                    </span>
                    <span className="ov-task-progress">
                      <ProgressBar
                        value={progress.percent}
                        tone={root.status === 'failed' ? 'red' : 'lime'}
                      />
                      <span>{progress.complete} / {progress.total} 节点完成</span>
                    </span>
                  </span>
                  <ArrowRight size={15} />
                </button>
              );
            })}
          </div>
        )}
      </section>
      {organizationOpen ? (
        <OrganizationModal
          state={state}
          onClose={() => setOrganizationOpen(false)}
          onSaved={(nextState) => {
            actions.updateState(nextState);
            setOrganizationOpen(false);
            actions.toast('组织信息已更新');
          }}
        />
      ) : null}
    </div>
  );
}
