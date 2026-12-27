function managerType(state, node) {
  return node.parentId === state.company.ceoId ? 'dept' : 'lead';
}

// Employees inherit membership. Managers keep their own department, even on parent renames.
export function syncEmployeeDepartments(nodes) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  let changed = false;
  for (const node of nodes) {
    if (node.type !== 'employee') continue;
    const parent = byId.get(node.parentId);
    const inherited = parent?.type === 'dept' || parent?.type === 'lead' ? parent.department : '';
    if (node.department !== inherited) {
      node.department = inherited;
      changed = true;
    }
  }
  return changed;
}

export function addReport(state, parent, member, { appointment, department, parentDepartment }) {
  if (appointment && appointment !== 'employee' && appointment !== 'subdepartment') {
    return '请选择有效的成员身份。';
  }
  if (appointment === 'subdepartment' && !department) return '负责子部门不能为空。';
  if (parent.type === 'employee' && !parentDepartment) {
    return `请先填写 ${parent.name} 负责的部门。`;
  }
  if (parent.type === 'employee') {
    parent.type = managerType(state, parent);
    parent.department = parentDepartment;
  }
  const manages = appointment === 'subdepartment' || (parent.type === 'ceo' && !appointment && department);
  state.nodes.push({
    ...member,
    type: manages ? managerType(state, member) : 'employee',
    department: manages ? department : '',
  });
  syncEmployeeDepartments(state.nodes);
}

export function setDepartment(state, node, department) {
  if (node.type === 'ceo') {
    if (department && department !== node.department) return 'CEO 的负责范围是整个公司，不能修改。';
    return;
  }
  if (!department && state.nodes.some(child => child.parentId === node.id)) {
    return '已有下属，不能清空负责部门。';
  }
  node.type = department ? managerType(state, node) : 'employee';
  node.department = department;
  syncEmployeeDepartments(state.nodes);
}
