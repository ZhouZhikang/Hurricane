import type { OrgNode } from '../types';

export interface OrgIndex {
  byId: Map<string, OrgNode>;
  roots: OrgNode[];
  childrenOf: (id: string) => OrgNode[];
  parentOf: (id: string) => OrgNode | undefined;
  subtreeCount: (id: string) => number;
  descendantCount: (id: string) => number;
}

export function buildOrgIndex(nodes: OrgNode[]): OrgIndex {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const childMap = new Map<string, OrgNode[]>();
  const roots: OrgNode[] = [];
  for (const node of nodes) {
    if (!node.parentId) {
      roots.push(node);
      continue;
    }
    const siblings = childMap.get(node.parentId) ?? [];
    siblings.push(node);
    childMap.set(node.parentId, siblings);
  }
  for (const siblings of childMap.values()) siblings.sort((a, b) => a.order - b.order);
  roots.sort((a, b) => a.order - b.order);
  const childrenOf = (id: string) => childMap.get(id) ?? [];
  const subtreeCount = (id: string): number => {
    let count = 1;
    for (const child of childrenOf(id)) count += subtreeCount(child.id);
    return count;
  };
  return {
    byId,
    roots,
    childrenOf,
    parentOf: (id) => {
      const node = byId.get(id);
      return node?.parentId ? byId.get(node.parentId) : undefined;
    },
    subtreeCount,
    descendantCount: (id) => subtreeCount(id) - 1,
  };
}

export function nodeKeyword(node: OrgNode): string {
  return `${node.name} ${node.role} ${node.department} ${node.unit}`.toLowerCase();
}

function searchText(node: OrgNode, byId: Map<string, OrgNode>): string {
  const parts = [nodeKeyword(node)];
  let parent = node.parentId ? byId.get(node.parentId) : undefined;
  while (parent) {
    if (parent.department) parts.push(parent.department.toLowerCase());
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return parts.join(' ');
}

/**
 * Returns the set of nodes that should be visible for a search query: every
 * direct match plus all of its ancestors. Returns null when there is no query.
 */
export function visibleOrgIds(nodes: OrgNode[], query: string): Set<string> | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visible = new Set<string>();
  for (const node of nodes) {
    if (!searchText(node, byId).includes(q)) continue;
    let cursor: OrgNode | undefined = node;
    while (cursor) {
      if (visible.has(cursor.id)) break;
      visible.add(cursor.id);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
    }
  }
  return visible;
}

export function countOrgMatches(nodes: OrgNode[], query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return nodes.length;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return nodes.filter((node) => searchText(node, byId).includes(q)).length;
}

/** Group members by their department label. Any member can belong to a department. */
export function departmentGroups(nodes: OrgNode[]): { name: string; members: OrgNode[] }[] {
  const groups = new Map<string, OrgNode[]>();
  for (const node of nodes) {
    const name = node.department.trim();
    if (!name) continue;
    const members = groups.get(name) ?? [];
    members.push(node);
    groups.set(name, members);
  }
  return [...groups.entries()].map(([name, members]) => ({ name, members }));
}

export function collectSubtreeIds(index: OrgIndex, id: string): string[] {
  const ids: string[] = [];
  const walk = (nodeId: string) => {
    ids.push(nodeId);
    for (const child of index.childrenOf(nodeId)) walk(child.id);
  };
  walk(id);
  return ids;
}
