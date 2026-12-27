import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock,
  Layers,
  LoaderCircle,
  Send,
  Sparkles,
  Target,
  Users,
  Workflow,
} from 'lucide-react';
import type { AppState, Task } from '../types';
import type { AppActions } from '../lib/actions';
import { Avatar, EmptyState, ProgressBar, ReportText, TaskStatusBadge } from '../components/ui';
import { isActiveStatus, priorityMeta, relativeTime, taskStatusMeta } from '../lib/format';

interface PageProps {
  state: AppState;
  actions: AppActions;
  selectedRootId?: string;
}

interface TaskIndex {
  byId: Map<string, Task>;
  childrenOf: (id: string) => Task[];
  rootTasks: Task[];
}

function buildTaskIndex(tasks: Task[]): TaskIndex {
  const byId = new Map<string, Task>();
  const childMap = new Map<string, Task[]>();
  const rootTasks: Task[] = [];
  for (const task of tasks) {
    byId.set(task.id, task);
    if (!task.parentId) {
      rootTasks.push(task);
      continue;
    }
    const siblings = childMap.get(task.parentId) ?? [];
    siblings.push(task);
    childMap.set(task.parentId, siblings);
  }
  for (const siblings of childMap.values()) siblings.sort((a, b) => a.order - b.order);
  rootTasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { byId, childrenOf: (id) => childMap.get(id) ?? [], rootTasks };
}

function rootProgress(tasks: Task[], root: Task): { percent: number; complete: number; total: number } {
  const all = tasks.filter((task) => task.rootId === root.id);
  const complete = all.filter((task) => task.status === 'done').length;
  if (root.status === 'done') return { percent: 100, complete: all.length, total: all.length };
  return { percent: all.length === 0 ? 0 : (complete / all.length) * 100, complete, total: all.length };
}

function bottomLine(result: string | null): string {
  if (!result) return '';
  const paragraphs = result.trim().split(/\n{2,}/);
  const tail = paragraphs[paragraphs.length - 1] ?? '';
  const sentence = tail.split(/(?<=[。！？])/)[0] ?? tail;
  return sentence.length > 96 ? `${sentence.slice(0, 96)}…` : sentence;
}

function processingCopy(task: Task): { title: string; detail: string } {
  switch (task.status) {
    case 'queued':
      return { title: '等待执行', detail: '已收到任务。' };
    case 'planning':
      return { title: '正在思考', detail: '结合技能判断是否需要下属协助。' };
    case 'running':
      return { title: '正在执行', detail: '完成后会在对话里回复。' };
    case 'summarizing':
      return { title: '正在汇总', detail: '先整理下属的汇报，再向上呈报。' };
    default:
      return { title: '处理中', detail: '请稍候。' };
  }
}

