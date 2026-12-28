import type { CSSProperties, ElementType, ReactNode } from 'react';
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

export function MemberStatus({
  status,
  onClick,
  label,
}: {
  status: OrgNode['status'];
  onClick?: () => void;
  label?: string;
}) {
  const busy = status === 'working';
  const className = `status-badge ${busy ? 'tone-lime' : 'tone-neutral'} ${onClick ? 'status-badge-button' : ''}`;
  const content = (
    <>
      <span className="status-dot" />
      {busy ? '忙碌' : '空闲'}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-label={label} title={label}>
        {content}
      </button>
    );
  }
  return (
    <span className={className}>
      {content}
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
        <div key={index} className={paragraphs.length > 1 && index === paragraphs.length - 1 ? 'report-takeaway' : undefined}>
          <MarkdownText text={paragraph} />
        </div>
      ))}
    </div>
  );
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    const token = match[0];
    if (token.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-${match.index}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      parts.push(<code key={`${keyPrefix}-${match.index}`}>{token.slice(1, -1)}</code>);
    } else {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) {
        parts.push(<a key={`${keyPrefix}-${match.index}`} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>);
      } else {
        parts.push(token);
      }
    }
    cursor = match.index + token.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function tableCells(line: string): string[] {
  const normalized = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return normalized.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
}

function isTableSeparator(line: string): boolean {
  const cells = tableCells(line);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

export function MarkdownText({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      blocks.push(<pre key={`code-${blockIndex++}`}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const Heading = `h${heading[1].length}` as ElementType;
      blocks.push(<Heading key={`heading-${blockIndex++}`}>{renderInline(heading[2], `heading-${blockIndex}`)}</Heading>);
      index += 1;
      continue;
    }
    const list = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (list || ordered) {
      const orderedList = Boolean(ordered);
      const items: string[] = [];
      while (index < lines.length) {
        const item = lines[index].match(orderedList ? /^\s*\d+[.)]\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/);
        if (!item) break;
        items.push(item[1]);
        index += 1;
      }
      const List = orderedList ? 'ol' : 'ul';
      blocks.push(<List key={`list-${blockIndex++}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, `list-${blockIndex}-${itemIndex}`)}</li>)}</List>);
      continue;
    }
    if (index + 1 < lines.length && line.includes('|') && isTableSeparator(lines[index + 1])) {
      const headers = tableCells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
        rows.push(tableCells(lines[index++]));
      }
      blocks.push(
        <div className="markdown-table-wrap" key={`table-${blockIndex++}`}>
          <table>
            <thead><tr>{headers.map((header, cellIndex) => <th key={cellIndex}>{renderInline(header, `table-head-${cellIndex}`)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => (
              <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? '', `table-${rowIndex}-${cellIndex}`)}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() &&
      !/^\s*```/.test(lines[index]) && !/^\s{0,3}#{1,6}\s+/.test(lines[index]) &&
      !/^\s*[-*+]\s+/.test(lines[index]) && !/^\s*\d+[.)]\s+/.test(lines[index])) {
      paragraph.push(lines[index++]);
    }
    blocks.push(<p key={`paragraph-${blockIndex++}`}>{paragraph.map((part, partIndex) => <span key={partIndex}>{partIndex ? <br /> : null}{renderInline(part, `paragraph-${blockIndex}-${partIndex}`)}</span>)}</p>);
  }
  return <div className={`markdown-text ${className}`.trim()}>{blocks}</div>;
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
