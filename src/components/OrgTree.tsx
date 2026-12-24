import { useMemo } from 'react';
import { Building2, ChevronDown, ChevronRight, UsersRound } from 'lucide-react';
import type { OrgNode } from '../types';
import { buildOrgIndex, visibleOrgIds } from '../lib/org';
import { summarizeDuty } from '../lib/format';
import { Avatar } from './ui';

interface OrgTreeProps {
  nodes: OrgNode[];
  selectedId: string;
  query: string;
  collapsedIds: Set<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onClearSearch?: () => void;
}

export function OrgTree({
  nodes,
  selectedId,
  query,
  collapsedIds,
  onSelect,
  onToggle,
}: OrgTreeProps) {
  const index = useMemo(() => buildOrgIndex(nodes), [nodes]);
  const visibleIds = useMemo(() => visibleOrgIds(nodes, query), [nodes, query]);
  const searching = Boolean(query.trim());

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

  const renderNode = (node: OrgNode) => {
    if (visibleIds && !visibleIds.has(node.id)) return null;
    const allChildren = index.childrenOf(node.id);
    const children = visibleIds ? allChildren.filter((child) => visibleIds.has(child.id)) : allChildren;
    const hasChildren = allChildren.length > 0;
    const open = searching ? true : !collapsedIds.has(node.id);
    const teamSize = index.subtreeCount(node.id);
    const isManager = node.type !== 'employee';
    const departmentLabel =
      node.type === 'ceo' ? '负责范围' : node.type === 'dept' ? '负责部门' : node.type === 'lead' ? '负责子部门' : '';

    return (
      <div key={node.id} className="org-node">
        <div
          className={`org-row ${selectedId === node.id ? 'is-selected' : ''} ${node.status === 'working' ? 'is-working' : ''}`}
          role="treeitem"
          aria-selected={selectedId === node.id}
          aria-expanded={hasChildren ? open : undefined}
        >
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
              {isManager ? (
                <span className="org-unit org-unit-dept">
                  <Building2 size={11} />
                  <span>{departmentLabel} · {node.department || '待设部门'}</span>
                </span>
              ) : (
                <span className="org-unit" title={node.unit || undefined}>
                  {node.unit
                    ? `${summarizeDuty(node.unit, '', 44)} · 不负责部门`
                    : '一线员工 · 不负责部门'}
                </span>
              )}
            </span>
            <span className="org-side">
              {node.status === 'working' ? (
                <span className="working-label">
                  <span className="working-dot" />
                  工作中
                </span>
              ) : null}
              {hasChildren ? (
                <span className="tree-count" title={`含本人共 ${teamSize} 人`}>
                  {teamSize}
                  <small>人</small>
                </span>
              ) : null}
            </span>
          </button>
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
    <div className="org-tree" role="tree" aria-label="公司组织架构">
      {roots.map((root) => renderNode(root))}
    </div>
  );
}
