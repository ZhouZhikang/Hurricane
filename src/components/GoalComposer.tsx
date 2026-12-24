import { useMemo, useState, type FormEvent } from 'react';
import { ChevronRight, Sparkles, Target, Users, Workflow } from 'lucide-react';
import type { AppState, GoalPrefill, OrgNode, Priority } from '../types';
import { Modal } from './Modal';
import { Avatar } from './ui';
import { createTask } from '../lib/api';
import { buildOrgIndex } from '../lib/org';

interface GoalComposerProps {
  state: AppState;
  prefill?: GoalPrefill;
  onClose: () => void;
  onDone: (nextState: AppState, taskId: string, title: string) => void;
}

const PRIORITY_OPTIONS: { value: Priority; label: string; description: string }[] = [
  { value: 'low', label: '低优先级', description: '稍后推进' },
  { value: 'medium', label: '中优先级', description: '正常推进' },
  { value: 'high', label: '高优先级', description: '优先处理' },
];

const SUGGESTIONS: { title: string; brief: string }[] = [
  {
    title: '为下季度制定增长计划',
    brief: '梳理增长机会，明确动作、负责人和衡量指标。',
  },
  {
    title: '整理用户访谈，提炼产品洞察',
    brief: '归纳高频痛点，给出下一阶段产品优先级。',
  },
  {
    title: '发布新功能，准备内容素材',
    brief: '梳理功能亮点与发布节奏，准备可复用素材。',
  },
];

function flattenOrg(state: AppState): { node: OrgNode; depth: number }[] {
  const index = buildOrgIndex(state.nodes);
  const rows: { node: OrgNode; depth: number }[] = [];
  const walk = (id: string, depth: number) => {
    const node = index.byId.get(id);
    if (!node) return;
    rows.push({ node, depth });
    for (const child of index.childrenOf(id)) walk(child.id, depth + 1);
  };
  const ceoId = state.company.ceoId;
  if (index.byId.has(ceoId)) walk(ceoId, 0);
  for (const root of index.roots) if (root.id !== ceoId) walk(root.id, 0);
  return rows;
}

export function GoalComposer({ state, prefill, onClose, onDone }: GoalComposerProps) {
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [brief, setBrief] = useState(prefill?.brief ?? '');
  const [priority, setPriority] = useState<Priority>('medium');
  const [assigneeId, setAssigneeId] = useState(() => {
    const requested = prefill?.nodeId;
    return state.nodes.some((node) => node.id === requested)
      ? (requested as string)
      : state.company.ceoId;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const index = useMemo(() => buildOrgIndex(state.nodes), [state.nodes]);
  const rows = useMemo(() => flattenOrg(state), [state]);
  const target = index.byId.get(assigneeId) ?? state.nodes[0];
  const directReports = target ? index.childrenOf(target.id) : [];
  const teamSize = target ? index.subtreeCount(target.id) - 1 : 0;
  const canSubmit = title.trim().length > 0 && !submitting && Boolean(target);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const next = await createTask({
        title: title.trim(),
        brief: brief.trim(),
        priority,
        nodeId: assigneeId,
      });
      onDone(next.state, next.taskId, title.trim());
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '任务下达失败，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  }

  function applySuggestion(suggestion: { title: string; brief: string }) {
    setTitle(suggestion.title);
    setBrief(suggestion.brief);
    setError(null);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="布置任务"
      subtitle="选择负责人并说明要交付什么，任务会沿组织树向下执行并汇报。"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="goal-form" className="btn btn-primary btn-lg" disabled={!canSubmit}>
            <Sparkles size={17} />
            {submitting ? '正在下达…' : '下达任务'}
          </button>
        </>
      }
    >
      <form id="goal-form" className="form-stack goal-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>任务负责人 <em>必填</em></span>
          <select
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
            aria-label="任务负责人"
          >
            {rows.map(({ node, depth }) => (
              <option key={node.id} value={node.id}>
                {'　'.repeat(depth)}
                {node.name} · {node.role}
              </option>
            ))}
          </select>
          <small className="field-help">
            {target
              ? directReports.length > 0
                ? `${target.name} 下辖 ${directReports.length} 位直属成员，任务会自动拆解。`
                : `${target.name} 目前没有下属，会由本人直接执行。`
              : '请选择一位成员。'}
          </small>
        </label>

        <div className="goal-route">
          <div className="goal-route-step">
            <span className="goal-route-icon"><Target size={17} /></span>
            <div><strong>任务下达</strong><small>{target?.name ?? '负责人'}</small></div>
          </div>
          <ChevronRight size={15} className="goal-route-arrow" />
          <div className="goal-route-step">
            <span className="goal-route-icon"><Workflow size={17} /></span>
            <div>
              <strong>自动拆解</strong>
              <small>{directReports.length > 0 ? `${directReports.length} 位直属成员` : '本人执行'}</small>
            </div>
          </div>
          <ChevronRight size={15} className="goal-route-arrow" />
          <div className="goal-route-step">
            <span className="goal-route-icon"><Users size={17} /></span>
            <div><strong>团队执行</strong><small>{teamSize} 位下属</small></div>
          </div>
        </div>

        <label className="field">
          <span>任务标题 <em>必填</em></span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="例如：发布知识库 2.0"
            autoFocus
            required
          />
          <small className="field-help">{title.trim().length} / 80 · 一句话说清要交付什么</small>
        </label>

        <label className="field">
          <span>输入信息 <em>可选</em></span>
          <textarea
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
            maxLength={600}
            rows={4}
            placeholder="写清背景、约束条件和期望输出，负责人会收到这段输入信息。"
          />
          <small className="field-help">{brief.trim().length} / 600 · 这段内容会作为负责人的任务输入被记录</small>
        </label>

        <fieldset className="field field-reset">
          <legend>优先级</legend>
          <div className="priority-cards" role="radiogroup" aria-label="优先级">
            {PRIORITY_OPTIONS.map((option) => (
              <label key={option.value} className={`priority-card priority-${option.value} ${priority === option.value ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="goal-priority"
                  value={option.value}
                  checked={priority === option.value}
                  onChange={() => setPriority(option.value)}
                />
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </label>
            ))}
          </div>
        </fieldset>

        {!title.trim() && !brief.trim() ? (
          <div className="goal-suggestions">
            <span>没有想好？可以直接选：</span>
            <div>
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion.title}
                  type="button"
                  className="goal-suggestion"
                  onClick={() => applySuggestion(suggestion)}
                >
                  {suggestion.title}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="goal-command-note">
          {target ? <Avatar node={target} size="sm" /> : null}
          <p>
            {target ? <strong>{target.name}</strong> : <strong>负责人</strong>} 将收到任务
            {directReports.length > 0
              ? `，并自动分派给 ${directReports.length} 位直属成员。`
              : '，由本人直接执行后向发起人汇报。'}
          </p>
        </div>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
