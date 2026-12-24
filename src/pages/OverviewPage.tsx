import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, ArrowUpRight, Building2, ListTodo, Send, Target, Users } from 'lucide-react';
import type { AppState, Task } from '../types';
import type { AppActions } from '../lib/actions';
import { Avatar, EmptyState, ProgressBar, TaskStatusBadge } from '../components/ui';
import { CompanyModal } from '../components/CompanyModal';
import { buildOrgIndex, collectSubtreeIds, treeTypeCounts } from '../lib/org';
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
  const [companyOpen, setCompanyOpen] = useState(false);
  const org = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const rootTasks = useMemo(
    () =>
      state.tasks
        .filter((task) => !task.parentId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.tasks],
  );
  const activeRoots = rootTasks.filter((task) => isActiveStatus(task.status));
  const departments = state.nodes.filter((node) => node.type === 'dept');
  const ceo = org.byId.get(state.company.ceoId) ?? state.nodes[0];
  const stats = treeTypeCounts(state.nodes);
  const engine = state.providers.find((provider) => provider.id === state.company.defaultProviderId);

  if (!ceo) return null;

  const departmentRows = departments.map((department) => {
    const ids = collectSubtreeIds(org, department.id);
    const children = org.childrenOf(department.id);
    return {
      department,
      members: ids.length,
      subdepartments: children.filter((child) => child.type === 'lead').length,
      directEmployees: children.filter((child) => child.type === 'employee').length,
    };
  });

  return (
    <div className="page page-overview page-overview-simple">
      <header className="page-head">
        <div>
          <h1 className="page-title">{state.company.name}</h1>
          <p className="page-sub">{state.company.tagline || '把目标交给团队，逐级拆解，按时汇报。'}</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setCompanyOpen(true)}>
            <Building2 size={15} />
            公司信息
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => actions.navigate('/org')}>
            <Users size={15} />
            组织架构
          </button>
          <button type="button" className="btn btn-primary" onClick={() => actions.openGoal()}>
            <Send size={15} />
            布置任务
          </button>
        </div>
      </header>

      <section className="card ov-intro" aria-label="公司简介">
        <div className="ov-intro-copy">
          <span className="eyebrow">公司简介</span>
          <h2>一家由 AI 员工组成的公司。</h2>
          <p>
            CEO 接收目标，逐级分派给部门与员工；完成后再一层层汇总。现在由
            <strong> {ceo.name}</strong> 负责整个公司的组织与经营。
          </p>
        </div>
        <dl className="ov-meta">
          <div>
            <dt>执行引擎</dt>
            <dd>{engine?.name ?? '未配置'}</dd>
          </div>
          <div>
            <dt>公司负责人</dt>
            <dd>{ceo.name}</dd>
          </div>
          <div>
            <dt>成员总数</dt>
            <dd>{stats.total} 人</dd>
          </div>
        </dl>
      </section>

      <section className="stat-grid ov-stat-grid" aria-label="公司概况">
        <div className="card stat-card stat-blue">
          <div className="stat-card-top">
            <span className="stat-icon"><Building2 size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">部门</span>
          </div>
          <strong className="stat-value">{departments.length}</strong>
          <span className="stat-sub">
            {stats.departments} 个一级部门 · {stats.subdepartments} 个子部门
          </span>
        </div>
        <div className="card stat-card stat-lime">
          <div className="stat-card-top">
            <span className="stat-icon"><Users size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">成员</span>
          </div>
          <strong className="stat-value">{stats.total}</strong>
          <span className="stat-sub">{stats.employees} 位员工 · {stats.subdepartments} 位子部门负责人</span>
        </div>
        <div className="card stat-card stat-amber">
          <div className="stat-card-top">
            <span className="stat-icon"><Target size={17} strokeWidth={1.8} /></span>
            <span className="stat-label">运行中任务</span>
          </div>
          <strong className="stat-value">{activeRoots.length}</strong>
          <span className="stat-sub">{activeRoots.length > 0 ? '正在逐级拆解与执行' : '当前待命'}</span>
        </div>
      </section>

      <section className="card ov-section">
        <div className="panel-head">
          <div>
            <h2>部门</h2>
            <p className="ov-section-sub">每个一级部门共有多少成员（含负责人）。</p>
          </div>
          <button type="button" className="text-button" onClick={() => actions.navigate('/org')}>
            查看组织架构 <ArrowUpRight size={14} />
          </button>
        </div>
        {departmentRows.length === 0 ? (
          <div className="ov-empty">
            <EmptyState
              icon={Building2}
              title="还没有部门"
              description="先为 CEO 添加一位负责人，再继续组建团队。"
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
            {departmentRows.map(({ department, members, subdepartments, directEmployees }) => (
              <button
                type="button"
                className="ov-dept-card"
                key={department.id}
                onClick={() => actions.navigate('/org')}
              >
                <span className="ov-dept-head">
                  <Avatar node={department} size="md" />
                  <span>
                    <strong>{department.department || department.role}</strong>
                    <small>负责人 {department.name}</small>
                  </span>
                </span>
                <span className="ov-dept-count">
                  <strong>{members}</strong>
                  <span>位成员</span>
                </span>
                <span className="ov-dept-foot">
                  {subdepartments > 0 ? `${subdepartments} 个小组` : '扁平团队'}
                  {directEmployees > 0 ? ` · ${directEmployees} 位直属员工` : ''}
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
              description="布置一个任务，任务会自动按组织架构拆解并逐级汇报。"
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
              const owner = org.byId.get(root.nodeId) ?? ceo;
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
      {companyOpen ? (
        <CompanyModal
          state={state}
          onClose={() => setCompanyOpen(false)}
          onSaved={(nextState) => {
            actions.updateState(nextState);
            setCompanyOpen(false);
            actions.toast('公司信息已更新');
          }}
        />
      ) : null}
    </div>
  );
}
