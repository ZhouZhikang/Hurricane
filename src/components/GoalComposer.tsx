import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, LoaderCircle, SquarePen } from 'lucide-react';
import type { AppState, GoalPrefill, Task } from '../types';
import { Modal } from './Modal';
import { Avatar, MarkdownText } from './ui';
import { createTask } from '../lib/api';
import { isActiveStatus } from '../lib/format';

interface GoalComposerProps {
  state: AppState;
  prefill?: GoalPrefill;
  onClose: () => void;
  onDone: (nextState: AppState, taskId: string) => void;
}

function progress(task: Task, collaborators: string[]) {
  if (task.status === 'summarizing') return '正在汇总回复…';
  if (collaborators.length) return `正在与 ${collaborators.join('、')} 协作…`;
  return task.status === 'planning' ? '正在思考…' : '正在处理…';
}

export function GoalComposer({ state, prefill, onClose, onDone }: GoalComposerProps) {
  const [assigneeId, setAssigneeId] = useState(
    prefill?.nodeId ?? state.nodes.find((node) => !node.parentId)?.id ?? state.nodes[0]?.id ?? '',
  );
  const [threadId, setThreadId] = useState(prefill?.threadId);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const members = useMemo(() => new Map(state.nodes.map(n => [n.id, n])), [state.nodes]);
  const target = members.get(assigneeId);
  const provider = state.providers.find(p => p.id === state.organization.defaultProviderId);
  const conversationTask = threadId ? state.tasks.find(task => task.id === threadId) : undefined;
  const legacyTurns = useMemo(
    () => threadId && !conversationTask
      ? state.tasks.filter(task => !task.parentId && task.threadId === threadId).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      : [],
    [conversationTask, state.tasks, threadId],
  );
  const originalRoot = conversationTask?.rootId
    ? state.tasks.find(task => task.id === conversationTask.rootId)
    : undefined;
  const employeeContext = conversationTask?.parentId ? [
    {
      role: 'user' as const,
      content: originalRoot?.messages?.slice().reverse().find(item => item.role === 'user')?.content || originalRoot?.brief || conversationTask.brief,
      createdAt: conversationTask.createdAt,
    },
    ...(conversationTask.result || conversationTask.error ? [{
      role: 'assistant' as const,
      content: conversationTask.result || `执行失败：${conversationTask.error}`,
      createdAt: conversationTask.completedAt ?? conversationTask.createdAt,
    }] : []),
  ] : [];
  const conversation = conversationTask?.messages?.length
    ? conversationTask.messages
    : employeeContext.length > 0
      ? employeeContext
    : legacyTurns.flatMap(task => [
      { role: 'user' as const, content: task.brief, createdAt: task.createdAt },
      ...(task.result ? [{ role: 'assistant' as const, content: task.result, createdAt: task.completedAt ?? task.createdAt }] : []),
    ]);
  const currentTask = conversationTask ?? legacyTurns.at(-1);
  const currentChildren = currentTask
    ? state.tasks.filter(task => task.parentId === currentTask.id && (!currentTask.turnId || task.turnId === currentTask.turnId))
    : [];
  const collaborators = currentChildren.map(task => members.get(task.nodeId)?.name ?? '员工');
  const limited = [...new Set([currentTask, ...currentChildren].flatMap(task => task?.summaryOnlySkills ?? []))];
  const busy = submitting || Boolean(currentTask && isActiveStatus(currentTask.status));
  const canSend = !!message.trim() && !!target && !busy;
  const latestMessage = conversation.at(-1);

  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [conversation.length, currentTask?.status, currentChildren.length]);

  useLayoutEffect(() => {
    if (!input.current) return;
    input.current.style.height = 'auto';
    input.current.style.height = input.current.scrollHeight + 'px';
  }, [message]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    setSubmitting(true);
    setError('');
    try {
      const next = await createTask({ message: message.trim(), nodeId: assigneeId, threadId });
      onDone(next.state, next.taskId);
      setThreadId(threadId ?? next.taskId);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请重试。');
    } finally {
      setSubmitting(false);
      input.current?.focus();
    }
  }

  return (
    <Modal open onClose={onClose} title="布置任务" size="lg"
      headerActions={
        <div className="chat-head">
          {target && <Avatar node={target} size="sm" />}
          <select className="select" value={assigneeId} aria-label="任务负责人" disabled={!!threadId || submitting}
            onChange={event => { setAssigneeId(event.target.value); setError(''); }}>
            {state.nodes.map(n => <option key={n.id} value={n.id}>{n.name} · {n.role}</option>)}
          </select>
          {threadId && (
            <button type="button" className="icon-button" title="新对话" aria-label="新对话" disabled={submitting}
              onClick={() => { setThreadId(undefined); setError(''); input.current?.focus(); }}>
              <SquarePen size={18} />
            </button>
          )}
        </div>
      }>
      <div className="task-chat">
        {conversation.length > 0 && (
          <div className="chat-log" role="log" aria-label="任务对话" ref={log}>
            {conversation.map((item, index) => item.role === 'user' ? (
              <div className="chat-question" key={`${item.createdAt}-${index}`}>{item.content}</div>
            ) : (
              <div className="chat-reply" key={`${item.createdAt}-${index}`}>
                {target && <Avatar node={target} size="sm" />}
                <div>
                  <strong>{target?.name}</strong>
                  {index === conversation.length - 1 && collaborators.length > 0 && <small>与 {collaborators.join('、')} 协作完成</small>}
                  <MarkdownText text={item.content} className="chat-answer" />
                </div>
              </div>
            ))}
            {currentTask && latestMessage?.role === 'user' && busy ? (
              <div className="chat-reply">
                {target && <Avatar node={target} size="sm" />}
                <div>
                  <strong>{target?.name}</strong>
                  <div className="chat-progress"><LoaderCircle size={16} />{progress(currentTask, collaborators)}</div>
                </div>
              </div>
            ) : null}
            {currentTask?.status === 'failed' && latestMessage?.role === 'user' ? (
              <div className="chat-reply">
                {target && <Avatar node={target} size="sm" />}
                <div className="chat-failed">
                  <span role="alert">{currentTask.error || '回复失败，请重试。'}</span>
                  {!message && <button type="button" className="btn btn-secondary btn-sm"
                    onClick={() => { setMessage(currentTask.brief); input.current?.focus(); }}>重新编辑</button>}
                </div>
              </div>
            ) : null}
            {limited.length > 0 && <small>以下技能仅使用了简介 · {limited.join('、')}</small>}
          </div>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        <form className="chat-input" onSubmit={send}>
          <textarea ref={input} autoFocus aria-label="任务消息" rows={2} value={message} maxLength={16000}
            placeholder={conversation.length ? '继续追问或补充要求…' : `给${target?.name ?? '员工'}发消息，描述你想完成的任务…`}
            readOnly={submitting}
            onChange={event => setMessage(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              if (!event.repeat) event.currentTarget.form?.requestSubmit();
            }} />
          <div>
            <span>{provider?.model || provider?.name || '未配置执行引擎'}</span>
            <span className="chat-shortcut">Shift + Enter 换行</span>
            <button type="submit" aria-label="发送" title="发送 (Enter)" disabled={!canSend}>
              {submitting ? <LoaderCircle size={18} /> : <ArrowUp size={22} />}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
