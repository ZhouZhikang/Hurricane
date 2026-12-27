import type { EventKind, Priority, Scope, TaskStatus, NodeType } from '../types';

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return '—';
  const diff = Date.now() - timestamp;
  if (diff < 45_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))} 分钟前`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.round(diff / 86_400_000)} 天前`;
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(timestamp);
}

export function fullTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

export const taskStatusMeta: Record<TaskStatus, { label: string; tone: string }> = {
  queued: { label: '排队中', tone: 'neutral' },
  planning: { label: '思考中', tone: 'blue' },
  running: { label: '执行中', tone: 'lime' },
  summarizing: { label: '汇总中', tone: 'violet' },
  done: { label: '已完成', tone: 'green' },
  failed: { label: '执行失败', tone: 'red' },
};

export const priorityMeta: Record<Priority, string> = {
  low: '低优先级',
  medium: '中优先级',
  high: '高优先级',
};

export const nodeTypeLabel: Record<NodeType, string> = {
  ceo: 'CEO',
  dept: '部门负责人',
  lead: '子部门负责人',
  employee: '员工',
};

export const scopeLabel: Record<Scope, string> = {
  global: '全局',
  personal: '个人',
};

export const eventKindMeta: Record<EventKind, { label: string; icon: string }> = {
  assign: { label: '发起目标', icon: 'assign' },
  delegate: { label: '任务下派', icon: 'delegate' },
  report: { label: '员工汇报', icon: 'report' },
  summary: { label: '汇总上呈', icon: 'summary' },
  complete: { label: '最终完成', icon: 'complete' },
  failed: { label: '执行异常', icon: 'failed' },
};

export const ACTIVE_TASK_STATUSES: TaskStatus[] = ['queued', 'planning', 'running', 'summarizing'];

export function isActiveStatus(status: TaskStatus): boolean {
  return ACTIVE_TASK_STATUSES.includes(status);
}

/** A compact, single-line preview for a long responsibility / system prompt. */
export function summarizeDuty(unit: string | null | undefined, fallback = '', limit = 64): string {
  const normalized = (unit || '').replace(/\s+/g, ' ').replace(/^#{1,6}\s+/, '').trim();
  const text = normalized || fallback;
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
}

export function initials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'AI';
  return trimmed.slice(0, 1);
}
