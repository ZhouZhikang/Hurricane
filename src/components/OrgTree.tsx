import { useMemo, useState, type DragEvent } from 'react';
import { Building2, ChevronDown, ChevronRight, GripVertical, Send, UsersRound } from 'lucide-react';
import type { OrgNode } from '../types';
import { buildOrgIndex, visibleOrgIds } from '../lib/org';
import { summarizeDuty } from '../lib/format';
import { Avatar, MemberStatus } from './ui';

interface OrgTreeProps {
  nodes: OrgNode[];
  selectedId: string;
  query: string;
  collapsedIds: Set<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onAssign: (id: string) => void;
  onReparent: (id: string, parentId: string) => void;
  onShowBusy: (id: string) => void;
  onClearSearch?: () => void;
}

export function OrgTree({
  nodes,
  selectedId,
  query,
  collapsedIds,
  onSelect,
  onToggle,
  onAssign,
  onReparent,
  onShowBusy,
}: OrgTreeProps) {
  const index = useMemo(() => buildOrgIndex(nodes), [nodes]);
  const visibleIds = useMemo(() => visibleOrgIds(nodes, query), [nodes, query]);
  const searching = Boolean(query.trim());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);

  if (visibleIds && visibleIds.size === 0) {
    return (
      <div className="tree-empty">
        <UsersRound size={24} />
        <strong>没有找到匹配的成员</strong>
        <p>试试搜索姓名、职位、部门或职责关键词。</p>
      </div>
    );
  }

  const roots = index.roots;
  if (roots.length === 0) return null;

  const handleDragStart = (event: DragEvent, node: OrgNode) => {
    setDraggingId(node.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', node.id);
  };

  const handleDragOver = (event: DragEvent, node: OrgNode) => {
    if (!draggingId || draggingId === node.id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropId !== node.id) setDropId(node.id);
  };

  const handleDrop = (event: DragEvent, node: OrgNode) => {
    event.preventDefault();
    const sourceId = draggingId || event.dataTransfer.getData('text/plain');
    setDraggingId(null);
    setDropId(null);
    if (sourceId && sourceId !== node.id) onReparent(sourceId, node.id);
  };

  const renderNode = (node: OrgNode) => {
    if (visibleIds && !visibleIds.has(node.id)) return null;
    const allChildren = index.childrenOf(node.id);
    const children = visibleIds ? allChildren.filter((child) => visibleIds.has(child.id)) : allChildren;
    const hasChildren = allChildren.length > 0;
    const open = searching ? true : !collapsedIds.has(node.id);
    const teamSize = index.subtreeCount(node.id);
    const unitText = [node.department && `部门 · ${node.department}`, summarizeDuty(node.unit, '', 44)]
      .filter(Boolean)
      .join(' · ');

    return (
      <div key={node.id} className="org-node">
        <div
          className={`org-row ${selectedId === node.id ? 'is-selected' : ''} ${node.status === 'working' ? 'is-working' : ''} ${draggingId === node.id ? 'is-dragging' : ''} ${dropId === node.id ? 'is-drop-target' : ''}`}
          role="treeitem"
          aria-selected={selectedId === node.id}
          aria-expanded={hasChildren ? open : undefined}
          onDragOver={(event) => handleDragOver(event, node)}
          onDrop={(event) => handleDrop(event, node)}
          onDragLeave={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && event.currentTarget.contains(next)) return;
            setDropId((current) => (current === node.id ? null : current));
          }}
        >
          <span
            className="org-grip"
            draggable
            title="拖拽调整所属上级"
            aria-label={`拖拽 ${node.name} 调整所属上级`}
            onDragStart={(event) => handleDragStart(event, node)}
            onDragEnd={() => {
              setDraggingId(null);
              setDropId(null);
            }}
          >
            <GripVertical size={13} />
          </span>
          {hasChildren ? (
            <button
              type="button"
              className="org-toggle"
              aria-label={`${open ? '收起' : '展开'} ${node.name} 的团队`}
              onClick={() => onToggle(node.id)}
            >
              {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
          ) : (
            <span className="org-toggle org-toggle-empty" aria-hidden="true">
              <span className="leaf-pip" />
            </span>
          )}
          <button type="button" className="org-select" onClick={() => onSelect(node.id)}>
            <Avatar node={node} size="md" />
            <span className="org-identity">
              <span className="org-name">
                {node.name}
                <span className="org-role">{node.role}</span>
              </span>
              {unitText ? (
                <span className="org-unit org-unit-dept" title={node.unit || node.department}>
                  {node.department ? <Building2 size={11} /> : null}
                  <span>{unitText}</span>
                </span>
              ) : null}
            </span>
          </button>
          <span className="org-side">
            <MemberStatus
              status={node.status}
              onClick={node.status === 'working' ? () => onShowBusy(node.id) : undefined}
              label={node.status === 'working' ? `查看 ${node.name} 正在做什么` : undefined}
            />
            {hasChildren ? (
              <span className="tree-count" title={`含本人共 ${teamSize} 人`}>
                {teamSize}
                <small>人</small>
              </span>
            ) : null}
            <button
              type="button"
              className="org-assign"
              onClick={() => onAssign(node.id)}
              title={`给 ${node.name} 布置任务`}
              aria-label={`给 ${node.name} 布置任务`}
            >
              <Send size={12} />
              <span>布置任务</span>
            </button>
          </span>
        </div>
        {hasChildren && open ? (
          <div className="org-children" role="group">
            {children.map((child) => renderNode(child))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="org-tree" role="tree" aria-label="组织架构树">
      {roots.map((root) => renderNode(root))}
    </div>
  );
}