export function TasksPage({ state, actions, selectedRootId }: PageProps) {
  const taskIndex = useMemo(() => buildTaskIndex(state.tasks), [state.tasks]);
  const nodeById = useMemo(() => new Map(state.nodes.map((node) => [node.id, node])), [state.nodes]);
  const rootTasks = taskIndex.rootTasks;
  const activeRoots = rootTasks.filter((task) => isActiveStatus(task.status));
  const activeTasks = state.tasks.filter((task) => isActiveStatus(task.status));
  const activeMemberCount = new Set(activeTasks.map((task) => task.nodeId)).size;
  const orderedRoots = useMemo(
    () =>
      [...rootTasks].sort((a, b) => {
        const activeDelta = Number(isActiveStatus(b.status)) - Number(isActiveStatus(a.status));
        return activeDelta || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [rootTasks],
  );
  const requestedRoot = selectedRootId ? taskIndex.byId.get(selectedRootId) : undefined;
  const activeRoot =
    requestedRoot && !requestedRoot.parentId ? requestedRoot : orderedRoots[0];

  const [selectedTaskId, setSelectedTaskId] = useState(activeRoot?.id ?? '');
  const [collapsedTasks, setCollapsedTasks] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelectedTaskId(activeRoot?.id ?? '');
    setCollapsedTasks(new Set());
  }, [activeRoot?.id]);

  const rootTaskList = useMemo(
    () => (activeRoot ? state.tasks.filter((task) => task.rootId === activeRoot.id) : []),
    [state.tasks, activeRoot],
  );

  if (rootTasks.length === 0) {
    return (
      <div className="page page-tasks">
        <header className="page-head">
          <div>
            <h1 className="page-title">任务中心</h1>
            <p className="page-sub">看所有在跑的任务、分配链路和每层的输入与输出。</p>
          </div>
        </header>
        <div className="card empty-page-card">
          <EmptyState
            icon={Target}
            title="还没有任务"
            description="发消息给员工，查看回复和协作过程。"
            action={
              <button type="button" className="btn btn-primary" onClick={() => actions.openGoal()}>
                <Sparkles size={16} />
                布置任务
              </button>
            }
          />
        </div>
      </div>
    );
  }

  if (!activeRoot) return null;

  const progress = rootProgress(rootTaskList, activeRoot);
  const selectedCandidate = taskIndex.byId.get(selectedTaskId);
  const selectedTask =
    selectedCandidate && selectedCandidate.rootId === activeRoot.id ? selectedCandidate : activeRoot;
  const selectedNode = nodeById.get(selectedTask.nodeId);
  const selectedChildren = taskIndex.childrenOf(selectedTask.id);

  const selectTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setCollapsedTasks((previous) => {
      const next = new Set(previous);
      let cursor = taskIndex.byId.get(taskId);
      while (cursor?.parentId) {
        next.delete(cursor.parentId);
        cursor = taskIndex.byId.get(cursor.parentId);
      }
      return next;
    });
  };

  const ancestors: Task[] = [];
  {
    let cursor = taskIndex.byId.get(selectedTask.parentId ?? '');
    while (cursor) {
      ancestors.unshift(cursor);
      cursor = taskIndex.byId.get(cursor.parentId ?? '');
    }
  }

  const expandAllTasks = () => setCollapsedTasks(new Set());
  const collapseAllTasks = () =>
    setCollapsedTasks(new Set(rootTaskList.filter((task) => taskIndex.childrenOf(task.id).length > 0).map((task) => task.id)));

  const toggleTask = (taskId: string) => {
    setCollapsedTasks((previous) => {
      const next = new Set(previous);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const phase =
    activeRoot.status === 'queued'
      ? 0
      : activeRoot.status === 'planning'
        ? 1
        : activeRoot.status === 'running'
          ? 2
          : activeRoot.status === 'summarizing'
            ? 3
            : 4;
  const flowSteps = [
    { label: '任务下达', sub: '从负责人开始' },
    { label: '逐级拆解', sub: '分派给直属下属' },
    { label: '协作执行', sub: '员工各自完成' },
    { label: '逐级汇总', sub: '汇报到任务负责人' },
  ];

  const renderTaskNode = (task: Task) => {
    const node = nodeById.get(task.nodeId);
    if (!node) return null;
    const children = taskIndex.childrenOf(task.id);
    const hasChildren = children.length > 0;
    const open = !collapsedTasks.has(task.id);
    return (
      <div className="task-node" key={task.id}>
        <div className={`task-row status-${task.status} ${selectedTask.id === task.id ? 'is-selected' : ''}`}>
          {hasChildren ? (
            <button
              type="button"
              className="task-toggle"
              onClick={() => toggleTask(task.id)}
              aria-label={`${open ? '收起' : '展开'} ${node.name} 的子任务`}
              aria-expanded={open}
            >
              {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
          ) : (
            <span className="task-toggle task-toggle-empty" aria-hidden="true">
              <span className="leaf-pip" />
            </span>
          )}
          <button type="button" className="task-select" onClick={() => selectTask(task.id)}>
            <Avatar node={node} size="sm" working={task.status === 'running'} />
            <span className="task-identity">
              <strong>{task.title}</strong>
              <span>
                {node.name} · {node.role}
                {node.type === 'employee'
                  ? node.department ? ` · 所属部门 ${node.department}` : ''
                  : ` · 负责${node.department}`}
              </span>
            </span>
            <span className="task-row-side">
              <TaskStatusBadge status={task.status} />
              {hasChildren ? <span className="task-report-count">{children.length} 份汇报</span> : null}
            </span>
          </button>
        </div>
        {hasChildren && open ? (
          <div className="task-children">{children.map((child) => renderTaskNode(child))}</div>
        ) : null}
      </div>
    );
  };

  const processing = processingCopy(selectedTask);

  return (
    <div className="page page-tasks">
      <header className="page-head">
        <div>
          <h1 className="page-title">任务中心</h1>
          <p className="page-sub">看所有在跑的任务、分配链路和每层的输入与输出。</p>
        </div>
      </header>

      <div className="mission-layout">
        <aside className="card mission-list" aria-label="任务列表">
          <div className="mission-list-head">
            <div>
              <h2>所有任务</h2>
            </div>
            <span className="count-pill">{rootTasks.length}</span>
          </div>
          <div className="mission-list-summary">
            <span><span className="live-dot" /> 运行中 <strong>{activeRoots.length}</strong></span>
            <span><Users size={13} /> {activeMemberCount} 位成员在做事</span>
          </div>
          <div className="mission-list-items">
            {orderedRoots.map((root) => {
              const owner = nodeById.get(root.nodeId);
              const rootProgressInfo = rootProgress(state.tasks, root);
              return (
                <button
                  type="button"
                  key={root.id}
                  className={`mission-item ${root.id === activeRoot.id ? 'is-selected' : ''} ${isActiveStatus(root.status) ? 'is-running' : ''}`}
                  onClick={() => actions.navigate(`/tasks/${root.id}`)}
                >
                  <span className="mission-item-top">
                    <strong>{root.title}</strong>
                  </span>
                  <span className="mission-item-brief">{root.threadId ? owner?.name : root.brief}</span>
                  <span className="mission-item-meta">
                    <Avatar node={owner ?? state.nodes[0]} size="xs" />
                    <span>{relativeTime(root.createdAt)}</span>
                    <span className="mission-item-status">
                      <TaskStatusBadge status={root.status} />
                    </span>
                  </span>
                  <span className="mission-item-progress">
                    <ProgressBar
                      value={rootProgressInfo.percent}
                      tone={root.status === 'failed' ? 'red' : root.status === 'done' ? 'green' : 'lime'}
                    />
                    <span>
                      {rootProgressInfo.complete}/{rootProgressInfo.total}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="mission-workspace-wrap">
          <section className={`card mission-hero status-shell-${activeRoot.status}`}>
            <div className="mission-hero-head">
              <div className="mission-hero-title">
                <h2>{activeRoot.title}</h2>
              </div>
              <TaskStatusBadge status={activeRoot.status} />
            </div>
            {activeRoot.title !== activeRoot.brief && <p className="mission-hero-brief">{activeRoot.brief}</p>}
            <div className="mission-hero-meta">
              <span>
                <Avatar node={nodeById.get(activeRoot.nodeId) ?? state.nodes[0]} size="xs" />
                {nodeById.get(activeRoot.nodeId)?.name} · 负责人
              </span>
              <span><Clock size={14} /> {relativeTime(activeRoot.startedAt ?? activeRoot.createdAt)}</span>
              <span><Workflow size={14} /> {progress.complete} / {progress.total} 已完成</span>
              {activeRoot.threadId ? (
                <>
                  <span>{activeRoot.model || 'Agent 默认模型'}</span>
                  <button className="btn btn-secondary btn-sm" disabled={!nodeById.has(activeRoot.nodeId)}
                    onClick={() => actions.openGoal({ nodeId: activeRoot.nodeId, threadId: activeRoot.threadId })}>
                    {isActiveStatus(activeRoot.status) ? '查看对话' : '继续对话'}
                  </button>
                </>
              ) : <span className="priority-pill">{priorityMeta[activeRoot.priority]}</span>}
            </div>
            <div className="mission-hero-progress">
              <ProgressBar
                value={progress.percent}
                tone={activeRoot.status === 'failed' ? 'red' : activeRoot.status === 'done' ? 'green' : 'lime'}
              />
              <span>{Math.round(progress.percent)}%</span>
            </div>

            {activeRoot.status !== 'failed' && rootTaskList.length > 1 && (
              <div className={`flow-strip ${activeRoot.status === 'done' ? 'flow-complete' : ''}`}>
                {flowSteps.map((step, index) => {
                  const stateClass =
                    activeRoot.status === 'done'
                      ? 'done'
                      : index < phase
                        ? 'done'
                        : index === phase
                          ? 'current'
                          : 'upcoming';
                  return (
                    <div className={`flow-step flow-${stateClass}`} key={step.label}>
                      <span className="flow-index">{index + 1}</span>
                      <span className="flow-copy">
                        <strong>{step.label}</strong>
                        <small>{step.sub}</small>
                      </span>
                      {index < flowSteps.length - 1 ? <span className="flow-line" aria-hidden="true" /> : null}
                    </div>
                  );
                })}
              </div>
            )}
            {activeRoot.status === 'failed' && (
              <div className="failed-banner">
                <CircleAlert size={16} />
                <span>{activeRoot.error || '服务重启，任务执行中断，请重新发起。'}</span>
              </div>
            )}
          </section>

          <div className="mission-grid">
            <section className="card task-tree-panel">
              <div className="panel-head">
                <div>
                  <h3>执行链路</h3>
                </div>
                <div className="tree-controls">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={expandAllTasks}>
                    <ChevronDown size={15} />
                    展开
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={collapseAllTasks}
                  >
                    <ChevronRight size={15} />
                    收起
                  </button>
                </div>
              </div>
              <p className="panel-caption">
                {rootTaskList.length} 个任务节点 · 展开查看每条分支的分配链路
              </p>
              <div className="task-tree" role="tree" aria-label="任务拆解树">
                {renderTaskNode(activeRoot)}
              </div>
            </section>

            <aside className="card task-detail" aria-label="任务详情">
              <div className="task-detail-head">
                <TaskStatusBadge status={selectedTask.status} />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isActiveStatus(selectedTask.status)}
                  onClick={() => actions.openGoal({ nodeId: selectedTask.nodeId, threadId: selectedTask.id })}
                >
                  与该员工对话
                </button>
              </div>
              <h3 className="task-detail-title">{selectedTask.title}</h3>
              {selectedNode ? (
                <div className="task-detail-owner">
                  <Avatar node={selectedNode} size="md" />
                  <div>
                    <strong>{selectedNode.name}</strong>
                    <span>{selectedNode.role} · 第 {selectedTask.depth + 1} 层</span>
                  </div>
                </div>
              ) : null}

              <div className="task-chain" aria-label="汇报链">
                {ancestors.map((ancestor) => {
                  const node = nodeById.get(ancestor.nodeId);
                  return (
                    <span className="chain-piece" key={ancestor.id}>
                      <button type="button" onClick={() => selectTask(ancestor.id)}>
                        {node?.name ?? ancestor.title}
                        {node ? <small>{node.role}</small> : null}
                      </button>
                      <ChevronRight size={13} />
                    </span>
                  );
                })}
                <span className="chain-current">
                  {selectedNode?.name ?? '当前任务'}
                  {selectedNode ? <small>{selectedNode.role}</small> : null}
                </span>
              </div>

              <section className="detail-section">
                <span className="detail-label">输入信息</span>
                <p className="task-brief">
                  {selectedTask.brief || '负责人正在理解这项任务，执行细节会随着组织流转逐步清晰。'}
                </p>
              </section>

              <section className="detail-section">
                <span className="detail-label">输出信息</span>
                {selectedTask.status === 'done' && selectedTask.result ? (
                  <div className="result-box">
                    <span className="result-stamp">
                      <CheckCircle2 size={13} /> 已完成
                    </span>
                    <ReportText text={selectedTask.result} />
                  </div>
                ) : selectedTask.status === 'failed' ? (
                  <div className="result-box result-failed">
                    <span className="result-stamp">
                      <CircleAlert size={13} /> 执行中断
                    </span>
                    <p>{selectedTask.error || selectedTask.result || '任务未能完成，请重新发起目标。'}</p>
                  </div>
                ) : (
                  <div className="processing-card">
                    <span className="processing-icon">
                      <LoaderCircle size={18} />
                    </span>
                    <div>
                      <strong>{processing.title}</strong>
                      <p>{processing.detail}</p>
                    </div>
                  </div>
                )}
              </section>

              {selectedChildren.length > 0 ? (
                <section className="detail-section">
                <span className="detail-label">
                    收到汇报 · {selectedChildren.length} 份
                  </span>
                  <div className="child-report-list">
                    {selectedChildren.map((child) => {
                      const childNode = nodeById.get(child.nodeId);
                      const line = child.status === 'done' ? bottomLine(child.result) : '';
                      return (
                        <button
                          type="button"
                          className="child-report"
                          key={child.id}
                          onClick={() => selectTask(child.id)}
                        >
                          {childNode ? <Avatar node={childNode} size="sm" /> : null}
                          <span className="child-report-main">
                            <span className="child-report-head">
                              <strong>{childNode?.name ?? 'AI 成员'}</strong>
                              <TaskStatusBadge status={child.status} />
                            </span>
                            <span className="child-report-line">
                              {line || (isActiveStatus(child.status) ? '正在处理中，完成后会在这里汇报。' : '暂无汇报内容。')}
                            </span>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              <footer className="task-detail-foot">
                <span><Send size={14} /> {selectedTask.parentId ? '向上级汇报' : '回复发起人'}</span>
                <span><Layers size={14} /> {taskStatusMeta[selectedTask.status].label}</span>
              </footer>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
