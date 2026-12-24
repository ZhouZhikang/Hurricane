import type { CSSProperties, ReactNode } from 'react';
import {
  Activity,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  CheckCircle2,
  CircleAlert,
  Code2,
  Database,
  Feather,
  GitBranch,
  Globe,
  Layers,
  Lock,
  Megaphone,
  MessageCircle,
  Network,
  PenTool,
  Plug,
  Presentation,
  Radar,
  Search,
  Send,
  Sparkles,
  Telescope,
  Terminal,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { EventKind, OrgNode, Provider, Scope, TaskStatus } from '../types';
import { eventKindMeta, initials, scopeLabel, taskStatusMeta } from '../lib/format';

const SKILL_ICONS: Record<string, LucideIcon> = {
  telescope: Telescope,
  chart: BarChart3,
  globe: Globe,
  slides: Presentation,
  feather: Feather,
  code: Code2,
  pen: PenTool,
  search: Search,
  chat: MessageCircle,
  database: Database,
  radar: Radar,
  check: CheckCircle2,
  git: GitBranch,
  book: BookOpen,
  megaphone: Megaphone,
  terminal: Terminal,
  layers: Layers,
  plug: Plug,
  boxes: Boxes,
};

export function SkillIcon({ name, size = 18 }: { name: string; size?: number }) {
  const Icon = SKILL_ICONS[name] ?? Sparkles;
  return <Icon size={size} strokeWidth={1.8} />;
}

export function Avatar({
  node,
  size = 'md',
  working = false,
}: {
  node: Pick<OrgNode, 'name' | 'avatarHue' | 'status'> | { name: string; avatarHue: number; status?: OrgNode['status'] };
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  working?: boolean;
}) {
  const style = { '--avatar-hue': node.avatarHue } as CSSProperties;
  return (
    <span className={`avatar avatar-${size} ${working || node.status === 'working' ? 'avatar-working' : ''}`} style={style} aria-hidden="true">
      {initials(node.name)}
    </span>
  );
}

export function ProviderPill({ provider, showModel = false }: { provider?: Provider; showModel?: boolean }) {
  if (!provider) return null;
  return (
    <span className="provider-pill" style={{ '--provider-color': provider.accent } as CSSProperties}>
      <span className="provider-mark">{provider.mark}</span>
      <span className="provider-name">{provider.name}</span>
      {showModel ? <span className="provider-model">{provider.model}</span> : null}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const meta = taskStatusMeta[status];
  return (
    <span className={`status-badge tone-${meta.tone}`}>
      <span className="status-dot" />
      {meta.label}
    </span>
  );
}

export function ScopeBadge({ scope }: { scope: Scope }) {
  return (
    <span className={`scope-badge scope-${scope}`}>
      {scope === 'global' ? <Globe size={12} /> : <Lock size={12} />}
      {scopeLabel[scope]}
    </span>
  );
}

export function ProgressBar({ value, tone = 'lime' }: { value: number; tone?: 'lime' | 'green' | 'red' | 'blue' }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)}>
      <span className={`progress-fill tone-${tone}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function EventGlyph({ kind, size = 16 }: { kind: EventKind; size?: number }) {
  const icon = eventKindMeta[kind].icon;
  const Icon =
    icon === 'assign'
      ? Users
      : icon === 'delegate'
        ? Workflow
        : icon === 'report'
          ? Send
          : icon === 'summary'
            ? Layers
            : icon === 'complete'
              ? BadgeCheck
              : CircleAlert;
  return <Icon size={size} strokeWidth={1.8} />;
}

export function ReportText({ text, tone = 'dark' }: { text: string; tone?: 'dark' | 'light' }) {
  const paragraphs = text.trim().split(/\n{2,}/);
  return (
    <div className={`report-text report-${tone}`}>
      {paragraphs.map((paragraph, index) => (
        <p key={index} className={paragraphs.length > 1 && index === paragraphs.length - 1 ? 'report-takeaway' : undefined}>
          {paragraph}
        </p>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Sparkles,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={22} strokeWidth={1.6} />
      </div>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export const MISC_ICONS = {
  activity: Activity,
  bot: Bot,
  network: Network,
  sparkles: Sparkles,
};
