export function addReport(state, parent, member, { department = '' } = {}) {
  if (!parent) return '请选择有效的上级成员。';
  const memberDepartment = String(department ?? '').trim().slice(0, 60);
  state.nodes.push({
    ...member,
    parentId: parent.id,
    department: memberDepartment || parent.department || '',
  });
  return undefined;
}

export function setDepartment(node, department) {
  node.department = String(department ?? '').trim().slice(0, 60);
  return undefined;
}

export function reparentNode(state, node, parentId) {
  const nextParentId = parentId ? String(parentId).trim().slice(0, 80) : null;
  if (nextParentId === node.id) return '不能把成员挂靠到自己下面。';
  if (nextParentId) {
    let current = state.nodes.find((item) => item.id === nextParentId);
    if (!current) return '目标成员不存在。';
    const seen = new Set();
    while (current) {
      if (current.id === node.id) return '不能把成员移动到自己或自己的下属下面。';
      if (seen.has(current.id)) break;
      seen.add(current.id);
      current = current.parentId ? state.nodes.find((item) => item.id === current.parentId) : undefined;
    }
  }
  if (node.parentId === nextParentId) return undefined;
  node.parentId = nextParentId;
  node.order = state.nodes.filter((item) => item.parentId === nextParentId && item.id !== node.id).length;
  return undefined;
}
